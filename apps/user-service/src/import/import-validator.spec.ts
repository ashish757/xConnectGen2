import {
  BatchStatus,
  ImportPlannedAction,
  ImportRowStatus,
  SubGroup,
} from '@xconnect/contracts';
import { ImportValidatorService } from './import-validator.service';

describe('ImportValidatorService', () => {
  let validator: ImportValidatorService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      batch: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'batch-uuid-1', code: 'ME202', status: BatchStatus.ACTIVE },
          { id: 'batch-uuid-2', code: 'CSE101', status: BatchStatus.ACTIVE },
        ]),
      },
      student: {
        findMany: jest.fn().mockImplementation((args: any) => {
          if (args.where?.admissionNumber) {
            const inList = args.where.admissionNumber.in || [];
            return inList.includes('EXIST01')
              ? [
                  {
                    id: 'student-uuid-1',
                    admissionNumber: 'EXIST01',
                    collegeEmail: 'exist01@example.com',
                    batchId: 'batch-uuid-1',
                  },
                ]
              : [];
          }
          if (args.where?.collegeEmail) {
            const inList = args.where.collegeEmail.in || [];
            return inList.includes('taken@example.com')
              ? [
                  {
                    id: 'student-uuid-2',
                    admissionNumber: 'OTHER01',
                    collegeEmail: 'taken@example.com',
                  },
                ]
              : [];
          }
          return [];
        }),
        findUnique: jest.fn().mockImplementation((args: any) => {
          if (args.where?.admissionNumber === 'EXIST01') {
            return { id: 'student-uuid-1', admissionNumber: 'EXIST01' };
          }
          if (args.where?.collegeEmail === 'taken@example.com') {
            return { id: 'student-uuid-2', admissionNumber: 'OTHER01' };
          }
          return null;
        }),
      },
      importRow: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
    };

    validator = new ImportValidatorService(mockPrisma);
  });

  describe('validateStudentRows', () => {
    it('cleans fields and marks valid rows as INSERT when student does not exist', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: '  NEW001  ',
            name: '  John   Middle   Doe  ',
            phone: '  9000-000-001  ',
            college_email: '  John.Doe@Example.COM  ',
            batch_code: 'me202',
            sub_group: 'g1',
          },
        },
      ];

      const [result] = await validator.validateStudentRows(rows);

      expect(result.status).toBe(ImportRowStatus.VALID);
      expect(result.plannedAction).toBe(ImportPlannedAction.INSERT);
      expect(result.errors).toHaveLength(0);
      expect(result.normalized).toEqual({
        admissionNumber: 'NEW001',
        name: 'John Middle Doe',
        phone: '9000000001',
        collegeEmail: 'john.doe@example.com',
        batchCode: 'ME202',
        subGroup: SubGroup.G1,
      });
    });

    it('marks row as UPDATE when admission number exists in DB', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: 'EXIST01',
            name: 'Existing Student',
            phone: '9000000002',
            college_email: 'exist01@example.com',
            batch_code: 'ME202',
          },
        },
      ];

      const [result] = await validator.validateStudentRows(rows);

      expect(result.status).toBe(ImportRowStatus.VALID);
      expect(result.plannedAction).toBe(ImportPlannedAction.UPDATE);
      expect(result.errors).toHaveLength(0);
    });

    it('detects missing fields and bad formats', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: '',
            name: '',
            phone: '12345',
            college_email: 'not-an-email',
            batch_code: 'INVALID_BATCH',
            sub_group: 'G3',
          },
        },
      ];

      const [result] = await validator.validateStudentRows(rows);

      expect(result.status).toBe(ImportRowStatus.ERROR);
      expect(result.plannedAction).toBeNull();
      const fields = result.errors.map((e) => e.field);
      expect(fields).toContain('name');
      expect(fields).toContain('admissionNumber');
      expect(fields).toContain('phone');
      expect(fields).toContain('collegeEmail');
      expect(fields).toContain('batchCode');
      expect(fields).toContain('subGroup');
    });

    it('detects scientific notation phone numbers', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: 'NEW002',
            name: 'Test Name',
            phone: '9.87654E+09',
            college_email: 'test@example.com',
            batch_code: 'ME202',
          },
          hasScientificPhone: true,
        },
      ];

      const [result] = await validator.validateStudentRows(rows);

      expect(result.status).toBe(ImportRowStatus.ERROR);
      const phoneError = result.errors.find((e) => e.field === 'phone');
      expect(phoneError).toBeDefined();
      expect(phoneError?.code).toBe('BAD_FORMAT');
      expect(phoneError?.message).toContain('scientific notation');
    });

    it('detects in-file duplicates for admission numbers and emails', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: 'DUP001',
            name: 'First User',
            phone: '9000000001',
            college_email: 'dup@example.com',
            batch_code: 'ME202',
          },
        },
        {
          rowNumber: 3,
          raw: {
            admission_number: 'DUP001',
            name: 'Second User',
            phone: '9000000002',
            college_email: 'dup@example.com',
            batch_code: 'ME202',
          },
        },
      ];

      const results = await validator.validateStudentRows(rows);

      expect(results[0].status).toBe(ImportRowStatus.ERROR);
      expect(results[1].status).toBe(ImportRowStatus.ERROR);
      expect(results[0].errors.some((e) => e.code === 'DUPLICATE_IN_FILE')).toBe(true);
      expect(results[1].errors.some((e) => e.code === 'DUPLICATE_IN_FILE')).toBe(true);
    });

    it('detects database email collision with a different student', async () => {
      const rows = [
        {
          rowNumber: 2,
          raw: {
            admission_number: 'NEW003',
            name: 'Test Collision',
            phone: '9000000003',
            college_email: 'taken@example.com', // taken by OTHER01
            batch_code: 'ME202',
          },
        },
      ];

      const [result] = await validator.validateStudentRows(rows);

      expect(result.status).toBe(ImportRowStatus.ERROR);
      const emailErr = result.errors.find((e) => e.field === 'collegeEmail');
      expect(emailErr?.code).toBe('EMAIL_EXISTS');
      expect(emailErr?.message).toContain('OTHER01');
    });
  });

  describe('validateSingleRow', () => {
    it('re-validates single row and checks against other rows in the same job and DB', async () => {
      mockPrisma.importRow.findUnique.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        normalized: {
          admissionNumber: 'ADM_BAD',
          name: 'Old Name',
          phone: '9000000001',
          collegeEmail: 'old@example.com',
          batchCode: 'ME202',
        },
      });

      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          normalized: {
            admissionNumber: 'OTHER_IN_JOB',
            collegeEmail: 'other@example.com',
          },
        },
      ]);

      const result = await validator.validateSingleRow('job-1', 'row-1', {
        admissionNumber: 'NEW_ADM',
        name: 'Fixed Name',
        phone: '9000000005',
        collegeEmail: 'fixed@example.com',
        batchCode: 'me202',
      });

      expect(result.status).toBe(ImportRowStatus.VALID);
      expect(result.plannedAction).toBe(ImportPlannedAction.INSERT);
      expect(result.normalized.name).toBe('Fixed Name');
      expect(result.normalized.batchCode).toBe('ME202');
    });

    it('detects duplicate admission number with another row in the same job', async () => {
      mockPrisma.importRow.findUnique.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        normalized: {
          admissionNumber: 'OLD',
          name: 'Old Name',
          phone: '9000000001',
          collegeEmail: 'old@example.com',
          batchCode: 'ME202',
        },
      });

      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          normalized: {
            admissionNumber: 'EXISTING_IN_JOB',
            collegeEmail: 'other@example.com',
          },
        },
      ]);

      const result = await validator.validateSingleRow('job-1', 'row-1', {
        admissionNumber: 'EXISTING_IN_JOB',
      });

      expect(result.status).toBe(ImportRowStatus.ERROR);
      expect(result.errors.some((e) => e.code === 'DUPLICATE_IN_FILE')).toBe(true);
    });
  });
});
