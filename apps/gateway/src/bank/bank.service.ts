import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ACADEMIC_CATALOG_PATTERNS,
  ActorContext,
  BANK_PATTERNS,
  BankDifficultyCounts,
  BankQuestionDetail,
  CatalogListSubjectsResponse,
  PaginatedBankQuestionsResponse,
  SERVICES,
} from '@xconnect/contracts';
import { CreateBankQuestionDto } from './dto/create-bank-question.dto';
import { UpdateBankQuestionDto } from './dto/update-bank-question.dto';
import { ListBankQuestionsQueryDto } from './dto/list-bank-questions-query.dto';
import { SampleBankQuestionsDto } from './dto/sample-bank-questions.dto';

@Injectable()
export class BankGatewayService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.QUIZ) private readonly quizClient: ClientProxy,
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async create(
    dto: CreateBankQuestionDto,
    actor: ActorContext,
  ): Promise<BankQuestionDetail> {
    return firstValueFrom(
      this.quizClient
        .send<BankQuestionDetail>(BANK_PATTERNS.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async update(
    id: string,
    dto: UpdateBankQuestionDto,
    actor: ActorContext,
  ): Promise<BankQuestionDetail> {
    return firstValueFrom(
      this.quizClient
        .send<BankQuestionDetail>(BANK_PATTERNS.UPDATE, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async get(id: string, actor: ActorContext): Promise<BankQuestionDetail> {
    return firstValueFrom(
      this.quizClient
        .send<BankQuestionDetail>(BANK_PATTERNS.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async list(
    dto: ListBankQuestionsQueryDto,
    actor: ActorContext,
  ): Promise<PaginatedBankQuestionsResponse> {
    return firstValueFrom(
      this.quizClient
        .send<PaginatedBankQuestionsResponse>(BANK_PATTERNS.LIST, {
          ...dto,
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
        .send<{ success: boolean; id: string }>(BANK_PATTERNS.DELETE, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async listSubjects(actor: ActorContext): Promise<CatalogListSubjectsResponse> {
    return firstValueFrom(
      this.academicClient
        .send<CatalogListSubjectsResponse>(
          ACADEMIC_CATALOG_PATTERNS.SUBJECTS.LIST,
          { actor },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getCountsBySubject(
    subjectCode: string,
    actor: ActorContext,
  ): Promise<BankDifficultyCounts> {
    return firstValueFrom(
      this.quizClient
        .send<BankDifficultyCounts>(BANK_PATTERNS.COUNTS_BY_SUBJECT, {
          subjectCode,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async sample(
    dto: SampleBankQuestionsDto,
    actor: ActorContext,
  ): Promise<BankQuestionDetail[]> {
    return firstValueFrom(
      this.quizClient
        .send<BankQuestionDetail[]>(BANK_PATTERNS.SAMPLE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
