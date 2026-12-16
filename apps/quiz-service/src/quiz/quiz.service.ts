import {
  ACADEMIC_ATTENDANCE_PATTERNS,
  ACADEMIC_LECTURE_PATTERNS,
  ActorContext,
  AddDirectQuestionInput,
  AddQuestionsFromBankInput,
  AttendanceCheckStatus,
  AttendanceRecordStatus,
  AttendanceRule,
  AttemptStatus,
  CancelQuizInput,
  CatalogBatchDetail,
  CatalogBatchStudentItem,
  CorrectKeyInput,
  CreateQuizDraftInput,
  DeleteQuizInput,
  ErrorCode,
  GetQuizQuery,
  GetQuizResultsQuery,
  GetStudentQuizResultQuery,
  GetTeacherStudentAttemptViewQuery,
  KeyCorrectionResult,
  LinkedLectureSummary,
  ListQuizzesQuery,
  PaginatedQuizzesResponse,
  PublishQuizInput,
  QUIZ_PATTERNS,
  QuizAttendanceState,
  QuizDerivedState,
  QuizDetailResponse,
  QuizStatus,
  QuizSummary,
  RemoveQuizQuestionInput,
  ReorderQuizQuestionsInput,
  ReplaceQuizQuestionsInput,
  ReschedulePastQuizInput,
  Role,
  ScheduleQuizInput,
  SERVICES,
  SaveAnswerInput,
  StudentLectureAttendanceStatusResponse,
  StudentProfileDetail,
  StudentQuestionOption,
  StudentQuizDetail,
  StudentQuizQuestion,
  StudentQuizResult,
  StudentQuizScoreCard,
  StudentQuizSummary,
  SubGroup,
  TeacherAttemptDetail,
  TeacherQuestionAnalysis,
  TeacherQuizResults,
  TeacherStudentAttemptView,
  USER_CATALOG_PATTERNS,
  UnscheduleQuizInput,
  UpdateDirectQuestionInput,
  UpdateQuizInput,
  UpdateQuizNormalizationInput,
  ValidateLectureForQuizResponse,
  VoidReason,
} from '@xconnect/contracts';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { ReconciliationService } from './reconciliation.service';
import {
  generateAttemptOrders,
  applyAttemptOrderToQuestions,
  applyAttemptOrderForTeacherInspection,
} from './shuffle.util';

