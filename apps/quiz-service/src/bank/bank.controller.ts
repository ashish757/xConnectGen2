import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  BANK_PATTERNS,
  BankDifficultyCounts,
  BankQuestionDetail,
  PaginatedBankQuestionsResponse,
  Role,
} from '@xconnect/contracts';
import { BankService } from './bank.service';
import { CreateBankQuestionDto } from './dto/create-bank-question.dto';
import { UpdateBankQuestionDto } from './dto/update-bank-question.dto';
import { GetBankQuestionDto } from './dto/get-bank-question.dto';
import { ListBankQuestionsDto } from './dto/list-bank-questions.dto';
import { DeleteBankQuestionDto } from './dto/delete-bank-question.dto';
import { SampleBankQuestionsDto } from './dto/sample-bank-questions.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
@Controller()
export class BankController {
  constructor(private readonly bankService: BankService) {}

  @MessagePattern(BANK_PATTERNS.CREATE)
  async create(
    @Payload() dto: CreateBankQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<BankQuestionDetail> {
    return this.bankService.create({ ...dto, actor });
  }

  @MessagePattern(BANK_PATTERNS.UPDATE)
  async update(
    @Payload() dto: UpdateBankQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<BankQuestionDetail> {
    return this.bankService.update({ ...dto, actor });
  }

  @MessagePattern(BANK_PATTERNS.GET)
  async get(
    @Payload() dto: GetBankQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<BankQuestionDetail> {
    return this.bankService.get({ id: dto.id, actor });
  }

  @MessagePattern(BANK_PATTERNS.LIST)
  async list(
    @Payload() dto: ListBankQuestionsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedBankQuestionsResponse> {
    return this.bankService.list({ ...dto, actor });
  }

  @MessagePattern(BANK_PATTERNS.DELETE)
  async delete(
    @Payload() dto: DeleteBankQuestionDto,
    @Actor() actor: ActorContext,
  ): Promise<{ success: boolean; id: string }> {
    return this.bankService.delete({ id: dto.id, actor });
  }

  @MessagePattern(BANK_PATTERNS.COUNTS_BY_SUBJECT)
  async countsBySubject(
    @Payload() payload: { subjectCode: string },
    @Actor() actor: ActorContext,
  ): Promise<BankDifficultyCounts> {
    return this.bankService.getCountsBySubject(payload.subjectCode, actor);
  }

  @MessagePattern(BANK_PATTERNS.SAMPLE)
  async sample(
    @Payload() dto: SampleBankQuestionsDto,
    @Actor() actor: ActorContext,
  ): Promise<BankQuestionDetail[]> {
    return this.bankService.sampleQuestions({ ...dto, actor });
  }
}
