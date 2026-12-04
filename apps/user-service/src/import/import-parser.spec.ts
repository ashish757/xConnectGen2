import { RpcException } from '@nestjs/microservices';
import { ErrorCode, ImportJobType } from '@xconnect/contracts';
import * as ExcelJS from 'exceljs';
import {
  ImportParserService,
  normalizeHeader,
} from './import-parser.service';

describe('ImportParserService', () => {
  let parser: ImportParserService;

  beforeEach(() => {
    parser = new ImportParserService();
  });

  describe('normalizeHeader', () => {
    it('normalizes headers with spaces, hyphens, underscores and mixed case', () => {
      expect(normalizeHeader('Admission Number')).toBe('admission_number');
      expect(normalizeHeader('admission-number')).toBe('admission_number');
      expect(normalizeHeader('ADMISSION_NUMBER')).toBe('admission_number');
      expect(normalizeHeader('  College - Email  ')).toBe('college_email');
      expect(normalizeHeader('Batch_Code')).toBe('batch_code');
      expect(normalizeHeader('sub group')).toBe('sub_group');
    });
  });

  describe('CSV parsing', () => {
    it('parses valid CSV with headers and data', async () => {
      const csv =
        'admission_number,name,phone,college_email,batch_code,sub_group\n' +
        'ADM001,John Doe,9876543210,john@example.com,ME202,G1\n' +
        'ADM002,Jane Smith,9876543211,jane@example.com,ME202,G2\n';
      const buffer = Buffer.from(csv, 'utf-8');

      const result = await parser.parseFile(
        ImportJobType.STUDENTS,
        'students.csv',
        buffer,
      );

      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].raw['admission_number']).toBe('ADM001');
      expect(result.rows[0].raw['name']).toBe('John Doe');
      expect(result.rows[0].raw['batch_code']).toBe('ME202');
      expect(result.rows[0].raw['sub_group']).toBe('G1');
    });

    it('handles header variants in CSV', async () => {
      const csv =
        'Admission Number, Full Name , Phone - Number , College Email , Batch Code\n' +
        'ADM001,John Doe,9876543210,john@example.com,ME202\n';
      // Map 'phone-number' or test accepted variants
      const csvValid =
        'Admission Number,Name,Phone,College-Email,Batch_Code\n' +
        'ADM001,John Doe,9876543210,john@example.com,ME202\n';
      const buffer = Buffer.from(csvValid, 'utf-8');

      const result = await parser.parseFile(
        ImportJobType.STUDENTS,
        'students.csv',
        buffer,
      );

      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].raw['admission_number']).toBe('ADM001');
      expect(result.rows[0].raw['name']).toBe('John Doe');
      expect(result.rows[0].raw['college_email']).toBe('john@example.com');
      expect(result.rows[0].raw['batch_code']).toBe('ME202');
    });

    it('fails when required headers are missing', async () => {
      const csv =
        'admission_number,name,phone\n' +
        'ADM001,John Doe,9876543210\n';
      const buffer = Buffer.from(csv, 'utf-8');

      await expect(
        parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer),
      ).rejects.toThrow(RpcException);

      try {
        await parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer);
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('college_email');
        expect(err.error.message).toContain('batch_code');
      }
    });

    it('skips completely empty rows', async () => {
      const csv =
        'admission_number,name,phone,college_email,batch_code\n' +
        'ADM001,John Doe,9876543210,john@example.com,ME202\n' +
        ',,,,\n' +
        '   ,   ,   ,   ,   \n' +
        'ADM002,Jane Smith,9876543211,jane@example.com,ME202\n';
      const buffer = Buffer.from(csv, 'utf-8');

      const result = await parser.parseFile(
        ImportJobType.STUDENTS,
        'students.csv',
        buffer,
      );

      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].rowNumber).toBe(2);
      expect(result.rows[1].rowNumber).toBe(5);
    });

    it('rejects CSV containing NUL bytes', async () => {
      const buffer = Buffer.from('admission_number,name\0,phone', 'utf-8');

      await expect(
        parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer),
      ).rejects.toThrow(RpcException);

      try {
        await parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer);
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('NUL');
      }
    });

    it('parses valid CSV for teachers', async () => {
      const csv =
        'name,email,employee_id,phone\n' +
        'Prof. Xavier,xavier@example.org,EMP001,9876543210\n' +
        'Dr. Grey,grey@example.org,,9876543211\n';
      const buffer = Buffer.from(csv, 'utf-8');

      const result = await parser.parseFile(
        ImportJobType.TEACHERS,
        'teachers.csv',
        buffer,
      );

      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].raw['name']).toBe('Prof. Xavier');
      expect(result.rows[0].raw['email']).toBe('xavier@example.org');
      expect(result.rows[0].raw['employee_id']).toBe('EMP001');
      expect(result.rows[1].raw['name']).toBe('Dr. Grey');
      expect(result.rows[1].raw['employee_id']).toBe('');
    });

    it('fails teacher import when required headers are missing', async () => {
      const csv = 'name,phone\nTeacher One,9876543210\n';
      const buffer = Buffer.from(csv, 'utf-8');

      await expect(
        parser.parseFile(ImportJobType.TEACHERS, 'teachers.csv', buffer),
      ).rejects.toThrow(RpcException);

      try {
        await parser.parseFile(ImportJobType.TEACHERS, 'teachers.csv', buffer);
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('email');
      }
    });

  });

  describe('XLSX parsing', () => {
    it('parses a valid generated XLSX file', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Students');
      sheet.addRow(['Admission-Number', 'Name', 'Phone', 'College_Email', 'Batch Code', 'Sub-Group']);
      sheet.addRow(['ADM001', 'Alice Bob', '9876543210', 'alice@example.com', 'ME202', 'G1']);
      sheet.addRow(['ADM002', 'Charlie Brown', '9876543211', 'charlie@example.com', 'ME202', 'G2']);

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const result = await parser.parseFile(
        ImportJobType.STUDENTS,
        'students.xlsx',
        buffer,
      );

      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].raw['admission_number']).toBe('ADM001');
      expect(result.rows[0].raw['name']).toBe('Alice Bob');
      expect(result.rows[0].raw['college_email']).toBe('alice@example.com');
      expect(result.rows[0].raw['sub_group']).toBe('G1');
    });

    it('rejects XLSX file missing zip header signature', async () => {
      const fakeBuffer = Buffer.from('Not a zip file, plain text content', 'utf-8');

      await expect(
        parser.parseFile(ImportJobType.STUDENTS, 'students.xlsx', fakeBuffer),
      ).rejects.toThrow(RpcException);

      try {
        await parser.parseFile(ImportJobType.STUDENTS, 'students.xlsx', fakeBuffer);
      } catch (err: any) {
        expect(err.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(err.error.message).toContain('signature');
      }
    });

    it('detects scientific notation in phone column from XLSX', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Students');
      sheet.addRow(['admission_number', 'name', 'phone', 'college_email', 'batch_code']);
      sheet.addRow(['ADM001', 'Alice', '9.87654E+09', 'alice@example.com', 'ME202']);

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const result = await parser.parseFile(
        ImportJobType.STUDENTS,
        'students.xlsx',
        buffer,
      );

      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].hasScientificPhone).toBe(true);
    });
  });

  describe('File limits', () => {
    it('rejects files larger than limit', async () => {
      // Mock tiny max file size
      (parser as any).maxFileSizeBytes = 100;
      const buffer = Buffer.alloc(200);

      await expect(
        parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer),
      ).rejects.toThrow(RpcException);
    });

    it('rejects files with row count exceeding limit', async () => {
      (parser as any).maxRows = 2;
      const csv =
        'admission_number,name,phone,college_email,batch_code\n' +
        'ADM001,User 1,9876543210,u1@example.com,ME202\n' +
        'ADM002,User 2,9876543211,u2@example.com,ME202\n' +
        'ADM003,User 3,9876543212,u3@example.com,ME202\n';
      const buffer = Buffer.from(csv, 'utf-8');

      await expect(
        parser.parseFile(ImportJobType.STUDENTS, 'students.csv', buffer),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('previewFile and custom columnMapping', () => {
    it('lists multiple sheets and returns suggested mappings for selected XLSX sheet', async () => {
      const workbook = new ExcelJS.Workbook();
      const s1 = workbook.addWorksheet('Meta');
      s1.addRow(['Notes', 'Owner']);
      s1.addRow(['Demo', 'Admin']);
      const s2 = workbook.addWorksheet('Roster');
      s2.addRow(['Roll No', 'Full Name', 'Mobile', 'Email ID', 'Batch']);
      s2.addRow(['ADM100', 'Riya Sen', '9876543210', 'riya@college.edu', 'CSE14']);

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      const preview = await parser.previewFile(
        ImportJobType.STUDENTS,
        'roster.xlsx',
        buffer,
        'Roster',
      );

      expect(preview.sheets.map((s) => s.name)).toEqual(['Meta', 'Roster']);
      expect(preview.selectedSheet).toBe('Roster');
      expect(preview.suggestedMapping['Roll No']).toBe('admission_number');
      expect(preview.suggestedMapping['Full Name']).toBe('name');
      expect(preview.suggestedMapping['Mobile']).toBe('phone');
      expect(preview.suggestedMapping['Email ID']).toBe('college_email');
      expect(preview.suggestedMapping['Batch']).toBe('batch_code');
      expect(preview.sampleRows).toHaveLength(1);
    });

    it('applies user-supplied columnMapping and detects scientific notation on mapped phone column', async () => {
      const csv =
        'custom_adm,student_title,contact,mail,cohort\n' +
        'ADM999,Kabir Das,9.87654E+09,kabir@college.edu,ME202\n';
      const buffer = Buffer.from(csv, 'utf-8');

      const parsed = await parser.parseFile(
        ImportJobType.STUDENTS,
        'custom.csv',
        buffer,
        {
          columnMapping: {
            custom_adm: 'admission_number',
            student_title: 'name',
            contact: 'phone',
            mail: 'college_email',
            cohort: 'batch_code',
          },
        },
      );

      expect(parsed.rows).toHaveLength(1);
      expect(parsed.rows[0].raw['admission_number']).toBe('ADM999');
      expect(parsed.rows[0].raw['name']).toBe('Kabir Das');
      expect(parsed.rows[0].raw['batch_code']).toBe('ME202');
      expect(parsed.rows[0].hasScientificPhone).toBe(true);
    });
  });
});
