import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  KeyCorrectionResult,
  PaginatedQuizzesResponse,
  QUIZ_PATTERNS,
  QuizDetailResponse,
  QuizSummary,
  Role,
  StudentQuizDetail,
  StudentQuizResult,
  StudentQuizScoreCard,
  StudentQuizSummary,
  TeacherQuizResults,
  TeacherStudentAttemptView,
} from '@xconnect/contracts';
import { QuizService } from './quiz.service';
import { CreateQuizDraftDto } from './dto/create-quiz-draft.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import { GetQuizDto } from './dto/get-quiz.dto';
import { ListQuizzesDto } from './dto/list-quizzes.dto';
import { DeleteQuizDto } from './dto/delete-quiz.dto';
import { ReplaceQuizQuestionsDto } from './dto/replace-quiz-questions.dto';
import { AddDirectQuestionDto } from './dto/add-direct-question.dto';
import { UpdateDirectQuestionDto } from './dto/update-direct-question.dto';
import { AddQuestionsFromBankDto } from './dto/add-questions-from-bank.dto';
import { RemoveQuizQuestionDto } from './dto/remove-quiz-question.dto';
import { ReorderQuizQuestionsDto } from './dto/reorder-quiz-questions.dto';
import { PublishQuizDto } from './dto/publish-quiz.dto';
import { ScheduleQuizDto } from './dto/schedule-quiz.dto';
import { UnscheduleQuizDto } from './dto/unschedule-quiz.dto';
import { CancelQuizDto } from './dto/cancel-quiz.dto';
import { StudentGetQuizDto } from './dto/student-get-quiz.dto';
import { StudentStartQuizDto } from './dto/student-start-quiz.dto';
import { StudentSubmitQuizDto } from './dto/student-submit-quiz.dto';
import { SaveAnswerDto } from './dto/save-answer.dto';
import { CorrectKeyDto } from './dto/correct-key.dto';
import { GetQuizResultsDto } from './dto/get-results.dto';
import { GetTeacherStudentAttemptViewDto } from './dto/get-student-attempt-view.dto';
import { GetStudentResultDto } from './dto/get-student-result.dto';
import { UpdateQuizNormalizationDto } from './dto/update-normalization.dto';
import { ReschedulePastQuizDto } from './dto/reschedule-past-quiz.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
@Controller()
export class QuizController {
  constructor(private readonly quizService: QuizService) {}

  // ---------------- Teacher Routes ----------------

  @MessagePattern(QUIZ_PATTERNS.CREATE_DRAFT)
  async createDraft(
    @Payload() dto: CreateQuizDraftDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.createDraft({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.UPDATE)
  async update(
    @Payload() dto: UpdateQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.update({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.GET)
  async get(
    @Payload() dto: GetQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.get({ id: dto.id, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.LIST)
  async list(
    @Payload() dto: ListQuizzesDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedQuizzesResponse> {
    return this.quizService.list({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.DELETE)
  async delete(
    @Payload() dto: DeleteQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<{ success: boolean; id: string }> {
    return this.quizService.delete({ id: dto.id, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.REPLACE)
  async replaceQuestions(
    @Payload() dto: ReplaceQuizQuestionsDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.replaceQuestions({
      quizId: dto.quizId,
      questions: dto.questions,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.ADD_DIRECT)
  async addDirectQuestion(
    @Payload() dto: AddDirectQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.addDirectQuestion({
      ...dto,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.UPDATE_DIRECT)
  async updateDirectQuestion(
    @Payload() dto: UpdateDirectQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.updateDirectQuestion({
      ...dto,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.ADD_FROM_BANK)
  async addQuestionsFromBank(
    @Payload() dto: AddQuestionsFromBankDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.addQuestionsFromBank({
      quizId: dto.quizId,
      bankQuestionIds: dto.bankQuestionIds,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.REMOVE)
  async removeQuestion(
    @Payload() dto: RemoveQuizQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.removeQuestion({
      quizId: dto.quizId,
      questionId: dto.questionId,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.QUESTIONS.REORDER)
  async reorderQuestions(
    @Payload() dto: ReorderQuizQuestionsDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizDetailResponse> {
    return this.quizService.reorderQuestions({
      quizId: dto.quizId,
      questionIds: dto.questionIds,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.PUBLISH)
  async publish(
    @Payload() dto: PublishQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.publish({ id: dto.id, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.SCHEDULE)
  async schedule(
    @Payload() dto: ScheduleQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.schedule({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.UNSCHEDULE)
  async unschedule(
    @Payload() dto: UnscheduleQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.unschedule({ id: dto.id, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.RESCHEDULE_PAST)
  async reschedulePast(
    @Payload() dto: ReschedulePastQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.reschedulePastQuiz({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.CANCEL)
  async cancel(
    @Payload() dto: CancelQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.cancel({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.TEACHER.CORRECT_KEY)
  async correctKey(
    @Payload() dto: CorrectKeyDto,
    @Actor() actor: ActorContext,
  ): Promise<KeyCorrectionResult> {
    return this.quizService.correctKey({ ...dto, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.TEACHER.GET_RESULTS)
  async getTeacherResults(
    @Payload() dto: GetQuizResultsDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherQuizResults> {
    return this.quizService.getTeacherQuizResults({ quizId: dto.quizId, actor });
  }

  @MessagePattern(QUIZ_PATTERNS.TEACHER.UPDATE_NORMALIZATION)
  async updateNormalization(
    @Payload() dto: UpdateQuizNormalizationDto,
    @Actor() actor: ActorContext,
  ): Promise<QuizSummary> {
    return this.quizService.updateQuizNormalization({
      quizId: dto.quizId,
      normalizedMaxMarks: dto.normalizedMaxMarks,
      actor,
    });
  }

  @MessagePattern(QUIZ_PATTERNS.TEACHER.GET_STUDENT_ATTEMPT_VIEW)
  async getTeacherStudentAttemptView(
    @Payload() dto: GetTeacherStudentAttemptViewDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherStudentAttemptView> {
    return this.quizService.getTeacherStudentAttemptView({
      quizId: dto.quizId,
      studentId: dto.studentId,
      actor,
    });
  }

  // ---------------- Student Routes ----------------

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.LIST)
  async listStudentQuizzes(
    @Actor() actor: ActorContext,
  ): Promise<StudentQuizSummary[]> {
    return this.quizService.listStudentQuizzes(actor);
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.GET)
  async getStudentQuiz(
    @Payload() dto: StudentGetQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    return this.quizService.getStudentQuiz(dto.quizId, actor);
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.START)
  async startStudentQuiz(
    @Payload() dto: StudentStartQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentQuizDetail> {
    return this.quizService.startStudentQuiz(dto.quizId, actor);
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.SAVE_ANSWER)
  async saveStudentAnswer(
    @Payload() dto: SaveAnswerDto,
    @Actor() actor: ActorContext,
  ): Promise<{ success: boolean; savedAt: string }> {
    return this.quizService.saveStudentAnswer({ ...dto, actor });
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.SUBMIT)
  async submitStudentQuiz(
    @Payload() dto: StudentSubmitQuizDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentQuizResult> {
    return this.quizService.submitStudentQuiz({
      quizId: dto.quizId,
      answers: dto.answers,
      actor,
    });
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(QUIZ_PATTERNS.STUDENT.GET_RESULT)
  async getStudentQuizResult(
    @Payload() dto: GetStudentResultDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentQuizScoreCard> {
    return this.quizService.getStudentQuizResult({
      quizId: dto.quizId,
      actor,
    });
  }
}
