import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ACADEMIC_ADMIN_PATTERNS,
  BatchGroup,
  CalendarDayScopeKind,
  CalendarDayType,
  ErrorCode,
  ImportJobStatus,
  ImportJobType,
  ImportRowStatus,
  LectureStatus,
  Role,
  SERVICES,
  SlotKind,
  SubGroup,
  TOKEN_AUDIENCE,
  TokenScope,
  TimetableStatus,
} from '@xconnect/contracts';
import cookieParser from 'cookie-parser';
import { Request, Response, NextFunction, json, urlencoded } from 'express';
import * as jose from 'jose';
import { of } from 'rxjs';
import request from 'supertest';
import { AppModule } from '../app.module';

describe('Admin Gateway Academic Controllers Tests', () => {
  let app: INestApplication;
  let keyPair: jose.GenerateKeyPairResult;
  let mockAcademicClient: { send: jest.Mock };

  const validAdminId = '11111111-1111-4111-8111-111111111111';
  const testUuid = '22222222-2222-4222-8222-222222222222';
  const testUuid2 = '33333333-3333-4333-8333-333333333333';

  beforeAll(async () => {
    keyPair = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    const spkiPem = await jose.exportSPKI(keyPair.publicKey);
    process.env.JWT_PUBLIC_KEY = Buffer.from(spkiPem, 'utf8').toString('base64');
    process.env.ADMIN_CORS_ORIGINS = 'http://localhost:5174';
    process.env.COOKIE_NAME = 'xc_admin_refresh';
  });

  beforeEach(async () => {
    mockAcademicClient = { send: jest.fn().mockReturnValue(of({ success: true })) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SERVICES.ACADEMIC)
      .useValue(mockAcademicClient)
      .overrideProvider(SERVICES.USER)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.AUTH)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .overrideProvider(SERVICES.QUIZ)
      .useValue({ send: jest.fn().mockReturnValue(of({})) })
      .compile();

    app = moduleRef.createNestApplication(new ExpressAdapter(), { bodyParser: false });
    app.use(cookieParser());
    // Mirror main.ts dynamic body limits
    app.use((req: Request, res: Response, next: NextFunction) => {
      const isReplaceAll = Boolean(req.url && req.url.includes('/slots/replace-all'));
      const limit = isReplaceAll ? '1mb' : '100kb';
      json({ limit })(req, res, next);
    });
    app.use(urlencoded({ extended: true, limit: '100kb' }));

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const signToken = async (payload: {
    userId: string;
    role: Role;
    scope: TokenScope | string;
    audience?: string;
  }) => {
    return await new jose.SignJWT({
      role: payload.role,
      scope: payload.scope,
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('xconnect-auth')
      .setAudience(payload.audience || TOKEN_AUDIENCE.ADMIN)
      .setSubject(payload.userId)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(keyPair.privateKey);
  };

  const getAdminToken = async () =>
    signToken({
      userId: validAdminId,
      role: Role.SUPER_ADMIN,
      scope: TokenScope.FULL,
      audience: TOKEN_AUDIENCE.ADMIN,
    });

  // ==========================================
  // 1. Subjects & Bell Schedules
  // ==========================================
  describe('Subjects & Bell Schedules', () => {
    it('POST /admin/subjects calls SUBJECT.CREATE with actor', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, code: 'CS101', name: 'Intro CS' }));

      const res = await request(app.getHttpServer())
        .post('/admin/subjects')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: 'CS101', name: 'Intro CS', departmentId: testUuid })
        .expect(HttpStatus.CREATED);

      expect(res.body.code).toBe('CS101');
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.CREATE,
        expect.objectContaining({
          code: 'CS101',
          name: 'Intro CS',
          departmentId: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/subjects validation failure makes no service call', async () => {
      const token = await getAdminToken();
      await request(app.getHttpServer())
        .post('/admin/subjects')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Intro CS' }) // Missing required code
        .expect(HttpStatus.BAD_REQUEST);

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });

    it('GET /admin/subjects calls SUBJECT.LIST with actor and query params', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));

      await request(app.getHttpServer())
        .get('/admin/subjects?search=Algo&active=true&page=1&pageSize=10')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.LIST,
        expect.objectContaining({
          search: 'Algo',
          active: true,
          page: 1,
          pageSize: 10,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/subjects forwards groupId to SUBJECT.LIST', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));

      await request(app.getHttpServer())
        .get(`/admin/subjects?groupId=${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.LIST,
        expect.objectContaining({
          groupId: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/subjects/:id calls SUBJECT.GET', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, code: 'CS101' }));

      await request(app.getHttpServer())
        .get(`/admin/subjects/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.GET,
        expect.objectContaining({ id: testUuid, actor: { userId: validAdminId, role: Role.SUPER_ADMIN } }),
      );
    });

    it('PATCH /admin/subjects/:id calls SUBJECT.UPDATE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, name: 'Advanced CS' }));

      await request(app.getHttpServer())
        .patch(`/admin/subjects/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Advanced CS' })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.UPDATE,
        expect.objectContaining({ id: testUuid, name: 'Advanced CS', actor: { userId: validAdminId, role: Role.SUPER_ADMIN } }),
      );
    });

    it('PATCH /admin/subjects/:id/active calls SUBJECT.SET_ACTIVE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, active: false }));

      await request(app.getHttpServer())
        .patch(`/admin/subjects/${testUuid}/active`)
        .set('Authorization', `Bearer ${token}`)
        .send({ active: false })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SUBJECT.SET_ACTIVE,
        expect.objectContaining({ id: testUuid, active: false, actor: { userId: validAdminId, role: Role.SUPER_ADMIN } }),
      );
    });

    it('GET /admin/day-settings calls DAY_SETTINGS.GET', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(
        of({
          id: 'default',
          firstLectureStart: '08:50',
          lectureMinutes: 50,
          breakAfterPeriod: 2,
          breakMinutes: 10,
          lunchMinutes: 50,
          lecturesPerDay: 8,
        }),
      );

      await request(app.getHttpServer())
        .get('/admin/day-settings')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.GET,
        expect.objectContaining({ actor: { userId: validAdminId, role: Role.SUPER_ADMIN } }),
      );
    });

    it('PUT /admin/day-settings calls DAY_SETTINGS.UPDATE', async () => {
      const token = await getAdminToken();
      const payload = {
        firstLectureStart: '09:00',
        lectureMinutes: 50,
        breakAfterPeriod: 2,
        breakMinutes: 10,
        lunchMinutes: 50,
        lecturesPerDay: 8,
      };
      mockAcademicClient.send.mockReturnValue(of({ id: 'default', ...payload }));

      await request(app.getHttpServer())
        .put('/admin/day-settings')
        .set('Authorization', `Bearer ${token}`)
        .send(payload)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.UPDATE,
        expect.objectContaining({ ...payload, actor: { userId: validAdminId, role: Role.SUPER_ADMIN } }),
      );
    });
  });

  // ==========================================
  // 2. Timetables & Slots
  // ==========================================
  describe('Timetables & Slots', () => {
    it('POST /admin/timetables calls TIMETABLE.CREATE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, name: 'Fall 2026' }));

      await request(app.getHttpServer())
        .post('/admin/timetables')
        .set('Authorization', `Bearer ${token}`)
        .send({
          batchId: testUuid,
          name: 'Fall 2026',
          effectiveFrom: '2026-08-01',
          effectiveTo: '2026-12-31',
        })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE,
        expect.objectContaining({
          batchId: testUuid,
          name: 'Fall 2026',
          effectiveFrom: '2026-08-01',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/timetables calls TIMETABLE.LIST', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));

      await request(app.getHttpServer())
        .get(`/admin/timetables?batchId=${testUuid}&status=${TimetableStatus.ACTIVE}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST,
        expect.objectContaining({
          batchId: testUuid,
          status: TimetableStatus.ACTIVE,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('PATCH /admin/timetables/:id/status calls TIMETABLE.SET_STATUS', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, status: TimetableStatus.ACTIVE }));

      await request(app.getHttpServer())
        .patch(`/admin/timetables/${testUuid}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: TimetableStatus.ACTIVE })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS,
        expect.objectContaining({
          id: testUuid,
          status: TimetableStatus.ACTIVE,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/timetables/:id/apply-from calls TIMETABLE.APPLY_FROM', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ createdCount: 2, updatedCount: 1, cancelledCount: 0 }));

      await request(app.getHttpServer())
        .post(`/admin/timetables/${testUuid}/apply-from`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fromDate: '2026-10-26' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.TIMETABLE.APPLY_FROM,
        expect.objectContaining({
          timetableId: testUuid,
          fromDate: '2026-10-26',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/timetables/:id/slots calls SLOT.ADD', async () => {
      const token = await getAdminToken();
      const slotBody = {
        dayOfWeek: 1,
        periodNumber: 1,
        durationPeriods: 1,
        subjectId: testUuid2,
        teacherId: testUuid,
        kind: SlotKind.LECTURE,
      };
      mockAcademicClient.send.mockReturnValue(of({ id: 'slot-1', ...slotBody }));

      await request(app.getHttpServer())
        .post(`/admin/timetables/${testUuid}/slots`)
        .set('Authorization', `Bearer ${token}`)
        .send(slotBody)
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SLOT.ADD,
        expect.objectContaining({
          timetableId: testUuid,
          periodNumber: 1,
          kind: SlotKind.LECTURE,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('DELETE /admin/timetables/:id/slots/:slotId calls SLOT.REMOVE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ success: true, message: 'Removed' }));

      await request(app.getHttpServer())
        .delete(`/admin/timetables/${testUuid}/slots/${testUuid2}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SLOT.REMOVE,
        expect.objectContaining({
          id: testUuid2,
          timetableId: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('PUT /admin/timetables/:id/slots/replace-all allows large body (up to 1MB)', async () => {
      const token = await getAdminToken();
      // Generate a ~200KB payload of slots
      const largeSlots = Array.from({ length: 150 }, (_, i) => ({
        dayOfWeek: (i % 5) + 1,
        periodNumber: (i % 8) + 1,
        durationPeriods: 1,
        subjectId: testUuid2,
        teacherId: testUuid,
        kind: SlotKind.LECTURE,
        room: `Room ${i} - Extra verbose data string with padding padding padding padding padding padding padding`,
      }));

      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, slots: largeSlots }));

      await request(app.getHttpServer())
        .put(`/admin/timetables/${testUuid}/slots/replace-all`)
        .set('Authorization', `Bearer ${token}`)
        .send({ slots: largeSlots })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.SLOT.REPLACE_ALL,
        expect.objectContaining({
          timetableId: testUuid,
          slots: expect.any(Array),
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/timetables rejects large body (>100KB) with 413 Payload Too Large', async () => {
      const token = await getAdminToken();
      const largePayload = {
        batchId: testUuid,
        name: 'A'.repeat(120 * 1024), // 120KB payload
        effectiveFrom: '2026-08-01',
      };

      await request(app.getHttpServer())
        .post('/admin/timetables')
        .set('Authorization', `Bearer ${token}`)
        .send(largePayload)
        .expect(HttpStatus.PAYLOAD_TOO_LARGE);

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });
  });

  // ==========================================
  // 3. Lectures & Calendar
  // ==========================================
  describe('Lectures & Calendar', () => {
    it('GET /admin/lectures calls LECTURE.LIST with query filters', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 50 }));

      await request(app.getHttpServer())
        .get(`/admin/lectures?batchId=${testUuid}&fromDate=2026-10-01&toDate=2026-10-31`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST,
        expect.objectContaining({
          batchId: testUuid,
          fromDate: '2026-10-01',
          toDate: '2026-10-31',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/lectures/generate-range calls LECTURE.GENERATE_RANGE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ createdCount: 10, skippedCount: 2 }));

      await request(app.getHttpServer())
        .post('/admin/lectures/generate-range')
        .set('Authorization', `Bearer ${token}`)
        .send({
          batchId: testUuid,
          fromDate: '2026-11-01',
          toDate: '2026-11-20',
        })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.LECTURE.GENERATE_RANGE,
        expect.objectContaining({
          batchId: testUuid,
          fromDate: '2026-11-01',
          toDate: '2026-11-20',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/calendar calls CALENDAR_DAY.CREATE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, date: '2026-10-26', type: CalendarDayType.HOLIDAY }));

      await request(app.getHttpServer())
        .post('/admin/calendar')
        .set('Authorization', `Bearer ${token}`)
        .send({
          date: '2026-10-26',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.ALL,
          reason: 'National Holiday',
        })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.CREATE,
        expect.objectContaining({
          date: '2026-10-26',
          type: CalendarDayType.HOLIDAY,
          scopeKind: CalendarDayScopeKind.ALL,
          reason: 'National Holiday',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('DELETE /admin/calendar/:id calls CALENDAR_DAY.REMOVE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ success: true, message: 'Removed' }));

      await request(app.getHttpServer())
        .delete(`/admin/calendar/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.REMOVE,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });
  });

  // ==========================================
  // 4. Overrides
  // ==========================================
  describe('Lecture Overrides', () => {
    it('POST /admin/lectures/:id/override/change-teacher calls OVERRIDE.CHANGE_TEACHER', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, teacherId: testUuid2 }));

      await request(app.getHttpServer())
        .post(`/admin/lectures/${testUuid}/override/change-teacher`)
        .set('Authorization', `Bearer ${token}`)
        .send({ teacherId: testUuid2, reason: 'Substitute' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_TEACHER,
        expect.objectContaining({
          lectureId: testUuid,
          teacherId: testUuid2,
          reason: 'Substitute',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/lectures/:id/override/change-subject calls OVERRIDE.CHANGE_SUBJECT', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, subjectId: testUuid2 }));

      await request(app.getHttpServer())
        .post(`/admin/lectures/${testUuid}/override/change-subject`)
        .set('Authorization', `Bearer ${token}`)
        .send({ subjectId: testUuid2, reason: 'Curriculum update' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_SUBJECT,
        expect.objectContaining({
          lectureId: testUuid,
          subjectId: testUuid2,
          reason: 'Curriculum update',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/lectures/:id/override/swap calls OVERRIDE.SWAP_LECTURES', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ lecture1: {}, lecture2: {} }));

      await request(app.getHttpServer())
        .post(`/admin/lectures/${testUuid}/override/swap`)
        .set('Authorization', `Bearer ${token}`)
        .send({ targetLectureId: testUuid2, reason: 'Room swap' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.SWAP_LECTURES,
        expect.objectContaining({
          lecture1Id: testUuid,
          lecture2Id: testUuid2,
          reason: 'Room swap',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/lectures/:id/override/move calls OVERRIDE.MOVE_LECTURE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, periodNumber: 5 }));

      await request(app.getHttpServer())
        .post(`/admin/lectures/${testUuid}/override/move`)
        .set('Authorization', `Bearer ${token}`)
        .send({ targetPeriodNumber: 5, reason: 'Move to afternoon' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.MOVE_LECTURE,
        expect.objectContaining({
          lectureId: testUuid,
          targetPeriodNumber: 5,
          reason: 'Move to afternoon',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/lectures/:id/override/cancel calls OVERRIDE.CANCEL_LECTURE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, status: LectureStatus.CANCELLED }));

      await request(app.getHttpServer())
        .post(`/admin/lectures/${testUuid}/override/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Guest talk' })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CANCEL_LECTURE,
        expect.objectContaining({
          lectureId: testUuid,
          reason: 'Guest talk',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/overrides/extra calls OVERRIDE.ADD_EXTRA_LECTURE', async () => {
      const token = await getAdminToken();
      const extraPayload = {
        batchId: testUuid,
        lectureDate: '2026-10-26',
        periodNumber: 6,
        subjectId: testUuid2,
        teacherId: testUuid,
        kind: SlotKind.LECTURE,
        reason: 'Remedial coaching',
      };
      mockAcademicClient.send.mockReturnValue(of({ id: 'extra-1', ...extraPayload }));

      await request(app.getHttpServer())
        .post('/admin/overrides/extra')
        .set('Authorization', `Bearer ${token}`)
        .send(extraPayload)
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.ADD_EXTRA_LECTURE,
        expect.objectContaining({
          batchId: testUuid,
          periodNumber: 6,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/overrides/revert calls OVERRIDE.REVERT_DAY', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ restoredLecturesCount: 4, removedExtrasCount: 1 }));

      await request(app.getHttpServer())
        .post('/admin/overrides/revert')
        .set('Authorization', `Bearer ${token}`)
        .send({
          batchId: testUuid,
          lectureDate: '2026-10-26',
          reason: 'Reset to schedule',
        })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.OVERRIDE.REVERT_DAY,
        expect.objectContaining({
          batchId: testUuid,
          lectureDate: '2026-10-26',
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });
  });

  // ==========================================
  // 5. Academic Imports
  // ==========================================
  describe('Academic Imports', () => {
    it('POST /admin/academic-imports uploads file and calls IMPORT.STAGE', async () => {
      const token = await getAdminToken();
      const csvContent = 'batch_code,day,period\nME202,Monday,1';
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, status: ImportJobStatus.STAGED }));

      const res = await request(app.getHttpServer())
        .post('/admin/academic-imports')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from(csvContent), 'timetable.csv')
        .expect(HttpStatus.CREATED);

      expect(res.body.id).toBe(testUuid);
      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.STAGE,
        expect.objectContaining({
          type: ImportJobType.TIMETABLES,
          fileName: 'timetable.csv',
          fileContentBase64: Buffer.from(csvContent).toString('base64'),
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/academic-imports/:id/rows calls IMPORT.LIST_ROWS', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));

      await request(app.getHttpServer())
        .get(`/admin/academic-imports/${testUuid}/rows?status=${ImportRowStatus.ERROR}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_ROWS,
        expect.objectContaining({
          jobId: testUuid,
          status: ImportRowStatus.ERROR,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('PATCH /admin/academic-imports/:id/rows/:rowId calls IMPORT.UPDATE_ROW', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid2, status: ImportRowStatus.VALID }));

      await request(app.getHttpServer())
        .patch(`/admin/academic-imports/${testUuid}/rows/${testUuid2}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ fields: { day: 'Monday' } })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.UPDATE_ROW,
        expect.objectContaining({
          jobId: testUuid,
          rowId: testUuid2,
          fields: { day: 'Monday' },
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/academic-imports/:id/commit calls IMPORT.COMMIT', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, status: ImportJobStatus.COMPLETED }));

      await request(app.getHttpServer())
        .post(`/admin/academic-imports/${testUuid}/commit`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.COMMIT,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/academic-imports/:id/cancel calls IMPORT.CANCEL', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, status: ImportJobStatus.CANCELLED }));

      await request(app.getHttpServer())
        .post(`/admin/academic-imports/${testUuid}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.CANCEL,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/academic-imports/:id/revalidate calls IMPORT.REVALIDATE', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(
        of({ id: testUuid, status: ImportJobStatus.STAGED, errorRowsCount: 0, validRowsCount: 5 }),
      );

      await request(app.getHttpServer())
        .post(`/admin/academic-imports/${testUuid}/revalidate`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.IMPORT.REVALIDATE,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });
  });

  // ==========================================
  // 6. Academic Audit
  // ==========================================
  describe('Academic Audit', () => {
    it('GET /admin/academic-audit calls AUDIT.LIST with filters', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ items: [], total: 0, page: 1, pageSize: 20 }));

      await request(app.getHttpServer())
        .get('/admin/academic-audit?entityType=Subject&page=1&pageSize=10')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.AUDIT.LIST,
        expect.objectContaining({
          entityType: 'Subject',
          page: 1,
          pageSize: 10,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/academic-audit rejects date range > 90 days', async () => {
      const token = await getAdminToken();
      await request(app.getHttpServer())
        .get('/admin/academic-audit?from=2026-01-01&to=2026-06-01')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.BAD_REQUEST);

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });

    it('GET /admin/academic-audit/:id calls AUDIT.GET', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, action: 'SUBJECT_CREATED' }));

      await request(app.getHttpServer())
        .get(`/admin/academic-audit/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.AUDIT.GET,
        expect.objectContaining({
          id: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });
  });

  // ==========================================
  // 7. Group Subjects
  // ==========================================
  describe('Group Subjects', () => {
    it('GET /admin/group-subjects calls GROUP_SUBJECTS.LIST_ALL', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of([]));

      await request(app.getHttpServer())
        .get('/admin/group-subjects')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.LIST_ALL,
        expect.objectContaining({
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/group-subjects/report-invalid-slots calls REPORT_INVALID_SLOTS', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ invalidSlots: [], total: 0 }));

      await request(app.getHttpServer())
        .get('/admin/group-subjects/report-invalid-slots')
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.REPORT_INVALID_SLOTS,
        expect.objectContaining({
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('GET /admin/group-subjects/:batchGroupId calls GROUP_SUBJECTS.GET', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ batchGroupId: testUuid, batchGroupName: 'Group 1', subjects: [] }));

      await request(app.getHttpServer())
        .get(`/admin/group-subjects/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.GET,
        expect.objectContaining({
          batchGroupId: testUuid,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('PUT /admin/group-subjects/:batchGroupId calls GROUP_SUBJECTS.SET', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of([]));

      await request(app.getHttpServer())
        .put(`/admin/group-subjects/${testUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ subjectIds: [testUuid2] })
        .expect(HttpStatus.OK);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SET,
        expect.objectContaining({
          batchGroupId: testUuid,
          subjectIds: [testUuid2],
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/group-subjects/add calls GROUP_SUBJECTS.ADD', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ id: testUuid, batchGroupId: testUuid, subjectId: testUuid2 }));

      await request(app.getHttpServer())
        .post('/admin/group-subjects/add')
        .set('Authorization', `Bearer ${token}`)
        .send({ batchGroupId: testUuid, subjectId: testUuid2 })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.ADD,
        expect.objectContaining({
          batchGroupId: testUuid,
          subjectId: testUuid2,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });

    it('POST /admin/group-subjects/swap calls GROUP_SUBJECTS.SWAP', async () => {
      const token = await getAdminToken();
      mockAcademicClient.send.mockReturnValue(of({ success: true, countA: 2, countB: 2 }));

      await request(app.getHttpServer())
        .post('/admin/group-subjects/swap')
        .set('Authorization', `Bearer ${token}`)
        .send({ group1Id: testUuid, group2Id: testUuid2 })
        .expect(HttpStatus.CREATED);

      expect(mockAcademicClient.send).toHaveBeenCalledWith(
        ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SWAP,
        expect.objectContaining({
          group1Id: testUuid,
          group2Id: testUuid2,
          actor: { userId: validAdminId, role: Role.SUPER_ADMIN },
        }),
      );
    });
  });

  // ==========================================
  // 8. Security: Role and Audience enforcement
  // ==========================================
  describe('Role and Audience enforcement', () => {
    it('rejects TEACHER role with 403 Forbidden', async () => {
      const teacherToken = await signToken({
        userId: testUuid,
        role: Role.TEACHER,
        scope: TokenScope.FULL,
        audience: TOKEN_AUDIENCE.ADMIN,
      });

      await request(app.getHttpServer())
        .get('/admin/subjects')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(HttpStatus.FORBIDDEN);

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });

    it('rejects STUDENT role with 403 Forbidden', async () => {
      const studentToken = await signToken({
        userId: testUuid,
        role: Role.STUDENT,
        scope: TokenScope.FULL,
        audience: TOKEN_AUDIENCE.ADMIN,
      });

      await request(app.getHttpServer())
        .get('/admin/subjects')
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(HttpStatus.FORBIDDEN);

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });

    it('rejects non-admin token audience with 401/403', async () => {
      const wrongAudToken = await signToken({
        userId: validAdminId,
        role: Role.SUPER_ADMIN,
        scope: TokenScope.FULL,
        audience: TOKEN_AUDIENCE.DEFAULT, // Wrong audience!
      });

      await request(app.getHttpServer())
        .get('/admin/subjects')
        .set('Authorization', `Bearer ${wrongAudToken}`)
        .expect((res) => {
          expect([HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN]).toContain(res.status);
        });

      expect(mockAcademicClient.send).not.toHaveBeenCalled();
    });
  });
});
