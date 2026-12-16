import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ActorContext,
  KeyCorrectionResult,
  PaginatedQuizzesResponse,
  QUIZ_PATTERNS,
  QuizDetailResponse,
  QuizSummary,
  SERVICES,
  StudentQuizDetail,
  StudentQuizResult,
  StudentQuizScoreCard,
  StudentQuizSummary,
  TeacherQuizResults,
  TeacherStudentAttemptView,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import { ListQuizzesQueryDto } from './dto/list-quizzes-query.dto';
import { ReplaceQuestionsDto } from './dto/replace-questions.dto';
import { CancelQuizDto } from './dto/cancel-quiz.dto';
import { ScheduleQuizDto } from './dto/schedule-quiz.dto';
import { AddQuestionsFromBankDto } from './dto/add-questions-from-bank.dto';
import { ReorderQuizQuestionsDto } from './dto/reorder-quiz-questions.dto';
import { AddDirectQuestionDto } from './dto/add-direct-question.dto';
import { UpdateDirectQuestionDto } from './dto/update-direct-question.dto';

@Injectable()
export class QuizService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.QUIZ) private readonly quizClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async createDraft(
    dto: CreateQuizDto,
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.CREATE_DRAFT, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async update(
    id: string,
    dto: UpdateQuizDto,
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.UPDATE, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async get(id: string, actor: ActorContext): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async list(
    query: ListQuizzesQueryDto,
    actor: ActorContext,
  ): Promise<PaginatedQuizzesResponse> {
    return firstValueFrom(
      this.quizClient
        .send<PaginatedQuizzesResponse>(QUIZ_PATTERNS.LIST, {
          ...query,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async delete(
    id: string,
    actor: ActorContext,
  ): Promise<{ success: boolean; id: string }> {
    return firstValueFrom(
      this.quizClient
        .send<{ success: boolean; id: string }>(QUIZ_PATTERNS.DELETE, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async replaceQuestions(
    quizId: string,
    dto: ReplaceQuestionsDto,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.REPLACE, {
          quizId,
          questions: dto.questions,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async addDirectQuestion(
    quizId: string,
    dto: AddDirectQuestionDto,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.ADD_DIRECT, {
          quizId,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async updateDirectQuestion(
    quizId: string,
    questionId: string,
    dto: UpdateDirectQuestionDto,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.UPDATE_DIRECT, {
          quizId,
          questionId,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async addQuestionsFromBank(
    quizId: string,
    dto: AddQuestionsFromBankDto,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.ADD_FROM_BANK, {
          quizId,
          bankQuestionIds: dto.bankQuestionIds,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async removeQuestion(
    quizId: string,
    questionId: string,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.REMOVE, {
          quizId,
          questionId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async reorderQuestions(
    quizId: string,
    dto: ReorderQuizQuestionsDto,
    actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.QUESTIONS.REORDER, {
          quizId,
          questionIds: dto.questionIds,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async publish(id: string, actor: ActorContext): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.PUBLISH, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async schedule(
    id: string,
    dto: ScheduleQuizDto,
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.SCHEDULE, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async unschedule(id: string, actor: ActorContext): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.UNSCHEDULE, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async cancel(
    id: string,
    dto: CancelQuizDto,
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.CANCEL, {
          id,
          reason: dto.reason,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async updateNormalization(
    quizId: string,
    normalizedMaxMarks: number | null,
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.TEACHER.UPDATE_NORMALIZATION, {
          quizId,
          normalizedMaxMarks,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async reschedulePast(
    sourceQuizId: string,
    dto: {
      title?: string;
      startsAt: string;
      durationMinutes: number;
      lectureId?: string | null;
      eligibleStudentIds: string[];
    },
    actor: ActorContext,
  ): Promise<QuizSummary> {
    return firstValueFrom(
      this.quizClient
        .send<QuizSummary>(QUIZ_PATTERNS.RESCHEDULE_PAST, {
          sourceQuizId,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  // ---------------- Student Methods ----------------

  async listStudentQuizzes(actor: ActorContext): Promise<StudentQuizSummary[]> {
    return firstValueFrom(
      this.quizClient
        .send<StudentQuizSummary[]>(QUIZ_PATTERNS.STUDENT.LIST, {
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getStudentQuiz(
    quizId: string,
    actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    return firstValueFrom(
      this.quizClient
        .send<StudentQuizDetail>(QUIZ_PATTERNS.STUDENT.GET, {
          quizId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async startStudentQuiz(
    quizId: string,
    actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    return firstValueFrom(
      this.quizClient
        .send<StudentQuizDetail>(QUIZ_PATTERNS.STUDENT.START, {
          quizId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async submitStudentQuiz(
    quizId: string,
    answers: Array<{ questionId: string; selectedOptionId: string }>,
    actor: ActorContext,
  ): Promise<StudentQuizResult> {
    return firstValueFrom(
      this.quizClient
        .send<StudentQuizResult>(QUIZ_PATTERNS.STUDENT.SUBMIT, {
          quizId,
          answers,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async correctKey(
    quizId: string,
    questionId: string,
    newOptionId: string,
    actor: ActorContext,
  ): Promise<KeyCorrectionResult> {
    return firstValueFrom(
      this.quizClient
        .send<KeyCorrectionResult>(QUIZ_PATTERNS.TEACHER.CORRECT_KEY, {
          quizId,
          questionId,
          newOptionId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getTeacherResults(
    quizId: string,
    actor: ActorContext,
  ): Promise<TeacherQuizResults> {
    return firstValueFrom(
      this.quizClient
        .send<TeacherQuizResults>(QUIZ_PATTERNS.TEACHER.GET_RESULTS, {
          quizId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getTeacherStudentAttemptView(
    quizId: string,
    studentId: string,
    actor: ActorContext,
  ): Promise<TeacherStudentAttemptView> {
    return firstValueFrom(
      this.quizClient
        .send<TeacherStudentAttemptView>(
          QUIZ_PATTERNS.TEACHER.GET_STUDENT_ATTEMPT_VIEW,
          {
            quizId,
            studentId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async saveStudentAnswer(
    quizId: string,
    questionId: string,
    selectedOptionId: string,
    actor: ActorContext,
  ): Promise<{ success: boolean; savedAt: string }> {
    return firstValueFrom(
      this.quizClient
        .send<{ success: boolean; savedAt: string }>(
          QUIZ_PATTERNS.STUDENT.SAVE_ANSWER,
          {
            quizId,
            questionId,
            selectedOptionId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getStudentQuizResult(
    quizId: string,
    actor: ActorContext,
  ): Promise<StudentQuizScoreCard> {
    return firstValueFrom(
      this.quizClient
        .send<StudentQuizScoreCard>(QUIZ_PATTERNS.STUDENT.GET_RESULT, {
          quizId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
