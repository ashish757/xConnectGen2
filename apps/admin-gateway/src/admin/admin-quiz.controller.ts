import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ActorContext,
  PaginatedQuizzesResponse,
  QuizDetailResponse,
  QUIZ_PATTERNS,
  SERVICES,
  TeacherQuizResults,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';

@Controller('admin/quizzes')
export class AdminQuizController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.QUIZ) private readonly quizClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
  ): Promise<PaginatedQuizzesResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.quizClient
        .send<PaginatedQuizzesResponse>(QUIZ_PATTERNS.LIST, {
          actor,
          page: page ? parseInt(page, 10) : 1,
          pageSize: pageSize ? parseInt(pageSize, 10) : 20,
          status,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<QuizDetailResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.quizClient
        .send<QuizDetailResponse>(QUIZ_PATTERNS.GET, {
          actor,
          id,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id/results')
  async getResults(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeacherQuizResults> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.quizClient
        .send<TeacherQuizResults>(QUIZ_PATTERNS.TEACHER.GET_RESULTS, {
          actor,
          quizId: id,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
