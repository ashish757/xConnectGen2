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
  ErrorCode,
  HEALTH_PATTERNS,
  HEALTH_STATUS,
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

    console.log('\n=== ALL TIMETABLE AND CONFLICT CHECKS PASSED SUCCESSFULLY ===');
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

      // Delete timetables (cascades to slots)
      if (createdTimetableIds.length > 0) {
        await prisma.timetable.deleteMany({
          where: { id: { in: createdTimetableIds } },
        });
        console.log(`Cleaned up ${createdTimetableIds.length} smoke test timetables and slots`);
      }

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
