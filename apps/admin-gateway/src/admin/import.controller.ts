/// <reference types="multer" />
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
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
  ActorContext,
  ErrorCode,
  ImportJobResponse,
  ImportJobSummary,
  ImportJobType,
  ImportPreviewResponse,
  ImportRowResponse,
  PaginatedResult,
  RetrieveImportCredentialsResponse,
  SERVICES,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CommitImportDto,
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

@Controller('admin/imports')
export class ImportController {
  private readonly defaultTimeoutMs: number;
  private readonly stageTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
    this.stageTimeoutMs = process.env.IMPORT_STAGE_TIMEOUT_MS
      ? parseInt(process.env.IMPORT_STAGE_TIMEOUT_MS, 10)
      : 30000; // 30 seconds default
  }

  private parseMappingBody(body?: any): {
    sheetName?: string;
    columnMapping?: Record<string, string>;
  } {
    let sheetName: string | undefined;
    let columnMapping: Record<string, string> | undefined;

    if (body?.sheetName && typeof body.sheetName === 'string') {
      sheetName = body.sheetName.trim() || undefined;
    }

    if (body?.columnMapping) {
      try {
        const parsed =
          typeof body.columnMapping === 'string'
            ? JSON.parse(body.columnMapping)
            : body.columnMapping;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          columnMapping = parsed;
        }
      } catch {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Invalid columnMapping JSON payload',
        });
      }
    }

    return { sheetName, columnMapping };
  }

  @Post('students/preview')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async previewStudents(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportPreviewResponse> {
    validateImportFile(file);
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const { sheetName } = this.parseMappingBody(body);

    return firstValueFrom(
      this.userClient
        .send<ImportPreviewResponse>(USER_ADMIN_PATTERNS.IMPORT.PREVIEW, {
          actor,
          type: ImportJobType.STUDENTS,
          fileName: file.originalname,
          fileContentBase64: file.buffer.toString('base64'),
          ...(sheetName ? { sheetName } : {}),
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Post('teachers/preview')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async previewTeachers(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportPreviewResponse> {
    validateImportFile(file);
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const { sheetName } = this.parseMappingBody(body);

    return firstValueFrom(
      this.userClient
        .send<ImportPreviewResponse>(USER_ADMIN_PATTERNS.IMPORT.PREVIEW, {
          actor,
          type: ImportJobType.TEACHERS,
          fileName: file.originalname,
          fileContentBase64: file.buffer.toString('base64'),
          ...(sheetName ? { sheetName } : {}),
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Post('students')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async stageStudents(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportJobResponse> {
    validateImportFile(file);

    const actor: ActorContext = { userId: user.userId, role: user.role };
    const fileContentBase64 = file.buffer.toString('base64');
    const { sheetName, columnMapping } = this.parseMappingBody(body);

    return firstValueFrom(
      this.userClient
        .send<ImportJobResponse>(USER_ADMIN_PATTERNS.IMPORT.STAGE, {
          actor,
          type: ImportJobType.STUDENTS,
          fileName: file.originalname,
          fileContentBase64,
          ...(sheetName ? { sheetName } : {}),
          ...(columnMapping ? { columnMapping } : {}),
        })
        .pipe(timeout(this.stageTimeoutMs)),
    );
  }

  @Post('teachers')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: defaultMaxFileSize,
      },
    }),
  )
  async stageTeachers(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body?: any,
  ): Promise<ImportJobResponse> {
    validateImportFile(file);

    const actor: ActorContext = { userId: user.userId, role: user.role };
    const fileContentBase64 = file.buffer.toString('base64');
    const { sheetName, columnMapping } = this.parseMappingBody(body);

    return firstValueFrom(
      this.userClient
        .send<ImportJobResponse>(USER_ADMIN_PATTERNS.IMPORT.STAGE, {
          actor,
          type: ImportJobType.TEACHERS,
          fileName: file.originalname,
          fileContentBase64,
          ...(sheetName ? { sheetName } : {}),
          ...(columnMapping ? { columnMapping } : {}),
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
      this.userClient
        .send<PaginatedResult<ImportJobResponse>>(
          USER_ADMIN_PATTERNS.IMPORT.LIST_JOBS,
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
      this.userClient
        .send<ImportJobResponse>(USER_ADMIN_PATTERNS.IMPORT.GET_JOB, {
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
      this.userClient
        .send<ImportJobSummary>(USER_ADMIN_PATTERNS.IMPORT.SUMMARY, {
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
      this.userClient
        .send<PaginatedResult<ImportRowResponse>>(
          USER_ADMIN_PATTERNS.IMPORT.LIST_ROWS,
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
      this.userClient
        .send<ImportRowResponse>(USER_ADMIN_PATTERNS.IMPORT.UPDATE_ROW, {
          jobId: id,
          rowId,
          fields: dto.fields,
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
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ImportRowResponse>(USER_ADMIN_PATTERNS.IMPORT.REMOVE_ROW, {
          jobId: id,
          rowId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/rows/remove-errors')
  async removeErrorRows(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ removedCount: number; job: ImportJobResponse }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<{ removedCount: number; job: ImportJobResponse }>(
          USER_ADMIN_PATTERNS.IMPORT.REMOVE_ERROR_ROWS,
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
    @Body() dto: CommitImportDto,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ImportJobResponse>(USER_ADMIN_PATTERNS.IMPORT.COMMIT, {
          jobId: id,
          skipErrorRows: dto.skipErrorRows,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/cancel')
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportJobResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ImportJobResponse>(USER_ADMIN_PATTERNS.IMPORT.CANCEL, {
          jobId: id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/credentials/retrieve')
  @Header('Cache-Control', 'no-store')
  async retrieveCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RetrieveImportCredentialsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<RetrieveImportCredentialsResponse>(
          USER_ADMIN_PATTERNS.IMPORT.RETRIEVE_CREDENTIALS,
          {
            jobId: id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
