import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ACADEMIC_REPORT_PATTERNS,
  ActorContext,
  ReportBatchSubjectResponse,
  ReportExportCsvResponse,
  ReportLateMarkedLecturesResponse,
  ReportPerLectureResponse,
  ReportShortageResponse,
  ReportUnmarkedLecturesResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { TeacherReportFilterQueryDto } from './dto/teacher-report-filter-query.dto';
import { TeacherReportExportQueryDto } from './dto/teacher-report-export-query.dto';

@Injectable()
export class TeacherReportGatewayService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async getLecturesReport(
    query: TeacherReportFilterQueryDto,
    actor: ActorContext,
  ): Promise<ReportPerLectureResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportPerLectureResponse>(
          ACADEMIC_REPORT_PATTERNS.TEACHER_LECTURES,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getBatchesReport(
    query: TeacherReportFilterQueryDto,
    actor: ActorContext,
  ): Promise<ReportBatchSubjectResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportBatchSubjectResponse>(
          ACADEMIC_REPORT_PATTERNS.TEACHER_BATCHES,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getShortageReport(
    query: TeacherReportFilterQueryDto,
    actor: ActorContext,
  ): Promise<ReportShortageResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportShortageResponse>(
          ACADEMIC_REPORT_PATTERNS.TEACHER_SHORTAGE,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getUnmarkedReport(
    query: TeacherReportFilterQueryDto,
    actor: ActorContext,
  ): Promise<ReportUnmarkedLecturesResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportUnmarkedLecturesResponse>(
          ACADEMIC_REPORT_PATTERNS.TEACHER_UNMARKED,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getLateMarkedReport(
    query: TeacherReportFilterQueryDto,
    actor: ActorContext,
  ): Promise<ReportLateMarkedLecturesResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportLateMarkedLecturesResponse>(
          ACADEMIC_REPORT_PATTERNS.TEACHER_LATE_MARKED,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async exportCsv(
    query: TeacherReportExportQueryDto,
    actor: ActorContext,
  ): Promise<ReportExportCsvResponse> {
    return firstValueFrom(
      this.academicClient
        .send<ReportExportCsvResponse>(ACADEMIC_REPORT_PATTERNS.EXPORT_CSV, {
          actor,
          ...query,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
