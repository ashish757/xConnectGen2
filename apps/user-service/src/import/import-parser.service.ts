import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import {
  ErrorCode,
  ImportJobType,
  ImportPreviewResponse,
  ImportPreviewSheetInfo,
  ImportTargetColumnDef,
} from '@xconnect/contracts';
import { parse } from 'csv-parse/sync';
import * as ExcelJS from 'exceljs';
import { ParsedFileResult, RawRowData } from './import.types';

export const REQUIRED_STUDENT_HEADERS = [
  'admission_number',
  'name',
  'phone',
  'college_email',
  'batch_code',
];

export const OPTIONAL_STUDENT_HEADERS = ['sub_group'];

export const REQUIRED_TEACHER_HEADERS = ['name', 'email'];

export const OPTIONAL_TEACHER_HEADERS = [
  'employee_id',
  'phone',
  'department_code',
  'short_code',
];

const STUDENT_TARGET_COLUMNS: ImportTargetColumnDef[] = [
  { key: 'admission_number', label: 'Admission Number', required: true, description: 'Unique student admission ID' },
  { key: 'name', label: 'Student Name', required: true, description: 'Full student name' },
  { key: 'phone', label: 'Phone Number', required: true, description: '10-digit or +91 phone (also initial password)' },
  { key: 'college_email', label: 'College Email', required: true, description: 'Institutional email address' },
  { key: 'batch_code', label: 'Batch Code', required: true, description: 'Active batch code (e.g. CSE14)' },
  { key: 'sub_group', label: 'Sub-Group (Lab)', required: false, description: 'Optional G1 or G2' },
  { key: 'section_LAB', label: 'Section (LAB Partition)', required: false, description: 'Optional lab section (G1/G2)' },
];

const TEACHER_TARGET_COLUMNS: ImportTargetColumnDef[] = [
  { key: 'name', label: 'Faculty Name', required: true, description: 'Full teacher name' },
  { key: 'email', label: 'Email Address', required: true, description: 'Unique institutional email' },
  { key: 'department_code', label: 'Department Code', required: true, description: 'Active department code (e.g. CSE)' },
  { key: 'short_code', label: 'Short Code / Initials', required: false, description: '1-6 letter initials (e.g. SR, NS)' },
  { key: 'employee_id', label: 'Employee ID', required: false, description: 'Unique staff/employee ID' },
  { key: 'phone', label: 'Phone Number', required: false, description: 'Optional 10-digit or +91 phone' },
];

const STUDENT_ALIASES: Record<string, string> = {
  admission_number: 'admission_number',
  admission_no: 'admission_number',
  adm_no: 'admission_number',
  roll_no: 'admission_number',
  roll_number: 'admission_number',
  student_id: 'admission_number',
  name: 'name',
  full_name: 'name',
  student_name: 'name',
  phone: 'phone',
  phone_number: 'phone',
  mobile: 'phone',
  mobile_number: 'phone',
  contact: 'phone',
  college_email: 'college_email',
  email: 'college_email',
  email_id: 'college_email',
  student_email: 'college_email',
  batch_code: 'batch_code',
  batch: 'batch_code',
  class: 'batch_code',
  section_code: 'batch_code',
  sub_group: 'sub_group',
  subgroup: 'sub_group',
  lab_group: 'sub_group',
};

