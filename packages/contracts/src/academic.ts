import { BatchGroup, SubGroup } from './admin';
import { ActorContext } from './auth';
import { ShortBreakConfig } from './timing';

export enum TimetableStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

export enum SubjectType {
  THEORY = 'THEORY',
  LAB = 'LAB',
}

export enum SlotKind {
  LECTURE = 'LECTURE',
  LAB = 'LAB',
}

export enum LectureStatus {
  SCHEDULED = 'SCHEDULED',
  CANCELLED = 'CANCELLED',
}

export enum CancelReason {
  HOLIDAY = 'HOLIDAY',
  ADMIN = 'ADMIN',
  SHORTENED_DAY = 'SHORTENED_DAY',
  PATTERN_CHANGE = 'PATTERN_CHANGE',
}

export enum LectureSource {
  TEMPLATE = 'TEMPLATE',
  OVERRIDE = 'OVERRIDE',
  EXTRA = 'EXTRA',
}

export enum CalendarDayType {
  HOLIDAY = 'HOLIDAY',
  NO_CLASSES = 'NO_CLASSES',
  SHORTENED = 'SHORTENED',
}

export enum CalendarDayScopeKind {
  ALL = 'ALL',
  BATCH_GROUP = 'BATCH_GROUP',
  BATCHES = 'BATCHES',
}

// Message Patterns
export const ACADEMIC_ADMIN_PATTERNS = {
  DAY_SETTINGS: {
    GET: 'academic.admin.day-settings.get',
    UPDATE: 'academic.admin.day-settings.update',
  },
  GROUP_SUBJECTS: {
    GET: 'academic.admin.group-subjects.get',
    LIST_ALL: 'academic.admin.group-subjects.list-all',
    SET: 'academic.admin.group-subjects.set',
    ADD: 'academic.admin.group-subjects.add',
    SWAP: 'academic.admin.group-subjects.swap',
    REPORT_INVALID_SLOTS: 'academic.admin.group-subjects.report-invalid-slots',
  },
  SUBJECT: {
    CREATE: 'academic.admin.subject.create',
    LIST: 'academic.admin.subject.list',
    GET: 'academic.admin.subject.get',
    UPDATE: 'academic.admin.subject.update',
    SET_ACTIVE: 'academic.admin.subject.set-active',
  },
  TIMETABLE: {
    CREATE: 'academic.admin.timetable.create',
    UPDATE: 'academic.admin.timetable.update',
    DELETE: 'academic.admin.timetable.delete',
    GET: 'academic.admin.timetable.get',
    LIST: 'academic.admin.timetable.list',
    SET_STATUS: 'academic.admin.timetable.set-status',
    APPLY_FROM: 'academic.admin.timetable.apply-from',
    LIST_NEEDING_REVIEW: 'academic.admin.timetable.list-needing-review',
  },
  SLOT: {
    ADD: 'academic.admin.slot.add',
    UPDATE: 'academic.admin.slot.update',
    REMOVE: 'academic.admin.slot.remove',
    REPLACE_ALL: 'academic.admin.slot.replace-all',
  },
  LECTURE: {
    GENERATE_RANGE: 'academic.admin.lecture.generate-range',
    LIST: 'academic.admin.lecture.list',
    GET: 'academic.admin.lecture.get',
  },
  CALENDAR_DAY: {
    CREATE: 'academic.admin.calendar-day.create',
    REMOVE: 'academic.admin.calendar-day.remove',
    LIST: 'academic.admin.calendar-day.list',
    GET: 'academic.admin.calendar-day.get',
  },
  OVERRIDE: {
    CHANGE_TEACHER: 'academic.admin.override.change-teacher',
    CHANGE_SUBJECT: 'academic.admin.override.change-subject',
    CHANGE_ROOM: 'academic.admin.override.change-room',
    SWAP_LECTURES: 'academic.admin.override.swap-lectures',
    MOVE_LECTURE: 'academic.admin.override.move-lecture',
    CANCEL_LECTURE: 'academic.admin.override.cancel-lecture',
    ADD_EXTRA_LECTURE: 'academic.admin.override.add-extra-lecture',
    REVERT_DAY: 'academic.admin.override.revert-day',
  },
  IMPORT: {
    PREVIEW: 'academic.admin.import.preview',
    STAGE: 'academic.admin.import.stage',
    LIST_JOBS: 'academic.admin.import.list-jobs',
    GET_JOB: 'academic.admin.import.get-job',
    SUMMARY: 'academic.admin.import.summary',
    LIST_ROWS: 'academic.admin.import.list-rows',
    UPDATE_ROW: 'academic.admin.import.update-row',
    REMOVE_ROW: 'academic.admin.import.remove-row',
    REMOVE_ERROR_ROWS: 'academic.admin.import.remove-error-rows',
    COMMIT: 'academic.admin.import.commit',
    CANCEL: 'academic.admin.import.cancel',
    REVALIDATE: 'academic.admin.import.revalidate',
  },
  AUDIT: {
    LIST: 'academic.admin.audit.list',
    GET: 'academic.admin.audit.get',
  },
  ATTENDANCE: {
    MARK: 'academic.admin.attendance.mark',
    EDIT: 'academic.admin.attendance.edit',
    HISTORY: 'academic.admin.attendance.history',
    POLICY_GET: 'academic.admin.attendance.policy.get',
    POLICY_UPDATE: 'academic.admin.attendance.policy.update',
  },
} as const;

