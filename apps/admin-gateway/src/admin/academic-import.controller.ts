/// <reference types="multer" />
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ErrorCode,
  ImportJobResponse,
  ImportJobSummary,
  ImportJobType,
  ImportPreviewResponse,
  ImportRowResponse,
  PaginatedResult,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ListImportJobsQueryDto,
  ListImportRowsQueryDto,
  UpdateImportRowDto,
} from './dto/import.dto';

const defaultMaxFileSize = process.env.IMPORT_MAX_FILE_SIZE_BYTES
  ? parseInt(process.env.IMPORT_MAX_FILE_SIZE_BYTES, 10)
  : 5 * 1024 * 1024; // 5 MB

function validateImportFile(file?: Express.Multer.File): void {
  if (!file) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'File is required',
    });
  }

  const filename = (file.originalname || '').toLowerCase();
  const isCsvExt = filename.endsWith('.csv');
  const isXlsxExt = filename.endsWith('.xlsx');

  if (!isCsvExt && !isXlsxExt) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Only .csv and .xlsx files are accepted',
    });
  }

  const mime = (file.mimetype || '').toLowerCase();
  const validCsvMimes = [
    'text/csv',
    'text/plain',
    'application/vnd.ms-excel',
    'application/csv',
    'application/x-csv',
    'text/comma-separated-values',
    'text/x-comma-separated-values',
    'application/octet-stream',
  ];
  const validXlsxMimes = [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/octet-stream',
    'application/zip',
  ];

  if (isCsvExt && !validCsvMimes.includes(mime)) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Only .csv and .xlsx files are accepted',
    });
  }

  if (isXlsxExt && !validXlsxMimes.includes(mime)) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Only .csv and .xlsx files are accepted',
    });
  }
}

@Controller('admin/academic-imports')
export class AcademicImportController {
  private readonly defaultTimeoutMs: number;
  private readonly stageTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
    this.stageTimeoutMs = process.env.IMPORT_STAGE_TIMEOUT_MS
      ? parseInt(process.env.IMPORT_STAGE_TIMEOUT_MS, 10)
      : 30000;
  }

  @Post(['preview', 'timetables/preview'])
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async preview(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportPreviewResponse> {
    validateImportFile(file);

    const actor: ActorContext = { userId: user.userId, role: user.role };
    const sheetName =
      body?.sheetName && typeof body.sheetName === 'string'
        ? body.sheetName.trim() || undefined
        : undefined;

    return firstValueFrom(
      this.academicClient
        .send<ImportPreviewResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.PREVIEW, {
          actor,
          type: ImportJobType.TIMETABLES,
          fileName: file.originalname,
          fileContentBase64: file.buffer.toString('base64'),
          ...(sheetName ? { sheetName } : {}),
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Post(['', 'timetables'])
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async stage(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportJobResponse> {
    validateImportFile(file);

    const actor: ActorContext = { userId: user.userId, role: user.role };
    const fileContentBase64 = file.buffer.toString('base64');

    let sheetName: string | undefined;
    let columnMapping: Record<string, string> | undefined;
    let metadata: any = undefined;
    if (body) {
      if (body.sheetName && typeof body.sheetName === 'string') {
        sheetName = body.sheetName.trim() || undefined;
      }
      if (body.columnMapping) {
        try {
          const parsedMap =
            typeof body.columnMapping === 'string'
              ? JSON.parse(body.columnMapping)
              : body.columnMapping;
          if (parsedMap && typeof parsedMap === 'object' && !Array.isArray(parsedMap)) {
            columnMapping = parsedMap;
          }
        } catch {
          throw new BadRequestException({
            code: ErrorCode.VALIDATION_FAILED,
            message: 'Invalid columnMapping JSON payload',
          });
        }
      }

      const rawMeta: Record<string, any> = {
        name: body.name || undefined,
        notes: body.notes || undefined,
        effectiveFrom: body.effectiveFrom || body.effective_from || undefined,
        effectiveTo: body.effectiveTo || body.effective_to || undefined,
        lunchAfterPeriod: body.lunchAfterPeriod ? parseInt(body.lunchAfterPeriod, 10) : undefined,
        activateOnCommit:
          body.activateOnCommit !== undefined
            ? body.activateOnCommit === 'true' || body.activateOnCommit === true
            : undefined,
      };
      if (body.metadata) {
        try {
          const parsedMeta =
            typeof body.metadata === 'string' ? JSON.parse(body.metadata) : body.metadata;
          Object.assign(rawMeta, parsedMeta);
        } catch {}
      }
      const hasMeta = Object.values(rawMeta).some((v) => v !== undefined);
      if (hasMeta) {
        metadata = rawMeta;
      }
    }

    return firstValueFrom(
      this.academicClient
        .send<ImportJobResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.STAGE, {
          actor,
          type: ImportJobType.TIMETABLES,
          fileName: file.originalname,
          fileContentBase64,
          ...(sheetName ? { sheetName } : {}),
          ...(columnMapping ? { columnMapping } : {}),
          ...(metadata ? { metadata } : {}),
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Get()
  async listJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListImportJobsQueryDto,
  ): Promise<PaginatedResult<ImportJobResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<PaginatedResult<ImportJobResponse>>(
          ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_JOBS,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async getJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportJobResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.GET_JOB, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id/summary')
  async getSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobSummary> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportJobSummary>(ACADEMIC_ADMIN_PATTERNS.IMPORT.SUMMARY, {
          jobId: id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id/rows')
  async listRows(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListImportRowsQueryDto,
  ): Promise<PaginatedResult<ImportRowResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<PaginatedResult<ImportRowResponse>>(
          ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_ROWS,
          {
            ...query,
            jobId: id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/rows/:rowId')
  async updateRow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rowId', ParseUUIDPipe) rowId: string,
    @Body() dto: UpdateImportRowDto,
  ): Promise<ImportRowResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportRowResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.UPDATE_ROW, {
          jobId: id,
          rowId,
          fields: dto.fields,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Delete(':id/rows/:rowId')
  async deleteRow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rowId', ParseUUIDPipe) rowId: string,
  ): Promise<ImportRowResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportRowResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.REMOVE_ROW, {
          jobId: id,
          rowId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/rows/:rowId/remove')
  async removeRow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rowId', ParseUUIDPipe) rowId: string,
  ): Promise<ImportRowResponse> {
    return this.deleteRow(user, id, rowId);
  }

  @Post(':id/rows/remove-errors')
  async removeErrorRows(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ removedCount: number; job: ImportJobResponse }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<{ removedCount: number; job: ImportJobResponse }>(
          ACADEMIC_ADMIN_PATTERNS.IMPORT.REMOVE_ERROR_ROWS,
          {
            jobId: id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/commit')
  async commit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportJobResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.COMMIT, {
          id,
          actor,
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Post(':id/cancel')
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportJobResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.CANCEL, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/revalidate')
  @HttpCode(HttpStatus.OK)
  async revalidate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ImportJobResponse>(ACADEMIC_ADMIN_PATTERNS.IMPORT.REVALIDATE, {
          id,
          actor,
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }
}
