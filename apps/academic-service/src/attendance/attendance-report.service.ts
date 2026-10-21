import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  CatalogRosterResponse,
  ErrorCode,
  ReportAdminOverviewResponse,
  ReportBatchSubjectItem,
  ReportBatchSubjectResponse,
  ReportExportCsvPayload,
  ReportExportCsvResponse,
  ReportFilterPayload,
  ReportLateMarkedLectureItem,
  ReportLateMarkedLecturesResponse,
  ReportPerLectureItem,
  ReportPerLectureResponse,
  ReportShortageResponse,
  ReportShortageStudentItem,
  ReportType,
  ReportUnmarkedLectureItem,
  ReportUnmarkedLecturesResponse,
  Role,
  SERVICES,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { ClockService } from '../clock/clock.service';
import { AttendancePolicyService } from './attendance-policy.service';
import {
  calculateAttendancePercentage,
  AttendanceCounts,
} from './attendance-calculation';
import { buildCsvRow } from './csv-sanitizer';

@Injectable()
export class AttendanceReportService {
  private readonly logger = new Logger(AttendanceReportService.name);
  private readonly maxExportBytes = 5 * 1024 * 1024; // 5 MB

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly policyService: AttendancePolicyService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {}

  /**
   * Enforces role access and derives the effective teacherId scope.
   */
  private resolveScope(actor: ActorContext, requestedTeacherId?: string): {
    teacherId?: string;
  } {
    if (actor.role === Role.TEACHER) {
      // Teachers can ONLY see their own lectures
      return { teacherId: actor.userId };
    }

    if (actor.role === Role.SUPER_ADMIN) {
      // Admins can query any specific teacher or across all teachers
      return { teacherId: requestedTeacherId || undefined };
    }

    throw new RpcException({
      code: ErrorCode.FORBIDDEN,
      message: 'Only teachers and admins can access attendance reports',
    });
  }

