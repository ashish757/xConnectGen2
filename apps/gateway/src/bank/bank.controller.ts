import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  BankDifficultyCounts,
  BankQuestionDetail,
  CatalogListSubjectsResponse,
  PaginatedBankQuestionsResponse,
  Role,
} from '@xconnect/contracts';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import { BankGatewayService } from './bank.service';
import { CreateBankQuestionDto } from './dto/create-bank-question.dto';
import { UpdateBankQuestionDto } from './dto/update-bank-question.dto';
import { ListBankQuestionsQueryDto } from './dto/list-bank-questions-query.dto';
import { SampleBankQuestionsDto } from './dto/sample-bank-questions.dto';

@Roles(Role.TEACHER, Role.SUPER_ADMIN)
@Controller('question-bank')
export class BankGatewayController {
  constructor(private readonly bankService: BankGatewayService) {}

  @Get('subjects')
  async listSubjects(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CatalogListSubjectsResponse> {
    return this.bankService.listSubjects({
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('counts')
  async getCounts(
    @Query('subjectCode') subjectCode: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BankDifficultyCounts> {
    return this.bankService.getCountsBySubject(subjectCode, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post('sample')
  async sample(
    @Body() dto: SampleBankQuestionsDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BankQuestionDetail[]> {
    return this.bankService.sample(dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Post()
  async create(
    @Body() dto: CreateBankQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BankQuestionDetail> {
    return this.bankService.create(dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get()
  async list(
    @Query() dto: ListBankQuestionsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedBankQuestionsResponse> {
    return this.bankService.list(dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get(':id')
  async get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BankQuestionDetail> {
    return this.bankService.get(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Patch(':id')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBankQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BankQuestionDetail> {
    return this.bankService.update(id, dto, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Delete(':id')
  async delete(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ success: boolean; id: string }> {
    return this.bankService.delete(id, {
      userId: user.userId,
      role: user.role,
    });
  }
}
