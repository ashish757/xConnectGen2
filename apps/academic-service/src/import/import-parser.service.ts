import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ErrorCode,
  ImportPreviewResponse,
  ImportPreviewSheetInfo,
  ImportTargetColumnDef,
} from '@xconnect/contracts';
import { parse } from 'csv-parse/sync';
import * as ExcelJS from 'exceljs';
import {
  ParsedFileResult,
  REQUIRED_TIMETABLE_HEADERS,
  RawRowData,
} from './import.types';

const TIMETABLE_TARGET_COLUMNS: ImportTargetColumnDef[] = [
  { key: 'batch_code', label: 'Batch Code', required: true, description: 'Active batch code (e.g. CSE14)' },
  { key: 'day', label: 'Day of Week', required: true, description: '1-5 or Mon-Fri / Monday-Friday' },
  { key: 'period', label: 'Period Number', required: true, description: 'Starting period (1..lecturesPerDay)' },
  { key: 'subject_code', label: 'Subject Code / Short Name', required: true, description: 'Subject code or unique shortName' },
  { key: 'teacher', label: 'Teacher (Email / Initials)', required: true, description: 'Faculty email or short code' },
  { key: 'kind', label: 'Slot Kind', required: true, description: 'LECTURE (or THEORY) / LAB' },
  { key: 'periods', label: 'Duration (Periods)', required: false, description: 'Number of periods (1-4, default 1)' },
  { key: 'room', label: 'Room / Lab Label', required: false, description: 'Classroom or lab label (max 20 chars)' },
  { key: 'partition', label: 'Partition', required: false, description: 'Optional split partition (e.g. LAB, VA301)' },
  { key: 'section', label: 'Section Code', required: false, description: 'Optional section code (e.g. G1, DV1)' },
  { key: 'sub_group', label: 'Sub-Group (Legacy)', required: false, description: 'G1 or G2 for labs' },
  { key: 'lunch_after_period', label: 'Lunch After Period', required: false, description: 'Overrides default lunch position' },
  { key: 'effective_from', label: 'Effective From', required: false, description: 'YYYY-MM-DD or DD-MM-YYYY' },
  { key: 'effective_to', label: 'Effective To', required: false, description: 'Optional end date' },
];

const TIMETABLE_ALIASES: Record<string, string> = {
  batch_code: 'batch_code',
  batch: 'batch_code',
  day: 'day',
  day_of_week: 'day',
  weekday: 'day',
  period: 'period',
  period_number: 'period',
  period_no: 'period',
  periods: 'periods',
  duration: 'periods',
  duration_periods: 'periods',
  subject_code: 'subject_code',
  subject: 'subject_code',
  course_code: 'subject_code',
  subject_name: 'subject_name',
  subject_department_code: 'subject_department_code',
  teacher: 'teacher',
  teacher_email: 'teacher',
  faculty: 'teacher',
  faculty_email: 'teacher',
  initials: 'teacher',
  short_code: 'teacher',
  kind: 'kind',
  slot_kind: 'kind',
  type: 'kind',
  room: 'room',
  room_label: 'room',
  room_no: 'room',
  partition: 'partition',
  section: 'section',
  sub_group: 'sub_group',
  subgroup: 'sub_group',
  lunch_after_period: 'lunch_after_period',
  lunch_after: 'lunch_after_period',
  effective_from: 'effective_from',
  start_date: 'effective_from',
  effective_to: 'effective_to',
  end_date: 'effective_to',
};

export function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .trim()
    .replace(/[\s\-_]+/g, '_');
}

export interface ParseFileOptions {
  sheetName?: string;
  columnMapping?: Record<string, string>;
}

@Injectable()
export class ImportParserService {
  private readonly maxFileSizeBytes: number;
  private readonly maxRows: number;

  constructor() {
    this.maxFileSizeBytes = process.env.IMPORT_MAX_FILE_SIZE_BYTES
      ? parseInt(process.env.IMPORT_MAX_FILE_SIZE_BYTES, 10)
      : 5 * 1024 * 1024; // 5 MB default
    this.maxRows = process.env.IMPORT_MAX_ROWS
      ? parseInt(process.env.IMPORT_MAX_ROWS, 10)
      : 5000;
  }

  private isXlsxBuffer(fileName: string, fileBuffer: Buffer): boolean {
    const lowerName = fileName.toLowerCase();
    return (
      lowerName.endsWith('.xlsx') ||
      (fileBuffer.length >= 4 &&
        fileBuffer[0] === 0x50 &&
        fileBuffer[1] === 0x4b &&
        fileBuffer[2] === 0x03 &&
        fileBuffer[3] === 0x04)
    );
  }

