import { of } from 'rxjs';
import {
  BatchGroup,
  BatchStatus,
  ImportRowStatus,
  Role,
  SlotKind,
  SubGroup,
  USER_ADMIN_PATTERNS,
  UserStatus,
} from '@xconnect/contracts';
import { ImportValidatorService } from './import-validator.service';

describe('ImportValidatorService', () => {
  let validator: ImportValidatorService;
  let mockPrisma: any;
  let mockBellScheduleService: any;
  let mockUserClient: any;

  const adminActor = {
    userId: 'admin-1',
    role: Role.SUPER_ADMIN,
  };

  const mockPeriods = [
    { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
    { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
    { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
    { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
    { periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
    { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
  ];

  beforeEach(() => {
    mockPrisma = {
      subject: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'sub-1', code: 'CS101', name: 'Intro to CS', active: true },
          { id: 'sub-2', code: 'CS102', name: 'DS Lab', active: true },
        ]),
      },
      timetableSlot: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    mockBellScheduleService = {
      get: jest.fn().mockResolvedValue({
        id: 'bs-1',
        batchGroup: BatchGroup.GROUP_1,
        periods: mockPeriods,
      }),
    };

    mockUserClient = {
      send: jest.fn().mockImplementation((pattern, payload) => {
        if (pattern === USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES) {
          return of({
            batches: [
              {
                id: 'batch-1',
                code: 'ME202',
                year: 2,
                batchGroup: BatchGroup.GROUP_1,
                status: BatchStatus.ACTIVE,
              },
            ],
          });
        }
        if (pattern === USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS) {
          return of({
            teachers: [
              {
                id: 'teacher-1',
                name: 'Prof. Davis',
                email: 'davis@example.com',
                status: UserStatus.ACTIVE,
              },
              {
                id: 'teacher-2',
                name: 'ZZ Import Alice',
                email: 'alice@example.com',
                status: UserStatus.ACTIVE,
              },
            ],
          });
        }
        return of(null);
      }),
    };

    validator = new ImportValidatorService(
      mockPrisma,
      mockBellScheduleService,
      mockUserClient,
    );
  });

  it('validates and normalizes valid timetable rows', async () => {
    const rawRows = [
      {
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
      },
      {
        rowNumber: 3,
        raw: {
          batch_code: 'ME202',
          day: '1',
          period: '2',
          subject_code: 'CS102',
          teacher_email: 'davis@example.com',
          kind: 'LAB',
          sub_group: 'G1',
          effective_from: '01-08-2026',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results).toHaveLength(2);
    expect(results[0].status).toBe(ImportRowStatus.VALID);
    expect(results[0].normalized?.dayOfWeek).toBe(1);
    expect(results[0].normalized?.kind).toBe(SlotKind.LECTURE);
    expect(results[0].normalized?.subGroupKey).toBe('ALL');

    expect(results[1].status).toBe(ImportRowStatus.VALID);
    expect(results[1].normalized?.subGroup).toBe(SubGroup.G1);
    expect(results[1].normalized?.subGroupKey).toBe('G1');
    expect(results[1].normalized?.effectiveFrom).toBe('2026-08-01');
  });

  it('allows concurrent lab slots for G1 and G2 in the same period', async () => {
    const rawRows = [
      {
        rowNumber: 2,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '2',
          subject_code: 'CS102',
          teacher_email: 'davis@example.com',
          kind: 'LAB',
          sub_group: 'G1',
          effective_from: '2026-08-01',
        },
      },
      {
        rowNumber: 3,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '2',
          subject_code: 'CS102',
          teacher_email: 'alice@example.com',
          kind: 'LAB',
          sub_group: 'G2',
          effective_from: '2026-08-01',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results[0].status).toBe(ImportRowStatus.VALID);
    expect(results[1].status).toBe(ImportRowStatus.VALID);
  });

  it('rejects lecture with sub_group', async () => {
    const rawRows = [
      {
        rowNumber: 2,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '1',
          subject_code: 'CS101',
          teacher_email: 'davis@example.com',
          kind: 'LECTURE',
          sub_group: 'G1',
          effective_from: '2026-08-01',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results[0].status).toBe(ImportRowStatus.ERROR);
    expect(results[0].errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'INVALID_SUBGROUP' }),
      ]),
    );
  });

  it('rejects unknown or inactive batch, teacher, or subject', async () => {
    const rawRows = [
      {
        rowNumber: 2,
        raw: {
          batch_code: 'UNKNOWN_BATCH',
          day: 'Monday',
          period: '1',
          subject_code: 'UNKNOWN_SUBJ',
          teacher_email: 'unknown@example.com',
          kind: 'LECTURE',
          effective_from: '2026-08-01',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results[0].status).toBe(ImportRowStatus.ERROR);
    expect(results[0].errors).toHaveLength(3);
  });

  it('detects intra-batch collision between overlapping periods', async () => {
    const rawRows = [
      {
        rowNumber: 2,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '1',
          subject_code: 'CS101',
          teacher_email: 'davis@example.com',
          kind: 'LECTURE',
          effective_from: '2026-08-01',
        },
      },
      {
        rowNumber: 3,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '1',
          subject_code: 'CS102',
          teacher_email: 'alice@example.com',
          kind: 'LECTURE',
          effective_from: '2026-08-01',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results[0].status).toBe(ImportRowStatus.ERROR);
    expect(results[1].status).toBe(ImportRowStatus.ERROR);
    expect(results[0].errors[0].code).toBe('BATCH_CONFLICT');
  });

  it('rejects slot spanning across lunch break', async () => {
    const rawRows = [
      {
        rowNumber: 2,
        raw: {
          batch_code: 'ME202',
          day: 'Monday',
          period: '4',
          duration: '2',
          subject_code: 'CS102',
          teacher_email: 'davis@example.com',
          kind: 'LAB',
          sub_group: 'G1',
          effective_from: '2026-08-01',
        },
      },
    ];

    const results = await validator.validateRows(adminActor, rawRows);

    expect(results[0].status).toBe(ImportRowStatus.ERROR);
    expect(results[0].errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'LUNCH_CONFLICT' }),
      ]),
    );
  });
});
