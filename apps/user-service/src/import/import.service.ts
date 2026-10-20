import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  BatchStatus,
  CancelImportInput,
  CommitImportInput,
  ErrorCode,
  ImportJobResponse,
  ImportJobStatus,
  ImportJobType,
  ImportPlannedAction,
  ImportRowOutcome,
  ImportRowResponse,
  ImportRowStatus,
  ListImportJobsQuery,
  ListImportRowsQuery,
  PaginatedResult,
  RemoveImportRowInput,
  Role,
  StageImportInput,
  StudentImportRowFields,
  UpdateImportRowInput,
} from '@xconnect/contracts';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StudentService } from '../student/student.service';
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
  ) {}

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

  async stage(dto: StageImportInput): Promise<ImportJobResponse> {
    if (dto.type !== ImportJobType.STUDENTS) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Teacher import is not supported yet',
      });
    }

    const buffer = Buffer.from(dto.fileContentBase64, 'base64');
    const parsed = await this.parser.parseFile(dto.type, dto.fileName, buffer);
    const validatedRows = await this.validator.validateStudentRows(parsed.rows);

    let validRows = 0;
    let errorRows = 0;
    validatedRows.forEach((r) => {
      if (r.status === ImportRowStatus.VALID) validRows++;
      if (r.status === ImportRowStatus.ERROR) errorRows++;
    });

    const job = await this.prisma.importJob.create({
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
        jobId: job.id,
        rowNumber: r.rowNumber,
        raw: r.raw as Prisma.InputJsonValue,
        normalized: (r.normalized as any) as Prisma.InputJsonValue,
        status: r.status,
        plannedAction: r.plannedAction,
        errors: (r.errors as any) as Prisma.InputJsonValue,
        outcome: ImportRowOutcome.PENDING,
      }));
      await this.prisma.importRow.createMany({ data: chunk });
    }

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
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;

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
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const skip = (page - 1) * pageSize;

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

    const cancelled = await this.prisma.importJob.update({
      where: { id: dto.jobId },
      data: { status: ImportJobStatus.CANCELLED },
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
    const updatedJob = await this.prisma.importJob.update({
      where: { id: dto.jobId },
      data: {
        status: ImportJobStatus.COMMITTING,
        lockedAt: now,
      },
    });

    // If skipErrorRows, mark any ERROR rows with outcome SKIPPED
    if (dto.skipErrorRows) {
      await this.prisma.importRow.updateMany({
        where: {
          jobId: dto.jobId,
          status: ImportRowStatus.ERROR,
          outcome: ImportRowOutcome.PENDING,
        },
        data: { outcome: ImportRowOutcome.SKIPPED },
      });
    }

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

    // Load active batches to resolve batchCode to batchId
    const activeBatches = await this.prisma.batch.findMany({
      where: { status: BatchStatus.ACTIVE },
      select: { id: true, code: true },
    });
    const batchMap = new Map<string, string>();
    activeBatches.forEach((b) => batchMap.set(b.code.toLowerCase(), b.id));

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

      const fields = row.normalized as any as StudentImportRowFields;
      if (!fields) {
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: 'MISSING_NORMALIZED_DATA',
          },
        });
        failed++;
        await this.prisma.importJob.update({
          where: { id: jobId },
          data: { failedRows: failed },
        });
        continue;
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
        failed++;
        await this.prisma.importJob.update({
          where: { id: jobId },
          data: { failedRows: failed },
        });
        continue;
      }

      if (row.plannedAction === ImportPlannedAction.INSERT) {
        try {
          await this.studentService.create({
            actor,
            admissionNumber: fields.admissionNumber,
            name: fields.name,
            phone: fields.phone,
            collegeEmail: fields.collegeEmail,
            batchId,
            subGroup: fields.subGroup || null,
          });

          await this.prisma.importRow.update({
            where: { id: row.id },
            data: {
              outcome: ImportRowOutcome.INSERTED,
              outcomeMessage: null,
            },
          });
          inserted++;
        } catch (err: any) {
          const errMsg = err?.message || err?.error?.message || 'INSERT_FAILED';
          await this.prisma.importRow.update({
            where: { id: row.id },
            data: {
              outcome: ImportRowOutcome.FAILED,
              outcomeMessage: errMsg.slice(0, 100),
            },
          });
          failed++;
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
          });

          await this.prisma.importRow.update({
            where: { id: row.id },
            data: {
              outcome: ImportRowOutcome.UPDATED,
              outcomeMessage: null,
            },
          });
          updated++;
        } catch (err: any) {
          const errMsg = err?.message || err?.error?.message || 'UPDATE_FAILED';
          await this.prisma.importRow.update({
            where: { id: row.id },
            data: {
              outcome: ImportRowOutcome.FAILED,
              outcomeMessage: errMsg.slice(0, 100),
            },
          });
          failed++;
        }
      } else {
        // Unknown action
        await this.prisma.importRow.update({
          where: { id: row.id },
          data: {
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: 'UNKNOWN_PLANNED_ACTION',
          },
        });
        failed++;
      }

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

    this.logger.log(
      `Import job completed: jobId=${jobId}, inserted=${inserted}, updated=${updated}, failed=${failed}`,
    );
  }
}