export const ACADEMIC_ADMIN_MESSAGES = ACADEMIC_ADMIN_PATTERNS;

export const ACADEMIC_CATALOG_PATTERNS = {
  SUBJECTS: {
    LIST: 'academic.catalog.subjects.list',
  },
  DAY_SETTINGS: {
    GET: 'academic.catalog.day-settings.get',
  },
  TIMETABLE: {
    GET_CURRENT: 'academic.catalog.timetable.get-current',
  },
  LECTURES: {
    LIST_BY_BATCH: 'academic.catalog.lectures.batch',
    LIST_BY_TEACHER: 'academic.catalog.lectures.teacher',
    GET: 'academic.catalog.lectures.get',
  },
  CALENDAR_DAYS: {
    LIST: 'academic.catalog.calendar-days.list',
  },
} as const;

// Bell Schedule Interfaces
export interface BellPeriodDto {
  periodNumber: number;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  lunchAfter?: boolean;
}

export interface BellPeriodItem extends BellPeriodDto {
  id?: string;
  lunchAfter: boolean;
}

export interface BellScheduleResponse {
  id: string;
  batchGroupId?: string;
  batchGroupName?: string;
  batchGroup?: BatchGroup;
  name: string;
  periods: BellPeriodItem[];
  createdAt: string;
  updatedAt: string;
}

export interface GetBellSchedulePayload {
  actor: ActorContext;
  batchGroupId?: string;
  batchGroup?: BatchGroup;
}

export interface ReplaceBellSchedulePayload {
  actor: ActorContext;
  batchGroupId?: string;
  batchGroup?: BatchGroup;
  periods: BellPeriodDto[];
}

export interface CopyBellSchedulePayload {
  actor: ActorContext;
  sourceGroupId: string;
  targetGroupId: string;
}

