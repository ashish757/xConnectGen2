import { ActorContext } from './auth';
import { BatchGroup, SubGroup } from './admin';
import { LectureStatus, SlotKind } from './academic';

// ==========================================
// Enums
// ==========================================

export enum AttendanceRecordStatus {
  PRESENT = 'PRESENT',
  ABSENT = 'ABSENT',
  EXEMPT = 'EXEMPT',
  LEAVE = 'LEAVE',
}

export enum AttendanceState {
  UNMARKED = 'UNMARKED',
  MARKED_EDITABLE = 'MARKED_EDITABLE',
  LOCKED = 'LOCKED',
}

export enum LectureAttendanceSessionState {
  UNMARKED = 'UNMARKED',
  MARKED = 'MARKED',
  FINAL = 'FINAL',
}

// ==========================================
// Pattern Namespaces
// ==========================================

export const ACADEMIC_TEACHER_PATTERNS = {
  LECTURES_TODAY: 'academic.teacher.lectures.today',
  LECTURES_PENDING: 'academic.teacher.lectures.pending',
  LECTURES_RANGE: 'academic.teacher.lectures.range',
  LECTURE_ROSTER: 'academic.teacher.lecture.roster',
  MARK: 'academic.attendance.mark',
  EDIT: 'academic.attendance.edit',
} as const;

export const ACADEMIC_ATTENDANCE_PATTERNS = {
  STATUS_FOR_STUDENT: 'academic.attendance.status-for-student',
  STATUSES_FOR_LECTURE: 'academic.attendance.statuses-for-lecture',
} as const;

export const ACADEMIC_STUDENT_PATTERNS = {
  SUMMARY: 'academic.student.attendance.summary',
  CALENDAR: 'academic.student.attendance.calendar',
  LIST: 'academic.student.attendance.list',
  TIMETABLE_WEEK: 'academic.student.timetable.week',
} as const;

export const ACADEMIC_REPORT_PATTERNS = {
  TEACHER_LECTURES: 'academic.reports.teacher.lectures',
  TEACHER_BATCHES: 'academic.reports.teacher.batches',
  TEACHER_SHORTAGE: 'academic.reports.teacher.shortage',
  TEACHER_UNMARKED: 'academic.reports.teacher.unmarked',
  TEACHER_LATE_MARKED: 'academic.reports.teacher.late-marked',
  ADMIN_OVERVIEW: 'academic.reports.admin.overview',
  ADMIN_LECTURES: 'academic.reports.admin.lectures',
  ADMIN_BATCHES: 'academic.reports.admin.batches',
  ADMIN_SHORTAGE: 'academic.reports.admin.shortage',
  ADMIN_UNMARKED: 'academic.reports.admin.unmarked',
  ADMIN_LATE_MARKED: 'academic.reports.admin.late-marked',
  EXPORT_CSV: 'academic.reports.export.csv',
} as const;

export const ACADEMIC_INTERNAL_PATTERNS = {
  STUDENT_STATUS: 'academic.attendance.status-for-student',
  LECTURE_STATUSES: 'academic.attendance.statuses-for-lecture',
  VALIDATE_FOR_QUIZ: 'academic.lecture.validate-for-quiz',
} as const;

export const ACADEMIC_LECTURE_PATTERNS = {
  VALIDATE_FOR_QUIZ: 'academic.lecture.validate-for-quiz',
} as const;

export const ACADEMIC_ADMIN_ATTENDANCE_PATTERNS = {
  MARK: 'academic.admin.attendance.mark',
  EDIT: 'academic.admin.attendance.edit',
  HISTORY: 'academic.admin.attendance.history',
  POLICY_GET: 'academic.admin.attendance.policy.get',
  POLICY_UPDATE: 'academic.admin.attendance.policy.update',
} as const;

// ==========================================
// Attendance Policy Types
// ==========================================