@Injectable()
export class QuizService {
  private readonly logger = new Logger(QuizService.name);
  private readonly defaultTimeoutMs: number;
  private readonly academicAttendanceTimeoutMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
    private readonly reconciliationService: ReconciliationService,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
    this.academicAttendanceTimeoutMs = process.env.ACADEMIC_ATTENDANCE_TIMEOUT_MS
      ? parseInt(process.env.ACADEMIC_ATTENDANCE_TIMEOUT_MS, 10)
      : 1500;
  }

  private getIstDateString(date: Date): string {
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istDate = new Date(date.getTime() + istOffsetMs);
    return istDate.toISOString().slice(0, 10);
  }

  private async validateLecture(
    lectureId: string,
    actor: ActorContext,
  ): Promise<ValidateLectureForQuizResponse> {
    try {
      const res = await firstValueFrom(
        this.academicClient
          .send<ValidateLectureForQuizResponse>(
            ACADEMIC_LECTURE_PATTERNS.VALIDATE_FOR_QUIZ,
            { lectureId, actor },
          )
          .pipe(timeout(this.defaultTimeoutMs)),
      );

      if (!res) {
        throw new RpcException({
          code: ErrorCode.LECTURE_NOT_FOUND,
          message: `Lecture with ID '${lectureId}' not found`,
        });
      }

      return res;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      const rpcErr = err?.error || err;
      throw new RpcException({
        code: rpcErr?.code || ErrorCode.LECTURE_NOT_FOUND,
        message: rpcErr?.message || `Failed to validate lecture with ID '${lectureId}'`,
      });
    }
  }

  computeDerivedState(quiz: {
    startsAt?: Date | null;
    durationMinutes?: number | null;
    status: QuizStatus | string;
  }): QuizDerivedState | null {
    if (quiz.status !== QuizStatus.PUBLISHED || !quiz.startsAt || !quiz.durationMinutes) {
      return null;
    }
    const now = Date.now();
    const start = quiz.startsAt.getTime();
    const end = start + quiz.durationMinutes * 60 * 1000;

    if (now < start) {
      return 'SCHEDULED';
    } else if (now >= start && now < end) {
      return 'LIVE';
    } else {
      return 'CLOSED';
    }
  }

  private async getBatchSnapshot(
    batchId: string,
    actor: ActorContext,
  ): Promise<CatalogBatchDetail> {
    try {
      const batch = await firstValueFrom(
        this.userClient
          .send<CatalogBatchDetail>(USER_CATALOG_PATTERNS.BATCHES.GET, {
            id: batchId,
            actor,
          })
          .pipe(timeout(this.defaultTimeoutMs)),
      );

      if (!batch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch with ID '${batchId}' not found`,
        });
      }

      return batch;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch with ID '${batchId}' not found or user-service unavailable`,
      });
    }
  }

  private mapSummary(quiz: any): QuizSummary {
    const derivedState = this.computeDerivedState(quiz);
    const questionCount =
      typeof quiz._count?.questions === 'number'
        ? quiz._count.questions
        : Array.isArray(quiz.questions)
          ? quiz.questions.length
          : undefined;

    const attendanceRule =
      (quiz.attendanceRule as AttendanceRule) || AttendanceRule.NONE;
    const lectureDateStr = quiz.lectureDate
      ? quiz.lectureDate instanceof Date
        ? quiz.lectureDate.toISOString().slice(0, 10)
        : String(quiz.lectureDate).slice(0, 10)
      : null;

    const linkedLecture: LinkedLectureSummary | null = quiz.lectureId
      ? {
          lectureId: quiz.lectureId,
          lectureDate: lectureDateStr || '',
          periodNumber: quiz.periodNumber ?? 0,
          subjectCode: quiz.subjectCode ?? '',
          subjectName: quiz.subjectName ?? '',
          startsAt: '',
          endsAt: '',
          room: null,
        }
      : null;

    return {
      id: quiz.id,
      title: quiz.title,
      ownerTeacherId: quiz.ownerTeacherId,
      batchId: quiz.batchId,
      batchCode: quiz.batchCode,
      batchYear: quiz.batchYear,
      subGroup: (quiz.subGroup as SubGroup) ?? null,
      startsAt: quiz.startsAt ? quiz.startsAt.toISOString() : null,
      durationMinutes: quiz.durationMinutes ?? null,
      status: quiz.status as QuizStatus,
      derivedState,
      publishedAt: quiz.publishedAt ? quiz.publishedAt.toISOString() : null,
      cancelledAt: quiz.cancelledAt ? quiz.cancelledAt.toISOString() : null,
      cancelReason: quiz.cancelReason ?? null,
      questionCount,
      lectureId: quiz.lectureId ?? null,
      lectureDate: lectureDateStr,
      attendanceRule,
      subjectCode: quiz.subjectCode ?? null,
      subjectName: quiz.subjectName ?? null,
      periodNumber: quiz.periodNumber ?? null,
      linkedLecture,
      attendanceState: (quiz.attendanceState as QuizAttendanceState) ?? QuizAttendanceState.NOT_APPLICABLE,
      shuffleQuestions: quiz.shuffleQuestions ?? true,
      shuffleOptions: quiz.shuffleOptions ?? true,
      showImmediateResult: quiz.showImmediateResult ?? true,
      normalizedMaxMarks: quiz.normalizedMaxMarks ?? null,
      parentQuizId: quiz.parentQuizId ?? null,
      eligibleStudentIds: Array.isArray(quiz.eligibleStudentIds)
        ? quiz.eligibleStudentIds
        : [],
      createdAt: quiz.createdAt.toISOString(),
      updatedAt: quiz.updatedAt.toISOString(),
    };
  }

  async createDraft(input: CreateQuizDraftInput): Promise<QuizSummary> {
    let startDate: Date | null = null;
    if (input.startsAt) {
      startDate = new Date(input.startsAt);
      if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Quiz start time must be in the future',
        });
      }
    }

    if (input.durationMinutes !== undefined && input.durationMinutes !== null) {
      if (input.durationMinutes < 1 || input.durationMinutes > 300) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'durationMinutes must be between 1 and 300',
        });
      }
    }

    let batchId = input.batchId;
    let subGroup = (input.subGroup as any) ?? null;
    let lectureId: string | null = null;
    let lectureDate: Date | null = null;
    let attendanceRule: AttendanceRule = AttendanceRule.NONE;
    let subjectCode: string | null = null;
    let subjectName: string | null = null;
    let periodNumber: number | null = null;

    if (input.lectureId) {
      const lecture = await this.validateLecture(input.lectureId, input.actor);

      // Verify IST calendar date match if startDate is provided
      if (startDate) {
        const quizDateIST = this.getIstDateString(startDate);
        if (quizDateIST !== lecture.lectureDate) {
          throw new RpcException({
            code: ErrorCode.QUIZ_LECTURE_MISMATCH,
            message: `Quiz start date in IST (${quizDateIST}) does not match lecture date (${lecture.lectureDate})`,
          });
        }
      }

      // Verify batch
      if (batchId && batchId !== lecture.batchId) {
        throw new RpcException({
          code: ErrorCode.QUIZ_LECTURE_MISMATCH,
          message: `Quiz batchId does not match lecture batchId`,
        });
      }
      batchId = lecture.batchId;

      // Verify subgroup
      if (lecture.subGroupKey !== 'ALL') {
        if (subGroup && subGroup !== lecture.subGroup) {
          throw new RpcException({
            code: ErrorCode.QUIZ_LECTURE_MISMATCH,
            message: `Quiz subgroup does not match lecture subgroup`,
          });
        }
        subGroup = lecture.subGroup ?? null;
      }

      lectureId = lecture.lectureId;
      lectureDate = new Date(`${lecture.lectureDate}T00:00:00.000Z`);
      attendanceRule = AttendanceRule.ENFORCED;
      subjectCode = lecture.subjectCode;
      subjectName = lecture.subjectName;
      periodNumber = lecture.periodNumber;
    }

    if (!batchId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'batchId is required when lectureId is not provided',
      });
    }

    const batch = await this.getBatchSnapshot(batchId, input.actor);

    const initialAttendanceState = lectureId
      ? QuizAttendanceState.UNMARKED
      : QuizAttendanceState.NOT_APPLICABLE;

    const endsAt =
      startDate && input.durationMinutes
        ? new Date(startDate.getTime() + input.durationMinutes * 60 * 1000)
        : null;

    const created = await this.prisma.quiz.create({
      data: {
        title: input.title,
        ownerTeacherId: input.actor.userId,
        batchId,
        batchCode: batch.code,
        batchYear: batch.year,
        subGroup,
        startsAt: startDate,
        durationMinutes: input.durationMinutes ?? null,
        endsAt,
        status: QuizStatus.DRAFT,
        shuffleQuestions: input.shuffleQuestions ?? true,
        shuffleOptions: input.shuffleOptions ?? true,
        showImmediateResult: input.showImmediateResult ?? true,
        lectureId,
        lectureDate,
        attendanceRule,
        attendanceState: initialAttendanceState,
        subjectCode,
        subjectName,
        periodNumber,
      },
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.CREATE_DRAFT}, quizId: ${created.id}`,
    );

    return this.mapSummary(created);
  }

  async update(input: UpdateQuizInput): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    const isEditable =
      quiz.status === QuizStatus.DRAFT ||
      (quiz.status === QuizStatus.PUBLISHED && derivedState === 'SCHEDULED');

    if (!isEditable) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot edit a live, closed, or cancelled quiz',
      });
    }

    let startDate: Date | undefined;
    if (input.startsAt) {
      startDate = new Date(input.startsAt);
      if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Quiz start time must be in the future',
        });
      }
    }

    const effectiveStartDate = startDate || quiz.startsAt;
    const data: any = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.durationMinutes !== undefined) data.durationMinutes = input.durationMinutes;
    if (startDate) data.startsAt = startDate;
    if (input.shuffleQuestions !== undefined) data.shuffleQuestions = input.shuffleQuestions;
    if (input.shuffleOptions !== undefined) data.shuffleOptions = input.shuffleOptions;
    if (input.showImmediateResult !== undefined) data.showImmediateResult = input.showImmediateResult;

    if (input.lectureId !== undefined) {
      if (quiz.status === QuizStatus.PUBLISHED && input.lectureId !== quiz.lectureId) {
        throw new RpcException({
          code: ErrorCode.CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE,
          message: 'A published quiz cannot change its linked lecture',
        });
      }

      if (input.lectureId === null || input.lectureId === '') {
        data.lectureId = null;
        data.lectureDate = null;
        data.attendanceRule = AttendanceRule.NONE;
        data.attendanceState = QuizAttendanceState.NOT_APPLICABLE;
        data.subjectCode = null;
        data.subjectName = null;
        data.periodNumber = null;
      } else {
        const lecture = await this.validateLecture(input.lectureId, input.actor);

        if (effectiveStartDate) {
          const quizDateIST = this.getIstDateString(effectiveStartDate);
          if (quizDateIST !== lecture.lectureDate) {
            throw new RpcException({
              code: ErrorCode.QUIZ_LECTURE_MISMATCH,
              message: `Quiz start date in IST (${quizDateIST}) does not match lecture date (${lecture.lectureDate})`,
            });
          }
        }

        const targetBatchId = input.batchId || quiz.batchId;
        if (targetBatchId !== lecture.batchId) {
          throw new RpcException({
            code: ErrorCode.QUIZ_LECTURE_MISMATCH,
            message: `Quiz batchId does not match lecture batchId`,
          });
        }

        if (lecture.subGroupKey !== 'ALL') {
          const targetSubGroup = input.subGroup !== undefined ? input.subGroup : quiz.subGroup;
          if (targetSubGroup && targetSubGroup !== lecture.subGroup) {
            throw new RpcException({
              code: ErrorCode.QUIZ_LECTURE_MISMATCH,
              message: `Quiz subgroup does not match lecture subgroup`,
            });
          }
        }

        data.lectureId = lecture.lectureId;
        data.lectureDate = new Date(`${lecture.lectureDate}T00:00:00.000Z`);
        data.attendanceRule = AttendanceRule.ENFORCED;
        data.attendanceState = QuizAttendanceState.UNMARKED;
        data.subjectCode = lecture.subjectCode;
        data.subjectName = lecture.subjectName;
        data.periodNumber = lecture.periodNumber;
      }
    } else if (quiz.lectureId) {
      if (startDate) {
        const quizDateIST = this.getIstDateString(startDate);
        const existingLectureDateIST = quiz.lectureDate
          ? quiz.lectureDate.toISOString().slice(0, 10)
          : '';
        if (quizDateIST !== existingLectureDateIST) {
          throw new RpcException({
            code: ErrorCode.QUIZ_LECTURE_MISMATCH,
            message: `Quiz start date in IST (${quizDateIST}) does not match linked lecture date (${existingLectureDateIST})`,
          });
        }
      }
      if (input.batchId && input.batchId !== quiz.batchId) {
        throw new RpcException({
          code: ErrorCode.QUIZ_LECTURE_MISMATCH,
          message: 'Cannot change batchId of a quiz linked to a lecture',
        });
      }
    }

    if (input.batchId && input.batchId !== quiz.batchId) {
      const batch = await this.getBatchSnapshot(input.batchId, input.actor);
      data.batchId = input.batchId;
      data.batchCode = batch.code;
      data.batchYear = batch.year;
    }

    if (input.subGroup !== undefined) {
      data.subGroup = input.subGroup;
    }

    const finalStartDate = startDate || quiz.startsAt;
    const finalDuration =
      input.durationMinutes !== undefined
        ? input.durationMinutes
        : quiz.durationMinutes;
    if (finalStartDate && finalDuration) {
      data.endsAt = new Date(
        finalStartDate.getTime() + finalDuration * 60 * 1000,
      );
    }

    const updated = await this.prisma.quiz.update({
      where: { id: input.id },
      data,
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.UPDATE}, quizId: ${updated.id}`,
    );

    return this.mapSummary(updated);
  }

  async get(query: GetQuizQuery): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: query.id },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: {
              orderBy: { position: 'asc' },
            },
          },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${query.id}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== query.actor.userId && query.actor.role !== Role.SUPER_ADMIN) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const summary = this.mapSummary(quiz);

    return {
      ...summary,
      questions: quiz.questions.map((q) => ({
        id: q.id,
        position: q.position,
        text: q.text,
        imageUrl: q.imageUrl ?? null,
        bankQuestionId: q.bankQuestionId ?? null,
        options: q.options.map((o) => ({
          id: o.id,
          position: o.position,
          text: o.text,
          imageUrl: o.imageUrl ?? null,
          isCorrect: o.isCorrect,
          createdAt: o.createdAt.toISOString(),
          updatedAt: o.updatedAt.toISOString(),
        })),
        createdAt: q.createdAt.toISOString(),
        updatedAt: q.updatedAt.toISOString(),
      })),
    };
  }

  async list(query: ListQuizzesQuery): Promise<PaginatedQuizzesResponse> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: any = {};
    if (query.actor.role !== Role.SUPER_ADMIN) {
      where.ownerTeacherId = query.actor.userId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.from || query.to) {
      where.startsAt = {};
      if (query.from) where.startsAt.gte = new Date(query.from);
      if (query.to) where.startsAt.lte = new Date(query.to);
    }

    const [total, items] = await Promise.all([
      this.prisma.quiz.count({ where }),
      this.prisma.quiz.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { questions: true },
          },
        },
      }),
    ]);

    let mapped = items.map((quiz) => this.mapSummary(quiz));

    if (query.derivedState) {
      mapped = mapped.filter((q) => q.derivedState === query.derivedState);
    }

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.LIST}, count: ${mapped.length}`,
    );

    return {
      items: mapped,
      total,
      page,
      pageSize,
    };
  }

  async delete(input: DeleteQuizInput): Promise<{ success: boolean; id: string }> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new RpcException({
        code: ErrorCode.QUIZ_CANNOT_DELETE,
        message: 'Only draft quizzes can be deleted',
      });
    }

    await this.prisma.quiz.delete({
      where: { id: input.id },
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.DELETE}, quizId: ${input.id}`,
    );

    return { success: true, id: input.id };
  }

  async replaceQuestions(
    input: ReplaceQuizQuestionsInput,
  ): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    const isEditable =
      quiz.status === QuizStatus.DRAFT ||
      (quiz.status === QuizStatus.PUBLISHED && derivedState === 'SCHEDULED');

    if (!isEditable) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot edit questions for a live, closed, or cancelled quiz',
      });
    }

    // Validate questions and option correctness constraints
    for (let i = 0; i < input.questions.length; i++) {
      const q = input.questions[i];
      if (!q.options || q.options.length < 2 || q.options.length > 4) {
        throw new RpcException({
          code: ErrorCode.QUIZ_INVALID_OPTIONS,
          message: `Question ${i + 1} must have between 2 and 4 options`,
        });
      }

      const correctCount = q.options.filter((o) => o.isCorrect === true).length;
      if (correctCount !== 1) {
        throw new RpcException({
          code: ErrorCode.QUIZ_INVALID_OPTIONS,
          message: `Question ${i + 1} must have exactly one correct option (found ${correctCount})`,
        });
      }
    }

    // Replace atomically in a transaction
    await this.prisma.$transaction(async (tx) => {
      await tx.question.deleteMany({
        where: { quizId: input.quizId },
      });

      for (let qIdx = 0; qIdx < input.questions.length; qIdx++) {
        const qData = input.questions[qIdx];
        const question = await tx.question.create({
          data: {
            quizId: input.quizId,
            position: qIdx + 1,
            text: qData.text,
            imageUrl: qData.imageUrl || null,
          },
        });

        for (let oIdx = 0; oIdx < qData.options.length; oIdx++) {
          const oData = qData.options[oIdx];
          await tx.option.create({
            data: {
              questionId: question.id,
              position: oIdx + 1,
              text: oData.text,
              imageUrl: oData.imageUrl || null,
              isCorrect: oData.isCorrect,
            },
          });
        }
      }
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.QUESTIONS.REPLACE}, quizId: ${input.quizId}, questions: ${input.questions.length}`,
    );

    return this.get({ id: input.quizId, actor: input.actor });
  }

  async addQuestionsFromBank(
    input: AddQuestionsFromBankInput,
  ): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Questions can only be added to draft quizzes',
      });
    }

    if (!input.bankQuestionIds || input.bankQuestionIds.length === 0) {
      return this.get({ id: input.quizId, actor: input.actor });
    }

    // Fetch the bank questions
    const bankQuestions = await this.prisma.bankQuestion.findMany({
      where: { id: { in: input.bankQuestionIds } },
      include: {
        options: { orderBy: { position: 'asc' } },
      },
    });

    // Check visibility for private questions
    for (const bq of bankQuestions) {
      if (
        bq.isPrivate &&
        bq.authorTeacherId !== input.actor.userId &&
        input.actor.role !== Role.SUPER_ADMIN
      ) {
        throw new RpcException({
          code: ErrorCode.FORBIDDEN,
          message: `Question '${bq.id}' is private to its author`,
        });
      }
    }

    // Maintain order of bankQuestionIds requested
    const bqMap = new Map(bankQuestions.map((q) => [q.id, q]));
    const orderedBankQuestions = input.bankQuestionIds
      .map((id) => bqMap.get(id))
      .filter((q): q is NonNullable<typeof q> => !!q);

    // Get current max position in quiz
    const maxAgg = await this.prisma.question.aggregate({
      where: { quizId: input.quizId },
      _max: { position: true },
    });
    let nextPosition = (maxAgg._max.position || 0) + 1;

    // Copy each bank question into quiz in a transaction
    await this.prisma.$transaction(async (tx) => {
      for (const bq of orderedBankQuestions) {
        const question = await tx.question.create({
          data: {
            quizId: input.quizId,
            position: nextPosition++,
            text: bq.text,
            imageUrl: bq.imageUrl || null,
            bankQuestionId: bq.id,
          },
        });

        for (const opt of bq.options) {
          await tx.option.create({
            data: {
              questionId: question.id,
              position: opt.position,
              text: opt.text,
              imageUrl: opt.imageUrl || null,
              isCorrect: opt.isCorrect,
            },
          });
        }
      }
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.QUESTIONS.ADD_FROM_BANK}, quizId: ${input.quizId}, added: ${orderedBankQuestions.length}`,
    );

    return this.get({ id: input.quizId, actor: input.actor });
  }

  async addDirectQuestion(input: AddDirectQuestionInput): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    const isEditable =
      quiz.status === QuizStatus.DRAFT ||
      (quiz.status === QuizStatus.PUBLISHED && derivedState === 'SCHEDULED');

    if (!isEditable) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot add questions to a live, closed, or cancelled quiz',
      });
    }

    if (!input.text?.trim()) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Question text is required',
      });
    }

    if (!input.options || input.options.length < 2 || input.options.length > 4) {
      throw new RpcException({
        code: ErrorCode.QUIZ_INVALID_OPTIONS,
        message: 'Question must have between 2 and 4 options',
      });
    }

    const correctCount = input.options.filter((o) => o.isCorrect === true).length;
    if (correctCount !== 1) {
      throw new RpcException({
        code: ErrorCode.QUIZ_INVALID_OPTIONS,
        message: `Question must have exactly one correct option (found ${correctCount})`,
      });
    }

    const maxAgg = await this.prisma.question.aggregate({
      where: { quizId: input.quizId },
      _max: { position: true },
    });
    const position = (maxAgg._max.position || 0) + 1;

    await this.prisma.$transaction(async (tx) => {
      const createdQuestion = await tx.question.create({
        data: {
          quizId: input.quizId,
          position,
          text: input.text.trim(),
          imageUrl: input.imageUrl || null,
        },
      });

      for (let i = 0; i < input.options.length; i++) {
        const opt = input.options[i];
        await tx.option.create({
          data: {
            questionId: createdQuestion.id,
            position: i + 1,
            text: opt.text.trim(),
            imageUrl: opt.imageUrl || null,
            isCorrect: Boolean(opt.isCorrect),
          },
        });
      }
    });

    this.logger.log(`Operation: ${QUIZ_PATTERNS.QUESTIONS.ADD_DIRECT}, quizId: ${input.quizId}`);
    return this.get({ id: input.quizId, actor: input.actor });
  }

  async updateDirectQuestion(input: UpdateDirectQuestionInput): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    const isEditable =
      quiz.status === QuizStatus.DRAFT ||
      (quiz.status === QuizStatus.PUBLISHED && derivedState === 'SCHEDULED');

    if (!isEditable) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot edit questions in a live, closed, or cancelled quiz',
      });
    }

    const existingQuestion = await this.prisma.question.findFirst({
      where: { id: input.questionId, quizId: input.quizId },
    });

    if (!existingQuestion) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Question '${input.questionId}' not found in quiz '${input.quizId}'`,
      });
    }

    if (input.options) {
      if (input.options.length < 2 || input.options.length > 4) {
        throw new RpcException({
          code: ErrorCode.QUIZ_INVALID_OPTIONS,
          message: 'Question must have between 2 and 4 options',
        });
      }
      const correctCount = input.options.filter((o) => o.isCorrect === true).length;
      if (correctCount !== 1) {
        throw new RpcException({
          code: ErrorCode.QUIZ_INVALID_OPTIONS,
          message: `Question must have exactly one correct option (found ${correctCount})`,
        });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const qUpdate: any = {};
      if (input.text !== undefined) qUpdate.text = input.text.trim();
      if (input.imageUrl !== undefined) qUpdate.imageUrl = input.imageUrl;

      if (Object.keys(qUpdate).length > 0) {
        await tx.question.update({
          where: { id: input.questionId },
          data: qUpdate,
        });
      }

      if (input.options) {
        await tx.option.deleteMany({
          where: { questionId: input.questionId },
        });

        for (let i = 0; i < input.options.length; i++) {
          const opt = input.options[i];
          await tx.option.create({
            data: {
              questionId: input.questionId,
              position: i + 1,
              text: opt.text.trim(),
              imageUrl: opt.imageUrl || null,
              isCorrect: Boolean(opt.isCorrect),
            },
          });
        }
      }
    });

    this.logger.log(`Operation: ${QUIZ_PATTERNS.QUESTIONS.UPDATE_DIRECT}, quizId: ${input.quizId}, questionId: ${input.questionId}`);
    return this.get({ id: input.quizId, actor: input.actor });
  }

  async removeQuestion(
    input: RemoveQuizQuestionInput,
  ): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Questions can only be removed from draft quizzes',
      });
    }

    const question = await this.prisma.question.findFirst({
      where: { id: input.questionId, quizId: input.quizId },
    });

    if (!question) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Question '${input.questionId}' not found in quiz`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.question.delete({
        where: { id: input.questionId },
      });

      // Re-index remaining questions
      const remaining = await tx.question.findMany({
        where: { quizId: input.quizId },
        orderBy: { position: 'asc' },
      });

      for (let i = 0; i < remaining.length; i++) {
        const expectedPos = i + 1;
        if (remaining[i].position !== expectedPos) {
          await tx.question.update({
            where: { id: remaining[i].id },
            data: { position: expectedPos },
          });
        }
      }
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.QUESTIONS.REMOVE}, quizId: ${input.quizId}, removed: ${input.questionId}`,
    );

    return this.get({ id: input.quizId, actor: input.actor });
  }

  async reorderQuestions(
    input: ReorderQuizQuestionsInput,
  ): Promise<QuizDetailResponse> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: { questions: { select: { id: true } } },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Questions can only be reordered on draft quizzes',
      });
    }

    const currentIds = new Set(quiz.questions.map((q) => q.id));
    if (
      input.questionIds.length !== currentIds.size ||
      !input.questionIds.every((id) => currentIds.has(id))
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'questionIds list must match all existing questions for this quiz',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // First assign temporary negative positions to avoid unique constraint collisions
      for (let i = 0; i < input.questionIds.length; i++) {
        await tx.question.update({
          where: { id: input.questionIds[i] },
          data: { position: -(i + 1) },
        });
      }

      for (let i = 0; i < input.questionIds.length; i++) {
        await tx.question.update({
          where: { id: input.questionIds[i] },
          data: { position: i + 1 },
        });
      }
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.QUESTIONS.REORDER}, quizId: ${input.quizId}`,
    );

    return this.get({ id: input.quizId, actor: input.actor });
  }

  async schedule(input: ScheduleQuizInput): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
      include: {
        _count: {
          select: { questions: true },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status === QuizStatus.CANCELLED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot schedule a cancelled quiz',
      });
    }

    if (quiz.status === QuizStatus.PUBLISHED) {
      const derived = this.computeDerivedState(quiz);
      if (derived !== 'SCHEDULED') {
        throw new RpcException({
          code: ErrorCode.QUIZ_NOT_EDITABLE,
          message: 'Cannot reschedule a live or closed quiz',
        });
      }
    }

    if (quiz._count.questions < 1) {
      throw new RpcException({
        code: ErrorCode.NO_QUESTIONS,
        message: 'Quiz must have at least one question before it can be scheduled',
      });
    }

    const startDate = new Date(input.startsAt);
    if (isNaN(startDate.getTime())) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid start time format',
      });
    }

    const minLeadTimeMs = 2 * 60 * 1000;
    if (startDate.getTime() < Date.now() + minLeadTimeMs) {
      throw new RpcException({
        code: ErrorCode.START_TOO_SOON,
        message: 'Quiz start time must be at least 2 minutes in the future',
      });
    }

    if (
      !input.durationMinutes ||
      input.durationMinutes < 1 ||
      input.durationMinutes > 300
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Duration must be between 1 and 300 minutes',
      });
    }

    if (quiz.lectureId) {
      const quizDateIST = this.getIstDateString(startDate);
      const lectureDateIST = quiz.lectureDate
        ? quiz.lectureDate.toISOString().slice(0, 10)
        : '';
      if (quizDateIST !== lectureDateIST) {
        throw new RpcException({
          code: ErrorCode.QUIZ_LECTURE_MISMATCH,
          message: `Quiz start date in IST (${quizDateIST}) does not match linked lecture date (${lectureDateIST})`,
        });
      }
    }

    const endsAt = new Date(
      startDate.getTime() + input.durationMinutes * 60 * 1000,
    );

    const scheduled = await this.prisma.quiz.update({
      where: { id: input.id },
      data: {
        status: QuizStatus.PUBLISHED,
        publishedAt: quiz.publishedAt || new Date(),
        startsAt: startDate,
        durationMinutes: input.durationMinutes,
        endsAt,
      },
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.SCHEDULE}, quizId: ${scheduled.id}`,
    );

    return this.mapSummary(scheduled);
  }

  async unschedule(input: UnscheduleQuizInput): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    if (quiz.status !== QuizStatus.PUBLISHED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Only scheduled quizzes can be unscheduled',
      });
    }

    if (quiz.startsAt && quiz.startsAt.getTime() <= Date.now()) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Cannot unschedule a live or past quiz',
      });
    }

    const unscheduled = await this.prisma.quiz.update({
      where: { id: input.id },
      data: {
        status: QuizStatus.DRAFT,
      },
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.UNSCHEDULE}, quizId: ${unscheduled.id}`,
    );

    return this.mapSummary(unscheduled);
  }

  async publish(input: PublishQuizInput): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (!quiz.startsAt || !quiz.durationMinutes) {
      throw new RpcException({
        code: ErrorCode.SCHEDULE_REQUIRED,
        message: 'Quiz requires a scheduled start time and duration to publish',
      });
    }

    return this.schedule({
      actor: input.actor,
      id: input.id,
      startsAt: quiz.startsAt.toISOString(),
      durationMinutes: quiz.durationMinutes,
    });
  }

  async cancel(input: CancelQuizInput): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.id },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: `Quiz with ID '${input.id}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not own this quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    if (derivedState === 'CLOSED') {
      throw new RpcException({
        code: ErrorCode.QUIZ_CANNOT_CANCEL,
        message: 'Cannot cancel a closed quiz',
      });
    }

    if (quiz.status === QuizStatus.CANCELLED) {
      return this.mapSummary(quiz);
    }

    const cancelled = await this.prisma.quiz.update({
      where: { id: input.id },
      data: {
        status: QuizStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: input.reason ?? null,
      },
    });

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.CANCEL}, quizId: ${cancelled.id}`,
    );

    return this.mapSummary(cancelled);
  }

  // -------------------------------------------------------------
  // STUDENT QUIZ DISCOVERY & TAKING
  // -------------------------------------------------------------

  private async getStudentProfile(
    studentId: string,
    actor: ActorContext,
  ): Promise<StudentProfileDetail> {
    try {
      const profile = await firstValueFrom(
        this.userClient
          .send<StudentProfileDetail>(
            USER_CATALOG_PATTERNS.STUDENTS.GET_PROFILE,
            { studentId, actor },
          )
          .pipe(timeout(this.defaultTimeoutMs)),
      );
      if (!profile) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Student with ID '${studentId}' not found`,
        });
      }
      return profile;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Failed to retrieve student profile or user-service unavailable',
      });
    }
  }

  async reschedulePastQuiz(
    input: ReschedulePastQuizInput,
  ): Promise<QuizSummary> {
    const source = await this.prisma.quiz.findUnique({
      where: { id: input.sourceQuizId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: { options: { orderBy: { position: 'asc' } } },
        },
      },
    });

    if (!source) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.sourceQuizId}' not found`,
      });
    }

    if (
      source.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to reschedule this quiz',
      });
    }

    if (this.computeDerivedState(source) !== 'CLOSED') {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Only completed quizzes can be rescheduled as a follow-up session',
      });
    }

    if (!source.questions.length) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot reschedule a quiz with no questions',
      });
    }

    const startDate = new Date(input.startsAt);
    if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Rescheduled start time must be in the future',
      });
    }

    if (input.durationMinutes < 1 || input.durationMinutes > 180) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Duration must be between 1 and 180 minutes',
      });
    }

    const eligibleIds = Array.from(new Set(input.eligibleStudentIds || []));
    if (eligibleIds.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Select at least one eligible student for the rescheduled quiz',
      });
    }

    let lectureData: Partial<{
      lectureId: string | null;
      lectureDate: Date | null;
      attendanceRule: AttendanceRule;
      subjectCode: string | null;
      subjectName: string | null;
      periodNumber: number | null;
      attendanceState: QuizAttendanceState;
    }> = {
      lectureId: null,
      lectureDate: null,
      attendanceRule: AttendanceRule.NONE,
      subjectCode: source.subjectCode ?? null,
      subjectName: source.subjectName ?? null,
      periodNumber: null,
      attendanceState: QuizAttendanceState.NOT_APPLICABLE,
    };

    if (input.lectureId) {
      const lecture = await this.validateLecture(input.lectureId, input.actor);
      lectureData = {
        lectureId: lecture.lectureId,
        lectureDate: new Date(`${lecture.lectureDate}T00:00:00.000Z`),
        attendanceRule: AttendanceRule.ENFORCED,
        subjectCode: lecture.subjectCode,
        subjectName: lecture.subjectName,
        periodNumber: lecture.periodNumber,
        attendanceState: QuizAttendanceState.UNMARKED,
      };
    }

    const endsAt = new Date(startDate.getTime() + input.durationMinutes * 60_000);
    const title = (input.title?.trim() || `${source.title} (Rescheduled)`).slice(
      0,
      200,
    );

    const created = await this.prisma.quiz.create({
      data: {
        title,
        ownerTeacherId: source.ownerTeacherId,
        batchId: source.batchId,
        batchCode: source.batchCode,
        batchYear: source.batchYear,
        subGroup: source.subGroup,
        startsAt: startDate,
        durationMinutes: input.durationMinutes,
        endsAt,
        status: QuizStatus.PUBLISHED,
        publishedAt: new Date(),
        shuffleQuestions: source.shuffleQuestions,
        shuffleOptions: source.shuffleOptions,
        showImmediateResult: source.showImmediateResult,
        parentQuizId: source.id,
        eligibleStudentIds: eligibleIds,
        ...lectureData,
        questions: {
          create: source.questions.map((q) => ({
            position: q.position,
            text: q.text,
            imageUrl: q.imageUrl,
            bankQuestionId: q.bankQuestionId,
            options: {
              create: q.options.map((opt) => ({
                position: opt.position,
                text: opt.text,
                imageUrl: opt.imageUrl,
                isCorrect: opt.isCorrect,
              })),
            },
          })),
        },
      },
      include: { _count: { select: { questions: true } } },
    });

    return this.mapSummary(created);
  }

  async listStudentQuizzes(actor: ActorContext): Promise<StudentQuizSummary[]> {
    const student = await this.getStudentProfile(actor.userId, actor);

    const subGroupFilter = student.subGroup
      ? [{ subGroup: null }, { subGroup: student.subGroup }]
      : [{ subGroup: null }];

    const quizzes = await this.prisma.quiz.findMany({
      where: {
        status: QuizStatus.PUBLISHED,
        batchId: student.batchId,
        OR: subGroupFilter,
      },
      include: {
        _count: { select: { questions: true } },
        attempts: {
          where: { studentId: actor.userId },
        },
      },
      orderBy: { startsAt: 'asc' },
    });

    const eligibleQuizzes = quizzes.filter(
      (quiz) =>
        !quiz.eligibleStudentIds ||
        quiz.eligibleStudentIds.length === 0 ||
        quiz.eligibleStudentIds.includes(actor.userId),
    );

    return eligibleQuizzes.map((quiz) => {
      const derivedState = this.computeDerivedState(quiz) || 'SCHEDULED';
      const attempt = quiz.attempts[0];

      return {
        id: quiz.id,
        title: quiz.title,
        batchCode: quiz.batchCode,
        batchYear: quiz.batchYear,
        subGroup: (quiz.subGroup as SubGroup) ?? null,
        startsAt: quiz.startsAt!.toISOString(),
        durationMinutes: quiz.durationMinutes!,
        status: quiz.status as QuizStatus,
        derivedState,
        questionCount: quiz._count.questions,
        attemptStatus: attempt
          ? (attempt.status as AttemptStatus)
          : 'NOT_STARTED',
        lectureId: quiz.lectureId ?? null,
        lectureDate: quiz.lectureDate
          ? quiz.lectureDate instanceof Date
            ? quiz.lectureDate.toISOString().slice(0, 10)
            : String(quiz.lectureDate).slice(0, 10)
          : null,
        attendanceRule:
          (quiz.attendanceRule as AttendanceRule) || AttendanceRule.NONE,
        subjectCode: quiz.subjectCode ?? null,
        subjectName: quiz.subjectName ?? null,
        periodNumber: quiz.periodNumber ?? null,
        linkedLecture: quiz.lectureId
          ? {
              lectureId: quiz.lectureId,
              lectureDate: quiz.lectureDate
                ? quiz.lectureDate instanceof Date
                  ? quiz.lectureDate.toISOString().slice(0, 10)
                  : String(quiz.lectureDate).slice(0, 10)
                : '',
              periodNumber: quiz.periodNumber ?? 0,
              subjectCode: quiz.subjectCode ?? '',
              subjectName: quiz.subjectName ?? '',
              startsAt: '',
              endsAt: '',
              room: null,
            }
          : null,
        score: attempt?.score ?? null,
        totalQuestions: attempt?.totalQuestions ?? null,
        startedAt: attempt?.startedAt ? attempt.startedAt.toISOString() : null,
        submittedAt: attempt?.submittedAt
          ? attempt.submittedAt.toISOString()
          : null,
      };
    });
  }

  async getStudentQuiz(
    quizId: string,
    actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    const student = await this.getStudentProfile(actor.userId, actor);

    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: {
              orderBy: { position: 'asc' },
            },
          },
        },
        attempts: {
          where: { studentId: actor.userId },
          include: {
            responses: true,
          },
        },
      },
    });

    if (!quiz || quiz.status !== QuizStatus.PUBLISHED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: 'Quiz not found or not published',
      });
    }

    if (quiz.batchId !== student.batchId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'This quiz is not assigned to your batch',
      });
    }

    if (
      quiz.eligibleStudentIds &&
      quiz.eligibleStudentIds.length > 0 &&
      !quiz.eligibleStudentIds.includes(actor.userId)
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You are not eligible for this rescheduled quiz',
      });
    }

    if (
      quiz.subGroup &&
      student.subGroup &&
      quiz.subGroup !== student.subGroup
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'This quiz is not assigned to your subgroup',
      });
    }

    const derivedState = this.computeDerivedState(quiz) || 'SCHEDULED';
    const attempt = quiz.attempts[0];

    // If quiz is scheduled in the future, withhold questions
    const questions: StudentQuizQuestion[] =
      derivedState === 'SCHEDULED'
        ? []
        : applyAttemptOrderToQuestions(
            quiz.questions,
            attempt?.questionOrder as string[] | null,
            attempt?.optionOrder as Record<string, string[]> | null,
          );

    return {
      id: quiz.id,
      title: quiz.title,
      batchCode: quiz.batchCode,
      batchYear: quiz.batchYear,
      subGroup: (quiz.subGroup as SubGroup) ?? null,
      startsAt: quiz.startsAt!.toISOString(),
      durationMinutes: quiz.durationMinutes!,
      derivedState,
      lectureId: quiz.lectureId ?? null,
      lectureDate: quiz.lectureDate
        ? quiz.lectureDate instanceof Date
          ? quiz.lectureDate.toISOString().slice(0, 10)
          : String(quiz.lectureDate).slice(0, 10)
        : null,
      attendanceRule:
        (quiz.attendanceRule as AttendanceRule) || AttendanceRule.NONE,
      subjectCode: quiz.subjectCode ?? null,
      subjectName: quiz.subjectName ?? null,
      periodNumber: quiz.periodNumber ?? null,
      linkedLecture: quiz.lectureId
        ? {
            lectureId: quiz.lectureId,
            lectureDate: quiz.lectureDate
              ? quiz.lectureDate instanceof Date
                ? quiz.lectureDate.toISOString().slice(0, 10)
                : String(quiz.lectureDate).slice(0, 10)
              : '',
            periodNumber: quiz.periodNumber ?? 0,
            subjectCode: quiz.subjectCode ?? '',
            subjectName: quiz.subjectName ?? '',
            startsAt: '',
            endsAt: '',
            room: null,
          }
        : null,
      questions,
      attempt: attempt
        ? {
            id: attempt.id,
            startedAt: attempt.startedAt.toISOString(),
            submittedAt: attempt.submittedAt
              ? attempt.submittedAt.toISOString()
              : null,
            status: attempt.status as AttemptStatus,
            score: attempt.score ?? null,
            totalQuestions: attempt.totalQuestions ?? null,
            responses: attempt.responses.map((r) => ({
              questionId: r.questionId,
              selectedOptionId: r.selectedOptionId,
            })),
          }
        : null,
    };
  }

  async startStudentQuiz(
    quizId: string,
    actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    const student = await this.getStudentProfile(actor.userId, actor);

    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: {
              orderBy: { position: 'asc' },
            },
          },
        },
        attempts: {
          where: { studentId: actor.userId },
        },
      },
    });

    if (!quiz || quiz.status !== QuizStatus.PUBLISHED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: 'Quiz not found or not published',
      });
    }

    if (quiz.batchId !== student.batchId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'This quiz is not assigned to your batch',
      });
    }

    if (
      quiz.eligibleStudentIds &&
      quiz.eligibleStudentIds.length > 0 &&
      !quiz.eligibleStudentIds.includes(actor.userId)
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You are not eligible for this rescheduled quiz',
      });
    }

    const derivedState = this.computeDerivedState(quiz);
    if (derivedState !== 'LIVE') {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_LIVE,
        message: 'Cannot start quiz: quiz is not currently live',
      });
    }

    let attempt = quiz.attempts[0];
    if (attempt) {
      if (attempt.status === AttemptStatus.SUBMITTED) {
        throw new RpcException({
          code: ErrorCode.QUIZ_ALREADY_SUBMITTED,
          message: 'You have already submitted this quiz',
        });
      }
    } else {
      let attendanceCheck: AttendanceCheckStatus | null = null;
      if (quiz.attendanceRule === AttendanceRule.ENFORCED && quiz.lectureId) {
        try {
          const statusRes = await firstValueFrom(
            this.academicClient
              .send<StudentLectureAttendanceStatusResponse>(
                ACADEMIC_ATTENDANCE_PATTERNS.STATUS_FOR_STUDENT,
                {
                  lectureId: quiz.lectureId,
                  studentId: actor.userId,
                  actor,
                },
              )
              .pipe(timeout(this.academicAttendanceTimeoutMs)),
          );

          if (
            statusRes?.status === AttendanceRecordStatus.ABSENT ||
            statusRes?.status === AttendanceRecordStatus.LEAVE
          ) {
            throw new RpcException({
              code: ErrorCode.ATTENDANCE_BLOCKED,
              message:
                'You are marked absent or on leave for this lecture and cannot attempt this quiz',
            });
          }

          attendanceCheck = AttendanceCheckStatus.CHECKED;
        } catch (err: any) {
          if (
            err instanceof RpcException ||
            err?.error?.code === ErrorCode.ATTENDANCE_BLOCKED ||
            err?.code === ErrorCode.ATTENDANCE_BLOCKED
          ) {
            const rpcErr =
              err instanceof RpcException
                ? (err.getError() as any)
                : err?.error || err;
            if (rpcErr?.code === ErrorCode.ATTENDANCE_BLOCKED) {
              throw err instanceof RpcException ? err : new RpcException(rpcErr);
            }
          }

          // Fail open on error or timeout
          this.logger.warn(
            `Academic service attendance check failed or timed out for student ${actor.userId} on lecture ${quiz.lectureId}; failing open`,
            err?.message,
          );
          attendanceCheck = AttendanceCheckStatus.SKIPPED;
        }
      }

      const orders = generateAttemptOrders(quiz.questions, {
        shuffleQuestions: quiz.shuffleQuestions,
        shuffleOptions: quiz.shuffleOptions,
      });
      try {
        attempt = await this.prisma.attempt.create({
          data: {
            quizId,
            studentId: actor.userId,
            status: AttemptStatus.IN_PROGRESS,
            startedAt: new Date(),
            attendanceCheck,
            questionOrder: orders.questionOrder,
            optionOrder: orders.optionOrder,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const existing = await this.prisma.attempt.findUnique({
            where: {
              quizId_studentId: {
                quizId,
                studentId: actor.userId,
              },
            },
          });
          if (existing) {
            attempt = existing;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.STUDENT.START}, quizId: ${quizId}, student: ${actor.userId}`,
    );

    const questions = applyAttemptOrderToQuestions(
      quiz.questions,
      attempt.questionOrder as string[] | null,
      attempt.optionOrder as Record<string, string[]> | null,
    );

    return {
      id: quiz.id,
      title: quiz.title,
      batchCode: quiz.batchCode,
      batchYear: quiz.batchYear,
      subGroup: (quiz.subGroup as SubGroup) ?? null,
      startsAt: quiz.startsAt!.toISOString(),
      durationMinutes: quiz.durationMinutes!,
      derivedState: 'LIVE',
      lectureId: quiz.lectureId ?? null,
      lectureDate: quiz.lectureDate
        ? quiz.lectureDate instanceof Date
          ? quiz.lectureDate.toISOString().slice(0, 10)
          : String(quiz.lectureDate).slice(0, 10)
        : null,
      attendanceRule:
        (quiz.attendanceRule as AttendanceRule) || AttendanceRule.NONE,
      subjectCode: quiz.subjectCode ?? null,
      subjectName: quiz.subjectName ?? null,
      periodNumber: quiz.periodNumber ?? null,
      linkedLecture: quiz.lectureId
        ? {
            lectureId: quiz.lectureId,
            lectureDate: quiz.lectureDate
              ? quiz.lectureDate instanceof Date
                ? quiz.lectureDate.toISOString().slice(0, 10)
                : String(quiz.lectureDate).slice(0, 10)
              : '',
            periodNumber: quiz.periodNumber ?? 0,
            subjectCode: quiz.subjectCode ?? '',
            subjectName: quiz.subjectName ?? '',
            startsAt: '',
            endsAt: '',
            room: null,
          }
        : null,
      questions,
      attempt: {
        id: attempt.id,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt
          ? attempt.submittedAt.toISOString()
          : null,
        status: attempt.status as AttemptStatus,
        score: attempt.score ?? null,
        totalQuestions: attempt.totalQuestions ?? null,
      },
    };
  }

  async submitStudentQuiz(input: {
    quizId: string;
    answers: Array<{ questionId: string; selectedOptionId: string }>;
    actor: ActorContext;
  }): Promise<StudentQuizResult> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        questions: {
          include: {
            options: true,
          },
        },
      },
    });

    if (!quiz || quiz.status !== QuizStatus.PUBLISHED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_FOUND,
        message: 'Quiz not found or not published',
      });
    }

    const attempt = await this.prisma.attempt.findUnique({
      where: {
        quizId_studentId: {
          quizId: input.quizId,
          studentId: input.actor.userId,
        },
      },
    });

    if (!attempt) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ATTEMPT_NOT_FOUND,
        message:
          'No active attempt found for this quiz. Please start the quiz first.',
      });
    }

    if (attempt.status === AttemptStatus.SUBMITTED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ALREADY_SUBMITTED,
        message: 'Quiz has already been submitted',
      });
    }

    // Validate time limit + grace period (2 minutes grace period)
    const now = Date.now();
    const endTime =
      quiz.startsAt!.getTime() + quiz.durationMinutes! * 60 * 1000 + 120_000;
    if (now > endTime) {
      await this.prisma.attempt.update({
        where: { id: attempt.id },
        data: { status: AttemptStatus.TIMED_OUT },
      });
      throw new RpcException({
        code: ErrorCode.QUIZ_TIME_EXPIRED,
        message: 'Quiz time limit has expired',
      });
    }

    // Map questionId -> correctOptionId
    const correctOptionMap = new Map<string, string>();
    for (const q of quiz.questions) {
      const correctOpt = q.options.find((o) => o.isCorrect);
      if (correctOpt) {
        correctOptionMap.set(q.id, correctOpt.id);
      }
    }

    let correctCount = 0;
    const responsesToCreate: Array<{
      attemptId: string;
      questionId: string;
      selectedOptionId: string;
      isCorrect: boolean;
    }> = [];

    for (const ans of input.answers) {
      const correctOptId = correctOptionMap.get(ans.questionId);
      const isCorrect = correctOptId === ans.selectedOptionId;
      if (isCorrect) {
        correctCount++;
      }
      responsesToCreate.push({
        attemptId: attempt.id,
        questionId: ans.questionId,
        selectedOptionId: ans.selectedOptionId,
        isCorrect,
      });
    }

    const totalQuestions = quiz.questions.length;
    const submittedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      // Clear previous responses for this attempt
      await tx.response.deleteMany({
        where: { attemptId: attempt.id },
      });

      // Insert submitted responses
      for (const resp of responsesToCreate) {
        await tx.response.create({
          data: resp,
        });
      }

      // Update attempt
      await tx.attempt.update({
        where: { id: attempt.id },
        data: {
          status: AttemptStatus.SUBMITTED,
          submittedAt,
          score: correctCount,
          countedScore: correctCount,
          totalQuestions,
        },
      });
    });

    const percentage =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * 100)
        : 0;

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.STUDENT.SUBMIT}, quizId: ${quiz.id}, student: ${input.actor.userId}, score: ${correctCount}/${totalQuestions}`,
    );

    return {
      attemptId: attempt.id,
      quizId: quiz.id,
      status: AttemptStatus.SUBMITTED,
      score: correctCount,
      totalQuestions,
      percentage,
      submittedAt: submittedAt.toISOString(),
    };
  }

  async saveStudentAnswer(
    input: SaveAnswerInput,
  ): Promise<{ success: boolean; savedAt: string }> {
    const studentId = input.actor.userId;
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        questions: {
          include: { options: true },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    const attempt = await this.prisma.attempt.findUnique({
      where: {
        quizId_studentId: {
          quizId: input.quizId,
          studentId,
        },
      },
    });

    if (!attempt) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ATTEMPT_NOT_FOUND,
        message: 'No active attempt found for this quiz',
      });
    }

    if (attempt.status !== AttemptStatus.IN_PROGRESS) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ALREADY_SUBMITTED,
        message: 'Attempt has already been submitted or finalized',
      });
    }

    const now = Date.now();
    const endTime =
      quiz.startsAt!.getTime() + quiz.durationMinutes! * 60 * 1000;
    const gracePeriodMs = 2 * 60 * 1000;

    if (now > endTime + gracePeriodMs) {
      await this.prisma.attempt.update({
        where: { id: attempt.id },
        data: { status: AttemptStatus.TIMED_OUT },
      });
      throw new RpcException({
        code: ErrorCode.QUIZ_TIME_EXPIRED,
        message: 'Quiz duration has elapsed and attempt has timed out',
      });
    }

    const question = quiz.questions.find((q) => q.id === input.questionId);
    if (!question) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Question not found in this quiz',
      });
    }

    const option = question.options.find((o) => o.id === input.selectedOptionId);
    if (!option) {
      throw new RpcException({
        code: ErrorCode.QUIZ_OPTION_NOT_FOUND,
        message: 'Selected option does not belong to this question',
      });
    }

    await this.prisma.response.upsert({
      where: {
        attemptId_questionId: {
          attemptId: attempt.id,
          questionId: input.questionId,
        },
      },
      create: {
        attemptId: attempt.id,
        questionId: input.questionId,
        selectedOptionId: input.selectedOptionId,
        isCorrect: option.isCorrect,
      },
      update: {
        selectedOptionId: input.selectedOptionId,
        isCorrect: option.isCorrect,
      },
    });

    return {
      success: true,
      savedAt: new Date().toISOString(),
    };
  }

  async correctKey(input: CorrectKeyInput): Promise<KeyCorrectionResult> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        questions: {
          include: { options: true },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to modify this quiz',
      });
    }

    if (quiz.status !== QuizStatus.PUBLISHED) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_EDITABLE,
        message: 'Key correction is only allowed on published quizzes',
      });
    }

    const now = Date.now();
    const endTime =
      quiz.startsAt!.getTime() + quiz.durationMinutes! * 60 * 1000;
    if (now < endTime) {
      throw new RpcException({
        code: ErrorCode.QUIZ_NOT_CLOSED,
        message: 'Key correction is only permitted after the quiz has closed',
      });
    }

    const question = quiz.questions.find((q) => q.id === input.questionId);
    if (!question) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: 'Question not found in this quiz',
      });
    }

    const newOption = question.options.find((o) => o.id === input.newOptionId);
    if (!newOption) {
      throw new RpcException({
        code: ErrorCode.QUIZ_OPTION_NOT_FOUND,
        message: 'New correct option does not belong to this question',
      });
    }

    const currentCorrect = question.options.find((o) => o.isCorrect);
    const oldOptionId = currentCorrect?.id || '';

    if (oldOptionId === input.newOptionId) {
      const attemptsCount = await this.prisma.attempt.count({
        where: { quizId: input.quizId },
      });
      return {
        success: true,
        quizId: input.quizId,
        questionId: input.questionId,
        oldOptionId,
        newOptionId: input.newOptionId,
        attemptsUpdated: attemptsCount,
      };
    }

    let updatedAttemptsCount = 0;

    await this.prisma.$transaction(async (tx) => {
      if (currentCorrect) {
        await tx.option.update({
          where: { id: currentCorrect.id },
          data: { isCorrect: false },
        });
      }

      await tx.option.update({
        where: { id: input.newOptionId },
        data: { isCorrect: true },
      });

      await tx.keyChangeLog.create({
        data: {
          quizId: input.quizId,
          questionId: input.questionId,
          oldOptionId,
          newOptionId: input.newOptionId,
          changedById: input.actor.userId,
        },
      });

      await tx.response.updateMany({
        where: {
          questionId: input.questionId,
          selectedOptionId: input.newOptionId,
        },
        data: { isCorrect: true },
      });

      await tx.response.updateMany({
        where: {
          questionId: input.questionId,
          selectedOptionId: { not: input.newOptionId },
        },
        data: { isCorrect: false },
      });

      const attempts = await tx.attempt.findMany({
        where: { quizId: input.quizId },
        select: { id: true },
      });

      updatedAttemptsCount = attempts.length;

      for (const att of attempts) {
        const score = await tx.response.count({
          where: {
            attemptId: att.id,
            isCorrect: true,
          },
        });

        const fullAtt = await tx.attempt.findUnique({
          where: { id: att.id },
          select: { voidReason: true },
        });

        const countedScore = fullAtt?.voidReason ? 0 : score;

        await tx.attempt.update({
          where: { id: att.id },
          data: { score, countedScore },
        });
      }
    });

    if (quiz.attendanceRule === AttendanceRule.ENFORCED && quiz.lectureId) {
      try {
        await this.reconciliationService.reconcileQuiz(quiz.id);
      } catch (err: any) {
        this.logger.warn(`Reconciliation on correctKey failed for quiz ${quiz.id}: ${err?.message}`);
      }
    }

    this.logger.log(
      `Operation: ${QUIZ_PATTERNS.TEACHER.CORRECT_KEY}, quiz: ${input.quizId}, question: ${input.questionId}, oldOption: ${oldOptionId}, newOption: ${input.newOptionId}, attempts: ${updatedAttemptsCount}`,
    );

    return {
      success: true,
      quizId: input.quizId,
      questionId: input.questionId,
      oldOptionId,
      newOptionId: input.newOptionId,
      attemptsUpdated: updatedAttemptsCount,
    };
  }

  async getTeacherQuizResults(
    input: GetQuizResultsQuery,
  ): Promise<TeacherQuizResults> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: {
              orderBy: { position: 'asc' },
            },
          },
        },
        attempts: {
          include: {
            responses: true,
          },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (quiz.ownerTeacherId !== input.actor.userId && input.actor.role !== Role.SUPER_ADMIN) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to view results for this quiz',
      });
    }

    if (quiz.attendanceRule === AttendanceRule.ENFORCED && quiz.lectureId) {
      try {
        await this.reconciliationService.reconcileQuiz(quiz.id);
      } catch (err: any) {
        this.logger.warn(
          `Reconciliation failed during getTeacherQuizResults for quiz ${quiz.id}: ${err?.message}`,
        );
      }
    }

    const refreshedQuiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        attempts: {
          include: {
            responses: true,
          },
        },
      },
    });

    const currentAttempts = refreshedQuiz?.attempts || quiz.attempts;
    const currentAttendanceState = (refreshedQuiz?.attendanceState || quiz.attendanceState) as QuizAttendanceState;

    let batchStudents: CatalogBatchStudentItem[] = [];
    try {
      batchStudents = await firstValueFrom(
        this.userClient
          .send<CatalogBatchStudentItem[]>(
            USER_CATALOG_PATTERNS.BATCHES.GET_STUDENTS,
            {
              batchId: quiz.batchId,
              actor: input.actor,
            },
          )
          .pipe(timeout(this.defaultTimeoutMs)),
      );
    } catch {
      this.logger.warn(`Could not fetch batch students for batch ${quiz.batchId}`);
    }

    let eligibleStudents = batchStudents;
    if (quiz.subGroup) {
      eligibleStudents = batchStudents.filter(
        (s) => !s.subGroup || s.subGroup === quiz.subGroup,
      );
    }
    if (quiz.eligibleStudentIds && quiz.eligibleStudentIds.length > 0) {
      const allowedSet = new Set(quiz.eligibleStudentIds);
      eligibleStudents = eligibleStudents.filter((s) => allowedSet.has(s.id));
    }

    const attemptsMap = new Map(currentAttempts.map((a) => [a.studentId, a]));

    const attemptDetails: TeacherAttemptDetail[] = eligibleStudents.map((student) => {
      const attempt = attemptsMap.get(student.id);
      if (!attempt) {
        return {
          studentId: student.id,
          admissionNumber: student.admissionNumber,
          studentName: student.name,
          collegeEmail: student.collegeEmail,
          subGroup: student.subGroup as any,
          status: 'NOT_ATTEMPTED',
          score: null,
          rawScore: null,
          countedScore: null,
          voidReason: null,
          attendanceStatus: null,
          totalQuestions: quiz.questions.length,
          percentage: null,
          startedAt: null,
          submittedAt: null,
        };
      }

      const countedScore = attempt.countedScore ?? (attempt.voidReason ? 0 : attempt.score);
      const percentage =
        attempt.totalQuestions && attempt.totalQuestions > 0 && countedScore != null
          ? Math.round((countedScore / attempt.totalQuestions) * 100)
          : null;

      return {
        attemptId: attempt.id,
        studentId: student.id,
        admissionNumber: student.admissionNumber,
        studentName: student.name,
        collegeEmail: student.collegeEmail,
        subGroup: student.subGroup as any,
        status: attempt.status as any,
        score: attempt.score,
        rawScore: attempt.score,
        countedScore,
        voidReason: attempt.voidReason ?? null,
        attendanceStatus: null,
        totalQuestions: attempt.totalQuestions ?? quiz.questions.length,
        percentage,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() || null,
        responses: attempt.responses?.map((r) => ({
          questionId: r.questionId,
          selectedOptionId: r.selectedOptionId,
          isCorrect: r.isCorrect,
        })),
      };
    });

    const questionAnalysis: TeacherQuestionAnalysis[] = quiz.questions.map(
      (q) => {
        const correctOpt = q.options.find((o) => o.isCorrect);
        const responsesForQ = quiz.attempts.flatMap((a) =>
          a.responses.filter((r) => r.questionId === q.id && r.selectedOptionId),
        );

        const optionsStats = q.options.map((opt) => {
          const selectionCount = responsesForQ.filter(
            (r) => r.selectedOptionId === opt.id,
          ).length;
          return {
            id: opt.id,
            position: opt.position,
            text: opt.text,
            isCorrect: opt.isCorrect,
            selectionCount,
          };
        });

        const totalAnswered = responsesForQ.length;
        const correctCount = responsesForQ.filter(
          (r) => r.selectedOptionId === correctOpt?.id,
        ).length;
        const accuracyPercentage =
          totalAnswered > 0
            ? Math.round((correctCount / totalAnswered) * 100)
            : 0;

        return {
          questionId: q.id,
          position: q.position,
          text: q.text,
          correctOptionId: correctOpt?.id || '',
          options: optionsStats,
          totalAnswered,
          correctCount,
          accuracyPercentage,
        };
      },
    );

    const submittedAttempts = quiz.attempts.filter(
      (a) => a.status === AttemptStatus.SUBMITTED || a.status === AttemptStatus.TIMED_OUT,
    );
    const scores = submittedAttempts
      .map((a) => a.score)
      .filter((s): s is number => s != null);

    const averageScore =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : 0;
    const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
    const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;

    const isProvisional =
      quiz.attendanceRule === AttendanceRule.ENFORCED &&
      currentAttendanceState !== QuizAttendanceState.FINAL;

    return {
      quiz: this.mapSummary({
        ...quiz,
        attendanceState: currentAttendanceState,
        _count: { questions: quiz.questions.length },
      }),
      attendanceState: currentAttendanceState,
      isProvisional,
      summary: {
        totalEnrolled: eligibleStudents.length,
        totalAttempts: currentAttempts.length,
        totalSubmitted: submittedAttempts.length,
        averageScore,
        highestScore,
        lowestScore,
      },
      questions: questionAnalysis,
      attempts: attemptDetails,
    };
  }

  async updateQuizNormalization(
    input: UpdateQuizNormalizationInput,
  ): Promise<QuizSummary> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: { _count: { select: { questions: true } } },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to update normalization for this quiz',
      });
    }

    if (this.computeDerivedState(quiz) !== 'CLOSED') {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Marks normalization can only be updated after a quiz has ended',
      });
    }

    const updated = await this.prisma.quiz.update({
      where: { id: quiz.id },
      data: {
        normalizedMaxMarks: input.normalizedMaxMarks ?? null,
      },
      include: { _count: { select: { questions: true } } },
    });

    return this.mapSummary(updated);
  }

  async getStudentQuizResult(
    input: GetStudentQuizResultQuery,
  ): Promise<StudentQuizScoreCard> {
    const studentId = input.actor.userId;
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    const attempt = await this.prisma.attempt.findUnique({
      where: {
        quizId_studentId: {
          quizId: input.quizId,
          studentId,
        },
      },
    });

    if (!attempt) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ATTEMPT_NOT_FOUND,
        message: 'No attempt record found for this quiz',
      });
    }

    const totalQuestions = attempt.totalQuestions ?? 0;
    const rawScore = attempt.score ?? 0;
    const countedScore =
      attempt.countedScore ?? (attempt.voidReason ? 0 : rawScore);
    const score = countedScore;
    const percentage =
      totalQuestions > 0 ? Math.round((countedScore / totalQuestions) * 100) : 0;

    const higherScoreCount = await this.prisma.attempt.count({
      where: {
        quizId: input.quizId,
        countedScore: { gt: countedScore },
      },
    });

    const totalParticipants = await this.prisma.attempt.count({
      where: {
        quizId: input.quizId,
        status: { in: [AttemptStatus.SUBMITTED, AttemptStatus.TIMED_OUT] },
      },
    });

    const isProvisional =
      quiz.attendanceRule === AttendanceRule.ENFORCED &&
      quiz.attendanceState !== QuizAttendanceState.FINAL;

    const voidMessage =
      attempt.voidReason === VoidReason.ATTENDANCE
        ? 'Not counted: marked absent for this lecture'
        : null;

    const provisionalNote = isProvisional
      ? 'Results are provisional until attendance is finalised'
      : null;

    return {
      quizId: quiz.id,
      title: quiz.title,
      startsAt: quiz.startsAt!.toISOString(),
      durationMinutes: quiz.durationMinutes!,
      attemptStatus: attempt.status as any,
      score,
      rawScore,
      countedScore,
      voidReason: attempt.voidReason ?? null,
      voidMessage,
      isProvisional,
      provisionalNote,
      attendanceState: quiz.attendanceState as QuizAttendanceState,
      totalQuestions,
      percentage,
      rank: higherScoreCount + 1,
      totalParticipants: Math.max(1, totalParticipants),
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() || null,
    };
  }

  async getTeacherStudentAttemptView(
    input: GetTeacherStudentAttemptViewQuery,
  ): Promise<TeacherStudentAttemptView> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: input.quizId },
      include: {
        questions: {
          orderBy: { position: 'asc' },
          include: {
            options: {
              orderBy: { position: 'asc' },
            },
          },
        },
        attempts: {
          where: { studentId: input.studentId },
          include: {
            responses: true,
          },
        },
      },
    });

    if (!quiz) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Quiz with ID '${input.quizId}' not found`,
      });
    }

    if (
      quiz.ownerTeacherId !== input.actor.userId &&
      input.actor.role !== Role.SUPER_ADMIN
    ) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to view attempts for this quiz',
      });
    }

    const attempt = quiz.attempts[0];
    if (!attempt) {
      throw new RpcException({
        code: ErrorCode.QUIZ_ATTEMPT_NOT_FOUND,
        message: 'No attempt found for this student',
      });
    }

    const questions = applyAttemptOrderForTeacherInspection(
      quiz.questions,
      attempt.questionOrder as string[] | null,
      attempt.optionOrder as Record<string, string[]> | null,
      attempt.responses,
    );

    return {
      quizId: quiz.id,
      quizTitle: quiz.title,
      studentId: input.studentId,
      attemptId: attempt.id,
      status: attempt.status as AttemptStatus,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
      score: attempt.score,
      totalQuestions: attempt.totalQuestions ?? quiz.questions.length,
      questions,
    };
  }
}

