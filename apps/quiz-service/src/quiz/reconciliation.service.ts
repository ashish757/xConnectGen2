import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ACADEMIC_ATTENDANCE_PATTERNS,
  ActorContext,
  AttendanceRecordStatus,
  AttendanceRule,
  LectureAttendanceSessionState,
  LectureAttendanceStatusesResponse,
  QuizAttendanceState,
  Role,
  SERVICES,
  VoidReason,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReconciliationService.name);
  private timer: NodeJS.Timeout | null = null;
  private isReconciling = false;
  private readonly timeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.timeoutMs = process.env.ACADEMIC_TIMEOUT_MS
      ? parseInt(process.env.ACADEMIC_TIMEOUT_MS, 10)
      : 5000;
  }

  onModuleInit() {
    this.logger.log('Starting Quiz Attendance Reconciliation Cron (every 5 minutes)...');
    this.timer = setInterval(() => {
      this.reconcileClosedQuizzesJob().catch((err) => {
        this.logger.error('Error during scheduled quiz reconciliation job', err);
      });
    }, 300_000);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Idempotent reconciliation for a single quiz.
   */
  async reconcileQuiz(quizId: string): Promise<void> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          include: { options: true },
        },
        attempts: {
          include: { responses: true },
        },
      },
    });

    if (!quiz) {
      return;
    }

    // If quiz is not linked to a lecture, state is NOT_APPLICABLE and countedScore = score
    if (quiz.attendanceRule !== AttendanceRule.ENFORCED || !quiz.lectureId) {
      await this.prisma.$transaction(async (tx) => {
        await tx.quiz.update({
          where: { id: quiz.id },
          data: { attendanceState: QuizAttendanceState.NOT_APPLICABLE },
        });

        for (const attempt of quiz.attempts) {
          const rawScore = attempt.score ?? 0;
          if (attempt.countedScore !== rawScore || attempt.voidReason !== null) {
            await tx.attempt.update({
              where: { id: attempt.id },
              data: {
                countedScore: rawScore,
                voidReason: null,
              },
            });
          }
        }
      });
      return;
    }

    // Linked quiz: query Academic Service for current lecture attendance statuses
    let academicRes: LectureAttendanceStatusesResponse;
    try {
      const actor: ActorContext = {
        userId: quiz.ownerTeacherId,
        role: Role.TEACHER,
      };

      academicRes = await firstValueFrom(
        this.academicClient
          .send<LectureAttendanceStatusesResponse>(
            ACADEMIC_ATTENDANCE_PATTERNS.STATUSES_FOR_LECTURE,
            {
              lectureId: quiz.lectureId,
              actor,
            },
          )
          .pipe(timeout(this.timeoutMs)),
      );
    } catch (err: any) {
      this.logger.warn(
        `Failed to fetch lecture statuses for quiz ${quiz.id} (lecture ${quiz.lectureId}): ${err?.message}`,
      );
      return;
    }

    // Map sessionState to QuizAttendanceState
    let newAttendanceState = QuizAttendanceState.UNMARKED;
    if (academicRes.sessionState === LectureAttendanceSessionState.MARKED) {
      newAttendanceState = QuizAttendanceState.MARKED;
    } else if (academicRes.sessionState === LectureAttendanceSessionState.FINAL) {
      newAttendanceState = QuizAttendanceState.FINAL;
    }

    const statuses = academicRes.statuses || {};

    // Map correct option for each question
    const correctMap = new Map<string, string>();
    for (const q of quiz.questions) {
      const correctOpt = q.options.find((o) => o.isCorrect);
      if (correctOpt) {
        correctMap.set(q.id, correctOpt.id);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id: quiz.id },
        data: { attendanceState: newAttendanceState },
      });

      for (const attempt of quiz.attempts) {
        // Reconcile finalised attempts (SUBMITTED or TIMED_OUT)
        if (
          attempt.status !== 'SUBMITTED' &&
          attempt.status !== 'TIMED_OUT'
        ) {
          continue;
        }

        // Recompute raw score based on current answer keys
        let computedRawScore = 0;
        for (const resp of attempt.responses) {
          if (
            resp.selectedOptionId &&
            resp.selectedOptionId === correctMap.get(resp.questionId)
          ) {
            computedRawScore++;
          }
        }

        const studentStatus = statuses[attempt.studentId];
        let countedScore = computedRawScore;
        let voidReason: VoidReason | null = null;

        // If status is ABSENT or LEAVE: counted score becomes zero
        if (
          studentStatus === AttendanceRecordStatus.ABSENT ||
          studentStatus === AttendanceRecordStatus.LEAVE
        ) {
          countedScore = 0;
          voidReason = VoidReason.ATTENDANCE;
        } else {
          // PRESENT, EXEMPT, or UNMARKED: restore / keep counted score
          countedScore = computedRawScore;
          voidReason = null;
        }

        await tx.attempt.update({
          where: { id: attempt.id },
          data: {
            score: computedRawScore,
            countedScore,
            voidReason,
          },
        });
      }
    });

    this.logger.log(
      `Reconciled quiz ${quiz.id} with lecture ${quiz.lectureId}: state=${newAttendanceState}`,
    );
  }

  /**
   * Handler for quiz.attendance.changed message trigger
   */
  async handleAttendanceChanged(lectureId: string): Promise<void> {
    const quizzes = await this.prisma.quiz.findMany({
      where: { lectureId },
      select: { id: true },
    });

    for (const q of quizzes) {
      try {
        await this.reconcileQuiz(q.id);
      } catch (err: any) {
        this.logger.error(
          `Error reconciling quiz ${q.id} on attendance changed: ${err?.message}`,
        );
      }
    }
  }

  /**
   * Background job: runs every 5 minutes for closed linked quizzes that are not FINAL,
   * up to 7 days after the quiz.
   */
  async reconcileClosedQuizzesJob(): Promise<void> {
    if (this.isReconciling) {
      return;
    }
    this.isReconciling = true;

    try {
      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const candidateQuizzes = await this.prisma.quiz.findMany({
        where: {
          attendanceRule: AttendanceRule.ENFORCED,
          lectureId: { not: null },
          attendanceState: { not: QuizAttendanceState.FINAL },
          startsAt: {
            gte: sevenDaysAgo,
            lte: now,
          },
        },
        select: {
          id: true,
          startsAt: true,
          durationMinutes: true,
        },
      });

      for (const q of candidateQuizzes) {
        if (!q.startsAt || !q.durationMinutes) continue;
        const closedAt = new Date(q.startsAt.getTime() + q.durationMinutes * 60 * 1000);
        if (now >= closedAt) {
          await this.reconcileQuiz(q.id);
        }
      }
    } finally {
      this.isReconciling = false;
    }
  }
}
