import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  Role,
  StudentQuizDetail,
  StudentQuizResult,
  StudentQuizScoreCard,
  StudentQuizSummary,
} from '@xconnect/contracts';
import { QuizService } from './quiz.service';
import { StudentSubmitQuizDto } from './dto/student-submit-quiz.dto';
import { SaveStudentAnswerDto } from './dto/save-student-answer.dto';

@Roles(Role.STUDENT)
@Controller('student/quizzes')
export class StudentQuizController {
  constructor(private readonly quizService: QuizService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentQuizSummary[]> {
    return this.quizService.listStudentQuizzes({
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentQuizDetail> {
    return this.quizService.getStudentQuiz(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/start')
  async start(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentQuizDetail> {
    return this.quizService.startStudentQuiz(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/submit')
  async submit(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: StudentSubmitQuizDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentQuizResult> {
    return this.quizService.submitStudentQuiz(id, dto.answers, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post(':id/answers')
  async saveAnswer(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveStudentAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ success: boolean; savedAt: string }> {
    return this.quizService.saveStudentAnswer(
      id,
      dto.questionId,
      dto.selectedOptionId,
      {
        userId: user.userId,
        role: user.role,
      },
    );
  }

  @Get(':id/result')
  async getResult(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentQuizScoreCard> {
    return this.quizService.getStudentQuizResult(id, {
      userId: user.userId,
      role: user.role,
    });
  }
}
