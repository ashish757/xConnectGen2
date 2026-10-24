import { of } from 'rxjs';
import {
  ActorContext,
  BatchGroup,
  DEFAULT_DAY_SETTINGS,
  Role,
  SERVICES,
  SlotKind,
  SubGroup,
  TimetableStatus,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../clock/clock.service';
import { TimetableConflictService } from './timetable-conflict.service';
import { TimetableService } from './timetable.service';

describe('TimetableService', () => {
  let service: TimetableService;
  let prisma: any;
  let auditService: any;
  let userClient: any;
  let clockService: ClockService;
  let conflictService: TimetableConflictService;
  let daySettingsService: any;

  const mockActor: ActorContext = {
    userId: 'admin-uuid',
    role: Role.SUPER_ADMIN,
  };

  const mockBellSchedule = {
    id: 'bs-g1',
    batchGroup: BatchGroup.GROUP_1,
    name: 'Group 1 Schedule',
    periods: [
      { id: 'bp-1', periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
      { id: 'bp-2', periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
      { id: 'bp-3', periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
      { id: 'bp-4', periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
      { id: 'bp-5', periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
      { id: 'bp-6', periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
      { id: 'bp-7', periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
      { id: 'bp-8', periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
    ],
  };

  beforeEach(() => {
    prisma = {
      bellSchedule: {
        findUnique: jest.fn().mockResolvedValue(mockBellSchedule),
      },
      timetable: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      timetableSlot: {
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findUnique: jest.fn(),
      },
      subject: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      groupSubject: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };

    auditService = {
      record: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    };

    userClient = {
      send: jest.fn(),
    };

    clockService = new ClockService();
    conflictService = new TimetableConflictService(clockService);
    daySettingsService = {
      getSettingsConfig: jest.fn().mockResolvedValue(DEFAULT_DAY_SETTINGS),
    };

    service = new TimetableService(
      prisma,
      auditService,
      clockService,
      conflictService,
      daySettingsService,
      userClient,
    );
  });

  describe('create', () => {
    it('creates a draft timetable with batch snapshot and writes an audit entry', async () => {
      userClient.send.mockReturnValue(
        of({
          id: 'batch-1',
          code: 'CSE-A',
          batchGroup: BatchGroup.GROUP_1,
        }),
      );

      prisma.timetable.create.mockResolvedValue({
        id: 'tt-1',
        batchId: 'batch-1',
        batchCode: 'CSE-A',
        batchGroup: BatchGroup.GROUP_1,
        name: 'Odd Sem 2026',
        effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
        effectiveTo: null,
        status: TimetableStatus.DRAFT,
        createdAt: new Date(),
        updatedAt: new Date(),
        slots: [],
      });

      const result = await service.create({
        actor: mockActor,
        batchId: 'batch-1',
        name: 'Odd Sem 2026',
        effectiveFrom: '2026-08-01',
      });

      expect(result.id).toBe('tt-1');
      expect(result.batchCode).toBe('CSE-A');
      expect(result.status).toBe(TimetableStatus.DRAFT);
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TIMETABLE_CREATED',
          entityType: 'TIMETABLE',
          entityId: 'tt-1',
        }),
        expect.anything(),
      );
    });

    it('rejects creation if effectiveTo is before effectiveFrom', async () => {
      await expect(
        service.create({
          actor: mockActor,
          batchId: 'batch-1',
          name: 'Invalid Dates',
          effectiveFrom: '2026-10-01',
          effectiveTo: '2026-08-01',
        }),
      ).rejects.toThrow(RpcException);
    });
  });

  describe('setStatus and activation rules', () => {
    it('rejects activation if timetable has no slots', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-1',
        batchId: 'batch-1',
        batchCode: 'CSE-A',
        batchGroup: BatchGroup.GROUP_1,
        name: 'Odd Sem',
        effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
        status: TimetableStatus.DRAFT,
        slots: [],
      });

      await expect(
        service.setStatus({
          actor: mockActor,
          id: 'tt-1',
          status: TimetableStatus.ACTIVE,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('automatically demotes existing ACTIVE timetable for same batch to DRAFT upon activation', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-draft',
        batchId: 'batch-1',
        batchCode: 'CSE-A',
        batchGroup: BatchGroup.GROUP_1,
        name: 'New Active Timetable',
        effectiveFrom: new Date('2026-09-01T00:00:00.000Z'),
        effectiveTo: null,
        status: TimetableStatus.DRAFT,
        slots: [{ id: 'slot-1', periodNumber: 1, dayOfWeek: 1, durationPeriods: 1, subjectId: 'sub-1', teacherId: 't-1' }],
      });

      prisma.timetable.findMany.mockResolvedValue([
        {
          id: 'tt-existing-active',
          batchId: 'batch-1',
          batchCode: 'CSE-A',
          name: 'Old Active Timetable',
          effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
          effectiveTo: new Date('2026-12-31T00:00:00.000Z'),
          status: TimetableStatus.ACTIVE,
          slots: [],
        },
      ]);

      prisma.timetable.update.mockResolvedValue({
        id: 'tt-draft',
        batchId: 'batch-1',
        batchCode: 'CSE-A',
        name: 'New Active Timetable',
        effectiveFrom: new Date('2026-09-01T00:00:00.000Z'),
        effectiveTo: null,
        status: TimetableStatus.ACTIVE,
        slots: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.setStatus({
        actor: mockActor,
        id: 'tt-draft',
        status: TimetableStatus.ACTIVE,
      });

      expect(res.status).toBe(TimetableStatus.ACTIVE);
      expect(prisma.timetable.updateMany).toHaveBeenCalledWith({
        where: {
          batchId: 'batch-1',
          status: TimetableStatus.ACTIVE,
          id: { not: 'tt-draft' },
        },
        data: { status: TimetableStatus.DRAFT },
      });
    });

    it('rejects deletion of ACTIVE timetable', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-active',
        name: 'Active Schedule',
        status: TimetableStatus.ACTIVE,
        slots: [],
      });

      await expect(
        service.deleteTimetable({ actor: mockActor, id: 'tt-active' }),
      ).rejects.toThrow(RpcException);
    });

    it('deletes DRAFT timetable successfully', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-draft',
        name: 'Draft Schedule',
        status: TimetableStatus.DRAFT,
        batchCode: 'CSE-A',
        slots: [],
      });

      const res = await service.deleteTimetable({ actor: mockActor, id: 'tt-draft' });
      expect(res.success).toBe(true);
      expect(prisma.timetable.delete).toHaveBeenCalledWith({ where: { id: 'tt-draft' } });
    });
  });

  describe('addSlot', () => {
    it('validates subject & teacher, checks conflicts, creates slot, and records audit entry', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-1',
        batchId: 'batch-1',
        batchCode: 'CSE-A',
        batchGroup: BatchGroup.GROUP_1,
        name: 'Odd Sem',
        effectiveFrom: new Date('2026-08-01T00:00:00.000Z'),
        effectiveTo: null,
        slots: [],
      });

      prisma.subject.findMany.mockResolvedValue([
        { id: 'sub-1', code: 'CS101', name: 'Data Structures', active: true },
      ]);

      userClient.send.mockReturnValue(
        of({
          teachers: [{ id: 'teacher-1', name: 'Dr. Alan Turing' }],
        }),
      );

      prisma.timetable.findMany.mockResolvedValue([]); // No other timetables

      prisma.timetableSlot.create.mockResolvedValue({
        id: 'slot-new',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 1,
        durationPeriods: 1,
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'Data Structures',
        teacherId: 'teacher-1',
        teacherName: 'Dr. Alan Turing',
        room: 'Lab 1',
        kind: 'LECTURE',
        subGroup: null,
        subGroupKey: 'ALL',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.addSlot({
        actor: mockActor,
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 1,
        subjectId: 'sub-1',
        teacherId: 'teacher-1',
        room: 'Lab 1',
        kind: SlotKind.LECTURE,
      });

      expect(res.id).toBe('slot-new');
      expect(res.startTime).toBe('08:50');
      expect(res.endTime).toBe('09:40');
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SLOT_ADDED',
          entityType: 'TIMETABLE_SLOT',
        }),
        expect.anything(),
      );
    });

    it('rejects lecture slot with subGroup', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-1',
        batchGroup: BatchGroup.GROUP_1,
        slots: [],
      });

      await expect(
        service.addSlot({
          actor: mockActor,
          timetableId: 'tt-1',
          dayOfWeek: 1,
          periodNumber: 1,
          subjectId: 'sub-1',
          teacherId: 'teacher-1',
          kind: SlotKind.LECTURE,
          subGroup: SubGroup.G1,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('rejects slot when subject is not in batch group subject list', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-1',
        batchGroupId: 'group-1',
        batchGroupName: 'Group 1',
        lunchAfterPeriod: 4,
        slots: [],
      });

      prisma.subject.findMany.mockResolvedValue([
        { id: 'sub-unallowed', code: 'ME101', name: 'Thermo', active: true },
      ]);
      userClient.send.mockReturnValue(of({ teachers: [{ id: 'teacher-1', name: 'Dr. Turing' }] }));
      prisma.groupSubject.findMany.mockResolvedValue([
        { batchGroupId: 'group-1', subjectId: 'sub-allowed' },
      ]);

      await expect(
        service.addSlot({
          actor: mockActor,
          timetableId: 'tt-1',
          dayOfWeek: 1,
          periodNumber: 1,
          subjectId: 'sub-unallowed',
          teacherId: 'teacher-1',
          kind: SlotKind.LECTURE,
        }),
      ).rejects.toThrow(RpcException);
    });

    it('allows slot when batch has no group (e.g. Mechanical branch)', async () => {
      prisma.timetable.findUnique.mockResolvedValue({
        id: 'tt-me',
        batchGroupId: null, // Unsegregated batch
        lunchAfterPeriod: 4,
        slots: [],
      });
      prisma.timetable.findMany.mockResolvedValue([]);

      prisma.subject.findMany.mockResolvedValue([
        { id: 'sub-me', code: 'ME101', name: 'Thermo', active: true },
      ]);
      userClient.send.mockReturnValue(of({ teachers: [{ id: 'teacher-1', name: 'Dr. Turing' }] }));
      prisma.timetableSlot.create.mockResolvedValue({
        id: 'slot-me-1',
        timetableId: 'tt-me',
        dayOfWeek: 1,
        periodNumber: 1,
        durationPeriods: 1,
        subjectId: 'sub-me',
        subjectCode: 'ME101',
        subjectName: 'Thermo',
        teacherId: 'teacher-1',
        teacherName: 'Dr. Turing',
        room: null,
        kind: 'LECTURE',
        subGroup: null,
        subGroupKey: 'ALL',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.addSlot({
        actor: mockActor,
        timetableId: 'tt-me',
        dayOfWeek: 1,
        periodNumber: 1,
        subjectId: 'sub-me',
        teacherId: 'teacher-1',
        kind: SlotKind.LECTURE,
      });

      expect(res.id).toBe('slot-me-1');
      expect(res.subjectCode).toBe('ME101');
    });

    it('creates timetable for batch without a group tag successfully', async () => {
      userClient.send.mockReturnValue(
        of({
          id: 'batch-me-101',
          code: 'ME101',
          batchGroupId: null,
          batchGroup: null,
        }),
      );

      prisma.timetable.create.mockResolvedValue({
        id: 'tt-me-created',
        batchId: 'batch-me-101',
        batchCode: 'ME101',
        batchGroupId: null,
        batchGroupName: null,
        name: 'ME101 Fall',
        effectiveFrom: new Date('2026-11-01T00:00:00Z'),
        effectiveTo: null,
        status: TimetableStatus.DRAFT,
        lunchAfterPeriod: 4,
        slots: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.create({
        actor: mockActor,
        batchId: 'batch-me-101',
        name: 'ME101 Fall',
        effectiveFrom: '2026-11-01',
      });

      expect(res.id).toBe('tt-me-created');
      expect(res.batchGroupId).toBeUndefined();
    });
  });
});