const TEACHER_ALIASES: Record<string, string> = {
  name: 'name',
  full_name: 'name',
  teacher_name: 'name',
  faculty_name: 'name',
  email: 'email',
  email_id: 'email',
  faculty_email: 'email',
  teacher_email: 'email',
  college_email: 'email',
  department_code: 'department_code',
  department: 'department_code',
  dept: 'department_code',
  dept_code: 'department_code',
  short_code: 'short_code',
  initials: 'short_code',
  code: 'short_code',
  employee_id: 'employee_id',
  emp_id: 'employee_id',
  staff_id: 'employee_id',
  phone: 'phone',
  phone_number: 'phone',
  mobile: 'phone',
  mobile_number: 'phone',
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

  private suggestTargetColumn(
    type: ImportJobType,
    rawHeader: string,
  ): string {
    const norm = normalizeHeader(rawHeader);
    if (!norm) return '';
    if (type === ImportJobType.STUDENTS) {
      if (norm.startsWith('section_')) {
        const part = rawHeader.trim().slice('section_'.length).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        return part ? `section_${part}` : '';
      }
      return STUDENT_ALIASES[norm] || '';
    }
    if (type === ImportJobType.TEACHERS) {
      return TEACHER_ALIASES[norm] || '';
    }
    return '';
  }

  async previewFile(
    type: ImportJobType,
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
    let parsed: {
      headers: string[];
      rawRows: { rowNumber: number; cells: string[]; isScientificPhone?: boolean }[];
    };

    if (isXlsx) {
      const xlsxResult = await this.parseXlsx(fileBuffer, sheetName);
      sheets = xlsxResult.sheets;
      selectedSheet = xlsxResult.selectedSheet;
      parsed = { headers: xlsxResult.headers, rawRows: xlsxResult.rawRows };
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
        message: `File contains ${parsed.rawRows.length} rows, which exceeds the limit of ${this.maxRows} rows`,
      });
    }

    const cleanHeaders = parsed.headers.filter((h) => h && h.trim() !== '');
    const suggestedMapping: Record<string, string> = {};
    const usedTargets = new Set<string>();

    for (const h of cleanHeaders) {
      const suggestion = this.suggestTargetColumn(type, h);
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
      targetColumns:
        type === ImportJobType.STUDENTS
          ? STUDENT_TARGET_COLUMNS
          : TEACHER_TARGET_COLUMNS,
    };
  }

  async parseFile(
    type: ImportJobType,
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

    let parsed: {
      headers: string[];
      rawRows: { rowNumber: number; cells: string[]; isScientificPhone?: boolean }[];
    };

    if (isXlsx) {
      const xlsxRes = await this.parseXlsx(fileBuffer, options?.sheetName);
      parsed = { headers: xlsxRes.headers, rawRows: xlsxRes.rawRows };
    } else {
      parsed = this.parseCsv(fileBuffer);
    }

    // Header validation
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
          return; // Skip unmapped/ignored column when explicit mapping is provided
        }
        targetKey = mapped.startsWith('section_')
          ? `section_${mapped.slice('section_'.length).trim().toUpperCase()}`
          : normalizeHeader(mapped);
      }

      if (targetKey && !headerIndexMap.has(targetKey)) {
        headerIndexMap.set(targetKey, idx);
      }
    });

    if (type === ImportJobType.STUDENTS) {
      const missingHeaders = REQUIRED_STUDENT_HEADERS.filter(
        (rh) => !headerIndexMap.has(rh),
      );
      if (missingHeaders.length > 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Missing required header(s): ${missingHeaders.join(', ')}`,
        });
      }
    } else if (type === ImportJobType.TEACHERS) {
      const missingHeaders = REQUIRED_TEACHER_HEADERS.filter(
        (rh) => !headerIndexMap.has(rh),
      );
      if (missingHeaders.length > 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Missing required header(s): ${missingHeaders.join(', ')}`,
        });
      }
    } else {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Unsupported import type '${type}'`,
      });
    }

    if (parsed.rawRows.length > this.maxRows) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File contains ${parsed.rawRows.length} rows, which exceeds the limit of ${this.maxRows} rows`,
      });
    }

    const phoneColIdx = headerIndexMap.get('phone');

    const rows: RawRowData[] = parsed.rawRows.map((r) => {
      const rowData: Record<string, string> = {};
      headerIndexMap.forEach((colIdx, normalizedHeader) => {
        const val = r.cells[colIdx];
        rowData[normalizedHeader] = val !== undefined ? val : '';
      });

      const phoneText = phoneColIdx !== undefined ? r.cells[phoneColIdx] || '' : '';
      const hasScientificPhone =
        r.isScientificPhone || /[eE][+-]?\d+/.test(phoneText);

      return {
        rowNumber: r.rowNumber,
        raw: rowData,
        hasScientificPhone: phoneColIdx !== undefined ? hasScientificPhone : r.isScientificPhone,
      };
    });

    return {
      headers: Array.from(headerIndexMap.keys()),
      rows,
    };
  }

  private parseCsv(buffer: Buffer): {
    headers: string[];
    rawRows: { rowNumber: number; cells: string[] }[];
  } {
    // Content check: no NUL bytes
    if (buffer.includes(0x00)) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'CSV file contains invalid NUL bytes',
      });
    }

    // UTF-8 check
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
      // Skip completely empty rows
      const isEmpty = row.every((c) => !c || c.trim() === '');
      if (isEmpty) continue;

      rawRows.push({
        rowNumber: i + 1, // 1-based, header is 1, data starts at 2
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
    rawRows: { rowNumber: number; cells: string[]; isScientificPhone?: boolean }[];
  }> {
    // Check zip signature: PK\x03\x04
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

    const phoneColIdx = headers.findIndex((h) => {
      const nh = normalizeHeader(h);
      return nh === 'phone' || nh === 'phone_number' || nh === 'mobile';
    });

    const rawRows: { rowNumber: number; cells: string[]; isScientificPhone?: boolean }[] = [];

    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return; // skip header

      const cells: string[] = [];
      let isAllEmpty = true;
      let isScientificPhone = false;

      for (let col = 1; col <= headers.length; col++) {
        const cell = row.getCell(col);
        const { text, isScientific } = this.extractCellText(cell);
        cells[col - 1] = text;
        if (text !== '') isAllEmpty = false;

        if (col - 1 === phoneColIdx && isScientific) {
          isScientificPhone = true;
        }
      }

      if (!isAllEmpty) {
        rawRows.push({
          rowNumber,
          cells,
          isScientificPhone,
        });
      }
    });

    return { sheets, selectedSheet: worksheet.name, headers, rawRows };
  }

  private extractCellText(cell: ExcelJS.Cell): { text: string; isScientific: boolean } {
    const raw = cell.value;
    let text = '';
    let isScientific = false;

    const formattedText = cell.text ? cell.text.trim() : '';
    if (/[eE][+-]?\d+/.test(formattedText)) {
      isScientific = true;
    }

    if (raw === null || raw === undefined) {
      return { text: '', isScientific: false };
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

    if (/[eE][+-]?\d+/.test(text)) {
      isScientific = true;
    }

    return { text, isScientific };
  }
}
