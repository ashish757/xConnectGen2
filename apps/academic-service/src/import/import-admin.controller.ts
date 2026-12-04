import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ImportJobResponse,
  ImportJobSummary,
  ImportJobType,
  ImportPreviewResponse,
  ImportRowResponse,
  PaginatedResult,
} from '@xconnect/contracts';
import { ImportService } from './import.service';
import { StageImportDto } from './dto/stage-import.dto';
import { PreviewImportDto } from './dto/preview-import.dto';
import { GetImportSummaryDto } from './dto/get-import-summary.dto';
import { RemoveErrorRowsDto } from './dto/remove-error-rows.dto';
import { ListImportJobsDto } from './dto/list-import-jobs.dto';
import { GetImportJobDto } from './dto/get-import-job.dto';
import { ListImportRowsDto } from './dto/list-import-rows.dto';
import { UpdateImportRowDto } from './dto/update-import-row.dto';
import { RemoveImportRowDto } from './dto/remove-import-row.dto';
import { CommitImportDto } from './dto/commit-import.dto';
import { CancelImportDto } from './dto/cancel-import.dto';
import { RevalidateImportDto } from './dto/revalidate-import.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class ImportAdminController {
  constructor(private readonly importService: ImportService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.PREVIEW)
  async preview(
    @Payload() dto: PreviewImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportPreviewResponse> {
    return this.importService.preview({
      ...dto,
      type: dto.type || ImportJobType.TIMETABLES,
      actor,
    });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.STAGE)
  async stage(
    @Payload() dto: StageImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.stage({
      ...dto,
      type: dto.type || ImportJobType.TIMETABLES,
      actor,
    });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_JOBS)
  async listJobs(
    @Payload() dto: ListImportJobsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<ImportJobResponse>> {
    return this.importService.listJobs({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.GET_JOB)
  async getJob(
    @Payload() dto: GetImportJobDto,
  ): Promise<ImportJobResponse> {
    return this.importService.getJob(dto.id);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.SUMMARY)
  async getSummary(
    @Payload() dto: GetImportSummaryDto,
  ): Promise<ImportJobSummary> {
    return this.importService.getSummary(dto.jobId);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_ROWS)
  async listRows(
    @Payload() dto: ListImportRowsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<ImportRowResponse>> {
    return this.importService.listRows({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.UPDATE_ROW)
  async updateRow(
    @Payload() dto: UpdateImportRowDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportRowResponse> {
    return this.importService.updateRow(actor, { ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.REMOVE_ROW)
  async removeRow(
    @Payload() dto: RemoveImportRowDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportRowResponse> {
    return this.importService.removeRow(actor, dto.jobId, dto.rowId);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.REMOVE_ERROR_ROWS)
  async removeErrorRows(
    @Payload() dto: RemoveErrorRowsDto,
    @Actor() actor: ActorContext,
  ): Promise<{ removedCount: number; job: ImportJobResponse }> {
    return this.importService.removeErrorRows({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.COMMIT)
  async commit(
    @Payload() dto: CommitImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.commit(actor, dto.id);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.CANCEL)
  async cancel(
    @Payload() dto: CancelImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.cancel(actor, dto.id);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.IMPORT.REVALIDATE)
  async revalidate(
    @Payload() dto: RevalidateImportDto,
    @Actor() actor: ActorContext,
  ): Promise<ImportJobResponse> {
    return this.importService.revalidate(actor, dto.id);
  }
}
