import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  BatchGroup,
  ErrorCode,
  ImportJobResponse,
  ImportJobStatus,
  ImportJobSummary,
  ImportJobType,
  ImportPlannedAction,
  ImportPreviewInput,
  ImportPreviewResponse,
  ImportRowOutcome,
  ImportRowResponse,
  ImportRowStatus,
  ImportSummaryIssue,
  ListImportJobsQuery,
  ListImportRowsQuery,
  PaginatedResult,
  RemoveErrorRowsInput,
  StageImportInput,
  TimetableImportRowFields,
  UpdateImportRowInput,
} from '@xconnect/contracts';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../clock/clock.service';
import { LectureGenerationService } from '../lecture/lecture-generation.service';
import { ImportParserService } from './import-parser.service';
import { ImportValidatorService } from './import-validator.service';
import { RawRowData } from './import.types';
import {
  BatchGroup as PrismaBatchGroup,
  LectureSource as PrismaLectureSource,
  SlotKind as PrismaSlotKind,
  SubGroup as PrismaSubGroup,
  TimetableStatus as PrismaTimetableStatus,
} from '../generated/prisma/client';

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly clockService: ClockService,
    private readonly parser: ImportParserService,
    private readonly validator: ImportValidatorService,
    @Inject(forwardRef(() => LectureGenerationService))
    private readonly lectureGenService: LectureGenerationService,
  ) {}

  mapJobResponse(job: any): ImportJobResponse {
    return {
      id: job.id,
      type: job.type as ImportJobType,
      status: job.status as ImportJobStatus,
      fileName: job.fileName,
      uploadedBy: job.uploadedBy,
      totalRows: job.totalRows,
      validRows: job.validRows,
      errorRows: job.errorRows,
      removedRows: job.removedRows,
      insertedRows: job.insertedRows,
      updatedRows: job.updatedRows,
      failedRows: job.failedRows,
      metadata: (job.metadata as any) || undefined,
      lockedAt: job.lockedAt ? job.lockedAt.toISOString() : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
      completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    };
  }

  mapRowResponse(row: any): ImportRowResponse {
    return {
      id: row.id,
      jobId: row.jobId,
      rowNumber: row.rowNumber,
      raw: row.raw as Record<string, unknown> | null,
      normalized: row.normalized as TimetableImportRowFields | null,
      status: row.status as ImportRowStatus,
      plannedAction: row.plannedAction as ImportPlannedAction | null,
      errors: (row.errors as any[]) || [],
      outcome: row.outcome as ImportRowOutcome,
      outcomeMessage: row.outcomeMessage,
    };
  }

  async preview(dto: ImportPreviewInput): Promise<ImportPreviewResponse> {
    let buffer: Buffer;
    try {
      buffer = Buffer.from(dto.fileContentBase64, 'base64');
    } catch {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid base64 encoding of file content',
      });
    }
    return this.parser.previewFile(dto.fileName, buffer, dto.sheetName);
  }

  async stage(dto: StageImportInput): Promise<ImportJobResponse> {
    const { actor, fileName, fileContentBase64 } = dto;

    let buffer: Buffer;
    try {
      buffer = Buffer.from(fileContentBase64, 'base64');
    } catch {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid base64 encoding of file content',
      });
    }

    const sheetName = dto.sheetName || (dto.metadata?.sheetName as string | undefined);
    const columnMapping =
      dto.columnMapping || (dto.metadata?.columnMapping as Record<string, string> | undefined);

    const parsed =
      sheetName || columnMapping
        ? await this.parser.parseFile(fileName, buffer, { sheetName, columnMapping })
        : await this.parser.parseFile(fileName, buffer);
    const validated = await this.validator.validateRows(actor, parsed.rawRows, dto.metadata as any);

    const validRowsCount = validated.filter((r) => r.status === ImportRowStatus.VALID).length;
    const errorRowsCount = validated.filter((r) => r.status === ImportRowStatus.ERROR).length;

    const job = await this.prisma.$transaction(async (tx) => {
      const createdJob = await tx.importJob.create({
        data: {
          type: ImportJobType.TIMETABLES,
          status: ImportJobStatus.STAGED,
          fileName,
          uploadedBy: actor.userId,
          totalRows: validated.length,
          validRows: validRowsCount,
          errorRows: errorRowsCount,
          removedRows: 0,
          metadata: (dto.metadata as unknown as Prisma.InputJsonValue) || Prisma.DbNull,
        },
      });

      // Insert rows in batches of 200
      const batchSize = 200;
      for (let i = 0; i < validated.length; i += batchSize) {
        const chunk = validated.slice(i, i + batchSize);
        await tx.importRow.createMany({
          data: chunk.map((r) => ({
            jobId: createdJob.id,
            rowNumber: r.rowNumber,
            raw: r.raw as Prisma.InputJsonValue,
            normalized: r.normalized ? (r.normalized as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
            status: r.status,
            plannedAction: r.plannedAction,
            errors: r.errors as unknown as Prisma.InputJsonValue,
            outcome: ImportRowOutcome.PENDING,
          })),
        });
      }

      await this.auditService.record(
        {
          actor,
          action: 'TIMETABLE_IMPORT_STAGED',
          entityType: 'ImportJob',
          entityId: createdJob.id,
          summary: `Staged timetable import '${fileName}' with ${validated.length} rows (${validRowsCount} valid, ${errorRowsCount} errors)`,
          changes: [
            { field: 'fileName', to: fileName },
            { field: 'totalRows', to: validated.length },
            { field: 'validRows', to: validRowsCount },
            { field: 'errorRows', to: errorRowsCount },
          ],
        },
        tx,
      );

      return createdJob;
    });

    return this.mapJobResponse(job);
  }

  async listJobs(query: ListImportJobsQuery): Promise<PaginatedResult<ImportJobResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.ImportJobWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }

    const [total, items] = await Promise.all([
      this.prisma.importJob.count({ where }),
      this.prisma.importJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      items: items.map((j) => this.mapJobResponse(j)),
      total,
      page,
      pageSize,
    };
  }

  async getJob(id: string): Promise<ImportJobResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${id}' not found`,
      });
    }

    return this.mapJobResponse(job);
  }

  async getSummary(jobId: string): Promise<ImportJobSummary> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${jobId}' not found`,
      });
    }

    const rows = await this.prisma.importRow.findMany({
      where: { jobId },
      select: {
        status: true,
        plannedAction: true,
        errors: true,
      },
    });

    let insertCount = 0;
    let updateCount = 0;
    const missingFieldCounts: Record<string, number> = {};
    const badFormatCounts: Record<string, number> = {};
    const duplicateCounts: Record<string, number> = {};
    const issueMap = new Map<string, { field: string; code: string; count: number }>();
    const errorCodesSet = new Set<string>();
    const errorFieldsSet = new Set<string>();

    for (const r of rows) {
      if (r.status === ImportRowStatus.VALID) {
        if (r.plannedAction === ImportPlannedAction.INSERT) insertCount++;
        else if (r.plannedAction === ImportPlannedAction.UPDATE) updateCount++;
      }

      if (r.status !== ImportRowStatus.REMOVED && Array.isArray(r.errors)) {
        const seenInRow = new Set<string>();
        for (const err of r.errors as any[]) {
          const field = String(err?.field || 'unknown');
          const code = String(err?.code || 'ERROR');
          errorCodesSet.add(code);
          errorFieldsSet.add(field);

          const key = `${code}::${field}`;
          if (seenInRow.has(key)) continue;
          seenInRow.add(key);

          if (code === 'REQUIRED' || code === 'MISSING_FIELD') {
            missingFieldCounts[field] = (missingFieldCounts[field] || 0) + 1;
          } else if (code.startsWith('INVALID_') || code === 'BAD_FORMAT' || code === 'DATE_ORDER') {
            badFormatCounts[field] = (badFormatCounts[field] || 0) + 1;
          } else if (code.includes('CONFLICT') || code === 'DUPLICATE_SECTION') {
            duplicateCounts[field] = (duplicateCounts[field] || 0) + 1;
          }

          const existing = issueMap.get(key);
          if (existing) existing.count++;
          else issueMap.set(key, { field, code, count: 1 });
        }
      }
    }

    const formatIssueLabel = (field: string, code: string, count: number): string => {
      const noun = count === 1 ? 'row has' : 'rows have';
      switch (code) {
        case 'REQUIRED':
        case 'MISSING_FIELD':
          return `${count} ${noun} no ${field}`;
        case 'SUBJECT_NOT_IN_GROUP':
          return `${count} ${noun} subject not in batch group`;
        case 'TEACHER_CONFLICT':
          return `${count} ${noun} teacher clock-time conflict`;
        case 'BATCH_CONFLICT':
          return `${count} ${noun} intra-batch collision`;
        case 'LUNCH_CONFLICT':
        case 'BREAK_CONFLICT':
          return `${count} ${noun} break-spanning conflict`;
        case 'NOT_FOUND':
          return `${count} ${noun} unknown or inactive ${field}`;
        default:
          return `${count} ${noun} ${code.toLowerCase().replace(/_/g, ' ')} (${field})`;
      }
    };

    const issues: ImportSummaryIssue[] = Array.from(issueMap.values())
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        field: item.field,
        code: item.code,
        count: item.count,
        label: formatIssueLabel(item.field, item.code, item.count),
      }));

    return {
      totalRows: job.totalRows,
      validRows: job.validRows,
      errorRows: job.errorRows,
      removedRows: job.removedRows,
      insertCount,
      updateCount,
      missingFieldCounts,
      badFormatCounts,
      duplicateCounts,
      issues,
      availableErrorCodes: Array.from(errorCodesSet).sort(),
      availableErrorFields: Array.from(errorFieldsSet).sort(),
    };
  }

  async listRows(query: ListImportRowsQuery): Promise<PaginatedResult<ImportRowResponse>> {
    const { jobId, status } = query;
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(200, Math.max(1, query.pageSize || 50));
    const skip = (page - 1) * pageSize;

    const hasAdvancedFilters = Boolean(
      query.plannedAction ||
        query.errorCode ||
        query.errorField ||
        (query.search && query.search.trim() !== '') ||
        (query.sortBy && query.sortBy !== 'rowNumber') ||
        (query.sortOrder && query.sortOrder !== 'asc'),
    );

    if (!hasAdvancedFilters) {
      const where: Prisma.ImportRowWhereInput = { jobId };
      if (status) {
        where.status = status;
      }

      const [total, items] = await Promise.all([
        this.prisma.importRow.count({ where }),
        this.prisma.importRow.findMany({
          where,
          orderBy: { rowNumber: 'asc' },
          skip,
          take: pageSize,
        }),
      ]);

      return {
        items: items.map((r) => this.mapRowResponse(r)),
        total,
        page,
        pageSize,
      };
    }

    const where: Prisma.ImportRowWhereInput = { jobId };
    if (status) where.status = status;
    if (query.plannedAction) where.plannedAction = query.plannedAction;

    const allRows = await this.prisma.importRow.findMany({
      where,
      orderBy: { rowNumber: 'asc' },
    });

    const searchLower = query.search ? query.search.trim().toLowerCase() : '';
    const errCodeFilter = query.errorCode ? query.errorCode.trim().toUpperCase() : '';
    const errFieldFilter = query.errorField ? query.errorField.trim().toLowerCase() : '';

    let filtered = allRows.filter((row) => {
      const errs = Array.isArray(row.errors) ? (row.errors as any[]) : [];

      if (errCodeFilter) {
        const hasCode = errs.some((e) => String(e?.code || '').toUpperCase() === errCodeFilter);
        if (!hasCode) return false;
      }

      if (errFieldFilter) {
        const hasField = errs.some(
          (e) => String(e?.field || '').toLowerCase() === errFieldFilter,
        );
        if (!hasField) return false;
      }

      if (searchLower) {
        const norm = (row.normalized as Record<string, any>) || {};
        const raw = (row.raw as Record<string, any>) || {};
        const inNorm = Object.values(norm).some((v) =>
          String(v ?? '').toLowerCase().includes(searchLower),
        );
        const inRaw = Object.values(raw).some((v) =>
          String(v ?? '').toLowerCase().includes(searchLower),
        );
        const inErrs = errs.some(
          (e) =>
            String(e?.message || '').toLowerCase().includes(searchLower) ||
            String(e?.field || '').toLowerCase().includes(searchLower),
        );
        const inRowNum = String(row.rowNumber).includes(searchLower);
        if (!inNorm && !inRaw && !inErrs && !inRowNum) return false;
      }

      return true;
    });

    const sortBy = query.sortBy || 'rowNumber';
    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    filtered = filtered.sort((a, b) => {
      if (sortBy === 'status') {
        return String(a.status).localeCompare(String(b.status)) * sortDir;
      }
      if (sortBy === 'plannedAction') {
        return String(a.plannedAction || '').localeCompare(String(b.plannedAction || '')) * sortDir;
      }
      return (a.rowNumber - b.rowNumber) * sortDir;
    });

    const total = filtered.length;
    const paged = filtered.slice(skip, skip + pageSize);

    return {
      items: paged.map((r) => this.mapRowResponse(r)),
      total,
      page,
      pageSize,
    };
  }

  async updateRow(
    actor: ActorContext,
    dto: UpdateImportRowInput,
  ): Promise<ImportRowResponse> {
    const { jobId, rowId, fields } = dto;

    const job = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${jobId}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot update rows of an import job with status '${job.status}'`,
      });
    }

    const row = await this.prisma.importRow.findUnique({
      where: { id: rowId },
    });

    if (!row || row.jobId !== jobId) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import row '${rowId}' not found in job '${jobId}'`,
      });
    }

    // Merge updated fields into row.raw
    const mergedRaw: Record<string, string> = {
      ...((row.raw as Record<string, string>) || {}),
    };

    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) {
        mergedRaw[k] = v === null ? '' : String(v).trim();
      }
    }

    // Fetch all other non-removed rows of this job to validate collisions
    const otherRows = await this.prisma.importRow.findMany({
      where: {
        jobId,
        id: { not: rowId },
        status: { not: ImportRowStatus.REMOVED },
      },
      select: {
        rowNumber: true,
        raw: true,
      },
    });

    const allRawRows: RawRowData[] = [
      { rowNumber: row.rowNumber, raw: mergedRaw },
      ...otherRows.map((r) => ({
        rowNumber: r.rowNumber,
        raw: (r.raw as Record<string, string>) || {},
      })),
    ];

    const validatedAll = await this.validator.validateRows(
      actor,
      allRawRows,
      (job.metadata as any) || undefined,
    );
    const targetValidated = validatedAll.find((r) => r.rowNumber === row.rowNumber)!;

    const updatedRow = await this.prisma.$transaction(async (tx) => {
      const ur = await tx.importRow.update({
        where: { id: rowId },
        data: {
          raw: mergedRaw as Prisma.InputJsonValue,
          normalized: targetValidated.normalized
            ? (targetValidated.normalized as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
          status: targetValidated.status,
          plannedAction: targetValidated.plannedAction,
          errors: targetValidated.errors as unknown as Prisma.InputJsonValue,
        },
      });

      // Recalculate job counts
      const [validRows, errorRows, removedRows] = await Promise.all([
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.VALID } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.ERROR } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.REMOVED } }),
      ]);

      await tx.importJob.update({
        where: { id: jobId },
        data: { validRows, errorRows, removedRows },
      });

      return ur;
    });

    return this.mapRowResponse(updatedRow);
  }

  async removeRow(
    actor: ActorContext,
    jobId: string,
    rowId: string,
  ): Promise<ImportRowResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${jobId}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot remove rows of an import job with status '${job.status}'`,
      });
    }

    const row = await this.prisma.importRow.findUnique({
      where: { id: rowId },
    });

    if (!row || row.jobId !== jobId) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import row '${rowId}' not found in job '${jobId}'`,
      });
    }

    const updatedRow = await this.prisma.$transaction(async (tx) => {
      const ur = await tx.importRow.update({
        where: { id: rowId },
        data: {
          status: ImportRowStatus.REMOVED,
          outcome: ImportRowOutcome.SKIPPED,
          outcomeMessage: 'Row removed by administrator',
        },
      });

      const [validRows, errorRows, removedRows] = await Promise.all([
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.VALID } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.ERROR } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.REMOVED } }),
      ]);

      await tx.importJob.update({
        where: { id: jobId },
        data: { validRows, errorRows, removedRows },
      });

      return ur;
    });

    return this.mapRowResponse(updatedRow);
  }

  async removeErrorRows(
    dto: RemoveErrorRowsInput,
  ): Promise<{ removedCount: number; job: ImportJobResponse }> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: dto.jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${dto.jobId}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot remove error rows of an import job with status '${job.status}'`,
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.importRow.updateMany({
        where: {
          jobId: dto.jobId,
          status: ImportRowStatus.ERROR,
        },
        data: {
          status: ImportRowStatus.REMOVED,
          plannedAction: null,
          outcome: ImportRowOutcome.SKIPPED,
          outcomeMessage: 'Bulk removed error row by administrator',
        },
      });

      const [validRows, errorRows, removedRows] = await Promise.all([
        tx.importRow.count({ where: { jobId: dto.jobId, status: ImportRowStatus.VALID } }),
        tx.importRow.count({ where: { jobId: dto.jobId, status: ImportRowStatus.ERROR } }),
        tx.importRow.count({ where: { jobId: dto.jobId, status: ImportRowStatus.REMOVED } }),
      ]);

      const updatedJob = await tx.importJob.update({
        where: { id: dto.jobId },
        data: { validRows, errorRows, removedRows },
      });

      return { removedCount: updated.count, job: updatedJob };
    });

    return {
      removedCount: result.removedCount,
      job: this.mapJobResponse(result.job),
    };
  }

  async commit(actor: ActorContext, id: string): Promise<ImportJobResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${id}' not found`,
      });
    }

    const now = new Date();
    const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);

    if (job.status === ImportJobStatus.COMMITTING) {
      if (job.lockedAt && job.lockedAt > twoMinutesAgo) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: 'Job is currently being committed by another process',
        });
      }
    } else if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot commit import job with status '${job.status}'`,
      });
    }

    // Set job to COMMITTING
    await this.prisma.importJob.update({
      where: { id },
      data: {
        status: ImportJobStatus.COMMITTING,
        lockedAt: new Date(),
      },
    });

    await this.auditService.record({
      actor,
      action: 'TIMETABLE_IMPORT_COMMIT_STARTED',
      entityType: 'ImportJob',
      entityId: job.id,
      summary: `Started commit for timetable import job '${job.id}'`,
      changes: [{ field: 'status', from: job.status, to: ImportJobStatus.COMMITTING }],
    });

    const nonRemovedRows = await this.prisma.importRow.findMany({
      where: {
        jobId: job.id,
        status: { not: ImportRowStatus.REMOVED },
      },
      orderBy: { rowNumber: 'asc' },
    });

    // Group rows by batchCode
    const batchRowsMap = new Map<string, typeof nonRemovedRows>();
    for (const r of nonRemovedRows) {
      const raw = (r.raw as Record<string, string>) || {};
      const norm = r.normalized as unknown as TimetableImportRowFields | null;
      const batchCode = (norm?.batchCode || raw['batch_code'] || '').trim().toLowerCase();
      if (!batchRowsMap.has(batchCode)) {
        batchRowsMap.set(batchCode, []);
      }
      batchRowsMap.get(batchCode)!.push(r);
    }

    let insertedCount = 0;
    let failedCount = 0;

    const jobMetadata = (job.metadata as any) || {};
    const activateOnCommit = jobMetadata.activateOnCommit !== false;

    for (const [batchKey, rows] of batchRowsMap.entries()) {
      const hasError = rows.some((r) => r.status === ImportRowStatus.ERROR);

      if (hasError) {
        // Skip entire batch
        const rowIds = rows.map((r) => r.id);
        await this.prisma.importRow.updateMany({
          where: { id: { in: rowIds } },
          data: {
            outcome: ImportRowOutcome.SKIPPED,
            outcomeMessage: `Batch '${batchKey}' skipped due to validation error in one or more rows`,
          },
        });
        failedCount += rows.length;
        continue;
      }

      // All rows valid for this batch: commit timetable
      const firstRowNorm = rows[0].normalized as unknown as TimetableImportRowFields;
      const { batchId, batchCode, batchGroup } = firstRowNorm;
      const effFromStr =
        firstRowNorm.effectiveFrom ||
        jobMetadata.effectiveFrom ||
        new Date().toISOString().slice(0, 10);
      const effToStr = firstRowNorm.effectiveTo || jobMetadata.effectiveTo || null;

      if (!batchId || !batchCode) {
        continue;
      }

      const effFromDate = new Date(`${effFromStr}T00:00:00.000Z`);
      const effToDate = effToStr ? new Date(`${effToStr}T00:00:00.000Z`) : null;

      const createdTimetable = await this.prisma.$transaction(async (tx) => {
        if (activateOnCommit) {
          // 1. End any existing ACTIVE timetable for this batch
          const existingActive = await tx.timetable.findMany({
            where: {
              batchId,
              status: PrismaTimetableStatus.ACTIVE,
            },
          });

          for (const ex of existingActive) {
            if (ex.effectiveFrom < effFromDate) {
              const dayBefore = new Date(effFromDate.getTime() - 24 * 60 * 60 * 1000);
              await tx.timetable.update({
                where: { id: ex.id },
                data: { effectiveTo: dayBefore },
              });
            } else {
              await tx.timetable.update({
                where: { id: ex.id },
                data: { status: PrismaTimetableStatus.ARCHIVED },
              });
            }
          }

          // Clean up previous template lectures without attendance for this batch in the new effective range
          const lectureDateFilter: any = { gte: effFromDate };
          if (effToDate) {
            lectureDateFilter.lte = effToDate;
          }
          await tx.lecture.deleteMany({
            where: {
              batchId,
              lectureDate: lectureDateFilter,
              source: PrismaLectureSource.TEMPLATE,
              attendanceSession: { is: null },
            },
          });
        }

        // 2. Create new Timetable
        const tt = await tx.timetable.create({
          data: {
            batchId,
            batchCode,
            batchGroup: (batchGroup || BatchGroup.GROUP_1) as BatchGroup,
            batchGroupId: firstRowNorm.batchGroupId || null,
            name: jobMetadata.name || `${batchCode} (Imported ${new Date().toISOString().slice(0, 10)})`,
            notes: jobMetadata.notes || null,
            lunchAfterPeriod: firstRowNorm.lunchAfterPeriod || jobMetadata.lunchAfterPeriod || 4,
            effectiveFrom: effFromDate,
            effectiveTo: effToDate,
            status: activateOnCommit ? PrismaTimetableStatus.ACTIVE : PrismaTimetableStatus.DRAFT,
          },
        });

        // 3. Create Slots
        for (const r of rows) {
          const norm = r.normalized as unknown as TimetableImportRowFields;
          await tx.timetableSlot.create({
            data: {
              timetableId: tt.id,
              dayOfWeek: norm.dayOfWeek,
              periodNumber: norm.periodNumber,
              durationPeriods: norm.durationPeriods || norm.periods || 1,
              subjectId: norm.subjectId!,
              subjectCode: norm.subjectCode,
              subjectName: norm.subjectName || norm.subjectCode,
              teacherId: norm.teacherId!,
              teacherName: norm.teacherName || norm.teacherEmail || norm.teacherShortCode || norm.teacher || 'Unknown',
              room: norm.room || norm.roomLabel || null,
              roomLabel: norm.roomLabel || norm.room || null,
              kind: norm.kind as PrismaSlotKind,
              subGroup: norm.subGroup ? (norm.subGroup as PrismaSubGroup) : null,
              subGroupKey: norm.subGroupKey || 'ALL',
              sectionPartition: norm.sectionPartition || null,
              sectionCode: norm.sectionCode || null,
            },
          });
        }

        // 4. Update row outcomes
        const rowIds = rows.map((r) => r.id);
        await tx.importRow.updateMany({
          where: { id: { in: rowIds } },
          data: {
            outcome: ImportRowOutcome.INSERTED,
            outcomeMessage: `Imported as part of timetable ${tt.id} (${activateOnCommit ? 'ACTIVE' : 'DRAFT'})`,
          },
        });

        return tt;
      });

      // 5. Trigger lecture generation outside the transaction only if active
      if (activateOnCommit) {
        try {
          const fullTimetable = await this.prisma.timetable.findUnique({
            where: { id: createdTimetable.id },
            include: { slots: true },
          });

          if (fullTimetable && fullTimetable.slots.length > 0) {
            const maxRangeStr = new Date(new Date().getTime() + 60 * 24 * 60 * 60 * 1000)
              .toISOString()
              .slice(0, 10);
            const toGenDate = effToStr || maxRangeStr;

            await this.lectureGenService.generateForTimetable(
              fullTimetable,
              effFromStr,
              toGenDate,
            );
          }
        } catch (err: any) {
          this.logger.error(
            `Error generating lectures for imported timetable ${createdTimetable.id}: ${err.message}`,
            err.stack,
          );
        }
      }

      insertedCount += rows.length;
    }

    const updatedJob = await this.prisma.importJob.update({
      where: { id },
      data: {
        status: ImportJobStatus.COMPLETED,
        insertedRows: insertedCount,
        failedRows: failedCount,
        completedAt: new Date(),
      },
    });

    await this.auditService.record({
      actor,
      action: 'TIMETABLE_IMPORT_COMMIT_COMPLETED',
      entityType: 'ImportJob',
      entityId: job.id,
      summary: `Completed timetable import job '${job.id}' (${insertedCount} inserted, ${failedCount} skipped)`,
      changes: [
        { field: 'status', from: ImportJobStatus.COMMITTING, to: ImportJobStatus.COMPLETED },
        { field: 'insertedRows', to: insertedCount },
        { field: 'failedRows', to: failedCount },
      ],
    });

    return this.mapJobResponse(updatedJob);
  }

  async cancel(actor: ActorContext, id: string): Promise<ImportJobResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${id}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot cancel an import job with status '${job.status}'`,
      });
    }

    const updatedJob = await this.prisma.importJob.update({
      where: { id },
      data: {
        status: ImportJobStatus.CANCELLED,
      },
    });

    await this.auditService.record({
      actor,
      action: 'TIMETABLE_IMPORT_CANCELLED',
      entityType: 'ImportJob',
      entityId: job.id,
      summary: `Cancelled timetable import job '${job.id}'`,
      changes: [{ field: 'status', from: job.status, to: ImportJobStatus.CANCELLED }],
    });

    return this.mapJobResponse(updatedJob);
  }

  async revalidate(actor: ActorContext, jobId: string): Promise<ImportJobResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${jobId}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Cannot revalidate an import job with status '${job.status}'`,
      });
    }

    const allRows = await this.prisma.importRow.findMany({
      where: { jobId },
      orderBy: { rowNumber: 'asc' },
    });

    const activeRows = allRows.filter((r) => r.status !== ImportRowStatus.REMOVED);
    const allRawRows = activeRows.map((r) => ({
      rowNumber: r.rowNumber,
      raw: r.raw as Record<string, string>,
    }));

    const validatedAll = await this.validator.validateRows(
      actor,
      allRawRows,
      (job.metadata as any) || undefined,
    );
    const validatedMap = new Map(validatedAll.map((v) => [v.rowNumber, v]));

    await this.prisma.$transaction(async (tx) => {
      for (const row of activeRows) {
        const v = validatedMap.get(row.rowNumber);
        if (!v) continue;
        await tx.importRow.update({
          where: { id: row.id },
          data: {
            normalized: v.normalized
              ? (v.normalized as unknown as Prisma.InputJsonValue)
              : Prisma.DbNull,
            status: v.status,
            plannedAction: v.plannedAction,
            errors: v.errors as unknown as Prisma.InputJsonValue,
          },
        });
      }

      const [validRows, errorRows, removedRows] = await Promise.all([
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.VALID } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.ERROR } }),
        tx.importRow.count({ where: { jobId, status: ImportRowStatus.REMOVED } }),
      ]);

      await tx.importJob.update({
        where: { id: jobId },
        data: { validRows, errorRows, removedRows },
      });
    });

    const updatedJob = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });

    return this.mapJobResponse(updatedJob!);
  }
}
