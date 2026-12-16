import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  KeyCorrectionResult,
  PaginatedQuizzesResponse,
  QuizDetailResponse,
  QuizSummary,
  Role,
  TeacherQuizResults,
  TeacherStudentAttemptView,
} from '@xconnect/contracts';
import { QuizService } from './quiz.service';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import { ListQuizzesQueryDto } from './dto/list-quizzes-query.dto';
import { ReplaceQuestionsDto } from './dto/replace-questions.dto';
import { CancelQuizDto } from './dto/cancel-quiz.dto';
import { CorrectKeyDto } from './dto/correct-key.dto';
import { ScheduleQuizDto } from './dto/schedule-quiz.dto';
import { AddQuestionsFromBankDto } from './dto/add-questions-from-bank.dto';
import { ReorderQuizQuestionsDto } from './dto/reorder-quiz-questions.dto';
import { AddDirectQuestionDto } from './dto/add-direct-question.dto';
import { UpdateDirectQuestionDto } from './dto/update-direct-question.dto';
import { UpdateQuizNormalizationDto } from './dto/update-normalization.dto';
import { ReschedulePastQuizDto } from './dto/reschedule-past-quiz.dto';

@Roles(Role.TEACHER)
@Controller('quizzes')
export class QuizController {
  constructor(private readonly quizService: QuizService) {}

  @Post()
  async createDraft(
    @Body() dto: CreateQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.createDraft(dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get()
  async list(
    @Query() query: ListQuizzesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedQuizzesResponse> {
    return this.quizService.list(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.get(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Patch(':id')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.update(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Delete(':id')
  async delete(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ success: boolean; id: string }> {
    return this.quizService.delete(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Put(':id/questions')
  async replaceQuestions(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReplaceQuestionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.replaceQuestions(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/questions')
  async addDirectQuestion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddDirectQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.addDirectQuestion(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Patch(':id/questions/:questionId')
  async updateDirectQuestion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('questionId', new ParseUUIDPipe()) questionId: string,
    @Body() dto: UpdateDirectQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.updateDirectQuestion(id, questionId, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/questions/from-bank')
  async addQuestionsFromBank(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddQuestionsFromBankDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.addQuestionsFromBank(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Delete(':id/questions/:questionId')
  async removeQuestion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('questionId', new ParseUUIDPipe()) questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.removeQuestion(id, questionId, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/questions/reorder')
  async reorderQuestions(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReorderQuizQuestionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizDetailResponse> {
    return this.quizService.reorderQuestions(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/publish')
  async publish(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.publish(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/schedule')
  async schedule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ScheduleQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.schedule(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/unschedule')
  async unschedule(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.unschedule(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.cancel(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/questions/:questionId/key')
  async correctKey(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('questionId', new ParseUUIDPipe()) questionId: string,
    @Body() dto: CorrectKeyDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<KeyCorrectionResult> {
    return this.quizService.correctKey(id, questionId, dto.newOptionId, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':id/results')
  async getResults(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherQuizResults> {
    return this.quizService.getTeacherResults(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Patch(':id/normalization')
  async updateNormalization(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateQuizNormalizationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.updateNormalization(
      id,
      dto.normalizedMaxMarks ?? null,
      {
        userId: user.userId,
        role: user.role,
      },
    );
  }

  @Post(':id/reschedule')
  async reschedulePast(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReschedulePastQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QuizSummary> {
    return this.quizService.reschedulePast(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':id/students/:studentId/attempt-view')
  async getStudentAttemptView(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('studentId', new ParseUUIDPipe()) studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherStudentAttemptView> {
    return this.quizService.getTeacherStudentAttemptView(id, studentId, {
      userId: user.userId,
      role: user.role,
    });
  }
}
