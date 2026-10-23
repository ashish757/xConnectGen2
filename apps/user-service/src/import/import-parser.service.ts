import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, ImportJobType } from '@xconnect/contracts';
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

export const OPTIONAL_TEACHER_HEADERS = ['employee_id', 'phone', 'department_code'];


export function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .trim()
    .replace(/[\s\-_]+/g, '_');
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

  async parseFile(
    type: ImportJobType,
    fileName: string,
    fileBuffer: Buffer,
  ): Promise<ParsedFileResult> {
    if (fileBuffer.length > this.maxFileSizeBytes) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `File size exceeds limit of ${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB`,
      });
    }

    const lowerName = fileName.toLowerCase();
    const isXlsx =
      lowerName.endsWith('.xlsx') ||
      (fileBuffer.length >= 4 &&
        fileBuffer[0] === 0x50 &&
        fileBuffer[1] === 0x4b &&
        fileBuffer[2] === 0x03 &&
        fileBuffer[3] === 0x04);

    let parsed: { headers: string[]; rawRows: { rowNumber: number; cells: string[]; isScientificPhone?: boolean }[] };

    if (isXlsx) {
      parsed = await this.parseXlsx(fileBuffer);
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

    const headerIndexMap = new Map<string, number>();
    parsed.headers.forEach((h, idx) => {
      const normalized = normalizeHeader(h);
      if (!headerIndexMap.has(normalized)) {
        headerIndexMap.set(normalized, idx);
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

    const rows: RawRowData[] = parsed.rawRows.map((r) => {
      const rowData: Record<string, string> = {};
      headerIndexMap.forEach((colIdx, normalizedHeader) => {
        const val = r.cells[colIdx];
        rowData[normalizedHeader] = val !== undefined ? val : '';
      });

      return {
        rowNumber: r.rowNumber,
        raw: rowData,
        hasScientificPhone: r.isScientificPhone,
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

  private async parseXlsx(buffer: Buffer): Promise<{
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

    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount === 0) {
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
      return nh === 'phone';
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

    return { headers, rawRows };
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