export interface AttendancePolicyDto {
  id: string;
  exemptExcludedFromTotal: boolean;
  leaveCountsAsPresent: boolean;
  minimumPercentage: number;
  maxBackdateDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateAttendancePolicyPayload {
  actor: ActorContext;
  exemptExcludedFromTotal?: boolean;
  leaveCountsAsPresent?: boolean;
  minimumPercentage?: number;
  maxBackdateDays?: number;
}

// ==========================================
// Session & Record Types
// ==========================================

export interface AttendanceRecordItem {
  studentId: string;
  status: AttendanceRecordStatus;
}

export interface AttendanceSessionResponse {
  id: string;
  lectureId: string;
  batchId: string;
  subGroupKey: string;
  lectureDate: string;
  subjectCode: string;
  subjectName: string;
  periodNumber: number;
  markedByTeacherId: string;
  firstMarkedAt: string;
  lastEditedAt: string;
  version: number;
  editableUntil: string | null;
  records: Array<{
    id: string;
    studentId: string;
    status: AttendanceRecordStatus;
  }>;
}

export interface AttendanceEditLogItem {
  id: string;
  sessionId: string;
  studentId: string;
  oldStatus: AttendanceRecordStatus | null;
  newStatus: AttendanceRecordStatus;
  changedBy: string;
  changedByRole: string;
  reason?: string | null;
  changedAt: string;
}

// ==========================================
// Teacher Read Side Types (A10)
// ==========================================

export interface TeacherLectureItem {
  id: string;
  batchId: string;
  batchCode: string;
  batchGroup: BatchGroup;
  subGroupKey: string;
  subGroup: SubGroup | null;
  lectureDate: string;
  periodNumber: number;
  durationPeriods: number;
  startsAt: string;
  endsAt: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  room?: string | null;
  roomLabel?: string | null;
  kind: SlotKind;
  sectionPartition?: string | null;
  sectionCode?: string | null;
  blockId?: string | null;
  blockIndex?: number | null;
  blockSize?: number;
  status: LectureStatus;
  cancelReason?: string | null;
  attendanceState: AttendanceState;
  editableUntil?: string | null;
}

export interface TeacherLecturesTodayPayload {
  actor: ActorContext;
}

export interface TeacherLecturesPendingPayload {
  actor: ActorContext;
}

export interface TeacherLecturesRangePayload {
  actor: ActorContext;
  fromDate: string;
  toDate: string;
}

export interface LectureRosterStudentItem {
  id: string;
  name: string;
  admissionNumber: string;
  subGroup: SubGroup | null;
  status?: AttendanceRecordStatus;
}

export interface LectureRosterResponse {
  lecture: TeacherLectureItem;
  roster: LectureRosterStudentItem[];
  session?: {
    id: string;
    version: number;
    firstMarkedAt: string;
    lastEditedAt: string;
    editableUntil: string | null;
  } | null;
  unassignedStudentsWarningCount?: number;
}

// ==========================================
// Marking & Editing Payloads (A11)
// ==========================================

export interface MarkAttendancePayload {
  actor: ActorContext;
  lectureId: string;
  records: AttendanceRecordItem[];
}

export interface EditAttendanceChangeItem {
  studentId: string;
  status: AttendanceRecordStatus;
  reason?: string;
}

export interface EditAttendancePayload {
  actor: ActorContext;
  lectureId: string;
  expectedVersion: number;
  changes: EditAttendanceChangeItem[];
}

export interface AdminMarkAttendancePayload extends MarkAttendancePayload {
  reason: string;
}

export interface AdminEditAttendancePayload extends EditAttendancePayload {
  reason: string;
}

export interface AttendanceHistoryPayload {
  actor: ActorContext;
  lectureId: string;
}

// ==========================================
// Student Views Types (A12)
// ==========================================

export interface StudentAttendanceSummaryPayload {
  actor: ActorContext;
  startDate?: string;
  endDate?: string;
  semester?: string;
}

export interface StudentAttendanceCalendarPayload {
  actor: ActorContext;
  month: string;
}

export interface StudentAttendanceListPayload {
  actor: ActorContext;
  startDate?: string;
  endDate?: string;
  subjectCode?: string;
  page?: number;
  pageSize?: number;
}

export interface StudentTimetableWeekPayload {
  actor: ActorContext;
  weekStart?: string;
}

export interface StudentAttendanceSummarySubjectItem {
  subjectCode: string;
  subjectName: string;
  present: number;
  absent: number;
  exempt: number;
  leave: number;
  totalCounted: number;
  percentage: number;
  belowMinimum: boolean;
}

export interface StudentAttendanceSummaryResponse {
  studentId: string;
  overallPercentage: number;
  belowMinimum: boolean;
  minimumRequired: number;
  subjects: StudentAttendanceSummarySubjectItem[];
}

export interface StudentAttendanceCalendarDayItem {
  date: string;
  lectures: Array<{
    lectureId: string;
    periodNumber: number;
    subjectCode: string;
    subjectName: string;
    status: AttendanceRecordStatus;
  }>;
}

export interface StudentAttendanceCalendarResponse {
  month: string;
  days: StudentAttendanceCalendarDayItem[];
}

export interface StudentAttendanceListItem {
  lectureId: string;
  date: string;
  periodNumber: number;
  subjectCode: string;
  subjectName: string;
  teacherName: string;
  status: AttendanceRecordStatus;
}

export interface StudentAttendanceListResponse {
  total: number;
  page: number;
  pageSize: number;
  items: StudentAttendanceListItem[];
}

export interface StudentTimetableWeekLectureItem {
  lectureId: string;
  date: string;
  periodNumber: number;
  durationPeriods?: number;
  startsAt: string;
  endsAt: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string;
  room?: string | null;
  roomLabel?: string | null;
  kind: SlotKind;
  subGroup: SubGroup | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
  blockId?: string | null;
  blockIndex?: number | null;
  blockSize?: number | null;
  status: LectureStatus;
  cancelReason?: string | null;
  attendanceStatus?: AttendanceRecordStatus | null;
}

export interface StudentTimetableWeekResponse {
  weekStart: string;
  lectures: StudentTimetableWeekLectureItem[];
}

// ==========================================
// Notifier Interface
// ==========================================

export interface AttendanceChangedEvent {
  lectureId: string;
  batchId: string;
  subGroupKey: string;
  lectureDate: string;
  version: number;
  timestamp: string;
}

// ==========================================
// Reports Types (A13)
// ==========================================

export enum ReportType {
  LECTURES = 'LECTURES',
  BATCHES = 'BATCHES',
  SHORTAGE = 'SHORTAGE',
  UNMARKED = 'UNMARKED',
  LATE_MARKED = 'LATE_MARKED',
}

export interface ReportFilterPayload {
  actor: ActorContext;
  startDate?: string;
  endDate?: string;
  batchId?: string;
  subjectCode?: string;
  teacherId?: string;
  page?: number;
  pageSize?: number;
}

export interface ReportPerLectureItem {
  lectureId: string;
  lectureDate: string;
  periodNumber: number;
  batchId: string;
  batchCode: string;
  subGroupKey: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  firstMarkedAt?: string | null;
  totalStudents: number;
  present: number;
  absent: number;
  exempt: number;
  leave: number;
  percentage: number;
}

export interface ReportPerLectureResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ReportPerLectureItem[];
}

