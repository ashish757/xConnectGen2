import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  ImportJobResponse,
  ImportJobSummary,
  ImportPreviewResponse,
  ImportRowResponse,
  PaginatedResult,
  RetrieveImportCredentialsResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { Actor, AdminOnly } from '../common/decorators';
import { CancelImportDto } from './dto/cancel-import.dto';
import { CommitImportDto } from './dto/commit-import.dto';
import { GetImportJobDto } from './dto/get-import-job.dto';
import { GetImportSummaryDto } from './dto/get-import-summary.dto';
import { ListImportJobsDto } from './dto/list-import-jobs.dto';
import { ListImportRowsDto } from './dto/list-import-rows.dto';
import { PreviewImportDto } from './dto/preview-import.dto';
import { RemoveErrorRowsDto } from './dto/remove-error-rows.dto';
import { RemoveImportRowDto } from './dto/remove-import-row.dto';
import { RetrieveImportCredentialsDto } from './dto/retrieve-import-credentials.dto';
import { StageImportDto } from './dto/stage-import.dto';
import { UpdateImportRowDto } from './dto/update-import-row.dto';
import { ImportService } from './import.service';

@AdminOnly()
@Controller()
export class ImportController {
  constructor(private readonly importService: ImportService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.PREVIEW)
  async preview(
    @Payload() dto: PreviewImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportPreviewResponse> {
    return this.importService.preview({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.STAGE)
  async stage(
    @Payload() dto: StageImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.stage({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.LIST_JOBS)
  async listJobs(
    @Payload() dto: ListImportJobsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<ImportJobResponse>> {
    return this.importService.listJobs({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.GET_JOB)
  async getJob(
    @Payload() dto: GetImportJobDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.getJob(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.SUMMARY)
  async getSummary(
    @Payload() dto: GetImportSummaryDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobSummary> {
    return this.importService.getSummary(dto.jobId);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.LIST_ROWS)
  async listRows(
    @Payload() dto: ListImportRowsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<ImportRowResponse>> {
    return this.importService.listRows({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.UPDATE_ROW)
  async updateRow(
    @Payload() dto: UpdateImportRowDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportRowResponse> {
    return this.importService.updateRow({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.REMOVE_ROW)
  async removeRow(
    @Payload() dto: RemoveImportRowDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportRowResponse> {
    return this.importService.removeRow({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.REMOVE_ERROR_ROWS)
  async removeErrorRows(
    @Payload() dto: RemoveErrorRowsDto,
    @Actor() actor: ActorContext,
  ): Promise<{ removedCount: number; job: ImportJobResponse }> {
    return this.importService.removeErrorRows({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.COMMIT)
  async commit(
    @Payload() dto: CommitImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.commit({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.CANCEL)
  async cancel(
    @Payload() dto: CancelImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.cancel({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.IMPORT.RETRIEVE_CREDENTIALS)
  async retrieveCredentials(
    @Payload() dto: RetrieveImportCredentialsDto,
    @Actor() actor: ActorContext,
  ): Promise<RetrieveImportCredentialsResponse> {
    return this.importService.retrieveCredentials({ ...dto, actor });
  }
}