  /**
   * Validates date range constraints (<= 366 days) and provides defaults.
   */
  private resolveDateRange(startDate?: string, endDate?: string): {
    start: string;
    end: string;
  } {
    const todayIst = this.clockService.nowIst();
    const end = endDate || todayIst.toISODate()!;
    const start = startDate || todayIst.minus({ days: 30 }).toISODate()!;

    if (start > end) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'startDate must be before or equal to endDate',
      });
    }

    const startDt = DateTime.fromISO(start, { zone: 'utc' });
    const endDt = DateTime.fromISO(end, { zone: 'utc' });
    const diffDays = endDt.diff(startDt, 'days').days;

    if (diffDays > 366) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Date range cannot exceed 366 days',
      });
    }

    return { start, end };
  }

  /**
   * Per-lecture attendance summary using SQL aggregates.
   */
  async getLectureSummary(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportPerLectureResponse> {
    const { teacherId } = this.resolveScope(actor, payload.teacherId);
    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);
    const policy = await this.policyService.getPolicy();

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));
    const offset = (page - 1) * pageSize;

    // Conditions
    const params: any[] = [start, end];
    let whereSql = `
      WHERE l.status = 'SCHEDULED'
        AND l."lectureDate" >= $1::date AND l."lectureDate" <= $2::date
    `;

    if (teacherId) {
      params.push(teacherId);
      whereSql += ` AND l."teacherId" = $${params.length}`;
    }
    if (payload.batchId) {
      params.push(payload.batchId);
      whereSql += ` AND l."batchId" = $${params.length}`;
    }
    if (payload.subjectCode) {
      params.push(payload.subjectCode);
      whereSql += ` AND l."subjectCode" = $${params.length}`;
    }

    // Total count query
    const countQuery = `
      SELECT COUNT(DISTINCT l.id)::int as count
      FROM academic.lectures l
      INNER JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      ${whereSql}
    `;
    const countRes: any[] = await this.prisma.$queryRawUnsafe(countQuery, ...params);
    const total = countRes[0]?.count || 0;

    // Data query with SQL aggregates
    params.push(pageSize, offset);
    const dataQuery = `
      SELECT 
        l.id as "lectureId",
        l."lectureDate"::text as "lectureDate",
        l."periodNumber"::int as "periodNumber",
        l."batchId" as "batchId",
        l."batchCode" as "batchCode",
        l."subGroupKey" as "subGroupKey",
        l."subjectCode" as "subjectCode",
        l."subjectName" as "subjectName",
        l."teacherId" as "teacherId",
        l."teacherName" as "teacherName",
        s."firstMarkedAt"::text as "firstMarkedAt",
        COUNT(r.id)::int as "totalRecords",
        COUNT(CASE WHEN r.status = 'PRESENT' THEN 1 END)::int as "presentCount",
        COUNT(CASE WHEN r.status = 'ABSENT' THEN 1 END)::int as "absentCount",
        COUNT(CASE WHEN r.status = 'EXEMPT' THEN 1 END)::int as "exemptCount",
        COUNT(CASE WHEN r.status = 'LEAVE' THEN 1 END)::int as "leaveCount"
      FROM academic.lectures l
      INNER JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      LEFT JOIN academic.attendance_records r ON r."sessionId" = s.id
      ${whereSql}
      GROUP BY l.id, s.id, s."firstMarkedAt"
      ORDER BY l."lectureDate" DESC, l."periodNumber" ASC
      LIMIT $${params.length - 1} OFFSET $${params.length};
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(dataQuery, ...params);

    const items: ReportPerLectureItem[] = rows.map((r) => {
      const counts: AttendanceCounts = {
        present: r.presentCount || 0,
        absent: r.absentCount || 0,
        exempt: r.exemptCount || 0,
        leave: r.leaveCount || 0,
      };
      const calc = calculateAttendancePercentage(counts, policy);

      return {
        lectureId: r.lectureId,
        lectureDate: r.lectureDate,
        periodNumber: r.periodNumber,
        batchId: r.batchId,
        batchCode: r.batchCode,
        subGroupKey: r.subGroupKey,
        subjectCode: r.subjectCode,
        subjectName: r.subjectName,
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        firstMarkedAt: r.firstMarkedAt,
        totalStudents: r.totalRecords || 0,
        present: counts.present,
        absent: counts.absent,
        exempt: counts.exempt,
        leave: counts.leave,
        percentage: calc.percentage,
      };
    });

    return { total, page, pageSize, items };
  }

  /**
   * Per-batch and subject attendance summary using SQL aggregates.
   */
  async getBatchSubjectSummary(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportBatchSubjectResponse> {
    const { teacherId } = this.resolveScope(actor, payload.teacherId);
    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);
    const policy = await this.policyService.getPolicy();

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const params: any[] = [start, end];
    let whereSql = `
      WHERE l.status = 'SCHEDULED'
        AND l."lectureDate" >= $1::date AND l."lectureDate" <= $2::date
    `;

    if (teacherId) {
      params.push(teacherId);
      whereSql += ` AND l."teacherId" = $${params.length}`;
    }
    if (payload.batchId) {
      params.push(payload.batchId);
      whereSql += ` AND l."batchId" = $${params.length}`;
    }
    if (payload.subjectCode) {
      params.push(payload.subjectCode);
      whereSql += ` AND l."subjectCode" = $${params.length}`;
    }

    // Count query
    const countQuery = `
      SELECT COUNT(DISTINCT (l."batchId" || '_' || l."subjectCode" || '_' || l."teacherId"))::int as count
      FROM academic.lectures l
      INNER JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      ${whereSql}
    `;
    const countRes: any[] = await this.prisma.$queryRawUnsafe(countQuery, ...params);
    const total = countRes[0]?.count || 0;

    // Data query
    params.push(pageSize, offset);
    const dataQuery = `
      SELECT 
        l."batchId" as "batchId",
        l."batchCode" as "batchCode",
        l."subjectCode" as "subjectCode",
        l."subjectName" as "subjectName",
        l."teacherId" as "teacherId",
        l."teacherName" as "teacherName",
        COUNT(DISTINCT s.id)::int as "markedLecturesCount",
        COUNT(r.id)::int as "totalStudentsCount",
        COUNT(CASE WHEN r.status = 'PRESENT' THEN 1 END)::int as "presentCount",
        COUNT(CASE WHEN r.status = 'ABSENT' THEN 1 END)::int as "absentCount",
        COUNT(CASE WHEN r.status = 'EXEMPT' THEN 1 END)::int as "exemptCount",
        COUNT(CASE WHEN r.status = 'LEAVE' THEN 1 END)::int as "leaveCount"
      FROM academic.lectures l
      INNER JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      LEFT JOIN academic.attendance_records r ON r."sessionId" = s.id
      ${whereSql}
      GROUP BY l."batchId", l."batchCode", l."subjectCode", l."subjectName", l."teacherId", l."teacherName"
      ORDER BY l."batchCode" ASC, l."subjectCode" ASC
      LIMIT $${params.length - 1} OFFSET $${params.length};
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(dataQuery, ...params);

    const items: ReportBatchSubjectItem[] = rows.map((r) => {
      const counts: AttendanceCounts = {
        present: r.presentCount || 0,
        absent: r.absentCount || 0,
        exempt: r.exemptCount || 0,
        leave: r.leaveCount || 0,
      };
      const calc = calculateAttendancePercentage(counts, policy);

      return {
        batchId: r.batchId,
        batchCode: r.batchCode,
        subjectCode: r.subjectCode,
        subjectName: r.subjectName,
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        markedLecturesCount: r.markedLecturesCount || 0,
        totalStudentsCount: r.totalStudentsCount || 0,
        presentCount: counts.present,
        absentCount: counts.absent,
        exemptCount: counts.exempt,
        leaveCount: counts.leave,
        averagePercentage: calc.percentage,
      };
    });

    return { total, page, pageSize, items };
  }

  /**
   * Shortage list report: students below the policy minimum percentage.
   */
  async getShortageReport(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportShortageResponse> {
    const { teacherId } = this.resolveScope(actor, payload.teacherId);
    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);
    const policy = await this.policyService.getPolicy();

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));

    const params: any[] = [start, end];
    let whereSql = `
      WHERE l.status = 'SCHEDULED'
        AND l."lectureDate" >= $1::date AND l."lectureDate" <= $2::date
    `;

    if (teacherId) {
      params.push(teacherId);
      whereSql += ` AND l."teacherId" = $${params.length}`;
    }
    if (payload.batchId) {
      params.push(payload.batchId);
      whereSql += ` AND l."batchId" = $${params.length}`;
    }
    if (payload.subjectCode) {
      params.push(payload.subjectCode);
      whereSql += ` AND l."subjectCode" = $${params.length}`;
    }

    const query = `
      SELECT 
        r."studentId" as "studentId",
        l."batchId" as "batchId",
        l."batchCode" as "batchCode",
        l."subjectCode" as "subjectCode",
        l."subjectName" as "subjectName",
        l."teacherId" as "teacherId",
        l."teacherName" as "teacherName",
        COUNT(CASE WHEN r.status = 'PRESENT' THEN 1 END)::int as "presentCount",
        COUNT(CASE WHEN r.status = 'ABSENT' THEN 1 END)::int as "absentCount",
        COUNT(CASE WHEN r.status = 'EXEMPT' THEN 1 END)::int as "exemptCount",
        COUNT(CASE WHEN r.status = 'LEAVE' THEN 1 END)::int as "leaveCount"
      FROM academic.attendance_records r
      INNER JOIN academic.attendance_sessions s ON s.id = r."sessionId"
      INNER JOIN academic.lectures l ON l.id = s."lectureId"
      ${whereSql}
      GROUP BY r."studentId", l."batchId", l."batchCode", l."subjectCode", l."subjectName", l."teacherId", l."teacherName";
    `;

    const rawRows: any[] = await this.prisma.$queryRawUnsafe(query, ...params);

    // Calculate percentages and filter below minimum
    const shortageCandidates: any[] = [];
    const batchIdsToFetch = new Set<string>();

    for (const r of rawRows) {
      const counts: AttendanceCounts = {
        present: r.presentCount || 0,
        absent: r.absentCount || 0,
        exempt: r.exemptCount || 0,
        leave: r.leaveCount || 0,
      };
      const calc = calculateAttendancePercentage(counts, policy);

      if (calc.belowMinimum) {
        shortageCandidates.push({
          ...r,
          totalCounted: calc.totalCounted,
          percentage: calc.percentage,
          belowMinimum: true,
        });
        batchIdsToFetch.add(r.batchId);
      }
    }

    // Resolve student names and admission numbers without personal contact info
    const studentInfoMap = new Map<
      string,
      { name: string; admissionNumber: string }
    >();

    for (const bId of Array.from(batchIdsToFetch)) {
      try {
        const rosterRes = await firstValueFrom(
          this.userClient
            .send<CatalogRosterResponse>(USER_CATALOG_PATTERNS.ROSTER.GET, {
              actor,
              batchId: bId,
            })
            .pipe(timeout(3000)),
        );
        if (rosterRes?.students) {
          for (const s of rosterRes.students) {
            studentInfoMap.set(s.studentId, {
              name: s.name,
              admissionNumber: s.admissionNumber,
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(`Failed to fetch roster for batch ${bId}: ${err.message}`);
      }
    }

    // Sort by lowest percentage first
    shortageCandidates.sort((a, b) => a.percentage - b.percentage);

    const total = shortageCandidates.length;
    const paginated = shortageCandidates.slice(
      (page - 1) * pageSize,
      page * pageSize,
    );

    const items: ReportShortageStudentItem[] = paginated.map((r) => {
      const studentInfo = studentInfoMap.get(r.studentId);
      return {
        studentId: r.studentId,
        admissionNumber: studentInfo?.admissionNumber || 'N/A',
        studentName: studentInfo?.name || 'Unknown Student',
        batchId: r.batchId,
        batchCode: r.batchCode,
        subjectCode: r.subjectCode,
        subjectName: r.subjectName,
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        present: r.presentCount,
        absent: r.absentCount,
        exempt: r.exemptCount,
        leave: r.leaveCount,
        totalCounted: r.totalCounted,
        percentage: r.percentage,
        belowMinimum: true,
      };
    });

    return {
      total,
      page,
      pageSize,
      minimumPercentage: policy.minimumPercentage,
      items,
    };
  }

  /**
   * Unmarked scheduled lectures in date range.
   */
  async getUnmarkedLectures(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportUnmarkedLecturesResponse> {
    const { teacherId } = this.resolveScope(actor, payload.teacherId);
    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const params: any[] = [start, end];
    let whereSql = `
      WHERE l.status = 'SCHEDULED'
        AND s.id IS NULL
        AND l."lectureDate" >= $1::date AND l."lectureDate" <= $2::date
    `;

    if (teacherId) {
      params.push(teacherId);
      whereSql += ` AND l."teacherId" = $${params.length}`;
    }
    if (payload.batchId) {
      params.push(payload.batchId);
      whereSql += ` AND l."batchId" = $${params.length}`;
    }
    if (payload.subjectCode) {
      params.push(payload.subjectCode);
      whereSql += ` AND l."subjectCode" = $${params.length}`;
    }

    const countQuery = `
      SELECT COUNT(l.id)::int as count
      FROM academic.lectures l
      LEFT JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      ${whereSql}
    `;
    const countRes: any[] = await this.prisma.$queryRawUnsafe(countQuery, ...params);
    const total = countRes[0]?.count || 0;

    params.push(pageSize, offset);
    const dataQuery = `
      SELECT 
        l.id as "lectureId",
        l."lectureDate"::text as "lectureDate",
        l."periodNumber"::int as "periodNumber",
        l."batchId" as "batchId",
        l."batchCode" as "batchCode",
        l."subGroupKey" as "subGroupKey",
        l."subjectCode" as "subjectCode",
        l."subjectName" as "subjectName",
        l."teacherId" as "teacherId",
        l."teacherName" as "teacherName"
      FROM academic.lectures l
      LEFT JOIN academic.attendance_sessions s ON s."lectureId" = l.id
      ${whereSql}
      ORDER BY l."lectureDate" DESC, l."periodNumber" ASC
      LIMIT $${params.length - 1} OFFSET $${params.length};
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(dataQuery, ...params);

    const items: ReportUnmarkedLectureItem[] = rows.map((r) => ({
      lectureId: r.lectureId,
      lectureDate: r.lectureDate,
      periodNumber: r.periodNumber,
      batchId: r.batchId,
      batchCode: r.batchCode,
      subGroupKey: r.subGroupKey,
      subjectCode: r.subjectCode,
      subjectName: r.subjectName,
      teacherId: r.teacherId,
      teacherName: r.teacherName,
    }));

    return { total, page, pageSize, items };
  }

  /**
   * Late-marked lectures (first marked on a day later than the lecture date).
   */
  async getLateMarkedLectures(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportLateMarkedLecturesResponse> {
    const { teacherId } = this.resolveScope(actor, payload.teacherId);
    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);

    const page = Math.max(1, payload.page || 1);
    const pageSize = Math.min(100, Math.max(1, payload.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const params: any[] = [start, end];
    let whereSql = `
      WHERE (s."firstMarkedAt" AT TIME ZONE 'Asia/Kolkata')::date > s."lectureDate"
        AND l."lectureDate" >= $1::date AND l."lectureDate" <= $2::date
    `;

    if (teacherId) {
      params.push(teacherId);
      whereSql += ` AND l."teacherId" = $${params.length}`;
    }
    if (payload.batchId) {
      params.push(payload.batchId);
      whereSql += ` AND l."batchId" = $${params.length}`;
    }
    if (payload.subjectCode) {
      params.push(payload.subjectCode);
      whereSql += ` AND l."subjectCode" = $${params.length}`;
    }

    const countQuery = `
      SELECT COUNT(s.id)::int as count
      FROM academic.attendance_sessions s
      INNER JOIN academic.lectures l ON l.id = s."lectureId"
      ${whereSql}
    `;
    const countRes: any[] = await this.prisma.$queryRawUnsafe(countQuery, ...params);
    const total = countRes[0]?.count || 0;

    params.push(pageSize, offset);
    const dataQuery = `
      SELECT 
        l.id as "lectureId",
        l."lectureDate"::text as "lectureDate",
        l."periodNumber"::int as "periodNumber",
        l."batchId" as "batchId",
        l."batchCode" as "batchCode",
        l."subGroupKey" as "subGroupKey",
        l."subjectCode" as "subjectCode",
        l."subjectName" as "subjectName",
        l."teacherId" as "teacherId",
        l."teacherName" as "teacherName",
        s."firstMarkedAt"::text as "firstMarkedAt",
        ((s."firstMarkedAt" AT TIME ZONE 'Asia/Kolkata')::date - s."lectureDate")::int as "delayDays"
      FROM academic.attendance_sessions s
      INNER JOIN academic.lectures l ON l.id = s."lectureId"
      ${whereSql}
      ORDER BY s."firstMarkedAt" DESC
      LIMIT $${params.length - 1} OFFSET $${params.length};
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(dataQuery, ...params);

    const items: ReportLateMarkedLectureItem[] = rows.map((r) => ({
      lectureId: r.lectureId,
      lectureDate: r.lectureDate,
      periodNumber: r.periodNumber,
      batchId: r.batchId,
      batchCode: r.batchCode,
      subGroupKey: r.subGroupKey,
      subjectCode: r.subjectCode,
      subjectName: r.subjectName,
      teacherId: r.teacherId,
      teacherName: r.teacherName,
      firstMarkedAt: r.firstMarkedAt,
      delayDays: r.delayDays,
    }));

    return { total, page, pageSize, items };
  }

  /**
   * Admin college-wide overview report across all batches.
   */
  async getAdminOverview(
    actor: ActorContext,
    payload: Omit<ReportFilterPayload, 'actor'>,
  ): Promise<ReportAdminOverviewResponse> {
    if (actor.role !== Role.SUPER_ADMIN) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Only super admins can access college-wide overview report',
      });
    }

    const { start, end } = this.resolveDateRange(payload.startDate, payload.endDate);
    const policy = await this.policyService.getPolicy();

    // 1. Total scheduled lectures
    const totalScheduled = await this.prisma.lecture.count({
      where: {
        status: 'SCHEDULED',
        lectureDate: {
          gte: new Date(`${start}T00:00:00.000Z`),
          lte: new Date(`${end}T00:00:00.000Z`),
        },
      },
    });

    // 2. Total marked sessions
    const totalMarked = await this.prisma.attendanceSession.count({
      where: {
        lectureDate: {
          gte: new Date(`${start}T00:00:00.000Z`),
          lte: new Date(`${end}T00:00:00.000Z`),
        },
      },
    });

    const totalUnmarked = Math.max(0, totalScheduled - totalMarked);

    // 3. Total late marked
    const lateQuery = `
      SELECT COUNT(s.id)::int as count
      FROM academic.attendance_sessions s
      WHERE (s."firstMarkedAt" AT TIME ZONE 'Asia/Kolkata')::date > s."lectureDate"
        AND s."lectureDate" >= $1::date AND s."lectureDate" <= $2::date;
    `;
    const lateRes: any[] = await this.prisma.$queryRawUnsafe(lateQuery, start, end);
    const totalLateMarked = lateRes[0]?.count || 0;

    // 4. Overall attendance percentage
    const statsQuery = `
      SELECT 
        COUNT(CASE WHEN r.status = 'PRESENT' THEN 1 END)::int as "presentCount",
        COUNT(CASE WHEN r.status = 'ABSENT' THEN 1 END)::int as "absentCount",
        COUNT(CASE WHEN r.status = 'EXEMPT' THEN 1 END)::int as "exemptCount",
        COUNT(CASE WHEN r.status = 'LEAVE' THEN 1 END)::int as "leaveCount"
      FROM academic.attendance_records r
      INNER JOIN academic.attendance_sessions s ON s.id = r."sessionId"
      WHERE s."lectureDate" >= $1::date AND s."lectureDate" <= $2::date;
    `;
    const statsRes: any[] = await this.prisma.$queryRawUnsafe(statsQuery, start, end);
    const counts: AttendanceCounts = {
      present: statsRes[0]?.presentCount || 0,
      absent: statsRes[0]?.absentCount || 0,
      exempt: statsRes[0]?.exemptCount || 0,
      leave: statsRes[0]?.leaveCount || 0,
    };
    const overallCalc = calculateAttendancePercentage(counts, policy);

    // 5. Total distinct students in shortage
    const shortageRes = await this.getShortageReport(actor, {
      startDate: start,
      endDate: end,
      pageSize: 100,
    });
    const distinctShortageStudents = new Set(
      shortageRes.items.map((i) => i.studentId),
    ).size;

    return {
      startDate: start,
      endDate: end,
      totalScheduledLectures: totalScheduled,
      totalMarkedLectures: totalMarked,
      totalUnmarkedLectures: totalUnmarked,
      totalLateMarkedLectures: totalLateMarked,
      overallAttendancePercentage: overallCalc.percentage,
      totalStudentsInShortage: distinctShortageStudents,
    };
  }

  /**
   * Generates a neutralized CSV export with a 5MB size cap.
   * Includes student names and admission numbers, NEVER phone or email.
   */
  async exportCsv(
    actor: ActorContext,
    payload: Omit<ReportExportCsvPayload, 'actor'>,
  ): Promise<ReportExportCsvResponse> {
    const lines: string[] = [];
    const dateStr = this.clockService.nowIst().toISODate()!;
    let fileName = `attendance-${payload.reportType.toLowerCase()}-${dateStr}.csv`;

    switch (payload.reportType) {
      case ReportType.LECTURES: {
        const res = await this.getLectureSummary(actor, {
          ...payload,
          pageSize: 1000,
        });
        lines.push(
          buildCsvRow([
            'Lecture ID',
            'Date',
            'Period',
            'Batch',
            'Subgroup',
            'Subject Code',
            'Subject Name',
            'Teacher',
            'Total Students',
            'Present',
            'Absent',
            'Exempt',
            'Leave',
            'Percentage',
          ]),
        );
        for (const item of res.items) {
          lines.push(
            buildCsvRow([
              item.lectureId,
              item.lectureDate,
              item.periodNumber,
              item.batchCode,
              item.subGroupKey,
              item.subjectCode,
              item.subjectName,
              item.teacherName,
              item.totalStudents,
              item.present,
              item.absent,
              item.exempt,
              item.leave,
              `${item.percentage}%`,
            ]),
          );
        }
        break;
      }

      case ReportType.BATCHES: {
        const res = await this.getBatchSubjectSummary(actor, {
          ...payload,
          pageSize: 1000,
        });
        lines.push(
          buildCsvRow([
            'Batch',
            'Subject Code',
            'Subject Name',
            'Teacher',
            'Marked Lectures',
            'Total Student Records',
            'Present',
            'Absent',
            'Exempt',
            'Leave',
            'Average Percentage',
          ]),
        );
        for (const item of res.items) {
          lines.push(
            buildCsvRow([
              item.batchCode,
              item.subjectCode,
              item.subjectName,
              item.teacherName,
              item.markedLecturesCount,
              item.totalStudentsCount,
              item.presentCount,
              item.absentCount,
              item.exemptCount,
              item.leaveCount,
              `${item.averagePercentage}%`,
            ]),
          );
        }
        break;
      }

      case ReportType.SHORTAGE: {
        const res = await this.getShortageReport(actor, {
          ...payload,
          pageSize: 1000,
        });
        lines.push(
          buildCsvRow([
            'Admission Number',
            'Student Name',
            'Batch',
            'Subject Code',
            'Subject Name',
            'Teacher',
            'Attended (Present)',
            'Absent',
            'Total Counted',
            'Percentage',
            'Required Minimum',
            'Below Minimum',
          ]),
        );
        for (const item of res.items) {
          lines.push(
            buildCsvRow([
              item.admissionNumber,
              item.studentName,
              item.batchCode,
              item.subjectCode,
              item.subjectName,
              item.teacherName,
              item.present,
              item.absent,
              item.totalCounted,
              `${item.percentage}%`,
              `${res.minimumPercentage}%`,
              item.belowMinimum ? 'YES' : 'NO',
            ]),
          );
        }
        break;
      }

      case ReportType.UNMARKED: {
        const res = await this.getUnmarkedLectures(actor, {
          ...payload,
          pageSize: 1000,
        });
        lines.push(
          buildCsvRow([
            'Lecture ID',
            'Date',
            'Period',
            'Batch',
            'Subgroup',
            'Subject Code',
            'Subject Name',
            'Teacher',
          ]),
        );
        for (const item of res.items) {
          lines.push(
            buildCsvRow([
              item.lectureId,
              item.lectureDate,
              item.periodNumber,
              item.batchCode,
              item.subGroupKey,
              item.subjectCode,
              item.subjectName,
              item.teacherName,
            ]),
          );
        }
        break;
      }

      case ReportType.LATE_MARKED: {
        const res = await this.getLateMarkedLectures(actor, {
          ...payload,
          pageSize: 1000,
        });
        lines.push(
          buildCsvRow([
            'Lecture ID',
            'Lecture Date',
            'Period',
            'Batch',
            'Subgroup',
            'Subject Code',
            'Subject Name',
            'Teacher',
            'First Marked At',
            'Delay (Days)',
          ]),
        );
        for (const item of res.items) {
          lines.push(
            buildCsvRow([
              item.lectureId,
              item.lectureDate,
              item.periodNumber,
              item.batchCode,
              item.subGroupKey,
              item.subjectCode,
              item.subjectName,
              item.teacherName,
              item.firstMarkedAt,
              item.delayDays,
            ]),
          );
        }
        break;
      }

      default:
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Unknown report type: ${payload.reportType}`,
        });
    }

    let csvContent = lines.join('\r\n');
    const contentBytes = Buffer.byteLength(csvContent, 'utf-8');

    if (contentBytes > this.maxExportBytes) {
      this.logger.warn(`CSV export exceeds ${this.maxExportBytes} bytes, truncating.`);
      csvContent = csvContent.slice(0, this.maxExportBytes);
    }

    return {
      fileName,
      contentType: 'text/csv',
      csvContent,
    };
  }
}
