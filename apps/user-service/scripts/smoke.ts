import * as dotenv from 'dotenv';
import * as path from 'path';

// Refuse to run if NODE_ENV is production
if (process.env.NODE_ENV === 'production') {
  console.error('[FAIL] Smoke tests are dev-only and will not run when NODE_ENV is production.');
  process.exit(1);
}

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { PrismaClient } from '../src/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  USER_ADMIN_PATTERNS,
  BatchStatus,
  UserStatus,
  DepartmentResponse,
  ClusterResponse,
  BatchResponse,
  StudentResponse,
  TeacherResponse,
  PaginatedResult,
  ErrorCode,
} from '@xconnect/contracts';

async function main() {
  console.log('--- Starting user-service Dev Smoke Test ---');

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined in environment variables');
  }

  let schema: string | undefined;
  try {
    const url = new URL(connectionString);
    schema = url.searchParams.get('schema') || undefined;
  } catch {
    // Ignore error if connectionString is not standard URL
  }

  const adapter = new PrismaPg({ connectionString }, schema ? { schema } : undefined);
  const prisma = new PrismaClient({ adapter });

  const port = Number(process.env.USER_PORT) || 4002;
  const host = process.env.USER_HOST || '127.0.0.1';

  const client = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host,
      port,
    },
  });

  let createdDepartmentId: string | null = null;
  let createdClusterId: string | null = null;
  let createdBatchId: string | null = null;
  let createdStudentId: string | null = null;
  let createdTeacherId: string | null = null;

  let allPassed = true;

  try {
    console.log(`Connecting to user-service on ${host}:${port}...`);
    await client.connect();
    console.log('[PASS] Connected to user-service over TCP');

    // 1. Create Department
    try {
      const dept = await firstValueFrom<DepartmentResponse>(
        client.send(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE, {
          name: 'ZZ Test Department',
          code: 'ZZTEST',
        }),
      );
      if (!dept.id || dept.code !== 'ZZTEST') {
        throw new Error(`Unexpected department response: ${JSON.stringify(dept)}`);
      }
      createdDepartmentId = dept.id;
      console.log(`[PASS] Create department (id: ${createdDepartmentId}, code: ${dept.code})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create department:', err?.message || err);
      throw err;
    }

    // 2. Create Cluster
    try {
      const cluster = await firstValueFrom<ClusterResponse>(
        client.send(USER_ADMIN_PATTERNS.CLUSTER.CREATE, {
          year: 1,
          name: 'ZZ Test Cluster 1',
        }),
      );
      if (!cluster.id || cluster.name !== 'ZZ Test Cluster 1') {
        throw new Error(`Unexpected cluster response: ${JSON.stringify(cluster)}`);
      }
      createdClusterId = cluster.id;
      console.log(`[PASS] Create cluster (id: ${createdClusterId}, name: ${cluster.name})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create cluster:', err?.message || err);
      throw err;
    }

    // 3. Create Batch
    try {
      const batch = await firstValueFrom<BatchResponse>(
        client.send(USER_ADMIN_PATTERNS.BATCH.CREATE, {
          code: 'ZZTEST11',
          year: 1,
          clusterId: createdClusterId,
          departmentId: createdDepartmentId,
        }),
      );
      if (!batch.id || batch.code !== 'ZZTEST11' || batch.status !== BatchStatus.ACTIVE) {
        throw new Error(`Unexpected batch response: ${JSON.stringify(batch)}`);
      }
      createdBatchId = batch.id;
      console.log(`[PASS] Create batch (id: ${createdBatchId}, code: ${batch.code})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create batch:', err?.message || err);
      throw err;
    }

    // 4. Create Student
    try {
      const student = await firstValueFrom<StudentResponse>(
        client.send(USER_ADMIN_PATTERNS.STUDENT.CREATE, {
          admissionNumber: 'ZZTEST_ADM001',
          name: 'ZZ Test Student',
          phone: '+91 98765-43210',
          collegeEmail: 'ZZTEST.STUDENT@COLLEGE.EDU',
          batchId: createdBatchId,
        }),
      );
      if (
        !student.id ||
        student.admissionNumber !== 'ZZTEST_ADM001' ||
        student.collegeEmail !== 'zztest.student@college.edu' ||
        student.phone !== '+919876543210'
      ) {
        throw new Error(`Unexpected student response: ${JSON.stringify(student)}`);
      }
      createdStudentId = student.id;
      console.log(`[PASS] Create student (id: ${createdStudentId}, admissionNumber: ${student.admissionNumber})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create student:', err?.message || err);
      throw err;
    }

    // 5. Create Teacher
    try {
      const teacher = await firstValueFrom<TeacherResponse>(
        client.send(USER_ADMIN_PATTERNS.TEACHER.CREATE, {
          name: 'ZZ Test Teacher',
          email: 'ZZTEST.TEACHER@COLLEGE.EDU',
          phone: '98765 43211',
          employeeId: 'ZZTEST_EMP001',
        }),
      );
      if (
        !teacher.id ||
        teacher.email !== 'zztest.teacher@college.edu' ||
        teacher.phone !== '9876543211' ||
        teacher.employeeId !== 'ZZTEST_EMP001'
      ) {
        throw new Error(`Unexpected teacher response: ${JSON.stringify(teacher)}`);
      }
      createdTeacherId = teacher.id;
      console.log(`[PASS] Create teacher (id: ${createdTeacherId}, email: ${teacher.email})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create teacher:', err?.message || err);
      throw err;
    }

    // 6. Reads (Get by ID)
    try {
      const dept = await firstValueFrom<DepartmentResponse>(
        client.send(USER_ADMIN_PATTERNS.DEPARTMENT.GET, { id: createdDepartmentId }),
      );
      if (dept.id !== createdDepartmentId) throw new Error('Department ID mismatch');
      console.log('[PASS] Read department by ID');

      const cluster = await firstValueFrom<ClusterResponse>(
        client.send(USER_ADMIN_PATTERNS.CLUSTER.GET, { id: createdClusterId }),
      );
      if (cluster.id !== createdClusterId) throw new Error('Cluster ID mismatch');
      console.log('[PASS] Read cluster by ID');

      const batch = await firstValueFrom<BatchResponse>(
        client.send(USER_ADMIN_PATTERNS.BATCH.GET, { id: createdBatchId }),
      );
      if (batch.id !== createdBatchId) throw new Error('Batch ID mismatch');
      console.log('[PASS] Read batch by ID');

      const student = await firstValueFrom<StudentResponse>(
        client.send(USER_ADMIN_PATTERNS.STUDENT.GET, { id: createdStudentId }),
      );
      if (student.id !== createdStudentId) throw new Error('Student ID mismatch');
      console.log('[PASS] Read student by ID');

      const teacher = await firstValueFrom<TeacherResponse>(
        client.send(USER_ADMIN_PATTERNS.TEACHER.GET, { id: createdTeacherId }),
      );
      if (teacher.id !== createdTeacherId) throw new Error('Teacher ID mismatch');
      console.log('[PASS] Read teacher by ID');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Read entities by ID:', err?.message || err);
      throw err;
    }

    // 7. Lists
    try {
      const depts = await firstValueFrom<PaginatedResult<DepartmentResponse>>(
        client.send(USER_ADMIN_PATTERNS.DEPARTMENT.LIST, { search: 'ZZTEST' }),
      );
      if (!depts.items.some((d) => d.id === createdDepartmentId)) {
        throw new Error('Department not found in search list');
      }
      console.log(`[PASS] List departments (found ${depts.total} items)`);

      const clusters = await firstValueFrom<PaginatedResult<ClusterResponse>>(
        client.send(USER_ADMIN_PATTERNS.CLUSTER.LIST, { year: 1 }),
      );
      if (!clusters.items.some((c) => c.id === createdClusterId)) {
        throw new Error('Cluster not found in list');
      }
      console.log(`[PASS] List clusters (found ${clusters.total} items)`);

      const batches = await firstValueFrom<PaginatedResult<BatchResponse>>(
        client.send(USER_ADMIN_PATTERNS.BATCH.LIST, { clusterId: createdClusterId }),
      );
      if (!batches.items.some((b) => b.id === createdBatchId)) {
        throw new Error('Batch not found in list');
      }
      console.log(`[PASS] List batches (found ${batches.total} items)`);

      const students = await firstValueFrom<PaginatedResult<StudentResponse>>(
        client.send(USER_ADMIN_PATTERNS.STUDENT.LIST, { batchId: createdBatchId }),
      );
      if (!students.items.some((s) => s.id === createdStudentId)) {
        throw new Error('Student not found in list');
      }
      console.log(`[PASS] List students (found ${students.total} items)`);

      const teachers = await firstValueFrom<PaginatedResult<TeacherResponse>>(
        client.send(USER_ADMIN_PATTERNS.TEACHER.LIST, { search: 'ZZ Test' }),
      );
      if (!teachers.items.some((t) => t.id === createdTeacherId)) {
        throw new Error('Teacher not found in list');
      }
      console.log(`[PASS] List teachers (found ${teachers.total} items)`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] List entities:', err?.message || err);
      throw err;
    }

    // 8. Updates
    try {
      const deptUpdated = await firstValueFrom<DepartmentResponse>(
        client.send(USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE, {
          id: createdDepartmentId,
          name: 'ZZ Test Department Updated',
        }),
      );
      if (deptUpdated.name !== 'ZZ Test Department Updated') {
        throw new Error('Department name update failed');
      }
      console.log('[PASS] Update department');

      const clusterUpdated = await firstValueFrom<ClusterResponse>(
        client.send(USER_ADMIN_PATTERNS.CLUSTER.UPDATE, {
          id: createdClusterId,
          name: 'ZZ Test Cluster 1 Updated',
        }),
      );
      if (clusterUpdated.name !== 'ZZ Test Cluster 1 Updated') {
        throw new Error('Cluster name update failed');
      }
      console.log('[PASS] Update cluster');

      const batchUpdated = await firstValueFrom<BatchResponse>(
        client.send(USER_ADMIN_PATTERNS.BATCH.UPDATE, {
          id: createdBatchId,
          batchGroup: 'G1',
        }),
      );
      if (batchUpdated.batchGroup !== 'G1') {
        throw new Error('Batch group update failed');
      }
      console.log('[PASS] Update batch');

      const studentUpdated = await firstValueFrom<StudentResponse>(
        client.send(USER_ADMIN_PATTERNS.STUDENT.UPDATE, {
          id: createdStudentId,
          name: 'ZZ Test Student Updated',
        }),
      );
      if (studentUpdated.name !== 'ZZ Test Student Updated') {
        throw new Error('Student name update failed');
      }
      console.log('[PASS] Update student');

      const teacherUpdated = await firstValueFrom<TeacherResponse>(
        client.send(USER_ADMIN_PATTERNS.TEACHER.UPDATE, {
          id: createdTeacherId,
          name: 'ZZ Test Teacher Updated',
        }),
      );
      if (teacherUpdated.name !== 'ZZ Test Teacher Updated') {
        throw new Error('Teacher name update failed');
      }
      console.log('[PASS] Update teacher');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Update entities:', err?.message || err);
      throw err;
    }

    // 9. Deactivates (set-status)
    try {
      const batchDeactivated = await firstValueFrom<BatchResponse>(
        client.send(USER_ADMIN_PATTERNS.BATCH.SET_STATUS, {
          id: createdBatchId,
          status: BatchStatus.INACTIVE,
        }),
      );
      if (batchDeactivated.status !== BatchStatus.INACTIVE) {
        throw new Error('Batch status deactivation failed');
      }
      console.log('[PASS] Deactivate batch (status: INACTIVE)');

      const studentDeactivated = await firstValueFrom<StudentResponse>(
        client.send(USER_ADMIN_PATTERNS.STUDENT.SET_STATUS, {
          id: createdStudentId,
          status: UserStatus.INACTIVE,
        }),
      );
      if (studentDeactivated.status !== UserStatus.INACTIVE) {
        throw new Error('Student status deactivation failed');
      }
      console.log('[PASS] Deactivate student (status: INACTIVE)');

      const teacherDeactivated = await firstValueFrom<TeacherResponse>(
        client.send(USER_ADMIN_PATTERNS.TEACHER.SET_STATUS, {
          id: createdTeacherId,
          status: UserStatus.INACTIVE,
        }),
      );
      if (teacherDeactivated.status !== UserStatus.INACTIVE) {
        throw new Error('Teacher status deactivation failed');
      }
      console.log('[PASS] Deactivate teacher (status: INACTIVE)');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Deactivate entities:', err?.message || err);
      throw err;
    }

    // 10. Duplicate checks: verify returns CONFLICT
    try {
      let deptDuplicateCaught = false;
      try {
        await firstValueFrom(
          client.send(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE, {
            name: 'Another ZZ Department',
            code: 'ZZTEST',
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
          deptDuplicateCaught = true;
        } else {
          throw new Error(`Expected CONFLICT code, got: ${JSON.stringify(err)}`);
        }
      }

      if (!deptDuplicateCaught) {
        throw new Error('Duplicate department code did not return CONFLICT');
      }
      console.log('[PASS] Duplicate department code returns CONFLICT');

      let teacherDuplicateCaught = false;
      try {
        await firstValueFrom(
          client.send(USER_ADMIN_PATTERNS.TEACHER.CREATE, {
            name: 'Another ZZ Teacher',
            email: 'zztest.teacher@college.edu',
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
          teacherDuplicateCaught = true;
        } else {
          throw new Error(`Expected CONFLICT code, got: ${JSON.stringify(err)}`);
        }
      }

      if (!teacherDuplicateCaught) {
        throw new Error('Duplicate teacher email did not return CONFLICT');
      }
      console.log('[PASS] Duplicate teacher email returns CONFLICT');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Duplicate check failed:', err?.message || err);
      throw err;
    }
  } catch (globalErr: any) {
    allPassed = false;
    console.error('[FAIL] Smoke test encountered an error:', globalErr?.message || globalErr);
  } finally {
    // 11. Cleanup directly through Prisma
    console.log('Cleaning up all test records directly via Prisma...');
    try {
      // Delete in reverse dependency order: Student, Teacher, Batch, Cluster, Department
      const deletedStudents = await prisma.student.deleteMany({
        where: {
          OR: [
            ...(createdStudentId ? [{ id: createdStudentId }] : []),
            { admissionNumber: 'ZZTEST_ADM001' },
            { collegeEmail: { startsWith: 'zztest.' } },
          ],
        },
      });

      const deletedTeachers = await prisma.teacher.deleteMany({
        where: {
          OR: [
            ...(createdTeacherId ? [{ id: createdTeacherId }] : []),
            { email: { startsWith: 'zztest.' } },
            { employeeId: 'ZZTEST_EMP001' },
          ],
        },
      });

      const deletedBatches = await prisma.batch.deleteMany({
        where: {
          OR: [
            ...(createdBatchId ? [{ id: createdBatchId }] : []),
            { code: 'ZZTEST11' },
          ],
        },
      });

      const deletedClusters = await prisma.cluster.deleteMany({
        where: {
          OR: [
            ...(createdClusterId ? [{ id: createdClusterId }] : []),
            { name: { startsWith: 'ZZ Test Cluster' } },
          ],
        },
      });

      const deletedDepartments = await prisma.department.deleteMany({
        where: {
          OR: [
            ...(createdDepartmentId ? [{ id: createdDepartmentId }] : []),
            { code: 'ZZTEST' },
          ],
        },
      });

      console.log(
        `[PASS] Cleanup complete. Removed: ${deletedStudents.count} student(s), ${deletedTeachers.count} teacher(s), ${deletedBatches.count} batch(es), ${deletedClusters.count} cluster(s), ${deletedDepartments.count} department(s).`,
      );
    } catch (cleanupErr: any) {
      console.error('[FAIL] Direct Prisma cleanup failed:', cleanupErr?.message || cleanupErr);
      allPassed = false;
    } finally {
      await prisma.$disconnect();
      await client.close();
    }

    if (!allPassed) {
      console.error('--- Dev Smoke Test Finished WITH FAILURES ---');
      process.exit(1);
    } else {
      console.log('--- Dev Smoke Test Finished Successfully (ALL PASSED) ---');
      process.exit(0);
    }
  }
}

main().catch((err) => {
  console.error('[FATAL] Unhandled error in smoke test:', err);
  process.exit(1);
});