  async previewFile(
    fileName: string,
    fileBuffer: Buffer,
    sheetName?: string,
  ): Promise<ImportPreviewResponse> {
    if (fileBuffer.length > this.maxFileSizeBytes) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File size exceeds limit of ${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB`,
      });
    }

    const isXlsx = this.isXlsxBuffer(fileName, fileBuffer);
    let sheets: ImportPreviewSheetInfo[] = [];
    let selectedSheet = 'CSV';
    let parsed: { headers: string[]; rawRows: { rowNumber: number; cells: string[] }[] };

    if (isXlsx) {
      const xlsxRes = await this.parseXlsx(fileBuffer, sheetName);
      sheets = xlsxRes.sheets;
      selectedSheet = xlsxRes.selectedSheet;
      parsed = { headers: xlsxRes.headers, rawRows: xlsxRes.rawRows };
    } else {
      parsed = this.parseCsv(fileBuffer);
      sheets = [{ name: 'CSV', rowCount: parsed.rawRows.length }];
    }

    if (parsed.headers.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'File header is empty or missing',
      });
    }

    if (parsed.rawRows.length > this.maxRows) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File contains ${parsed.rawRows.length} data rows, exceeding maximum limit of ${this.maxRows}`,
      });
    }

    const cleanHeaders = parsed.headers.filter((h) => h && h.trim() !== '');
    const suggestedMapping: Record<string, string> = {};
    const usedTargets = new Set<string>();

    for (const h of cleanHeaders) {
      const norm = normalizeHeader(h);
      const suggestion = TIMETABLE_ALIASES[norm] || '';
      if (suggestion && !usedTargets.has(suggestion)) {
        suggestedMapping[h] = suggestion;
        usedTargets.add(suggestion);
      } else {
        suggestedMapping[h] = '';
      }
    }

    const sampleRows = parsed.rawRows.slice(0, 8).map((r) => {
      const cells: Record<string, string> = {};
      parsed.headers.forEach((h, idx) => {
        if (h && h.trim() !== '') {
          cells[h] = r.cells[idx] !== undefined ? r.cells[idx] : '';
        }
      });
      return { rowNumber: r.rowNumber, cells };
    });

    return {
      fileName,
      sheets,
      selectedSheet,
      headers: cleanHeaders,
      totalRows: parsed.rawRows.length,
      sampleRows,
      suggestedMapping,
      targetColumns: TIMETABLE_TARGET_COLUMNS,
    };
  }

  async parseFile(
    fileName: string,
    fileBuffer: Buffer,
    options?: ParseFileOptions,
  ): Promise<ParsedFileResult> {
    if (fileBuffer.length > this.maxFileSizeBytes) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File size exceeds limit of ${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB`,
      });
    }

    const isXlsx = this.isXlsxBuffer(fileName, fileBuffer);

    let parsed: { headers: string[]; rawRows: { rowNumber: number; cells: string[] }[] };

    if (isXlsx) {
      const xlsxRes = await this.parseXlsx(fileBuffer, options?.sheetName);
      parsed = { headers: xlsxRes.headers, rawRows: xlsxRes.rawRows };
    } else {
      parsed = this.parseCsv(fileBuffer);
    }

    if (parsed.headers.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'File header is empty or missing',
      });
    }

    const columnMapping = options?.columnMapping;
    const headerIndexMap = new Map<string, number>();

    parsed.headers.forEach((h, idx) => {
      const rawKey = (h || '').trim();
      const normKey = normalizeHeader(h);
      let targetKey = normKey;

      if (columnMapping) {
        const mapped =
          columnMapping[rawKey] !== undefined
            ? columnMapping[rawKey]
            : columnMapping[normKey];
        if (mapped === undefined || mapped === '' || mapped === '__ignore__') {
          return;
        }
        targetKey = normalizeHeader(mapped);
      }

      if (targetKey && !headerIndexMap.has(targetKey)) {
        headerIndexMap.set(targetKey, idx);
      }
    });

    const missingHeaders: string[] = REQUIRED_TIMETABLE_HEADERS.filter(
      (rh) => !headerIndexMap.has(rh),
    );
    if (!headerIndexMap.has('teacher') && !headerIndexMap.has('teacher_email')) {
      missingHeaders.push('teacher');
    }
    if (missingHeaders.length > 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Missing required header(s): ${missingHeaders.join(', ')}`,
      });
    }

    if (parsed.rawRows.length > this.maxRows) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File contains ${parsed.rawRows.length} data rows, exceeding maximum limit of ${this.maxRows}`,
      });
    }

    // Map each row into Record<normalizedHeader, string>
    const resultRows: RawRowData[] = parsed.rawRows.map(({ rowNumber, cells }) => {
      const raw: Record<string, string> = {};
      headerIndexMap.forEach((colIdx, normalizedKey) => {
        raw[normalizedKey] = (cells[colIdx] || '').trim();
      });
      return { rowNumber, raw };
    });

    return {
      headers: parsed.headers,
      rawRows: resultRows,
    };
  }

  private parseCsv(buffer: Buffer): {
    headers: string[];
    rawRows: { rowNumber: number; cells: string[] }[];
  } {
    if (buffer.includes(0x00)) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'CSV file contains invalid NUL bytes',
      });
    }

    let text: string;
    try {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      text = decoder.decode(buffer);
    } catch {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'CSV file must be valid UTF-8',
      });
    }

    let records: string[][];
    try {
      records = parse(text, {
        bom: true,
        relax_column_count: true,
        skip_empty_lines: false,
      });
    } catch {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Failed to parse CSV file',
      });
    }

    if (!records || records.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'CSV file is empty',
      });
    }

    const headers = records[0].map((c) => (c || '').toString().trim());
    const rawRows: { rowNumber: number; cells: string[] }[] = [];

    for (let i = 1; i < records.length; i++) {
      const row = records[i];
      const isEmpty = row.every((c) => !c || c.trim() === '');
      if (isEmpty) continue;

      rawRows.push({
        rowNumber: i + 1,
        cells: row.map((c) => (c || '').toString().trim()),
      });
    }

    return { headers, rawRows };
  }

  private async parseXlsx(
    buffer: Buffer,
    requestedSheetName?: string,
  ): Promise<{
    sheets: ImportPreviewSheetInfo[];
    selectedSheet: string;
    headers: string[];
    rawRows: { rowNumber: number; cells: string[] }[];
  }> {
    if (
      buffer.length < 4 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid XLSX file: missing zip header signature',
      });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as any);
    } catch {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Failed to parse Excel file',
      });
    }

    if (!workbook.worksheets || workbook.worksheets.length === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Excel workbook has no worksheets',
      });
    }

    const sheets: ImportPreviewSheetInfo[] = workbook.worksheets.map((ws) => ({
      name: ws.name,
      rowCount: Math.max(0, ws.actualRowCount ? ws.actualRowCount - 1 : ws.rowCount - 1),
    }));

    const worksheet = requestedSheetName
      ? workbook.worksheets.find((ws) => ws.name === requestedSheetName)
      : workbook.worksheets[0];

    if (!worksheet) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Worksheet '${requestedSheetName}' not found in Excel file`,
      });
    }

    if (worksheet.rowCount === 0) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Excel worksheet is empty',
      });
    }

    const headerRow = worksheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headers[colNumber - 1] = this.extractCellText(cell).text;
    });

    const rawRows: { rowNumber: number; cells: string[] }[] = [];

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return; // skip header

      const cells: string[] = [];
      let rowHasContent = false;

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const { text } = this.extractCellText(cell);
        cells[colNumber - 1] = text;
        if (text !== '') {
          rowHasContent = true;
        }
      });

      if (rowHasContent) {
        rawRows.push({ rowNumber, cells });
      }
    });

    return { sheets, selectedSheet: worksheet.name, headers, rawRows };
  }

  private extractCellText(cell: ExcelJS.Cell): { text: string } {
    const raw = cell.value;
    let text = '';

    const formattedText = cell.text ? cell.text.trim() : '';

    if (raw === null || raw === undefined) {
      return { text: '' };
    }

    if (typeof raw === 'object') {
      if ('result' in raw && raw.result !== undefined && raw.result !== null) {
        text = String(raw.result).trim();
      } else if ('richText' in raw && Array.isArray((raw as any).richText)) {
        text = (raw as any).richText
          .map((rt: any) => rt.text || '')
          .join('')
          .trim();
      } else if ('text' in raw && typeof (raw as any).text === 'string') {
        text = (raw as any).text.trim();
      } else {
        text = formattedText;
      }
    } else {
      text = String(raw).trim();
    }

    return { text };
  }
}