export interface ReportBatchSubjectItem {
  batchId: string;
  batchCode: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  markedLecturesCount: number;
  totalStudentsCount: number;
  presentCount: number;
  absentCount: number;
  exemptCount: number;
  leaveCount: number;
  averagePercentage: number;
}

export interface ReportBatchSubjectResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ReportBatchSubjectItem[];
}

export interface ReportShortageStudentItem {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  batchId: string;
  batchCode: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  present: number;
  absent: number;
  exempt: number;
  leave: number;
  totalCounted: number;
  percentage: number;
  belowMinimum: boolean;
}

export interface ReportShortageResponse {
  total: number;
  page: number;
  pageSize: number;
  minimumPercentage: number;
  items: ReportShortageStudentItem[];
}

export interface ReportUnmarkedLectureItem {
  lectureId: string;
  lectureDate: string;
  periodNumber: number;
  batchId: string;
  batchCode: string;
  subGroupKey: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
}

export interface ReportUnmarkedLecturesResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ReportUnmarkedLectureItem[];
}

export interface ReportLateMarkedLectureItem {
  lectureId: string;
  lectureDate: string;
  periodNumber: number;
  batchId: string;
  batchCode: string;
  subGroupKey: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  firstMarkedAt: string;
  delayDays: number;
}

export interface ReportLateMarkedLecturesResponse {
  total: number;
  page: number;
  pageSize: number;
  items: ReportLateMarkedLectureItem[];
}

export interface ReportAdminOverviewResponse {
  startDate: string;
  endDate: string;
  totalScheduledLectures: number;
  totalMarkedLectures: number;
  totalUnmarkedLectures: number;
  totalLateMarkedLectures: number;
  overallAttendancePercentage: number;
  totalStudentsInShortage: number;
}

export interface ReportExportCsvPayload {
  actor: ActorContext;
  reportType: ReportType;
  startDate?: string;
  endDate?: string;
  batchId?: string;
  subjectCode?: string;
  teacherId?: string;
}

export interface ReportExportCsvResponse {
  fileName: string;
  contentType: string;
  csvContent: string;
}

// ==========================================
// Internal Attendance Query Types (Task A15)
// ==========================================

export interface StudentLectureAttendanceStatusInput {
  lectureId: string;
  studentId: string;
  actor: ActorContext;
}

export interface StudentLectureAttendanceStatusResponse {
  lectureId: string;
  studentId: string;
  status: AttendanceRecordStatus | 'UNMARKED';
  sessionState: LectureAttendanceSessionState;
}

export interface LectureAttendanceStatusesInput {
  lectureId: string;
  actor: ActorContext;
}

export interface LectureAttendanceStatusesResponse {
  lectureId: string;
  sessionState: LectureAttendanceSessionState;
  statuses: Record<string, AttendanceRecordStatus>;
}


