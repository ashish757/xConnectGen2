import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AttemptStatus, QuizStatus } from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SweeperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SweeperService.name);
  private timer: NodeJS.Timeout | null = null;
  private isSweeping = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.logger.log('Starting Quiz Background Sweeper...');
    this.timer = setInterval(() => {
      this.sweepExpiredQuizzes().catch((err) => {
        this.logger.error('Error during sweep cycle', err);
      });
    }, 5000);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweepExpiredQuizzes(): Promise<void> {
    if (this.isSweeping) {
      return;
    }
    this.isSweeping = true;

    try {
      const now = Date.now();
      const gracePeriodMs = 2 * 60 * 1000;

      // Find published quizzes
      const quizzes = await this.prisma.quiz.findMany({
        where: {
          status: QuizStatus.PUBLISHED,
        },
        include: {
          questions: {
            include: {
              options: true,
            },
          },
        },
      });

      for (const quiz of quizzes) {
        if (!quiz.startsAt || !quiz.durationMinutes) continue;
        const endTime = quiz.startsAt.getTime() + quiz.durationMinutes * 60 * 1000;
        if (now <= endTime + gracePeriodMs) {
          continue; // Quiz still live or within grace period
        }

        // Find unfinalized attempts
        const expiredAttempts = await this.prisma.attempt.findMany({
          where: {
            quizId: quiz.id,
            status: AttemptStatus.IN_PROGRESS,
          },
          include: {
            responses: true,
          },
        });

        if (expiredAttempts.length === 0) {
          continue;
        }

        const totalQuestions = quiz.questions.length;

        for (const attempt of expiredAttempts) {
          let correctCount = 0;

          await this.prisma.$transaction(async (tx) => {
            for (const q of quiz.questions) {
              const correctOpt = q.options.find((o) => o.isCorrect);
              const resp = attempt.responses.find((r) => r.questionId === q.id);

              if (resp && correctOpt && resp.selectedOptionId === correctOpt.id) {
                correctCount++;
                await tx.response.update({
                  where: { id: resp.id },
                  data: { isCorrect: true },
                });
              } else if (resp) {
                await tx.response.update({
                  where: { id: resp.id },
                  data: { isCorrect: false },
                });
              }
            }

            await tx.attempt.update({
              where: { id: attempt.id },
              data: {
                status: AttemptStatus.TIMED_OUT,
                submittedAt: new Date(endTime),
                score: correctCount,
                countedScore: correctCount,
                totalQuestions,
              },
            });
          });

          this.logger.log(
            `Sweeper finalized timed-out attempt ${attempt.id} for quiz ${quiz.id}: score ${correctCount}/${totalQuestions}`,
          );
        }
      }
    } finally {
      this.isSweeping = false;
    }
  }
}
