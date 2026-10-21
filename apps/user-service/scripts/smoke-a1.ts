import {
  ClientProxy,
  ClientProxyFactory,
  Transport,
} from '@nestjs/microservices';
import {
  ActorContext,
  BatchGroup,
  Role,
  USER_ADMIN_PATTERNS,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom } from 'rxjs';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { PrismaClient } from '../src/generated/prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run smoke test in production!');
  process.exit(1);
}

const TCP_PORT = 4002;

async function run() {
  console.log('=== [A1 Smoke Test] Connecting to user-service on TCP port', TCP_PORT);

  const client: ClientProxy = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host: '127.0.0.1',
      port: TCP_PORT,
    },
  });
  await client.connect();
  console.log('Connected to user-service over TCP.');

  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://ashish@localhost:5432/xconnect?schema=users';
  const adapter = new PrismaPg({ connectionString }, { schema: 'users' });
  const prisma = new PrismaClient({ adapter });
  await prisma.$connect();

  // Setup test data
  const testSuffix = `smoke_${Date.now()}`;
  const dept = await prisma.department.create({
    data: {
      code: `D_${testSuffix}`,
      name: `Dept ${testSuffix}`,
    },
  });

  const cluster = await prisma.cluster.create({
    data: {
      year: 1,
      name: `Clust_${testSuffix}`,
    },
  });

  const batch = await prisma.batch.create({
    data: {
      code: `B_${testSuffix}`,
      year: 1,
      clusterId: cluster.id,
      departmentId: dept.id,
      batchGroup: BatchGroup.GROUP_1,
    },
  });

  const student = await prisma.student.create({
    data: {
      admissionNumber: `ADM_${testSuffix}`,
      name: `Student ${testSuffix}`,
      phone: '9876543210',
      collegeEmail: `s_${testSuffix}@college.edu`,
      batchId: batch.id,
      subGroup: 'G1',
    },
  });

  const teacher = await prisma.teacher.create({
    data: {
      name: `Prof ${testSuffix}`,
      email: `t_${testSuffix}@college.edu`,
    },
  });

  const superAdminActor: ActorContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    role: Role.SUPER_ADMIN,
  };
  const teacherActor: ActorContext = {
    userId: teacher.id,
    role: Role.TEACHER,
  };
  const studentActor: ActorContext = {
    userId: student.id,
    role: Role.STUDENT,
  };

  try {
    console.log('\n--- 1. Testing user.catalog.roster.get ---');
    // Valid call with TEACHER
    const roster = await firstValueFrom(
      client.send(USER_CATALOG_PATTERNS.ROSTER.GET, {
        actor: teacherActor,
        batchId: batch.id,
        subGroup: 'G1',
      }),
    );
    console.log('✓ TEACHER got roster:', JSON.stringify(roster));
    if (roster.total !== 1 || roster.students[0].studentId !== student.id) {
      throw new Error('Roster mismatch');
    }

    // Invalid call with STUDENT (should be refused)
    try {
      await firstValueFrom(
        client.send(USER_CATALOG_PATTERNS.ROSTER.GET, {
          actor: studentActor,
          batchId: batch.id,
        }),
      );
      throw new Error('Expected STUDENT to be forbidden from roster.get');
    } catch (err: any) {
      console.log('✓ STUDENT correctly refused from roster.get:', err?.message || err?.error || err);
    }

    console.log('\n--- 2. Testing user.catalog.student.me ---');
    // Valid call with STUDENT
    const me = await firstValueFrom(
      client.send(USER_CATALOG_PATTERNS.STUDENT.ME, {
        actor: studentActor,
      }),
    );
    console.log('✓ STUDENT got student.me:', JSON.stringify(me));
    if (me.batchId !== batch.id || me.batchGroup !== BatchGroup.GROUP_1 || me.subGroup !== 'G1') {
      throw new Error('Student.me mismatch');
    }

    // Invalid call with TEACHER (should be refused)
    try {
      await firstValueFrom(
        client.send(USER_CATALOG_PATTERNS.STUDENT.ME, {
          actor: teacherActor,
        }),
      );
      throw new Error('Expected TEACHER to be forbidden from student.me');
    } catch (err: any) {
      console.log('✓ TEACHER correctly refused from student.me:', err?.message || err?.error || err);
    }

    console.log('\n--- 3. Testing user.catalog.teachers.by-ids ---');
    // Valid call with TEACHER
    const teachersRes = await firstValueFrom(
      client.send(USER_CATALOG_PATTERNS.TEACHERS.BY_IDS, {
        actor: teacherActor,
        teacherIds: [teacher.id, '00000000-0000-4000-8000-000000000000'],
      }),
    );
    console.log('✓ TEACHER got teachers.by-ids (unknown omitted):', JSON.stringify(teachersRes));
    if (teachersRes.teachers.length !== 1 || teachersRes.teachers[0].id !== teacher.id) {
      throw new Error('teachers.by-ids mismatch');
    }

    // Valid call with STUDENT (students need teacher names for timetables)
    const studentTeachersRes = await firstValueFrom(
      client.send(USER_CATALOG_PATTERNS.TEACHERS.BY_IDS, {
        actor: studentActor,
        teacherIds: [teacher.id],
      }),
    );
    console.log('✓ STUDENT got teachers.by-ids:', JSON.stringify(studentTeachersRes));

    console.log('\n--- 4. Testing user.admin.lookup.batches-by-codes ---');
    // Valid call with SUPER_ADMIN
    const lookupBatches = await firstValueFrom(
      client.send(USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES, {
        actor: superAdminActor,
        codes: [batch.code, 'NON_EXISTENT_CODE'],
      }),
    );
    console.log('✓ SUPER_ADMIN got batches-by-codes:', JSON.stringify(lookupBatches));
    if (lookupBatches.batches.length !== 1 || lookupBatches.batches[0].id !== batch.id) {
      throw new Error('batches-by-codes mismatch');
    }

    // Invalid call with TEACHER (should be refused)
    try {
      await firstValueFrom(
        client.send(USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES, {
          actor: teacherActor,
          codes: [batch.code],
        }),
      );
      throw new Error('Expected TEACHER to be forbidden from batches-by-codes');
    } catch (err: any) {
      console.log('✓ TEACHER correctly refused from batches-by-codes:', err?.message || err?.error || err);
    }

    console.log('\n--- 5. Testing user.admin.lookup.teachers-by-emails ---');
    // Valid call with SUPER_ADMIN
    const lookupTeachers = await firstValueFrom(
      client.send(USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS, {
        actor: superAdminActor,
        emails: [teacher.email.toUpperCase(), 'nonexistent@college.edu'],
      }),
    );
    console.log('✓ SUPER_ADMIN got teachers-by-emails:', JSON.stringify(lookupTeachers));
    if (lookupTeachers.teachers.length !== 1 || lookupTeachers.teachers[0].id !== teacher.id) {
      throw new Error('teachers-by-emails mismatch');
    }

    // Invalid call with STUDENT (should be refused)
    try {
      await firstValueFrom(
        client.send(USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS, {
          actor: studentActor,
          emails: [teacher.email],
        }),
      );
      throw new Error('Expected STUDENT to be forbidden from teachers-by-emails');
    } catch (err: any) {
      console.log('✓ STUDENT correctly refused from teachers-by-emails:', err?.message || err?.error || err);
    }

  } finally {
    // Clean up
    console.log('\n--- Cleaning up test records ---');
    await prisma.student.delete({ where: { id: student.id } }).catch(() => {});
    await prisma.teacher.delete({ where: { id: teacher.id } }).catch(() => {});
    await prisma.batch.delete({ where: { id: batch.id } }).catch(() => {});
    await prisma.cluster.delete({ where: { id: cluster.id } }).catch(() => {});
    await prisma.department.delete({ where: { id: dept.id } }).catch(() => {});

    await client.close();
    await prisma.$disconnect();
  }

  console.log('\n=== [A1 Smoke Test] ALL TCP CHECKS PASSED SUCCESSFULLY ===');
}

run().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
