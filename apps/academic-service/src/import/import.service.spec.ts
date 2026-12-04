import {
  ActorContext,
  BatchGroup,
  ErrorCode,
  ImportJobStatus,
  ImportJobType,
  ImportPlannedAction,
  ImportRowOutcome,
  ImportRowStatus,
  Role,
  SlotKind,
} from '@xconnect/contracts';
import { ImportService } from './import.service';

describe('ImportService', () => {
  let service: ImportService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockClock: any;
  let mockParser: any;
  let mockValidator: any;
  let mockLectureGen: any;

  const adminActor: ActorContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const sampleJob = {
    id: 'job-1',
    type: ImportJobType.TIMETABLES,
    status: ImportJobStatus.STAGED,
    fileName: 'timetable.csv',
    uploadedBy: adminActor.userId,
    totalRows: 2,
    validRows: 2,
    errorRows: 0,
    removedRows: 0,
    insertedRows: 0,
    updatedRows: 0,
    failedRows: 0,
    lockedAt: null,
    createdAt: new Date('2026-10-21T00:00:00.000Z'),
    updatedAt: new Date('2026-10-21T00:00:00.000Z'),
    completedAt: null,
  };

  const sampleRow1 = {
    id: 'row-1',
    jobId: 'job-1',
    rowNumber: 2,
    raw: {
      batch_code: 'ME202',
      day: 'Monday',
      period: '1',
      subject_code: 'CS101',
      teacher_email: 'davis@example.com',
      kind: 'LECTURE',
      effective_from: '2026-08-01',
      effective_to: '2026-12-31',
    },
    normalized: {
      batchCode: 'ME202',
      batchId: 'batch-1',
      batchGroup: BatchGroup.GROUP_1,
      dayOfWeek: 1,
      periodNumber: 1,
      durationPeriods: 1,
      subjectCode: 'CS101',
      subjectName: 'Intro to CS',
      subjectId: 'sub-1',
      teacherEmail: 'davis@example.com',
      teacherId: 'teacher-1',
      teacherName: 'Prof. Davis',
      kind: SlotKind.LECTURE,
      subGroup: null,
      subGroupKey: 'ALL',
      effectiveFrom: '2026-08-01',
      effectiveTo: '2026-12-31',
    },
    status: ImportRowStatus.VALID,
    plannedAction: ImportPlannedAction.INSERT,
    errors: [],
    outcome: ImportRowOutcome.PENDING,
    outcomeMessage: null,
  };

  beforeEach(() => {
    mockPrisma = {
      $transaction: jest.fn((cb: any) => cb(mockPrisma)),
      importJob: {
        create: jest.fn().mockResolvedValue(sampleJob),
        findUnique: jest.fn().mockResolvedValue(sampleJob),
        findMany: jest.fn().mockResolvedValue([sampleJob]),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn().mockImplementation(({ data }) => ({
          ...sampleJob,
          ...data,
          updatedAt: new Date(),
        })),
      },
      importRow: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        findUnique: jest.fn().mockResolvedValue(sampleRow1),
        findMany: jest.fn().mockResolvedValue([sampleRow1]),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn().mockImplementation(({ data }) => ({
          ...sampleRow1,
          ...data,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      timetable: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ id: 'tt-new', batchId: 'batch-1', slots: [{ id: 'slot-new' }] }),
        create: jest.fn().mockResolvedValue({ id: 'tt-new', batchId: 'batch-1' }),
        update: jest.fn().mockResolvedValue({ id: 'tt-old' }),
      },
      timetableSlot: {
        create: jest.fn().mockResolvedValue({ id: 'slot-new' }),
      },
      lecture: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    mockAudit = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    mockClock = {
      todayIst: jest.fn().mockReturnValue('2026-10-21'),
    };

    mockParser = {
      parseFile: jest.fn().mockResolvedValue({
        headers: ['batch_code', 'day', 'period'],
        rawRows: [{ rowNumber: 2, raw: sampleRow1.raw }],
      }),
    };

    mockValidator = {
      validateRows: jest.fn().mockResolvedValue([
        {
          rowNumber: 2,
          raw: sampleRow1.raw,
          normalized: sampleRow1.normalized,
          status: ImportRowStatus.VALID,
          plannedAction: ImportPlannedAction.INSERT,
          errors: [],
        },
      ]),
    };

    mockLectureGen = {
      generateForTimetable: jest.fn().mockResolvedValue({ createdCount: 4, skippedCount: 0 }),
    };

    service = new ImportService(
      mockPrisma,
      mockAudit,
      mockClock,
      mockParser,
      mockValidator,
      mockLectureGen,
    );
  });

  describe('stage', () => {
    it('parses base64 content, validates rows, and persists staged job and rows', async () => {
      const result = await service.stage({
        actor: adminActor,
        type: ImportJobType.TIMETABLES,
        fileName: 'timetable.csv',
        fileContentBase64: Buffer.from('test').toString('base64'),
      });

      expect(mockParser.parseFile).toHaveBeenCalled();
      expect(mockValidator.validateRows).toHaveBeenCalled();
      expect(mockPrisma.importJob.create).toHaveBeenCalled();
      expect(mockPrisma.importRow.createMany).toHaveBeenCalled();
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'TIMETABLE_IMPORT_STAGED' }),
        expect.anything(),
      );
      expect(result.id).toBe(sampleJob.id);
      expect(result.status).toBe(ImportJobStatus.STAGED);
    });
  });

  describe('updateRow', () => {
    it('updates fields on staged row and revalidates', async () => {
      const result = await service.updateRow(adminActor, {
        actor: adminActor,
        jobId: 'job-1',
        rowId: 'row-1',
        fields: { period: '2' },
      });

      expect(mockValidator.validateRows).toHaveBeenCalled();
      expect(mockPrisma.importRow.update).toHaveBeenCalled();
      expect(result.id).toBe('row-1');
    });
  });

  describe('removeRow', () => {
    it('marks row as REMOVED and updates job counts', async () => {
      const result = await service.removeRow(adminActor, 'job-1', 'row-1');

      expect(mockPrisma.importRow.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'row-1' },
          data: expect.objectContaining({ status: ImportRowStatus.REMOVED }),
        }),
      );
      expect(result.status).toBe(ImportRowStatus.REMOVED);
    });
  });

  describe('commit', () => {
    it('creates active timetable, creates slots, generates lectures, and marks COMPLETED', async () => {
      const result = await service.commit(adminActor, 'job-1');

      expect(mockPrisma.timetable.create).toHaveBeenCalled();
      expect(mockPrisma.timetableSlot.create).toHaveBeenCalled();
      expect(mockLectureGen.generateForTimetable).toHaveBeenCalled();
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'TIMETABLE_IMPORT_COMMIT_COMPLETED' }),
      );
      expect(mockPrisma.importJob.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'job-1' },
          data: expect.objectContaining({ status: ImportJobStatus.COMPLETED }),
        }),
      );
    });

    it('skips batch if any row in the batch has validation errors', async () => {
      mockPrisma.importRow.findMany.mockResolvedValue([
        {
          ...sampleRow1,
          status: ImportRowStatus.ERROR,
          errors: [{ field: 'period', code: 'INVALID_PERIOD', message: 'invalid' }],
        },
      ]);

      await service.commit(adminActor, 'job-1');

      expect(mockPrisma.timetable.create).not.toHaveBeenCalled();
      expect(mockPrisma.importRow.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ outcome: ImportRowOutcome.SKIPPED }),
        }),
      );
    });
  });

  describe('cancel', () => {
    it('cancels staged import job', async () => {
      const result = await service.cancel(adminActor, 'job-1');

      expect(mockPrisma.importJob.update).toHaveBeenCalledWith({
        where: { id: 'job-1' },
        data: { status: ImportJobStatus.CANCELLED },
      });
      expect(mockAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'TIMETABLE_IMPORT_CANCELLED' }),
      );
    });
  });

  describe('getSummary, revalidate metadata preservation & removeErrorRows', () => {
    it('passes persisted job metadata to validator during revalidate', async () => {
      const metadata = {
        name: 'CSE 14',
        effectiveFrom: '2026-07-27',
        lunchAfterPeriod: 4,
      };
      mockPrisma.importJob.findUnique.mockResolvedValue({
        ...sampleJob,
        metadata,
      });

      await service.revalidate(adminActor, 'job-1');

      expect(mockValidator.validateRows).toHaveBeenCalledWith(
        adminActor,
        expect.any(Array),
        metadata,
      );
    });

    it('computes summary counts and issue breakdown for timetable jobs', async () => {
      mockPrisma.importJob.findUnique.mockResolvedValue({
        ...sampleJob,
        totalRows: 2,
        validRows: 1,
        errorRows: 1,
        removedRows: 0,
      });
      mockPrisma.importRow.findMany.mockResolvedValue([
        sampleRow1,
        {
          ...sampleRow1,
          id: 'row-2',
          rowNumber: 3,
          status: ImportRowStatus.ERROR,
          plannedAction: null,
          errors: [
            { field: 'teacher', code: 'NOT_FOUND', message: 'Teacher not found' },
          ],
        },
      ]);

      const summary = await service.getSummary('job-1');

      expect(summary.insertCount).toBe(1);
      expect(summary.errorRows).toBe(1);
      expect(summary.availableErrorFields).toEqual(['teacher']);
      expect(summary.issues[0].code).toBe('NOT_FOUND');
    });

    it('removes all ERROR rows cleanly', async () => {
      mockPrisma.importRow.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.importRow.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);

      const res = await service.removeErrorRows({
        actor: adminActor,
        jobId: 'job-1',
      });

      expect(res.removedCount).toBe(1);
      expect(res.job.validRows).toBe(1);
      expect(res.job.errorRows).toBe(0);
      expect(res.job.removedRows).toBe(1);
    });
  });
});
