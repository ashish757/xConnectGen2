import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  BatchStatus,
  CancelImportInput,
  CommitImportInput,
  ErrorCode,
  GetImportJobQuery,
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
  RemoveImportRowInput,
  RetrieveImportCredentialsInput,
  RetrieveImportCredentialsResponse,
  Role,
  StageImportInput,
  StudentImportRowFields,
  TeacherCredentialItem,
  TeacherImportRowFields,
  UpdateImportRowInput,
  AuditAction,
} from '@xconnect/contracts';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StudentService } from '../student/student.service';
import { TeacherService } from '../teacher/teacher.service';
import { AuditService } from '../audit/audit.service';
import { ImportCryptoService } from './import-crypto.service';
import { ImportParserService } from './import-parser.service';
import { ImportValidatorService } from './import-validator.service';

@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly parser: ImportParserService,
    private readonly validator: ImportValidatorService,
    private readonly studentService: StudentService,
    private readonly teacherService: TeacherService,
    private readonly cryptoService: ImportCryptoService,
    private readonly auditService?: AuditService,
  ) {}

  private async executeInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction(fn);
    }
    return fn(this.prisma);
  }

  private mapJobResponse(job: {
    id: string;
    type: string;
    status: string;
    fileName: string;
    uploadedBy: string;
    totalRows: number;
    validRows: number;
    errorRows: number;
    removedRows: number;
    insertedRows: number;
    updatedRows: number;
    failedRows: number;
    lockedAt: Date | null;
    credentialsRetrievedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
    completedAt: Date | null;
  }): ImportJobResponse {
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
      lockedAt: job.lockedAt ? job.lockedAt.toISOString() : null,
      credentialsRetrievedAt: job.credentialsRetrievedAt
        ? job.credentialsRetrievedAt.toISOString()
        : null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
      completedAt: job.completedAt ? job.completedAt.toISOString() : null,
    };
  }

  private mapRowResponse(row: {
    id: string;
    jobId: string;
    rowNumber: number;
    raw: any;
    normalized: any;
    status: string;
    plannedAction: string | null;
    errors: any;
    outcome: string;
    outcomeMessage: string | null;
  }): ImportRowResponse {
    return {
      id: row.id,
      jobId: row.jobId,
      rowNumber: row.rowNumber,
      raw: row.raw,
      normalized: row.normalized,
      status: row.status as ImportRowStatus,
      plannedAction: (row.plannedAction as ImportPlannedAction) || null,
      errors: Array.isArray(row.errors) ? row.errors : [],
      outcome: row.outcome as ImportRowOutcome,
      outcomeMessage: row.outcomeMessage,
    };
  }

  async preview(dto: ImportPreviewInput): Promise<ImportPreviewResponse> {
    const buffer = Buffer.from(dto.fileContentBase64, 'base64');
    return this.parser.previewFile(dto.type, dto.fileName, buffer, dto.sheetName);
  }

  async stage(dto: StageImportInput): Promise<ImportJobResponse> {
    if (dto.type === ImportJobType.TEACHERS) {
      this.cryptoService.validateKey();
    }

    const buffer = Buffer.from(dto.fileContentBase64, 'base64');
    const sheetName = dto.sheetName || (dto.metadata?.sheetName as string | undefined);
    const columnMapping =
      dto.columnMapping || (dto.metadata?.columnMapping as Record<string, string> | undefined);
    const parsed =
      sheetName || columnMapping
        ? await this.parser.parseFile(dto.type, dto.fileName, buffer, {
            sheetName,
            columnMapping,
          })
        : await this.parser.parseFile(dto.type, dto.fileName, buffer);
    const validatedRows =
      dto.type === ImportJobType.STUDENTS
        ? await this.validator.validateStudentRows(parsed.rows)
        : await this.validator.validateTeacherRows(parsed.rows);

    let validRows = 0;
    let errorRows = 0;
    validatedRows.forEach((r) => {
      if (r.status === ImportRowStatus.VALID) validRows++;
      if (r.status === ImportRowStatus.ERROR) errorRows++;
    });

    const job = await this.executeInTx(async (tx) => {
      const createdJob = await tx.importJob.create({
        data: {
          type: dto.type,
          status: ImportJobStatus.STAGED,
          fileName: dto.fileName,
          uploadedBy: dto.actor.userId,
          totalRows: validatedRows.length,
          validRows,
          errorRows,
          removedRows: 0,
          insertedRows: 0,
          updatedRows: 0,
          failedRows: 0,
        },
      });

      // Write rows in chunks
      const CHUNK_SIZE = 500;
      for (let i = 0; i < validatedRows.length; i += CHUNK_SIZE) {
        const chunk = validatedRows.slice(i, i + CHUNK_SIZE).map((r) => ({
          jobId: createdJob.id,
          rowNumber: r.rowNumber,
          raw: r.raw as Prisma.InputJsonValue,
          normalized: (r.normalized as any) as Prisma.InputJsonValue,
          status: r.status,
          plannedAction: r.plannedAction,
          errors: (r.errors as any) as Prisma.InputJsonValue,
          outcome: ImportRowOutcome.PENDING,
        }));
        await tx.importRow.createMany({ data: chunk });
      }

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: dto.actor,
            action: AuditAction.IMPORT_STAGED,
            entityType: 'ImportJob',
            entityId: createdJob.id,
            summary: `Staged import job ${createdJob.id} (${createdJob.type}) with ${createdJob.totalRows} total, ${validRows} valid, ${errorRows} errors`,
            changes: [
              { field: 'type', to: createdJob.type },
              { field: 'fileName', to: createdJob.fileName },
              { field: 'totalRows', to: createdJob.totalRows },
              { field: 'validRows', to: validRows },
              { field: 'errorRows', to: errorRows },
            ],
          },
          tx,
        );
      }

      return createdJob;
    });

    this.logger.log(
      `Import staged: jobId=${job.id}, total=${job.totalRows}, valid=${validRows}, error=${errorRows}, actor=${dto.actor.userId}`,
    );

    return this.mapJobResponse(job);
  }

  async listJobs(
    query: ListImportJobsQuery,
  ): Promise<PaginatedResult<ImportJobResponse>> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

    const where: Prisma.ImportJobWhereInput = {};
    if (query.type) where.type = query.type as any;
    if (query.status) where.status = query.status as any;

    const [total, jobs] = await Promise.all([
      this.prisma.importJob.count({ where }),
      this.prisma.importJob.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      items: jobs.map((j) => this.mapJobResponse(j)),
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

          if (code === 'MISSING_FIELD' || code === 'REQUIRED') {
            missingFieldCounts[field] = (missingFieldCounts[field] || 0) + 1;
          } else if (code === 'BAD_FORMAT' || code.startsWith('INVALID_')) {
            badFormatCounts[field] = (badFormatCounts[field] || 0) + 1;
          } else if (code === 'DUPLICATE_IN_FILE' || code.endsWith('_EXISTS')) {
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
        case 'MISSING_FIELD':
        case 'REQUIRED':
          return `${count} ${noun} no ${field}`;
        case 'BAD_FORMAT':
          return `${count} ${noun} invalid ${field} format`;
        case 'DUPLICATE_IN_FILE':
          return `${count} ${noun} duplicate ${field} in file`;
        case 'UNKNOWN_BATCH':
          return `${count} ${noun} unknown or inactive batch`;
        case 'EMAIL_EXISTS':
        case 'EMPLOYEE_ID_EXISTS':
        case 'SHORT_CODE_EXISTS':
          return `${count} ${noun} ${field} already used in DB`;
        case 'DEPARTMENT_NOT_FOUND':
        case 'DEPARTMENT_INACTIVE':
          return `${count} ${noun} unknown or inactive department`;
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

  async listRows(
    query: ListImportRowsQuery,
  ): Promise<PaginatedResult<ImportRowResponse>> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: query.jobId },
      select: { id: true },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${query.jobId}' not found`,
      });
    }

    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(200, Math.max(1, query.pageSize || 20));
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
      const where: Prisma.ImportRowWhereInput = {
        jobId: query.jobId,
      };
      if (query.status) {
        where.status = query.status;
      }

      const [total, rows] = await Promise.all([
        this.prisma.importRow.count({ where }),
        this.prisma.importRow.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { rowNumber: 'asc' },
        }),
      ]);

      return {
        items: rows.map((r) => this.mapRowResponse(r)),
        total,
        page,
        pageSize,
      };
    }

    const where: Prisma.ImportRowWhereInput = {
      jobId: query.jobId,
    };
    if (query.status) where.status = query.status;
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
          (typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''))
            .toLowerCase()
            .includes(searchLower),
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

  async updateRow(dto: UpdateImportRowInput): Promise<ImportRowResponse> {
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
        message: 'Row edits are only allowed when the job is in STAGED status',
      });
    }

    const row = await this.prisma.importRow.findUnique({
      where: { id: dto.rowId },
    });

    if (!row || row.jobId !== dto.jobId) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Row '${dto.rowId}' not found in job '${dto.jobId}'`,
      });
    }

    if (row.status === ImportRowStatus.REMOVED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Cannot update a removed row',
      });
    }

    const validated = await this.validator.validateSingleRow(
      dto.jobId,
      dto.rowId,
      dto.fields,
    );

    const updatedRow = await this.prisma.importRow.update({
      where: { id: dto.rowId },
      data: {
        normalized: (validated.normalized as any) as Prisma.InputJsonValue,
        status: validated.status,
        plannedAction: validated.plannedAction,
        errors: (validated.errors as any) as Prisma.InputJsonValue,
      },
    });

    // Update job counts
    const [validRows, errorRows, removedRows] = await Promise.all([
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.VALID },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.ERROR },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.REMOVED },
      }),
    ]);

    await this.prisma.importJob.update({
      where: { id: dto.jobId },
      data: { validRows, errorRows, removedRows },
    });

    return this.mapRowResponse(updatedRow);
  }

  async removeRow(dto: RemoveImportRowInput): Promise<ImportRowResponse> {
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
        message: 'Row removal is only allowed when the job is in STAGED status',
      });
    }

    const row = await this.prisma.importRow.findUnique({
      where: { id: dto.rowId },
    });

    if (!row || row.jobId !== dto.jobId) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Row '${dto.rowId}' not found in job '${dto.jobId}'`,
      });
    }

    const updatedRow = await this.prisma.importRow.update({
      where: { id: dto.rowId },
      data: {
        status: ImportRowStatus.REMOVED,
        plannedAction: null,
      },
    });

    // Update job counts
    const [validRows, errorRows, removedRows] = await Promise.all([
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.VALID },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.ERROR },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.REMOVED },
      }),
    ]);

    await this.prisma.importJob.update({
      where: { id: dto.jobId },
      data: { validRows, errorRows, removedRows },
    });

    return this.mapRowResponse(updatedRow);
  }

  async removeErrorRows(dto: RemoveErrorRowsInput): Promise<{ removedCount: number; job: ImportJobResponse }> {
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
        message: 'Bulk row removal is only allowed when the job is in STAGED status',
      });
    }

    const res = await this.prisma.importRow.updateMany({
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
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.VALID },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.ERROR },
      }),
      this.prisma.importRow.count({
        where: { jobId: dto.jobId, status: ImportRowStatus.REMOVED },
      }),
    ]);

    const updatedJob = await this.prisma.importJob.update({
      where: { id: dto.jobId },
      data: { validRows, errorRows, removedRows },
    });

    return {
      removedCount: res.count,
      job: this.mapJobResponse(updatedJob),
    };
  }

  async cancel(dto: CancelImportInput): Promise<ImportJobResponse> {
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
        message: `Only STAGED jobs can be cancelled; current status is ${job.status}`,
      });
    }

    const cancelled = await this.executeInTx(async (tx) => {
      const jobUpdated = await tx.importJob.update({
        where: { id: dto.jobId },
        data: { status: ImportJobStatus.CANCELLED },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: dto.actor,
            action: AuditAction.IMPORT_CANCELLED,
            entityType: 'ImportJob',
            entityId: job.id,
            summary: `Cancelled import job ${job.id}`,
            changes: [
              { field: 'status', from: job.status, to: ImportJobStatus.CANCELLED },
            ],
          },
          tx,
        );
      }
      return jobUpdated;
    });

    this.logger.log(`Import job cancelled: jobId=${job.id}, actor=${dto.actor.userId}`);

    return this.mapJobResponse(cancelled);
  }

  async commit(dto: CommitImportInput): Promise<ImportJobResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: dto.jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${dto.jobId}' not found`,
      });
    }

    // Check status: STAGED, or COMMITTING with lockedAt older than 2 minutes
    const now = new Date();
    const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);

    if (job.status === ImportJobStatus.COMMITTING) {
      if (job.lockedAt && job.lockedAt > twoMinutesAgo) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: 'Job is currently being committed by another process',
        });
      }
      // Stale lock: resume allowed
    } else if (job.status !== ImportJobStatus.STAGED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Job cannot be committed in '${job.status}' status`,
      });
    }

    // Error rows check
    if (job.errorRows > 0 && !dto.skipErrorRows) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Job contains error rows and skipErrorRows is not set to true',
      });
    }

    // Atomically claim the job
    const updatedJob = await this.executeInTx(async (tx) => {
      const jobUpdated = await tx.importJob.update({
        where: { id: dto.jobId },
        data: {
          status: ImportJobStatus.COMMITTING,
          lockedAt: now,
        },
      });

      // If skipErrorRows, mark any ERROR rows with outcome SKIPPED
      if (dto.skipErrorRows) {
        await tx.importRow.updateMany({
          where: {
            jobId: dto.jobId,
            status: ImportRowStatus.ERROR,
            outcome: ImportRowOutcome.PENDING,
          },
          data: { outcome: ImportRowOutcome.SKIPPED },
        });
      }

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: dto.actor,
            action: AuditAction.IMPORT_COMMIT_STARTED,
            entityType: 'ImportJob',
            entityId: job.id,
            summary: `Started commit for import job ${job.id} (${job.validRows} valid rows, skipErrorRows: ${!!dto.skipErrorRows})`,
            changes: [
              { field: 'status', from: job.status, to: ImportJobStatus.COMMITTING },
            ],
          },
          tx,
        );
      }

      return jobUpdated;
    });

    this.logger.log(
      `Commit initiated: jobId=${job.id}, actor=${dto.actor.userId}, skipErrorRows=${!!dto.skipErrorRows}`,
    );

    // Launch background row processing
    setImmediate(() => {
      this.processJobRows(dto.jobId, dto.actor).catch((err) => {
        this.logger.error(
          `Background processing error for job ${dto.jobId}: ${err?.message || err}`,
        );
      });
    });

    return this.mapJobResponse(updatedJob);
  }

  async processJobRows(jobId: string, actor: ActorContext): Promise<void> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: jobId },
    });
    if (!job) return;

    let batchMap: Map<string, string> | null = null;
    if (job.type === ImportJobType.STUDENTS) {
      // Load active batches to resolve batchCode to batchId
      const activeBatches = await this.prisma.batch.findMany({
        where: { status: BatchStatus.ACTIVE },
        select: { id: true, code: true },
      });
      batchMap = new Map<string, string>();
      activeBatches.forEach((b) => batchMap!.set(b.code.toLowerCase(), b.id));
    }

    // Process only VALID rows with outcome PENDING, ordered by rowNumber
    const rows = await this.prisma.importRow.findMany({
      where: {
        jobId,
        status: ImportRowStatus.VALID,
        outcome: ImportRowOutcome.PENDING,
      },
      orderBy: { rowNumber: 'asc' },
    });

    let inserted = job.insertedRows;
    let updated = job.updatedRows;
    let failed = job.failedRows;

    for (const row of rows) {
      // Refresh lock
      await this.prisma.importJob.update({
        where: { id: jobId },
        data: { lockedAt: new Date() },
      });

      let outcomeResult: 'INSERTED' | 'UPDATED' | 'FAILED';
      if (job.type === ImportJobType.TEACHERS) {
        outcomeResult = await this.processTeacherRow(row, actor);
      } else {
        outcomeResult = await this.processStudentRow(row, batchMap || new Map(), actor);
      }

      if (outcomeResult === 'INSERTED') inserted++;
      else if (outcomeResult === 'UPDATED') updated++;
      else failed++;

      await this.prisma.importJob.update({
        where: { id: jobId },
        data: {
          insertedRows: inserted,
          updatedRows: updated,
          failedRows: failed,
        },
      });
    }

    // Mark job COMPLETED
    await this.prisma.importJob.update({
      where: { id: jobId },
      data: {
        status: ImportJobStatus.COMPLETED,
        completedAt: new Date(),
        lockedAt: null,
      },
    });

    if (this.auditService) {
      try {
        await this.auditService.record({
          actor,
          action: AuditAction.IMPORT_COMMIT_COMPLETED,
          entityType: 'ImportJob',
          entityId: jobId,
          summary: `Completed import job ${jobId}: inserted ${inserted}, updated ${updated}, failed ${failed}`,
          changes: [
            { field: 'insertedRows', to: inserted },
            { field: 'updatedRows', to: updated },
            { field: 'failedRows', to: failed },
          ],
        });
      } catch (err: any) {
        this.logger.error(
          `Failed to record audit entry for completed job ${jobId}: ${err?.message || err}`,
        );
      }
    }

    this.logger.log(
      `Import job completed: jobId=${jobId}, inserted=${inserted}, updated=${updated}, failed=${failed}`,
    );
  }

  private async processStudentRow(
    row: any,
    batchMap: Map<string, string>,
    actor: ActorContext,
  ): Promise<'INSERTED' | 'UPDATED' | 'FAILED'> {
    const fields = row.normalized as any as StudentImportRowFields;
    if (!fields) {
      await this.prisma.importRow.update({
        where: { id: row.id },
        data: {
          outcome: ImportRowOutcome.FAILED,
          outcomeMessage: 'MISSING_NORMALIZED_DATA',
        },
      });
      return 'FAILED';
    }

    const batchId = batchMap.get(fields.batchCode.toLowerCase());
    if (!batchId) {
      await this.prisma.importRow.update({
        where: { id: row.id },
        data: {
          outcome: ImportRowOutcome.FAILED,
          outcomeMessage: 'BATCH_NOT_FOUND',
        },
      });
      return 'FAILED';
    }

    if (row.plannedAction === ImportPlannedAction.INSERT) {
      try {
        const created = await this.studentService.create({
          actor,
          admissionNumber: fields.admissionNumber,
          name: fields.name,
          phone: fields.phone,
          collegeEmail: fields.collegeEmail,
          batchId,
          subGroup: fields.subGroup || null,
          skipAudit: true,
        } as any);

        if (fields.sections && fields.sections.length > 0) {
          for (const sec of fields.sections) {
            await this.prisma.studentSection.upsert({
              where: {
                studentId_partition: {
                  studentId: created.id,
                  partition: sec.partition,
                },
              },
              create: {
                studentId: created.id,
                partition: sec.partition,
                code: sec.code,
              },
              update: {
                code: sec.code,
              },
            });
          }
        }

        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.INSERTED,
            outcomeMessage: null,
          },
        });
        return 'INSERTED';
      } catch (err: any) {
        const errMsg = err?.message || err?.error?.message || 'INSERT_FAILED';
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: errMsg.slice(0, 100),
          },
        });
        return 'FAILED';
      }
    } else if (row.plannedAction === ImportPlannedAction.UPDATE) {
      try {
        const existing = await this.prisma.student.findUnique({
          where: { admissionNumber: fields.admissionNumber },
          select: { id: true },
        });

        if (!existing) {
          throw new Error('STUDENT_NOT_FOUND');
        }

        await this.studentService.update({
          actor,
          id: existing.id,
          admissionNumber: fields.admissionNumber,
          name: fields.name,
          phone: fields.phone,
          collegeEmail: fields.collegeEmail,
          batchId,
          subGroup: fields.subGroup || null,
          skipAudit: true,
        } as any);

        if (fields.sections && fields.sections.length > 0) {
          for (const sec of fields.sections) {
            await this.prisma.studentSection.upsert({
              where: {
                studentId_partition: {
                  studentId: existing.id,
                  partition: sec.partition,
                },
              },
              create: {
                studentId: existing.id,
                partition: sec.partition,
                code: sec.code,
              },
              update: {
                code: sec.code,
              },
            });
          }
        }

        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.UPDATED,
            outcomeMessage: null,
          },
        });
        return 'UPDATED';
      } catch (err: any) {
        const errMsg = err?.message || err?.error?.message || 'UPDATE_FAILED';
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: errMsg.slice(0, 100),
          },
        });
        return 'FAILED';
      }
    } else {
      await this.prisma.importRow.update({
        where: { id: row.id },
        data: {
          outcome: ImportRowOutcome.FAILED,
          outcomeMessage: 'UNKNOWN_PLANNED_ACTION',
        },
      });
      return 'FAILED';
    }
  }

  private async processTeacherRow(
    row: any,
    actor: ActorContext,
  ): Promise<'INSERTED' | 'UPDATED' | 'FAILED'> {
    const fields = row.normalized as any as TeacherImportRowFields;
    if (!fields) {
      await this.prisma.importRow.update({
        where: { id: row.id },
        data: {
          outcome: ImportRowOutcome.FAILED,
          outcomeMessage: 'MISSING_NORMALIZED_DATA',
        },
      });
      return 'FAILED';
    }

    if (row.plannedAction === ImportPlannedAction.INSERT) {
      try {
        const res = await this.teacherService.create({
          actor,
          name: fields.name,
          email: fields.email,
          shortCode: fields.shortCode || undefined,
          employeeId: fields.employeeId || undefined,
          phone: fields.phone || undefined,
          departmentId: fields.departmentId!,
          skipAudit: true,
        } as any);

        let encryptedSecret: string | null = null;
        if (res.temporaryPassword) {
          encryptedSecret = this.cryptoService.encrypt(res.temporaryPassword);
        }

        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            secret: encryptedSecret,
            outcome: ImportRowOutcome.INSERTED,
            outcomeMessage: null,
          },
        });
        return 'INSERTED';
      } catch (err: any) {
        const errMsg = err?.message || err?.error?.message || 'INSERT_FAILED';
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: errMsg.slice(0, 100),
          },
        });
        return 'FAILED';
      }
    } else if (row.plannedAction === ImportPlannedAction.UPDATE) {
      try {
        const existing = await this.prisma.teacher.findUnique({
          where: { email: fields.email },
          select: { id: true },
        });

        if (!existing) {
          throw new Error('TEACHER_NOT_FOUND');
        }

        await this.teacherService.update({
          actor,
          id: existing.id,
          name: fields.name,
          email: fields.email,
          shortCode: fields.shortCode !== undefined ? fields.shortCode : undefined,
          employeeId: fields.employeeId !== undefined ? fields.employeeId : undefined,
          phone: fields.phone !== undefined ? fields.phone : undefined,
          ...(fields.departmentId ? { departmentId: fields.departmentId } : {}),
          skipAudit: true,
        } as any);

        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.UPDATED,
            outcomeMessage: null,
          },
        });
        return 'UPDATED';
      } catch (err: any) {
        const errMsg = err?.message || err?.error?.message || 'UPDATE_FAILED';
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: errMsg.slice(0, 100),
          },
        });
        return 'FAILED';
      }
    } else {
      await this.prisma.importRow.update({
        where: { id: row.id },
        data: {
          outcome: ImportRowOutcome.FAILED,
          outcomeMessage: 'UNKNOWN_PLANNED_ACTION',
        },
      });
      return 'FAILED';
    }
  }

  async retrieveCredentials(
    dto: RetrieveImportCredentialsInput,
  ): Promise<RetrieveImportCredentialsResponse> {
    const job = await this.prisma.importJob.findUnique({
      where: { id: dto.jobId },
    });

    if (!job) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Import job '${dto.jobId}' not found`,
      });
    }

    if (job.status !== ImportJobStatus.COMPLETED) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Credentials can only be retrieved for COMPLETED jobs; current status is ${job.status}`,
      });
    }

    if (job.type !== ImportJobType.TEACHERS) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Credentials retrieval is only applicable to TEACHERS import jobs',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      // Row-level lock on the job row using FOR UPDATE
      let isAlreadyRetrieved = false;
      try {
        const lockedJobRows = await tx.$queryRaw<
          Array<{ id: string; credentialsRetrievedAt: Date | null }>
        >`
          SELECT id, "credentialsRetrievedAt"
          FROM users."ImportJob"
          WHERE id = ${dto.jobId}
          FOR UPDATE
        `;
        if (
          Array.isArray(lockedJobRows) &&
          lockedJobRows.length > 0 &&
          lockedJobRows[0].credentialsRetrievedAt
        ) {
          isAlreadyRetrieved = true;
        }
      } catch {
        // Fallback for mock environments without raw SQL
        const lockedJob = await tx.importJob.findUnique({
          where: { id: dto.jobId },
        });
        if (lockedJob?.credentialsRetrievedAt) {
          isAlreadyRetrieved = true;
        }
      }

      if (isAlreadyRetrieved) {
        return {
          alreadyRetrieved: true,
          credentials: [],
        };
      }

      // Read all rows of the job with a non-null secret
      const rowsWithSecret = await tx.importRow.findMany({
        where: {
          jobId: dto.jobId,
          secret: { not: null },
        },
        orderBy: { rowNumber: 'asc' },
      });

      if (rowsWithSecret.length === 0) {
        // Nothing left: already retrieved, expired, or no inserted teachers
        await tx.importJob.update({
          where: { id: dto.jobId },
          data: { credentialsRetrievedAt: new Date() },
        });

        return {
          alreadyRetrieved: true,
          credentials: [],
        };
      }

      const credentials: TeacherCredentialItem[] = [];
      for (const row of rowsWithSecret) {
        const decryptedPassword = this.cryptoService.decrypt(row.secret!);
        const norm = (row.normalized as any) || {};
        credentials.push({
          rowNumber: row.rowNumber,
          name: norm.name || '',
          email: norm.email || '',
          temporaryPassword: decryptedPassword,
        });
      }

      // Set those secrets to null and set credentialsRetrievedAt
      await tx.importRow.updateMany({
        where: {
          jobId: dto.jobId,
          secret: { not: null },
        },
        data: {
          secret: null,
        },
      });

      await tx.importJob.update({
        where: { id: dto.jobId },
        data: { credentialsRetrievedAt: new Date() },
      });

      if (this.auditService) {
        await this.auditService.record(
          {
            actor: dto.actor,
            action: AuditAction.IMPORT_CREDENTIALS_RETRIEVED,
            entityType: 'ImportJob',
            entityId: dto.jobId,
            summary: `Credentials retrieved for import job ${dto.jobId} (count: ${credentials.length})`,
            changes: [
              { field: 'credentialsRetrievedCount', to: credentials.length },
            ],
          },
          tx,
        );
      }

      this.logger.log(
        `Credentials retrieved: jobId=${dto.jobId}, count=${credentials.length}, actor=${dto.actor.userId}`,
      );

      return {
        alreadyRetrieved: false,
        credentials,
      };
    });
  }
}
