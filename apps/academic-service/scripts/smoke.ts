import * as dotenv from 'dotenv';
import * as path from 'path';

// Refuse to run if NODE_ENV is production
if (process.env.NODE_ENV === 'production') {
  console.error('[FAIL] Smoke tests are dev-only and will not run when NODE_ENV is production.');
  process.exit(1);
}

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom, timeout, catchError, of } from 'rxjs';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ACADEMIC_CATALOG_PATTERNS,
  BatchGroup,
  CalendarDayScopeKind,
  CalendarDayType,
  CancelReason,
  ErrorCode,
  HEALTH_PATTERNS,
  HEALTH_STATUS,
  ImportJobStatus,
  ImportJobType,
  ImportRowStatus,
  LectureSource,
  LectureStatus,
  Role,
  SERVICES,
  SlotKind,
  SubGroup,
  TimetableStatus,
} from '@xconnect/contracts';
import { PrismaClient } from '../src/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

async function main() {
  console.log('=== Academic Service Dev Smoke Test (Task A4: Timetables & Conflicts) ===\n');

  const host = process.env.HOST || '127.0.0.1';
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 4004;

  const client = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: { host, port },
  });

  const adminActor = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };

  const teacherActor = {
    userId: '22222222-2222-4222-8222-222222222222',
    role: Role.TEACHER,
  };

  const studentActor = {
    userId: '33333333-3333-4333-8333-333333333333',
    role: Role.STUDENT,
  };

  const send = async (pattern: string, payload: any) => {
    return firstValueFrom(
      client.send(pattern, payload).pipe(
        timeout(6000),
        catchError((err) => {
          return of({ __isError: true, error: err });
        }),
      ),
    );
  };

  const createdSubjectIds: string[] = [];
  const createdTimetableIds: string[] = [];

  const testSubjectCode1 = 'SMK_CS101';
  const testSubjectCode2 = 'SMK_CS102';

  // Known batch and teachers from user-service
  const testBatchId = '83629641-a04f-4cfa-8ce0-72b24c9cb482'; // ME202 (GROUP_1)
  const teacherDavisId = '47f63e18-858e-4275-8d06-29cadbda0f7f'; // Prof. Davis
  const teacherAliceId = '0c523aa3-9621-47d7-9655-e90426a3662f'; // ZZ Import Alice

  try {
    // 1. Health ping
    console.log('[1] Testing health.ping:');
    const health = await send(HEALTH_PATTERNS.PING, {});
    console.log('Health response:', JSON.stringify(health));
    if (health.status !== HEALTH_STATUS.OK || health.service !== SERVICES.ACADEMIC) {
      throw new Error('Health check failed');
    }

    // 2. Bell schedule get
    console.log('\n[2] Testing bell-schedule get for GROUP_1 and GROUP_2:');
    const b1 = await send(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.GET, {
      actor: adminActor,
      batchGroup: BatchGroup.GROUP_1,
    });
    console.log(`GROUP_1 periods count: ${b1.periods?.length}, lunch after P${b1.periods?.find((p: any) => p.lunchAfter)?.periodNumber}`);

    const b2 = await send(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.GET, {
      actor: adminActor,
      batchGroup: BatchGroup.GROUP_2,
    });
    console.log(`GROUP_2 periods count: ${b2.periods?.length}, lunch after P${b2.periods?.find((p: any) => p.lunchAfter)?.periodNumber}`);

    // 3. Create test subjects
    console.log('\n[3] Creating test subjects:');
    const sub1 = await send(ACADEMIC_ADMIN_PATTERNS.SUBJECT.CREATE, {
      actor: adminActor,
      code: testSubjectCode1,
      name: 'Smoke Test Algorithms',
    });
    console.log('Created Subject 1:', sub1.code, sub1.id);
    createdSubjectIds.push(sub1.id);

    const sub2 = await send(ACADEMIC_ADMIN_PATTERNS.SUBJECT.CREATE, {
      actor: adminActor,
      code: testSubjectCode2,
      name: 'Smoke Test Algorithms Lab',
    });
    console.log('Created Subject 2:', sub2.code, sub2.id);
    createdSubjectIds.push(sub2.id);

    // 4. Create Timetable (DRAFT)
    console.log('\n[4] Testing academic.admin.timetable.create for batch ME202:');
    const tt1 = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE, {
      actor: adminActor,
      batchId: testBatchId,
      name: 'ME202 Fall 2026',
      effectiveFrom: '2026-08-01',
      effectiveTo: '2026-12-31',
    });
    console.log('Created timetable:', JSON.stringify(tt1));
    if (tt1.__isError || !tt1.id) {
      throw new Error(`Failed to create timetable: ${JSON.stringify(tt1)}`);
    }
    createdTimetableIds.push(tt1.id);

    // 5. Timetable get & list
    console.log('\n[5] Testing academic.admin.timetable.get and list:');
    const ttGet = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.GET, {
      actor: adminActor,
      id: tt1.id,
    });
    console.log(`Get timetable id: ${ttGet.id}, status: ${ttGet.status}`);

    const ttList = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
    });
    console.log(`Listed timetables count: ${ttList.total}`);

    // 6. Test Slot Conflict 1: Invalid slot kind rule (LECTURE with subGroup G1)
    console.log('\n[6] Testing Slot Conflict 1: LECTURE with subGroup (expect VALIDATION_FAILED):');
    const errKind = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 1,
      subjectId: sub1.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LECTURE,
      subGroup: SubGroup.G1,
    });
    console.log('Lecture with subGroup rejection:', JSON.stringify(errKind));
    if (!errKind.__isError || errKind.error?.code !== ErrorCode.VALIDATION_FAILED) {
      throw new Error('Expected VALIDATION_FAILED for lecture with subGroup');
    }

    // 7. Test Slot Conflict 2: Multi-period lab spanning across lunch break
    // In GROUP_1, P4 is 11:30-12:20, lunchAfter is true. A 2-period lab starting at P4 crosses lunch.
    console.log('\n[7] Testing Slot Conflict 2: Lab slot spanning across lunch break (expect VALIDATION_FAILED):');
    const errLunch = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 4,
      durationPeriods: 2,
      subjectId: sub2.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LAB,
      subGroup: SubGroup.G1,
    });
    console.log('Crossing lunch rejection:', JSON.stringify(errLunch));
    if (!errLunch.__isError || errLunch.error?.code !== ErrorCode.VALIDATION_FAILED) {
      throw new Error('Expected VALIDATION_FAILED for slot crossing lunch break');
    }

    // 8. Add valid slot: P1 LECTURE Prof. Davis
    console.log('\n[8] Adding valid slot 1: Day 1 P1 LECTURE Prof. Davis:');
    const slot1 = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 1,
      durationPeriods: 1,
      subjectId: sub1.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LECTURE,
    });
    console.log(`Added slot 1: id=${slot1.id}, times=${slot1.startTime}-${slot1.endTime}`);

    // 9. Test Slot Conflict 3: Intra-batch collision (same period, whole batch)
    console.log('\n[9] Testing Slot Conflict 3: Intra-batch collision in P1 (expect CONFLICT):');
    const errBatchCol = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 1,
      durationPeriods: 1,
      subjectId: sub2.id,
      teacherId: teacherAliceId,
      kind: SlotKind.LAB,
      subGroup: SubGroup.G1,
    });
    console.log('Batch collision rejection:', JSON.stringify(errBatchCol));
    if (!errBatchCol.__isError || errBatchCol.error?.code !== ErrorCode.CONFLICT) {
      throw new Error('Expected CONFLICT for intra-batch collision');
    }

    // 10. Add concurrent Lab slots for G1 and G2:
    // P2-P3 (2 periods) on Day 1: G1 with Prof. Davis, G2 with Alice
    console.log('\n[10] Adding concurrent lab slots (G1 Prof. Davis & G2 Alice at P2-P3):');
    const slotG1 = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 2,
      durationPeriods: 2,
      subjectId: sub2.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LAB,
      subGroup: SubGroup.G1,
    });
    console.log(`Added G1 Lab slot: ${slotG1.startTime}-${slotG1.endTime}, subGroupKey=${slotG1.subGroupKey}`);

    const slotG2 = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 2,
      durationPeriods: 2,
      subjectId: sub2.id,
      teacherId: teacherAliceId,
      kind: SlotKind.LAB,
      subGroup: SubGroup.G2,
    });
    console.log(`Added G2 Lab slot: ${slotG2.startTime}-${slotG2.endTime}, subGroupKey=${slotG2.subGroupKey}`);

    const slotP4 = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 4,
      durationPeriods: 1,
      subjectId: sub2.id,
      teacherId: teacherAliceId,
      kind: SlotKind.LECTURE,
    });
    console.log(`Added Day 1 P4 slot: id=${slotP4.id}, times=${slotP4.startTime}-${slotP4.endTime}`);

    // 11. Test Slot Conflict 4: Intra-timetable teacher collision
    // Try to assign Prof. Davis to another slot during P2-P3 on Day 1
    console.log('\n[11] Testing Slot Conflict 4: Teacher collision within timetable (expect CONFLICT):');
    const errTeacherIntra = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 1,
      periodNumber: 3,
      durationPeriods: 1,
      subjectId: sub1.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LECTURE,
    });
    console.log('Teacher collision rejection:', JSON.stringify(errTeacherIntra));
    if (!errTeacherIntra.__isError || errTeacherIntra.error?.code !== ErrorCode.CONFLICT) {
      throw new Error('Expected CONFLICT for teacher collision');
    }

    // 12. Test Activation Conflict: Empty timetable activation rejection
    console.log('\n[12] Testing activation rejection on empty timetable:');
    const emptyTt = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE, {
      actor: adminActor,
      batchId: testBatchId,
      name: 'Empty Draft Timetable',
      effectiveFrom: '2027-01-01',
    });
    createdTimetableIds.push(emptyTt.id);

    const errEmptyAct = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS, {
      actor: adminActor,
      id: emptyTt.id,
      status: TimetableStatus.ACTIVE,
    });
    console.log('Empty activation rejection:', JSON.stringify(errEmptyAct));
    if (!errEmptyAct.__isError || errEmptyAct.error?.code !== ErrorCode.VALIDATION_FAILED) {
      throw new Error('Expected VALIDATION_FAILED when activating empty timetable');
    }

    // 13. Activate Timetable 1
    console.log('\n[13] Activating Timetable 1:');
    const actTt1 = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS, {
      actor: adminActor,
      id: tt1.id,
      status: TimetableStatus.ACTIVE,
    });
    console.log(`Timetable 1 status after activation: ${actTt1.status}`);
    if (actTt1.status !== TimetableStatus.ACTIVE) {
      throw new Error('Failed to activate timetable 1');
    }

    // 14. Test Activation Conflict: Overlapping active timetable for the same batch
    console.log('\n[14] Testing Activation Conflict: Overlapping active timetable for same batch (expect CONFLICT):');
    const tt2 = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE, {
      actor: adminActor,
      batchId: testBatchId,
      name: 'ME202 Overlapping Timetable',
      effectiveFrom: '2026-09-01',
      effectiveTo: '2026-11-30',
    });
    createdTimetableIds.push(tt2.id);

    // Add a slot to tt2 so it is not empty
    await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt2.id,
      dayOfWeek: 2,
      periodNumber: 1,
      subjectId: sub1.id,
      teacherId: teacherAliceId,
      kind: SlotKind.LECTURE,
    });

    const errDupActive = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS, {
      actor: adminActor,
      id: tt2.id,
      status: TimetableStatus.ACTIVE,
    });
    console.log('Overlapping active timetable rejection:', JSON.stringify(errDupActive));
    if (!errDupActive.__isError || errDupActive.error?.code !== ErrorCode.CONFLICT) {
      throw new Error('Expected CONFLICT when activating overlapping timetable for same batch');
    }

    // 15. Test Catalog Current Timetable endpoint
    console.log('\n[15] Testing academic.catalog.timetable.get-current for batch ME202:');
    const currentTt = await send(ACADEMIC_CATALOG_PATTERNS.TIMETABLE.GET_CURRENT, {
      actor: adminActor,
      batchId: testBatchId,
    });
    console.log(`Current timetable: ${currentTt?.name}, slots count: ${currentTt?.slots?.length}`);
    if (!currentTt || currentTt.id !== tt1.id) {
      throw new Error('Expected current timetable to match active timetable 1');
    }

    // 16. Lecture verification from activation (Task A5)
    console.log('\n[16] Testing academic.admin.lecture.list after timetable activation:');
    const lectureList = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
      status: LectureStatus.SCHEDULED,
      page: 1,
      pageSize: 50,
    });
    console.log(`Generated lectures count for batch ME202: ${lectureList.total}`);
    if (!lectureList || lectureList.total === 0 || !lectureList.items?.length) {
      throw new Error('Expected lectures to be generated upon timetable activation');
    }
    const sampleLec = lectureList.items[0];
    console.log(`Sample lecture: ID=${sampleLec.id}, Date=${sampleLec.lectureDate}, Period=${sampleLec.periodNumber}, StartsAt=${sampleLec.startsAt}, EndsAt=${sampleLec.endsAt}, Subject=${sampleLec.subjectCode}, Teacher=${sampleLec.teacherName}, Status=${sampleLec.status}`);
    if (sampleLec.source !== LectureSource.TEMPLATE || sampleLec.status !== LectureStatus.SCHEDULED) {
      throw new Error(`Unexpected lecture state: source=${sampleLec.source}, status=${sampleLec.status}`);
    }

    // 17. Lecture Idempotency test
    console.log('\n[17] Testing academic.admin.lecture.generate-range idempotency:');
    // First run extends beyond the 21-day activation horizon (2026-11-11 -> 2026-11-20)
    const genRes1 = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.GENERATE_RANGE, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-21',
      toDate: '2026-11-20',
    });
    console.log(`Range extension run: createdCount=${genRes1.createdCount}, skippedCount=${genRes1.skippedCount}`);

    // Second run with the exact same range must be strictly idempotent: createdCount=0, skippedCount>0
    const idemRes = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.GENERATE_RANGE, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-21',
      toDate: '2026-11-20',
    });
    console.log(`Repeat idempotency run: createdCount=${idemRes.createdCount}, skippedCount=${idemRes.skippedCount}`);
    if (idemRes.createdCount !== 0 || idemRes.skippedCount === 0) {
      throw new Error(`Expected createdCount=0 and skippedCount>0 on repeat generation, got created=${idemRes.createdCount}, skipped=${idemRes.skippedCount}`);
    }

    // 18. Pattern Change: Apply Timetable From
    console.log('\n[18] Testing academic.admin.timetable.apply-from (pattern change):');
    // Add Wednesday P1 slot to timetable
    const slotWed = await send(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
      actor: adminActor,
      timetableId: tt1.id,
      dayOfWeek: 3, // Wednesday
      periodNumber: 1,
      durationPeriods: 1,
      subjectId: sub1.id,
      teacherId: teacherDavisId,
      kind: SlotKind.LECTURE,
    });
    console.log(`Added Wednesday P1 slot for Prof. Davis (id: ${slotWed.id})`);

    const applyRes = await send(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.APPLY_FROM, {
      actor: adminActor,
      timetableId: tt1.id,
      fromDate: '2026-10-26', // Next Monday
    });
    console.log(`Apply timetable from response: createdCount=${applyRes.createdCount}, updatedCount=${applyRes.updatedCount}, cancelledCount=${applyRes.cancelledCount}`);
    if (applyRes.createdCount === 0) {
      throw new Error('Expected new lectures to be created for Wednesday slot');
    }

    // 19. Exclusion Constraint verification (overlapping SCHEDULED lecture for same teacher)
    console.log('\n[19] Testing PostgreSQL btree_gist exclusion constraint on overlapping teacher lectures:');
    const adapter = new PrismaPg(
      { connectionString: process.env.DATABASE_URL || 'postgresql://ashish@localhost:5432/xconnect?schema=academic' },
      { schema: 'academic' },
    );
    const directPrisma = new PrismaClient({ adapter });
    await directPrisma.$connect();

    let exclusionTriggered = false;
    try {
      // Find an existing lecture for Prof. Davis
      const davisLec = await directPrisma.lecture.findFirst({
        where: { teacherId: teacherDavisId, status: LectureStatus.SCHEDULED },
      });
      if (!davisLec) {
        throw new Error('Could not find existing scheduled lecture for Prof. Davis');
      }

      // Attempt to insert another scheduled lecture for Davis in a different batch at the exact same startsAt / endsAt
      await directPrisma.lecture.create({
        data: {
          batchId: '00000000-0000-0000-0000-000000000001',
          batchCode: 'CS101',
          batchGroup: BatchGroup.GROUP_1,
          subGroupKey: 'ALL',
          lectureDate: davisLec.lectureDate,
          periodNumber: davisLec.periodNumber,
          durationPeriods: davisLec.durationPeriods,
          startsAt: davisLec.startsAt,
          endsAt: davisLec.endsAt,
          subjectId: sub1.id,
          subjectCode: testSubjectCode1,
          subjectName: 'Dev Smoke Subject 1',
          teacherId: teacherDavisId,
          teacherName: 'Prof. Davis',
          kind: SlotKind.LECTURE,
          status: LectureStatus.SCHEDULED,
          source: LectureSource.EXTRA,
        },
      });
    } catch (err: any) {
      if (err.message?.includes('no_overlapping_teacher_scheduled_lectures') || err.message?.includes('exclusion constraint')) {
        exclusionTriggered = true;
        console.log('Confirmed exclusion constraint triggered correctly:', err.message.slice(0, 120));
      } else {
        throw err;
      }
    } finally {
      await directPrisma.$disconnect();
    }

    if (!exclusionTriggered) {
      throw new Error('Expected PostgreSQL exclusion constraint to reject overlapping scheduled lecture for same teacher');
    }

    // 20. Catalog lecture endpoints
    console.log('\n[20] Testing academic.catalog.lectures.* endpoints:');
    const batchLectures = await send(ACADEMIC_CATALOG_PATTERNS.LECTURES.LIST_BY_BATCH, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-21',
      toDate: '2026-10-31',
    });
    console.log(`Catalog batch lectures returned: ${batchLectures?.length}`);
    if (!Array.isArray(batchLectures) || batchLectures.length === 0) {
      throw new Error('Expected catalog batch lectures to return items');
    }

    const teacherLectures = await send(ACADEMIC_CATALOG_PATTERNS.LECTURES.LIST_BY_TEACHER, {
      actor: adminActor,
      teacherId: teacherDavisId,
      fromDate: '2026-10-21',
      toDate: '2026-10-31',
    });
    console.log(`Catalog teacher lectures returned for Prof. Davis: ${teacherLectures?.length}`);
    if (!Array.isArray(teacherLectures) || teacherLectures.length === 0) {
      throw new Error('Expected catalog teacher lectures to return items');
    }

    const singleLec = await send(ACADEMIC_CATALOG_PATTERNS.LECTURES.GET, {
      actor: adminActor,
      id: batchLectures[0].id,
    });
    console.log(`Catalog get lecture response: ID=${singleLec?.id}, Subject=${singleLec?.subjectCode}`);
    if (!singleLec || singleLec.id !== batchLectures[0].id) {
      throw new Error('Expected catalog get lecture to match requested ID');
    }

    // 62-day limit rejection test
    const errTooLong = await send(ACADEMIC_CATALOG_PATTERNS.LECTURES.LIST_BY_BATCH, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-01-01',
      toDate: '2026-04-01',
    });
    console.log('Catalog 62-day limit rejection:', JSON.stringify(errTooLong));
    if (!errTooLong.__isError || errTooLong.error?.code !== ErrorCode.VALIDATION_FAILED) {
      throw new Error('Expected VALIDATION_FAILED when querying lecture range > 62 days');
    }

    // 21. Calendar Day: Declare a holiday (Task A6)
    console.log('\n[21] Testing academic.admin.calendar-day.create (declare holiday):');
    const holidayRes = await send(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.CREATE, {
      actor: adminActor,
      date: '2026-10-26',
      type: CalendarDayType.HOLIDAY,
      scopeKind: CalendarDayScopeKind.ALL,
      reason: 'College Founder Day Holiday',
    });
    console.log(`Created calendar day: ID=${holidayRes.id}, Date=${holidayRes.date}, Type=${holidayRes.type}`);

    // Verify lectures on 2026-10-26 are now CANCELLED with reason HOLIDAY
    const holLectures = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-26',
      toDate: '2026-10-26',
    });
    console.log(`Lectures on 2026-10-26 after holiday: ${holLectures.total} (all should be CANCELLED)`);
    if (holLectures.items.some((l: any) => l.status !== LectureStatus.CANCELLED || l.cancelReason !== CancelReason.HOLIDAY)) {
      throw new Error('Expected all lectures on holiday date to be CANCELLED with reason HOLIDAY');
    }

    // 22. Calendar Day: Remove holiday and restore lectures
    console.log('\n[22] Testing academic.admin.calendar-day.remove (restore lectures):');
    const remHoliday = await send(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.REMOVE, {
      actor: adminActor,
      id: holidayRes.id,
    });
    console.log(`Removed calendar day: ${remHoliday.message}, restored ${remHoliday.restoredLecturesCount} lectures`);
    if (remHoliday.restoredLecturesCount === 0) {
      throw new Error('Expected lectures to be restored upon holiday removal');
    }

    const restoredLectures = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-26',
      toDate: '2026-10-26',
      status: LectureStatus.SCHEDULED,
    });
    console.log(`Scheduled lectures on 2026-10-26 after holiday removal: ${restoredLectures.total}`);
    if (restoredLectures.total === 0) {
      throw new Error('Expected scheduled lectures to be present after holiday removal');
    }

    // 23. Overrides: Change teacher and Change subject
    console.log('\n[23] Testing academic.admin.override.change-teacher & change-subject:');
    const p1Lec = restoredLectures.items.find((l: any) => l.periodNumber === 1);
    const p4Lec = restoredLectures.items.find((l: any) => l.periodNumber === 4);
    if (!p1Lec || !p4Lec) {
      throw new Error(`Expected both P1 and P4 lectures to exist on 2026-10-26, found P1=${!!p1Lec}, P4=${!!p4Lec}`);
    }
    console.log(`Target lectures: P1=${p1Lec.id} (${p1Lec.teacherName}), P4=${p4Lec.id} (${p4Lec.teacherName})`);

    const chgTeacherRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_TEACHER, {
      actor: adminActor,
      lectureId: p4Lec.id,
      teacherId: teacherDavisId,
      reason: 'Prof. Alice reassigned',
    });
    console.log('Changed teacher raw response:', JSON.stringify(chgTeacherRes));
    if (chgTeacherRes.teacherId !== teacherDavisId || chgTeacherRes.source !== LectureSource.OVERRIDE) {
      throw new Error('Expected teacher to be Davis and source to be OVERRIDE');
    }

    const chgSubRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_SUBJECT, {
      actor: adminActor,
      lectureId: p4Lec.id,
      subjectId: sub1.id,
      reason: 'Curriculum swap',
    });
    console.log(`Changed subject response: Subject=${chgSubRes.subjectCode}`);
    if (chgSubRes.subjectId !== sub1.id) {
      throw new Error('Expected subject to be updated to sub1');
    }

    // 24. Overrides: Swap lectures
    console.log('\n[24] Testing academic.admin.override.swap-lectures:');
    const swapRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.SWAP_LECTURES, {
      actor: adminActor,
      lecture1Id: p1Lec.id,
      lecture2Id: p4Lec.id,
      reason: 'Swap P1 and P4',
    });
    console.log(`Swapped lectures: Lec1 now P${swapRes.lecture1?.periodNumber}, Lec2 now P${swapRes.lecture2?.periodNumber}`);
    if (swapRes.lecture1?.periodNumber !== 4 || swapRes.lecture2?.periodNumber !== 1) {
      throw new Error('Expected period numbers to be swapped between P1 and P4');
    }

    // 25. Overrides: Move, Cancel, and Add Extra lecture
    console.log('\n[25] Testing academic.admin.override.move-lecture, cancel-lecture & add-extra-lecture:');
    const moveRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.MOVE_LECTURE, {
      actor: adminActor,
      lectureId: p4Lec.id,
      targetPeriodNumber: 5,
      reason: 'Move to afternoon period 5',
    });
    console.log(`Moved lecture: now at P${moveRes.periodNumber}, startsAt=${moveRes.startsAt}`);
    if (moveRes.periodNumber !== 5) {
      throw new Error('Expected lecture to be moved to period 5');
    }

    const cancelRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CANCEL_LECTURE, {
      actor: adminActor,
      lectureId: p4Lec.id,
      reason: 'Cancelled by admin for guest seminar',
    });
    console.log(`Cancelled lecture: Status=${cancelRes.status}, Reason=${cancelRes.cancelReason}`);
    if (cancelRes.status !== LectureStatus.CANCELLED || cancelRes.cancelReason !== CancelReason.ADMIN) {
      throw new Error('Expected lecture to be CANCELLED with reason ADMIN');
    }

    const extraRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.ADD_EXTRA_LECTURE, {
      actor: adminActor,
      batchId: testBatchId,
      lectureDate: '2026-10-26',
      periodNumber: 6,
      subjectId: sub1.id,
      teacherId: teacherAliceId,
      kind: SlotKind.LECTURE,
      reason: 'Remedial coaching session',
    });
    console.log(`Added extra lecture: ID=${extraRes.id}, Period=P${extraRes.periodNumber}, Source=${extraRes.source}`);
    if (extraRes.source !== LectureSource.EXTRA || extraRes.periodNumber !== 6) {
      throw new Error('Expected extra lecture to have source EXTRA');
    }

    // 26. Overrides: Revert day to weekly pattern
    console.log('\n[26] Testing academic.admin.override.revert-day:');
    const revertRes = await send(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.REVERT_DAY, {
      actor: adminActor,
      batchId: testBatchId,
      lectureDate: '2026-10-26',
      reason: 'Reverting all overrides and extras',
    });
    console.log(`Reverted day response: ${revertRes.message}`);
    if (revertRes.removedExtrasCount !== 1) {
      throw new Error('Expected 1 extra lecture to be removed on revert');
    }

    const afterRevertLecs = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-10-26',
      toDate: '2026-10-26',
    });
    console.log(`Lectures after revert: ${afterRevertLecs.total} (all should be TEMPLATE source)`);
    if (afterRevertLecs.items.some((l: any) => l.source !== LectureSource.TEMPLATE)) {
      throw new Error('Expected all lectures after revert to have source TEMPLATE');
    }

    // 27. Timetable Import: Stage sample file, fix an error row, commit, and verify active timetable & lectures
    console.log('\n[27] Testing academic.admin.import.* (Timetable Import):');
    const testCsv =
      'batch_code,day,period,subject_code,subject_name,teacher_email,kind,sub_group,effective_from,effective_to\n' +
      `ME202,Monday,1,${testSubjectCode1},Smoke Intro CS,davis.prof@college.edu,LECTURE,,2026-08-01,2026-11-30\n` +
      `ME202,Funday,2,${testSubjectCode2},Smoke DS Lab,davis.prof@college.edu,LAB,G1,2026-08-01,2026-11-30\n` +
      `ME202,Monday,2,${testSubjectCode2},Smoke DS Lab,zzimp-teacher1@example.org,LAB,G2,2026-08-01,2026-11-30\n`;

    const stageRes = await send(ACADEMIC_ADMIN_PATTERNS.IMPORT.STAGE, {
      actor: adminActor,
      type: ImportJobType.TIMETABLES,
      fileName: 'smoke-timetable.csv',
      fileContentBase64: Buffer.from(testCsv).toString('base64'),
    });
    console.log(`Staged import job: ID=${stageRes.id}, Total=${stageRes.totalRows}, Valid=${stageRes.validRows}, Errors=${stageRes.errorRows}`);
    if (stageRes.status !== ImportJobStatus.STAGED || stageRes.errorRows !== 1 || stageRes.validRows !== 2) {
      throw new Error(`Expected staged job with 1 error row and 2 valid rows, got: ${JSON.stringify(stageRes)}`);
    }

    // List error rows to find the bad row
    const errorRowsRes = await send(ACADEMIC_ADMIN_PATTERNS.IMPORT.LIST_ROWS, {
      actor: adminActor,
      jobId: stageRes.id,
      status: ImportRowStatus.ERROR,
    });
    console.log(`Error rows count: ${errorRowsRes.total}`);
    if (errorRowsRes.items.length !== 1) {
      throw new Error('Expected exactly 1 error row');
    }
    const badRow = errorRowsRes.items[0];
    console.log(`Bad row error: ${JSON.stringify(badRow.errors[0])}`);

    // Fix the bad row (change day from Funday to Monday)
    const updateRowRes = await send(ACADEMIC_ADMIN_PATTERNS.IMPORT.UPDATE_ROW, {
      actor: adminActor,
      jobId: stageRes.id,
      rowId: badRow.id,
      fields: { day: 'Monday' },
    });
    console.log(`Updated row status: ${updateRowRes.status}, errors=${updateRowRes.errors.length}`);
    if (updateRowRes.status !== ImportRowStatus.VALID) {
      throw new Error('Expected updated row to be VALID');
    }

    // Check job stats updated
    const jobAfterFix = await send(ACADEMIC_ADMIN_PATTERNS.IMPORT.GET_JOB, {
      actor: adminActor,
      id: stageRes.id,
    });
    console.log(`Job stats after fix: Valid=${jobAfterFix.validRows}, Errors=${jobAfterFix.errorRows}`);
    if (jobAfterFix.errorRows !== 0 || jobAfterFix.validRows !== 3) {
      throw new Error('Expected job to have 3 valid rows and 0 errors after fix');
    }

    // Commit the import job
    const commitRes = await send(ACADEMIC_ADMIN_PATTERNS.IMPORT.COMMIT, {
      actor: adminActor,
      id: stageRes.id,
    });
    console.log(`Commit result: status=${commitRes.status}, insertedRows=${commitRes.insertedRows}, failedRows=${commitRes.failedRows}`);
    if (commitRes.status !== ImportJobStatus.COMPLETED || commitRes.insertedRows !== 3) {
      throw new Error(`Expected commit COMPLETED with 3 inserted rows, got: ${JSON.stringify(commitRes)}`);
    }

    // Verify current active timetable for batch ME202
    const importedCurrentTt = await send(ACADEMIC_CATALOG_PATTERNS.TIMETABLE.GET_CURRENT, {
      actor: adminActor,
      batchId: testBatchId,
    });
    console.log(`Current timetable after import: name='${importedCurrentTt?.name}', slots=${importedCurrentTt?.slots?.length}`);
    if (!importedCurrentTt || importedCurrentTt.slots.length !== 3) {
      throw new Error('Expected imported timetable to be active with 3 slots');
    }

    // Verify generated lectures for 2026-11-02 (Monday)
    const importedLecs = await send(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
      actor: adminActor,
      batchId: testBatchId,
      fromDate: '2026-11-02',
      toDate: '2026-11-02',
    });
    console.log(`Lectures generated on 2026-11-02 from imported timetable: ${importedLecs.total}`);
    if (importedLecs.total !== 3) {
      throw new Error('Expected 3 lectures generated on 2026-11-02');
    }

    console.log('\n=== ALL TASK A4, A5, A6, AND A7 SMOKE TESTS PASSED SUCCESSFULLY ===');
  } finally {
    await client.close();

    // Clean up through Prisma directly
    try {
      const adapter = new PrismaPg(
        { connectionString: process.env.DATABASE_URL || 'postgresql://ashish@localhost:5432/xconnect?schema=academic' },
        { schema: 'academic' },
      );
      const prisma = new PrismaClient({ adapter });
      await prisma.$connect();

      // Clean up import jobs and rows
      await prisma.importJob.deleteMany({});
      console.log('Cleaned up smoke test import jobs and rows');

      // Clean up calendar days
      await prisma.calendarDay.deleteMany({});
      console.log('Cleaned up smoke test calendar days');

      // Delete lectures
      await prisma.lecture.deleteMany({
        where: { batchId: testBatchId },
      });
      console.log('Cleaned up smoke test lectures');

      // Delete timetables (cascades to slots)
      await prisma.timetable.deleteMany({
        where: { batchId: testBatchId },
      });
      if (createdTimetableIds.length > 0) {
        await prisma.timetable.deleteMany({
          where: { id: { in: createdTimetableIds } },
        });
      }
      console.log(`Cleaned up smoke test timetables and slots`);

      // Delete subjects
      if (createdSubjectIds.length > 0) {
        await prisma.subject.deleteMany({
          where: { id: { in: createdSubjectIds } },
        });
        console.log(`Cleaned up ${createdSubjectIds.length} smoke test subjects`);
      }

      await prisma.$disconnect();
    } catch (err: any) {
      console.warn('Note on cleanup:', err.message);
    }
  }
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
