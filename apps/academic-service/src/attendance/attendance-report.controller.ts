import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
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
  Role,
} from '@xconnect/contracts';
import { AttendanceReportService } from './attendance-report.service';
import { ReportFilterDto } from './dto/report-filter.dto';
import { ExportReportDto } from './dto/export-report.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@Controller()
export class AttendanceReportController {
  constructor(
    private readonly attendanceReportService: AttendanceReportService,
  ) {}

  // ==========================================
  // Teacher Reports
  // ==========================================

  @AllowedRoles(Role.TEACHER)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.TEACHER_LECTURES)
  async getTeacherLecturesReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportPerLectureResponse> {
    return this.attendanceReportService.getLectureSummary(actor, payload);
  }

  @AllowedRoles(Role.TEACHER)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.TEACHER_BATCHES)
  async getTeacherBatchesReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportBatchSubjectResponse> {
    return this.attendanceReportService.getBatchSubjectSummary(actor, payload);
  }

  @AllowedRoles(Role.TEACHER)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.TEACHER_SHORTAGE)
  async getTeacherShortageReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportShortageResponse> {
    return this.attendanceReportService.getShortageReport(actor, payload);
  }

  @AllowedRoles(Role.TEACHER)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.TEACHER_UNMARKED)
  async getTeacherUnmarkedReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportUnmarkedLecturesResponse> {
    return this.attendanceReportService.getUnmarkedLectures(actor, payload);
  }

  @AllowedRoles(Role.TEACHER)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.TEACHER_LATE_MARKED)
  async getTeacherLateMarkedReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportLateMarkedLecturesResponse> {
    return this.attendanceReportService.getLateMarkedLectures(actor, payload);
  }

  // ==========================================
  // Admin Reports
  // ==========================================

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_OVERVIEW)
  async getAdminOverviewReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportAdminOverviewResponse> {
    return this.attendanceReportService.getAdminOverview(actor, payload);
  }

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_LECTURES)
  async getAdminLecturesReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportPerLectureResponse> {
    return this.attendanceReportService.getLectureSummary(actor, payload);
  }

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_BATCHES)
  async getAdminBatchesReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportBatchSubjectResponse> {
    return this.attendanceReportService.getBatchSubjectSummary(actor, payload);
  }

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_SHORTAGE)
  async getAdminShortageReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportShortageResponse> {
    return this.attendanceReportService.getShortageReport(actor, payload);
  }

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_UNMARKED)
  async getAdminUnmarkedReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportUnmarkedLecturesResponse> {
    return this.attendanceReportService.getUnmarkedLectures(actor, payload);
  }

  @AllowedRoles(Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.ADMIN_LATE_MARKED)
  async getAdminLateMarkedReport(
    @Payload() payload: ReportFilterDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportLateMarkedLecturesResponse> {
    return this.attendanceReportService.getLateMarkedLectures(actor, payload);
  }

  // ==========================================
  // CSV Export
  // ==========================================

  @AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_REPORT_PATTERNS.EXPORT_CSV)
  async exportCsvReport(
    @Payload() payload: ExportReportDto,
    @Actor() actor: ActorContext,
  ): Promise<ReportExportCsvResponse> {
    return this.attendanceReportService.exportCsv(actor, payload);
  }
}
