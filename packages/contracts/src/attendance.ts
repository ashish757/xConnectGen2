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

export const ACADEMIC_STUDENT_PATTERNS = {
  SUMMARY: 'academic.student.attendance.summary',
  CALENDAR: 'academic.student.attendance.calendar',
  LIST: 'academic.student.attendance.list',
  TIMETABLE_WEEK: 'academic.student.timetable.week',
} as const;

export const ACADEMIC_REPORT_PATTERNS = {
  TEACHER_SUMMARY: 'academic.reports.teacher.summary',
  TEACHER_SHORTAGE: 'academic.reports.teacher.shortage',
  TEACHER_UNMARKED: 'academic.reports.teacher.unmarked',
  TEACHER_LATE_MARKED: 'academic.reports.teacher.late-marked',
  ADMIN_OVERVIEW: 'academic.reports.admin.overview',
  EXPORT_CSV: 'academic.reports.export.csv',
} as const;

export const ACADEMIC_INTERNAL_PATTERNS = {
  STUDENT_STATUS: 'academic.internal.attendance.student-status',
  LECTURE_STATUSES: 'academic.internal.attendance.lecture-statuses',
  VALIDATE_FOR_QUIZ: 'academic.internal.attendance.validate-for-quiz',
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
  kind: SlotKind;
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
  startsAt: string;
  endsAt: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string;
  kind: SlotKind;
  subGroup: SubGroup | null;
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
