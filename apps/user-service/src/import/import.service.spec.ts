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

  const sampleActor: ActorContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(() => {
    mockPrisma = {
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
    };

    mockParser = {
      parseFile: jest.fn(),
    };

    mockValidator = {
      validateStudentRows: jest.fn(),
      validateSingleRow: jest.fn(),
    };

    mockStudentService = {
      create: jest.fn(),
      update: jest.fn(),
    };

    service = new ImportService(
      mockPrisma,
      mockParser,
      mockValidator,
      mockStudentService,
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

    it('rejects teacher import', async () => {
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
  });
});
