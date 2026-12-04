import { RpcException } from '@nestjs/microservices';
import {
  ActorContext,
  BatchStatus,
  ErrorCode,
  ImportJobStatus,
  ImportJobType,
  ImportPlannedAction,
  ImportRowOutcome,
  ImportRowStatus,
  Role,
} from '@xconnect/contracts';
import { ImportService } from './import.service';

describe('ImportService', () => {
  let service: ImportService;
  let mockPrisma: any;
  let mockParser: any;
  let mockValidator: any;
  let mockStudentService: any;
  let mockTeacherService: any;
  let mockCryptoService: any;

  const sampleActor: ActorContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    mockPrisma = {
      $transaction: jest.fn((cb: any) => cb(mockPrisma)),
      $queryRaw: jest.fn(),
      importJob: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
      importRow: {
        createMany: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      batch: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'batch-me202-id', code: 'ME202', status: BatchStatus.ACTIVE },
        ]),
      },
      student: {
        findUnique: jest.fn(),
      },
      teacher: {
        findUnique: jest.fn(),
      },
    };

    mockParser = {
      parseFile: jest.fn(),
    };

    mockValidator = {
      validateStudentRows: jest.fn(),
      validateTeacherRows: jest.fn(),
      validateSingleRow: jest.fn(),
    };

    mockStudentService = {
      create: jest.fn(),
      update: jest.fn(),
    };

    mockTeacherService = {
      create: jest.fn(),
      update: jest.fn(),
    };

    mockCryptoService = {
      encrypt: jest.fn().mockImplementation((val: string) => `enc_${val}`),
      decrypt: jest.fn().mockImplementation((val: string) => val.replace('enc_', '')),
      validateKey: jest.fn(),
    };

    service = new ImportService(
      mockPrisma,
      mockParser,
      mockValidator,
      mockStudentService,
      mockTeacherService,
      mockCryptoService,
    );
  });

  describe('stage', () => {
    it('creates a job and writes rows in chunks with STAGED status', async () => {
      mockParser.parseFile.mockResolvedValue({
        headers: ['admission_number', 'name', 'phone', 'college_email', 'batch_code'],
        rows: [{ rowNumber: 2, raw: {} }, { rowNumber: 3, raw: {} }],
      });

      mockValidator.validateStudentRows.mockResolvedValue([
        {
          rowNumber: 2,
          raw: { admission_number: 'ADM1' },
          normalized: { admissionNumber: 'ADM1' },
          status: ImportRowStatus.VALID,
          plannedAction: ImportPlannedAction.INSERT,
          errors: [],
        },
        {
          rowNumber: 3,
          raw: { admission_number: 'ADM2' },
          normalized: { admissionNumber: 'ADM2' },
          status: ImportRowStatus.ERROR,
          plannedAction: null,
          errors: [{ field: 'phone', code: 'BAD_FORMAT', message: 'Bad phone' }],
        },
      ]);

      mockPrisma.importJob.create.mockResolvedValue({
        id: 'job-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.STAGED,
        fileName: 'test.csv',
        uploadedBy: sampleActor.userId,
        totalRows: 2,
        validRows: 1,
        errorRows: 1,
        removedRows: 0,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        lockedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: null,
      });

      const res = await service.stage({
        actor: sampleActor,
        type: ImportJobType.STUDENTS,
        fileName: 'test.csv',
        fileContentBase64: Buffer.from('dummy').toString('base64'),
      });

      expect(res.id).toBe('job-1');
      expect(res.status).toBe(ImportJobStatus.STAGED);
      expect(res.totalRows).toBe(2);
      expect(res.validRows).toBe(1);
      expect(res.errorRows).toBe(1);
      expect(mockPrisma.importRow.createMany).toHaveBeenCalledTimes(1);
    });

    it('stages teacher import successfully and validates key', async () => {
      mockParser.parseFile.mockResolvedValue({
        headers: ['name', 'email', 'employee_id', 'phone'],
        rows: [{ rowNumber: 2, raw: {} }],
      });

      mockValidator.validateTeacherRows.mockResolvedValue([
        {
          rowNumber: 2,
          raw: { name: 'Prof. X', email: 'x@example.org' },
          normalized: { name: 'Prof. X', email: 'x@example.org', employeeId: null, phone: null },
          status: ImportRowStatus.VALID,
          plannedAction: ImportPlannedAction.INSERT,
          errors: [],
        },
      ]);

      mockPrisma.importJob.create.mockResolvedValue({
        id: 'job-teacher-1',
        type: ImportJobType.TEACHERS,
        status: ImportJobStatus.STAGED,
        fileName: 'teachers.csv',
        uploadedBy: sampleActor.userId,
        totalRows: 1,
        validRows: 1,
        errorRows: 0,
        removedRows: 0,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        lockedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: null,
      });

      mockPrisma.importRow.createMany.mockResolvedValue({ count: 1 });

      const res = await service.stage({
        actor: sampleActor,
        type: ImportJobType.TEACHERS,
        fileName: 'teachers.csv',
        fileContentBase64: 'abc',
      });

      expect(mockCryptoService.validateKey).toHaveBeenCalled();
      expect(res.id).toBe('job-teacher-1');
      expect(res.type).toBe(ImportJobType.TEACHERS);
    });

    it('fails teacher stage if encryption key is missing or invalid', async () => {
      mockCryptoService.validateKey.mockImplementationOnce(() => {
        throw new RpcException({
          code: ErrorCode.INTERNAL,
          message: 'Encryption key is missing or not configured',
        });
      });

      await expect(
        service.stage({
          actor: sampleActor,
          type: ImportJobType.TEACHERS,
          fileName: 'teachers.csv',
          fileContentBase64: 'abc',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('updateRow and removeRow', () => {
    it('updates a row and recalculates job counts', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.STAGED,
      });

      mockPrisma.importRow.findUnique.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        status: ImportRowStatus.ERROR,
      });

      mockValidator.validateSingleRow.mockResolvedValue({
        normalized: { admissionNumber: 'FIXED' },
        status: ImportRowStatus.VALID,
        plannedAction: ImportPlannedAction.INSERT,
        errors: [],
      });

      mockPrisma.importRow.update.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        rowNumber: 2,
        raw: {},
        normalized: { admissionNumber: 'FIXED' },
        status: ImportRowStatus.VALID,
        plannedAction: ImportPlannedAction.INSERT,
        errors: [],
        outcome: ImportRowOutcome.PENDING,
        outcomeMessage: null,
      });

      mockPrisma.importRow.count
        .mockResolvedValueOnce(1) // validRows
        .mockResolvedValueOnce(0) // errorRows
        .mockResolvedValueOnce(0); // removedRows

      const res = await service.updateRow({
        actor: sampleActor,
        jobId: 'job-1',
        rowId: 'row-1',
        fields: { admissionNumber: 'FIXED' },
      });

      expect(res.status).toBe(ImportRowStatus.VALID);
      expect(mockPrisma.importJob.update).toHaveBeenCalledWith({
        where: { id: 'job-1' },
        data: { validRows: 1, errorRows: 0, removedRows: 0 },
      });
    });

    it('removes a row and updates removedRows count', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.STAGED,
      });

      mockPrisma.importRow.findUnique.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        status: ImportRowStatus.VALID,
      });

      mockPrisma.importRow.update.mockResolvedValue({
        id: 'row-1',
        jobId: 'job-1',
        rowNumber: 2,
        raw: {},
        normalized: {},
        status: ImportRowStatus.REMOVED,
        plannedAction: null,
        errors: [],
        outcome: ImportRowOutcome.PENDING,
        outcomeMessage: null,
      });

      mockPrisma.importRow.count
        .mockResolvedValueOnce(0) // validRows
        .mockResolvedValueOnce(0) // errorRows
        .mockResolvedValueOnce(1); // removedRows

      const res = await service.removeRow({
        actor: sampleActor,
        jobId: 'job-1',
        rowId: 'row-1',
      });

      expect(res.status).toBe(ImportRowStatus.REMOVED);
      expect(mockPrisma.importJob.update).toHaveBeenCalledWith({
        where: { id: 'job-1' },
        data: { validRows: 0, errorRows: 0, removedRows: 1 },
      });
    });

    it('rejects updates if job is not STAGED', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.COMMITTING,
      });

      await expect(
        service.updateRow({
          actor: sampleActor,
          jobId: 'job-1',
          rowId: 'row-1',
          fields: {},
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('cancel', () => {
    it('cancels a STAGED job', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.STAGED,
      });

      mockPrisma.importJob.update.mockResolvedValue({
        id: 'job-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.CANCELLED,
        fileName: 'test.csv',
        uploadedBy: sampleActor.userId,
        totalRows: 1,
        validRows: 1,
        errorRows: 0,
        removedRows: 0,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        lockedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: null,
      });

      const res = await service.cancel({ actor: sampleActor, jobId: 'job-1' });
      expect(res.status).toBe(ImportJobStatus.CANCELLED);
    });

    it('rejects cancelling a completed job', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.COMPLETED,
      });

      await expect(
        service.cancel({ actor: sampleActor, jobId: 'job-1' }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('commit guards', () => {
    it('requires skipErrorRows if job has error rows', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.STAGED,
        errorRows: 2,
      });

      await expect(
        service.commit({
          actor: sampleActor,
          jobId: 'job-1',
          skipErrorRows: false,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('blocks commit if job is COMMITTING with an active lock (< 2 min)', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.COMMITTING,
        lockedAt: new Date(Date.now() - 30 * 1000), // 30s ago
        errorRows: 0,
      });

      await expect(
        service.commit({
          actor: sampleActor,
          jobId: 'job-1',
        }),
      ).rejects.toThrow(RpcException);
    });

    it('allows resume if COMMITTING with stale lock (> 2 min)', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        status: ImportJobStatus.COMMITTING,
        lockedAt: new Date(Date.now() - 3 * 60 * 1000), // 3 min ago
        errorRows: 0,
      });

      mockPrisma.importJob.update.mockResolvedValue({
        id: 'job-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.COMMITTING,
        fileName: 'test.csv',
        uploadedBy: sampleActor.userId,
        totalRows: 1,
        validRows: 1,
        errorRows: 0,
        removedRows: 0,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        lockedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        completedAt: null,
      });

      const res = await service.commit({
        actor: sampleActor,
        jobId: 'job-1',
      });

      expect(res.status).toBe(ImportJobStatus.COMMITTING);
    });
  });

  describe('background row processing', () => {
    it('processes rows, calls student create/update, and handles individual failures gracefully', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-1',
        type: ImportJobType.STUDENTS,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        totalRows: 2,
      });

      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          id: 'row-1',
          rowNumber: 2,
          plannedAction: ImportPlannedAction.INSERT,
          normalized: {
            admissionNumber: 'STUDENT1',
            name: 'Student One',
            phone: '9000000001',
            collegeEmail: 's1@example.com',
            batchCode: 'ME202',
          },
        },
        {
          id: 'row-2',
          rowNumber: 3,
          plannedAction: ImportPlannedAction.INSERT,
          normalized: {
            admissionNumber: 'STUDENT2',
            name: 'Student Two',
            phone: '9000000002',
            collegeEmail: 's2@example.com',
            batchCode: 'ME202',
          },
        },
      ]);

      // First student succeeds, second fails
      mockStudentService.create
        .mockResolvedValueOnce({ id: 'new-id-1' })
        .mockRejectedValueOnce(new Error('PROVISIONING_FAILED'));

      await service.processJobRows('job-1', sampleActor);

      // Verify row 1 marked INSERTED
      expect(mockPrisma.importRow.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'row-1' },
          data: expect.objectContaining({ outcome: ImportRowOutcome.INSERTED }),
        }),
      );

      // Verify row 2 marked FAILED with outcome message
      expect(mockPrisma.importRow.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'row-2' },
          data: expect.objectContaining({
            outcome: ImportRowOutcome.FAILED,
            outcomeMessage: 'PROVISIONING_FAILED',
          }),
        }),
      );

      // Verify job marked COMPLETED
      expect(mockPrisma.importJob.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({
            status: ImportJobStatus.COMPLETED,
            lockedAt: null,
          }),
        }),
      );
    });

    it('processes teacher rows, stores encrypted secrets for INSERT, and updates without touching passwords', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-t-1',
        type: ImportJobType.TEACHERS,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        totalRows: 2,
      });

      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          id: 'row-t-1',
          rowNumber: 2,
          plannedAction: ImportPlannedAction.INSERT,
          normalized: {
            name: 'Prof. X',
            email: 'x@example.org',
            employeeId: 'EMP_X',
            phone: '9000000001',
          },
        },
        {
          id: 'row-t-2',
          rowNumber: 3,
          plannedAction: ImportPlannedAction.UPDATE,
          normalized: {
            name: 'Dr. Grey',
            email: 'grey@example.org',
            employeeId: 'EMP_GREY',
            phone: '9000000002',
          },
        },
      ]);

      mockTeacherService.create.mockResolvedValue({
        teacher: { id: 'teacher-1', email: 'x@example.org' },
        temporaryPassword: 'TempPassword123!',
      });

      mockPrisma.teacher.findUnique.mockResolvedValue({
        id: 'teacher-2',
        email: 'grey@example.org',
      });
      mockTeacherService.update.mockResolvedValue({
        id: 'teacher-2',
        email: 'grey@example.org',
      });

      await service.processJobRows('job-t-1', sampleActor);

      // Verify row 1 stored encrypted secret in the same update as INSERTED
      expect(mockCryptoService.encrypt).toHaveBeenCalledWith('TempPassword123!');
      expect(mockPrisma.importRow.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'row-t-1' },
          data: expect.objectContaining({
            secret: 'enc_TempPassword123!',
            outcome: ImportRowOutcome.INSERTED,
          }),
        }),
      );

      // Verify row 2 was updated without touching passwords
      expect(mockTeacherService.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'teacher-2',
          email: 'grey@example.org',
        }),
      );
      expect(mockPrisma.importRow.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'row-t-2' },
          data: expect.objectContaining({
            outcome: ImportRowOutcome.UPDATED,
          }),
        }),
      );
    });
  });

  describe('retrieveCredentials', () => {
    it('retrieves credentials once, decrypts them, nulls secrets, and sets credentialsRetrievedAt', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-t-1',
        type: ImportJobType.TEACHERS,
        status: ImportJobStatus.COMPLETED,
        credentialsRetrievedAt: null,
      });

      mockPrisma.$queryRaw.mockResolvedValue([
        { id: 'job-t-1', credentialsRetrievedAt: null },
      ]);

      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          id: 'row-t-1',
          rowNumber: 2,
          secret: 'enc_SecretPass1',
          normalized: {
            name: 'Prof. X',
            email: 'x@example.org',
          },
        },
      ]);

      const res = await service.retrieveCredentials({
        actor: sampleActor,
        jobId: 'job-t-1',
      });

      expect(res.alreadyRetrieved).toBe(false);
      expect(res.credentials).toHaveLength(1);
      expect(res.credentials[0]).toEqual({
        rowNumber: 2,
        name: 'Prof. X',
        email: 'x@example.org',
        temporaryPassword: 'SecretPass1',
      });

      // Verify secrets nulled in DB
      expect(mockPrisma.importRow.updateMany).toHaveBeenCalledWith({
        where: {
          jobId: 'job-t-1',
          secret: { not: null },
        },
        data: {
          secret: null,
        },
      });

      // Verify credentialsRetrievedAt set
      expect(mockPrisma.importJob.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-t-1' },
          data: expect.objectContaining({
            credentialsRetrievedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('returns alreadyRetrieved true on second call', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-t-1',
        type: ImportJobType.TEACHERS,
        status: ImportJobStatus.COMPLETED,
        credentialsRetrievedAt: new Date(),
      });

      mockPrisma.$queryRaw.mockResolvedValue([
        { id: 'job-t-1', credentialsRetrievedAt: new Date() },
      ]);

      const res = await service.retrieveCredentials({
        actor: sampleActor,
        jobId: 'job-t-1',
      });

      expect(res.alreadyRetrieved).toBe(true);
      expect(res.credentials).toEqual([]);
      expect(mockPrisma.importRow.findMany).not.toHaveBeenCalled();
    });

    it('rejects credential retrieval for non-COMPLETED jobs', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-t-1',
        type: ImportJobType.TEACHERS,
        status: ImportJobStatus.COMMITTING,
      });

      await expect(
        service.retrieveCredentials({
          actor: sampleActor,
          jobId: 'job-t-1',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('getSummary, advanced listRows & removeErrorRows', () => {
    const sampleRows = [
      {
        id: 'r1',
        jobId: 'job-s-1',
        rowNumber: 2,
        raw: { admission_number: '', name: 'Aarav', phone: '9876543210' },
        normalized: null,
        status: ImportRowStatus.ERROR,
        plannedAction: null,
        errors: [
          {
            field: 'admission_number',
            code: 'REQUIRED',
            message: 'admission_number is required',
          },
        ],
        outcome: ImportRowOutcome.PENDING,
        outcomeMessage: null,
      },
      {
        id: 'r2',
        jobId: 'job-s-1',
        rowNumber: 3,
        raw: { admission_number: 'ADM2', name: 'Diya', phone: 'bad' },
        normalized: null,
        status: ImportRowStatus.ERROR,
        plannedAction: null,
        errors: [
          {
            field: 'phone',
            code: 'INVALID_FORMAT',
            message: 'phone must be 10 digits',
          },
        ],
        outcome: ImportRowOutcome.PENDING,
        outcomeMessage: null,
      },
      {
        id: 'r3',
        jobId: 'job-s-1',
        rowNumber: 4,
        raw: { admission_number: 'ADM3', name: 'Karan', phone: '9876543212' },
        normalized: { admissionNumber: 'ADM3', name: 'Karan', phone: '9876543212' },
        status: ImportRowStatus.VALID,
        plannedAction: ImportPlannedAction.INSERT,
        errors: [],
        outcome: ImportRowOutcome.PENDING,
        outcomeMessage: null,
      },
    ];

    it('computes short validation summary with missing field counts and planned action counts', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-s-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.STAGED,
        totalRows: 3,
        validRows: 1,
        errorRows: 2,
        removedRows: 0,
      });
      mockPrisma.importRow.findMany.mockResolvedValue(sampleRows);

      const summary = await service.getSummary('job-s-1');

      expect(summary.insertCount).toBe(1);
      expect(summary.updateCount).toBe(0);
      expect(summary.missingFieldCounts['admission_number']).toBe(1);
      expect(summary.badFormatCounts['phone']).toBe(1);
      expect(summary.issues.some((i) => i.label.includes('admission_number'))).toBe(true);
      expect(summary.availableErrorFields).toEqual(['admission_number', 'phone']);
    });

    it('filters rows by errorField and search query', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-s-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.STAGED,
      });
      mockPrisma.importRow.findMany.mockResolvedValue(sampleRows);

      const filtered = await service.listRows({
        actor: sampleActor,
        jobId: 'job-s-1',
        errorField: 'phone',
        search: 'Diya',
      });

      expect(filtered.total).toBe(1);
      expect(filtered.items[0].id).toBe('r2');
    });

    it('marks all ERROR rows as REMOVED and recounts job stats', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        id: 'job-s-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.STAGED,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockPrisma.importRow.updateMany.mockResolvedValue({ count: 2 });
      mockPrisma.importRow.count
        .mockResolvedValueOnce(1) // validRows
        .mockResolvedValueOnce(0) // errorRows
        .mockResolvedValueOnce(2); // removedRows
      mockPrisma.importJob.update.mockResolvedValue({
        id: 'job-s-1',
        type: ImportJobType.STUDENTS,
        status: ImportJobStatus.STAGED,
        totalRows: 3,
        validRows: 1,
        errorRows: 0,
        removedRows: 2,
        insertedRows: 0,
        updatedRows: 0,
        failedRows: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.removeErrorRows({
        actor: sampleActor,
        jobId: 'job-s-1',
      });

      expect(result.removedCount).toBe(2);
      expect(result.job.validRows).toBe(1);
      expect(result.job.errorRows).toBe(0);
      expect(result.job.removedRows).toBe(2);
    });
  });
});
