import {
  Controller,
  Get,
  Inject,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_REPORT_PATTERNS,
  ActorContext,
  ReportAdminOverviewResponse,
  ReportBatchSubjectResponse,
  ReportExportCsvResponse,
  ReportLateMarkedLecturesResponse,
  ReportPerLectureResponse,
  ReportShortageResponse,
  ReportUnmarkedLecturesResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  AdminReportExportQueryDto,
  AdminReportFilterQueryDto,
} from './dto/report.dto';

@Controller('admin/reports')
export class ReportController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get('overview')
  async getOverviewReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportAdminOverviewResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportAdminOverviewResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_OVERVIEW,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('lectures')
  async getLecturesReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportPerLectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportPerLectureResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_LECTURES,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('batches')
  async getBatchesReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportBatchSubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportBatchSubjectResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_BATCHES,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('shortage')
  async getShortageReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportShortageResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportShortageResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_SHORTAGE,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('unmarked')
  async getUnmarkedReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportUnmarkedLecturesResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportUnmarkedLecturesResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_UNMARKED,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('late-marked')
  async getLateMarkedReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportFilterQueryDto,
  ): Promise<ReportLateMarkedLecturesResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ReportLateMarkedLecturesResponse>(
          ACADEMIC_REPORT_PATTERNS.ADMIN_LATE_MARKED,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('export')
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AdminReportExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const result = await firstValueFrom(
      this.academicClient
        .send<ReportExportCsvResponse>(ACADEMIC_REPORT_PATTERNS.EXPORT_CSV, {
          ...query,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );

    res.setHeader('Content-Type', result.contentType || 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    return result.csvContent;
  }
}
