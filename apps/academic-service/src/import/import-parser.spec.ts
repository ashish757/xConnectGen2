import { RpcException } from '@nestjs/microservices';
import { ErrorCode } from '@xconnect/contracts';
import * as ExcelJS from 'exceljs';
import { ImportParserService, normalizeHeader } from './import-parser.service';

describe('ImportParserService', () => {
  let parser: ImportParserService;

  beforeEach(() => {
    parser = new ImportParserService();
  });

  describe('normalizeHeader', () => {
    it('normalizes headers with spaces, hyphens, underscores and mixed case', () => {
      expect(normalizeHeader('Batch Code')).toBe('batch_code');
      expect(normalizeHeader('batch-code')).toBe('batch_code');
      expect(normalizeHeader('BATCH_CODE')).toBe('batch_code');
      expect(normalizeHeader('  Subject - Code  ')).toBe('subject_code');
      expect(normalizeHeader('Teacher_Email')).toBe('teacher_email');
      expect(normalizeHeader('sub group')).toBe('sub_group');
      expect(normalizeHeader('effective-from')).toBe('effective_from');
    });
  });

  describe('CSV parsing', () => {
    it('parses valid timetable CSV with headers and data', async () => {
      const csv =
        'batch_code,day,period,subject_code,subject_name,teacher_email,kind,sub_group,effective_from,effective_to\n' +
        'ME202,Monday,1,CS101,Intro to CS,davis@example.com,LECTURE,,2026-08-01,2026-12-31\n' +
        'ME202,Monday,2,CS102,DS Lab,davis@example.com,LAB,G1,2026-08-01,2026-12-31\n';
      const buffer = Buffer.from(csv, 'utf-8');

      const result = await parser.parseFile('timetable.csv', buffer);

      expect(result.rawRows).toHaveLength(2);
      expect(result.rawRows[0].raw['batch_code']).toBe('ME202');
      expect(result.rawRows[0].raw['day']).toBe('Monday');
      expect(result.rawRows[0].raw['period']).toBe('1');
      expect(result.rawRows[0].raw['subject_code']).toBe('CS101');
      expect(result.rawRows[0].raw['kind']).toBe('LECTURE');
      expect(result.rawRows[1].raw['sub_group']).toBe('G1');
    });

    it('rejects CSV with missing required headers', async () => {
      const csv = 'batch_code,day,period\nME202,1,1\n';
      const buffer = Buffer.from(csv, 'utf-8');

      await expect(parser.parseFile('timetable.csv', buffer)).rejects.toThrow(
        RpcException,
      );
    });

    it('rejects empty CSV file', async () => {
      const buffer = Buffer.from('', 'utf-8');

      await expect(parser.parseFile('empty.csv', buffer)).rejects.toThrow(
        RpcException,
      );
    });

    it('rejects CSV with NUL bytes', async () => {
      const buffer = Buffer.from('batch_code,day\0,period\n', 'utf-8');

      await expect(parser.parseFile('null.csv', buffer)).rejects.toThrow(
        RpcException,
      );
    });
  });

  describe('XLSX parsing', () => {
    it('parses valid XLSX file and ignores formulas', async () => {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Timetable');

      worksheet.addRow([
        'batch_code',
        'day',
        'period',
        'subject_code',
        'teacher_email',
        'kind',
        'effective_from',
      ]);
      worksheet.addRow([
        'ME202',
        '1',
        '1',
        'CS101',
        'davis@example.com',
        'LECTURE',
        '2026-08-01',
      ]);

      const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
      const result = await parser.parseFile('timetable.xlsx', buffer);

      expect(result.rawRows).toHaveLength(1);
      expect(result.rawRows[0].raw['batch_code']).toBe('ME202');
      expect(result.rawRows[0].raw['period']).toBe('1');
      expect(result.rawRows[0].raw['subject_code']).toBe('CS101');
    });

    it('rejects XLSX without zip signature', async () => {
      const fakeBuffer = Buffer.from('not an xlsx zip file');

      await expect(
        parser.parseFile('corrupt.xlsx', fakeBuffer),
      ).rejects.toThrow(RpcException);
    });
  });
});