// Subject Interfaces
export interface SubjectResponse {
  id: string;
  code: string;
  name: string;
  shortName?: string | null;
  type: SubjectType;
  departmentId?: string;
  departmentCode?: string;
  departmentName?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSubjectPayload {
  actor: ActorContext;
  code: string;
  name: string;
  shortName?: string;
  type?: SubjectType;
  departmentId?: string;
}

export interface ListSubjectsPayload {
  actor: ActorContext;
  page?: number;
  pageSize?: number;
  search?: string;
  active?: boolean;
  departmentId?: string;
  groupId?: string;
  missingDepartment?: boolean;
  includeInactive?: boolean;
}

export interface ListSubjectsResponse {
  items: SubjectResponse[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GetSubjectPayload {
  actor: ActorContext;
  id: string;
}

export interface UpdateSubjectPayload {
  actor: ActorContext;
  id: string;
  name?: string;
  shortName?: string | null;
  type?: SubjectType;
  departmentId?: string;
  active?: boolean;
}

export interface SetSubjectActivePayload {
  actor: ActorContext;
  id: string;
  active: boolean;
}

// Catalog Interfaces
export interface CatalogSubjectItem {
  id: string;
  code: string;
  name: string;
  shortName?: string | null;
  type?: SubjectType;
  taughtByMe?: boolean;
}

export interface CatalogListSubjectsPayload {
  actor: ActorContext;
}

export interface CatalogListSubjectsResponse {
  items: CatalogSubjectItem[];
}

export interface CatalogGetBellSchedulePayload {
  actor: ActorContext;
  batchGroup?: BatchGroup;
}

// Timetable and Slot Interfaces
export interface TimetableSlotResponse {
  id: string;
  timetableId: string;
  dayOfWeek: number; // 1 (Mon) - 5 (Fri)
  periodNumber: number;
  durationPeriods: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  room?: string | null;
  roomLabel?: string | null;
  kind: SlotKind;
  subGroup?: SubGroup | null;
  subGroupKey: string; // 'ALL' | 'G1' | 'G2' or '<PARTITION>:<CODE>'
  sectionPartition?: string | null;
  sectionCode?: string | null;
  startTime?: string;
  endTime?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimetableResponse {
  id: string;
  batchId: string;
  batchCode: string;
  batchGroup?: BatchGroup;
  batchGroupId?: string;
  batchGroupName?: string;
  name: string;
  notes?: string | null;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null; // YYYY-MM-DD
  status: TimetableStatus;
  needsReview?: boolean;
  lunchAfterPeriod: number;
  slots: TimetableSlotResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateTimetablePayload {
  actor: ActorContext;
  batchId: string;
  name: string;
  notes?: string | null;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null; // YYYY-MM-DD
  lunchAfterPeriod?: number;
}

export interface UpdateTimetablePayload {
  actor: ActorContext;
  id: string;
  name?: string;
  notes?: string | null;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  lunchAfterPeriod?: number;
  applyFrom?: string; // YYYY-MM-DD
}

export interface GetTimetablePayload {
  actor: ActorContext;
  id: string;
}

export interface ListTimetablesPayload {
  actor: ActorContext;
  batchId?: string;
  status?: TimetableStatus;
  needsReview?: boolean;
  date?: string; // YYYY-MM-DD
  page?: number;
  pageSize?: number;
}

export interface ListTimetablesResponse {
  items: TimetableResponse[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SetTimetableStatusPayload {
  actor: ActorContext;
  id: string;
  status: TimetableStatus;
}

export interface SlotInputDto {
  dayOfWeek: number;
  periodNumber: number;
  durationPeriods?: number;
  subjectId: string;
  teacherId: string;
  room?: string;
  roomLabel?: string | null;
  kind: SlotKind;
  subGroup?: SubGroup | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
}

export interface AddSlotPayload {
  actor: ActorContext;
  timetableId: string;
  dayOfWeek: number;
  periodNumber: number;
  durationPeriods?: number;
  subjectId: string;
  teacherId: string;
  room?: string;
  roomLabel?: string | null;
  kind: SlotKind;
  subGroup?: SubGroup | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
}

export interface UpdateSlotPayload {
  actor: ActorContext;
  id: string;
  dayOfWeek?: number;
  periodNumber?: number;
  durationPeriods?: number;
  subjectId?: string;
  teacherId?: string;
  room?: string;
  roomLabel?: string | null;
  kind?: SlotKind;
  subGroup?: SubGroup | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
}

export interface RemoveSlotPayload {
  actor: ActorContext;
  id: string;
}

export interface ReplaceAllSlotsPayload {
  actor: ActorContext;
  timetableId: string;
  slots: SlotInputDto[];
}

export interface SlotConflictDetail {
  type: 'TEACHER_CONFLICT' | 'BATCH_CONFLICT';
  teacherId?: string;
  teacherName?: string;
  dayOfWeek: number;
  slot1: {
    timetableId: string;
    batchCode: string;
    periodNumber: number;
    timeRange: string;
    subjectCode: string;
  };
  slot2: {
    timetableId: string;
    batchCode: string;
    periodNumber: number;
    timeRange: string;
    subjectCode: string;
  };
  message: string;
}

export interface GetCatalogCurrentTimetablePayload {
  actor: ActorContext;
  batchId?: string;
}

// Lecture Interfaces
export interface LectureResponse {
  id: string;
  batchId: string;
  batchCode: string;
  batchGroup: BatchGroup;
  subGroupKey: string;
  subGroup?: SubGroup | null;
  sectionPartition?: string | null;
  sectionCode?: string | null;
  lectureDate: string; // YYYY-MM-DD
  periodNumber: number;
  durationPeriods: number;
  startsAt: string; // ISO UTC
  endsAt: string;   // ISO UTC
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  room?: string | null;
  roomLabel?: string | null;
  kind: SlotKind;
  status: LectureStatus;
  cancelReason?: CancelReason | null;
  source: LectureSource;
  timetableId?: string | null;
  slotId?: string | null;
  blockId?: string | null;
  blockIndex?: number | null;
  blockSize?: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateLecturesRangePayload {
  actor: ActorContext;
  batchId?: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
}

export interface GenerateLecturesResponse {
  createdCount: number;
  skippedCount: number;
  message: string;
}

export interface ApplyTimetableFromPayload {
  actor: ActorContext;
  timetableId: string;
  fromDate: string; // YYYY-MM-DD
}

export interface ApplyTimetableFromResponse {
  createdCount: number;
  updatedCount: number;
  cancelledCount: number;
  skippedOverrideCount: number;
  skippedAttendanceCount: number;
  skippedLectures: string[];
}

export interface ListLecturesPayload {
  actor: ActorContext;
  batchId?: string;
  teacherId?: string;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;   // YYYY-MM-DD
  status?: LectureStatus;
  page?: number;
  pageSize?: number;
}

export interface ListLecturesResponse {
  items: LectureResponse[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GetLecturePayload {
  actor: ActorContext;
  id: string;
}

export interface CatalogListBatchLecturesPayload {
  actor: ActorContext;
  batchId?: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
}

export interface CatalogListTeacherLecturesPayload {
  actor: ActorContext;
  teacherId?: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
}

// Calendar Day Interfaces
export interface CalendarDayResponse {
  id: string;
  date: string; // YYYY-MM-DD
  type: CalendarDayType;
  scopeKind: CalendarDayScopeKind;
  batchGroup: BatchGroup | null;
  batchIds: string[];
  shortenedAfterPeriod: number | null;
  reason: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCalendarDayPayload {
  actor: ActorContext;
  date: string; // YYYY-MM-DD
  type: CalendarDayType;
  scopeKind: CalendarDayScopeKind;
  batchGroup?: BatchGroup;
  batchIds?: string[];
  shortenedAfterPeriod?: number;
  reason?: string;
}

export interface RemoveCalendarDayPayload {
  actor: ActorContext;
  id: string;
}

export interface ListCalendarDaysPayload {
  actor: ActorContext;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;   // YYYY-MM-DD
  scopeKind?: CalendarDayScopeKind;
  page?: number;
  pageSize?: number;
}

export interface ListCalendarDaysResponse {
  items: CalendarDayResponse[];
  total: number;
  page: number;
  pageSize: number;
}

export interface GetCalendarDayPayload {
  actor: ActorContext;
  id: string;
}

export interface CatalogListCalendarDaysPayload {
  actor: ActorContext;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
}

// One-Day Override Interfaces
export interface OverrideChangeTeacherPayload {
  actor: ActorContext;
  lectureId: string;
  teacherId: string;
  reason?: string;
}

export interface OverrideChangeSubjectPayload {
  actor: ActorContext;
  lectureId: string;
  subjectId: string;
  reason?: string;
}

export interface OverrideChangeRoomPayload {
  actor: ActorContext;
  lectureId: string;
  room?: string;
  roomLabel?: string;
  reason?: string;
}

export interface OverrideSwapLecturesPayload {
  actor: ActorContext;
  lecture1Id: string;
  lecture2Id: string;
  reason?: string;
}

export interface OverrideMoveLecturePayload {
  actor: ActorContext;
  lectureId: string;
  targetPeriodNumber: number;
  reason?: string;
}

export interface OverrideCancelLecturePayload {
  actor: ActorContext;
  lectureId: string;
  reason?: string;
}

export interface OverrideAddExtraLecturePayload {
  actor: ActorContext;
  batchId: string;
  lectureDate: string; // YYYY-MM-DD
  periodNumber: number;
  durationPeriods?: number;
  subjectId: string;
  teacherId: string;
  kind: SlotKind;
  subGroup?: SubGroup;
  sectionPartition?: string | null;
  sectionCode?: string | null;
  room?: string;
  roomLabel?: string | null;
  reason?: string;
}

export interface OverrideRevertDayPayload {
  actor: ActorContext;
  batchId: string;
  lectureDate: string; // YYYY-MM-DD
  reason?: string;
}

export interface OverrideRevertDayResponse {
  batchId: string;
  lectureDate: string;
  restoredLecturesCount: number;
  removedExtrasCount: number;
  message: string;
}

// DaySettings DTOs
export interface DaySettingsResponse {
  id: string;
  firstLectureStart: string;
  lectureMinutes: number;
  breakAfterPeriod: number;
  breakMinutes: number;
  lunchMinutes: number;
  lecturesPerDay: number;
  shortBreaks: ShortBreakConfig[];
  createdAt: string;
  updatedAt: string;
}

export interface GetDaySettingsPayload {
  actor: ActorContext;
}

export interface UpdateDaySettingsPayload {
  actor: ActorContext;
  firstLectureStart?: string;
  lectureMinutes?: number;
  breakAfterPeriod?: number;
  breakMinutes?: number;
  lunchMinutes?: number;
  lecturesPerDay?: number;
  shortBreaks?: ShortBreakConfig[];
  applyFrom?: string; // YYYY-MM-DD
}

// GroupSubject DTOs (Task D3)
export interface GroupSubjectItem {
  id: string;
  batchGroupId: string;
  batchGroupName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId?: string | null;
  active: boolean;
  createdAt: string;
}

export interface GroupSubjectsGroupView {
  batchGroupId: string;
  batchGroupName: string;
  subjects: GroupSubjectItem[];
}

export interface GetGroupSubjectsPayload {
  actor: ActorContext;
  batchGroupId: string;
}

export interface ListAllGroupSubjectsPayload {
  actor: ActorContext;
}

export interface SetGroupSubjectsPayload {
  actor: ActorContext;
  batchGroupId: string;
  subjectIds: string[];
}

export interface AddGroupSubjectPayload {
  actor: ActorContext;
  batchGroupId: string;
  subjectId: string;
}

export interface SwapGroupSubjectsPayload {
  actor: ActorContext;
  group1Id: string;
  group2Id: string;
}

export interface InvalidSlotReportItem {
  slotId: string;
  timetableId: string;
  timetableName: string;
  batchId: string;
  batchCode: string;
  batchGroupId?: string | null;
  batchGroupName?: string | null;
  dayOfWeek: number;
  periodNumber: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
}

export interface InvalidSlotsReportResponse {
  count: number;
  invalidSlots: InvalidSlotReportItem[];
}

export interface RevalidateImportPayload {
  actor: ActorContext;
  jobId: string;
}
