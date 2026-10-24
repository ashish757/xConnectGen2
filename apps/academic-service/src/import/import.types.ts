import {
  ImportPlannedAction,
  ImportRowError,
  ImportRowStatus,
  TimetableImportRowFields,
} from '@xconnect/contracts';

export const TIMETABLE_IMPORT_COLUMNS = [
  'batch_code',
  'day',
  'period',
  'periods',
  'partition',
  'section',
  'subject_code',
  'teacher',
  'room',
  'kind',
] as const;

export const REQUIRED_TIMETABLE_HEADERS = [
  'batch_code',
  'day',
  'period',
  'subject_code',
  'kind',
] as const;

export const OPTIONAL_TIMETABLE_HEADERS = [
  'periods',
  'duration',
  'duration_periods',
  'partition',
  'section',
  'teacher',
  'teacher_email',
  'room',
  'room_label',
  'subject_department_code',
  'subject_name',
  'sub_group',
  'effective_from',
  'effective_to',
  'lunch_after_period',
] as const;

export interface RawRowData {
  rowNumber: number;
  raw: Record<string, string | undefined>;
}

export interface ParsedFileResult {
  headers: string[];
  rawRows: RawRowData[];
}

export interface ValidatedRowResult {
  rowNumber: number;
  raw: Record<string, string | undefined>;
  normalized: TimetableImportRowFields | null;
  status: ImportRowStatus;
  plannedAction: ImportPlannedAction | null;
  errors: ImportRowError[];
}
