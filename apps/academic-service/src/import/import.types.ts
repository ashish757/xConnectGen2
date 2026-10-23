import {
  ImportPlannedAction,
  ImportRowError,
  ImportRowStatus,
  TimetableImportRowFields,
} from '@xconnect/contracts';

export const REQUIRED_TIMETABLE_HEADERS = [
  'batch_code',
  'day',
  'period',
  'subject_code',
  'teacher_email',
  'kind',
  'effective_from',
] as const;

export const OPTIONAL_TIMETABLE_HEADERS = [
  'subject_department_code',
  'subject_name',
  'sub_group',
  'effective_to',
  'duration',
  'duration_periods',
  'room',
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
