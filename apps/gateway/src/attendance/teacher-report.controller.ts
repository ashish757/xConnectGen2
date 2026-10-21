import {
  Controller,
  Get,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  ReportBatchSubjectResponse,
  ReportLateMarkedLecturesResponse,
  ReportPerLectureResponse,
  ReportShortageResponse,
  ReportUnmarkedLecturesResponse,
  Role,
} from '@xconnect/contracts';
import { TeacherReportGatewayService } from './teacher-report.service';
import { TeacherReportFilterQueryDto } from './dto/teacher-report-filter-query.dto';
import { TeacherReportExportQueryDto } from './dto/teacher-report-export-query.dto';

@Roles(Role.TEACHER)
@Controller('teacher/reports')
export class TeacherReportController {
  constructor(
    private readonly teacherReportService: TeacherReportGatewayService,
  ) {}

  @Get('lectures')
  async getLecturesReport(
    @Query() query: TeacherReportFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportPerLectureResponse> {
    return this.teacherReportService.getLecturesReport(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('batches')
  async getBatchesReport(
    @Query() query: TeacherReportFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportBatchSubjectResponse> {
    return this.teacherReportService.getBatchesReport(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('shortage')
  async getShortageReport(
    @Query() query: TeacherReportFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportShortageResponse> {
    return this.teacherReportService.getShortageReport(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('unmarked')
  async getUnmarkedReport(
    @Query() query: TeacherReportFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportUnmarkedLecturesResponse> {
    return this.teacherReportService.getUnmarkedReport(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('late-marked')
  async getLateMarkedReport(
    @Query() query: TeacherReportFilterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportLateMarkedLecturesResponse> {
    return this.teacherReportService.getLateMarkedReport(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('export')
  async exportCsv(
    @Query() query: TeacherReportExportQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const result = await this.teacherReportService.exportCsv(query, {
      userId: user.userId,
      role: user.role,
    });

    res.setHeader('Content-Type', result.contentType || 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    return result.csvContent;
  }
}
