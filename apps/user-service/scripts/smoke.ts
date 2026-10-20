import * as dotenv from 'dotenv';
import * as path from 'path';
import { randomUUID } from 'crypto';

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
  AUTH_PATTERNS,
  USER_ADMIN_PATTERNS,
  BatchStatus,
  UserStatus,
  ProvisioningStatus,
  DepartmentResponse,
  ClusterResponse,
  BatchResponse,
  StudentResponse,
  TeacherResponse,
  CreateTeacherResponse,
  VerifyCredentialsResponse,
  Role,
  ErrorCode,
} from '@xconnect/contracts';

async function main() {
  console.log('--- Starting user-service & auth-service Dev Smoke Test ---');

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

  const userPort = Number(process.env.USER_PORT) || 4002;
  const userHost = process.env.USER_HOST || '127.0.0.1';

  const authPort = Number(process.env.AUTH_PORT) || 4001;
  const authHost = process.env.AUTH_HOST || '127.0.0.1';

  const userClient = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host: userHost,
      port: userPort,
    },
  });

  const authClient = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host: authHost,
      port: authPort,
    },
  });

  let createdDepartmentId: string | null = null;
  let createdClusterId: string | null = null;
  let createdBatchId: string | null = null;
  let createdStudentId: string | null = null;
  let createdTeacherId: string | null = null;

  let allPassed = true;

  try {
    console.log(`Connecting to user-service on ${userHost}:${userPort}...`);
    await userClient.connect();
    console.log('[PASS] Connected to user-service over TCP');

    console.log(`Connecting to auth-service on ${authHost}:${authPort}...`);
    await authClient.connect();
    console.log('[PASS] Connected to auth-service over TCP');

    const adminActor = {
      userId: randomUUID(),
      role: Role.SUPER_ADMIN,
    };

    // 1. Create Department
    const dept = await firstValueFrom<DepartmentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE, {
        actor: adminActor,
        name: 'ZZ Smoke Department',
        code: 'ZZSMOKEDEPT',
      }),
    );
    createdDepartmentId = dept.id;
    console.log(`[PASS] 1. Create department (id: ${createdDepartmentId}, code: ${dept.code})`);

    // 2. Create Cluster
    const cluster = await firstValueFrom<ClusterResponse>(
      userClient.send(USER_ADMIN_PATTERNS.CLUSTER.CREATE, {
        actor: adminActor,
        year: 1,
        name: 'ZZ Smoke Cluster 1',
      }),
    );
    createdClusterId = cluster.id;
    console.log(`[PASS] 2. Create cluster (id: ${createdClusterId}, name: ${cluster.name})`);

    // 3. Create Batch
    const batch = await firstValueFrom<BatchResponse>(
      userClient.send(USER_ADMIN_PATTERNS.BATCH.CREATE, {
        actor: adminActor,
        code: 'ZZSMOKEB1',
        year: 1,
        clusterId: createdClusterId,
        departmentId: createdDepartmentId,
      }),
    );
    createdBatchId = batch.id;
    console.log(`[PASS] 3. Create batch (id: ${createdBatchId}, code: ${batch.code})`);

    // 4. Create Student (starts with zzsmoke)
    const student = await firstValueFrom<StudentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.STUDENT.CREATE, {
        actor: adminActor,
        admissionNumber: 'zzsmoke_adm001',
        name: 'ZZ Smoke Student',
        phone: '+91 98765-43210',
        collegeEmail: 'zzsmoke.student@college.edu',
        batchId: createdBatchId,
      }),
    );
    createdStudentId = student.id;
    if (student.provisioningStatus !== ProvisioningStatus.PROVISIONED) {
      throw new Error(`Expected student provisioningStatus to be PROVISIONED, got: ${student.provisioningStatus}`);
    }
    console.log(
      `[PASS] 4. Create student (id: ${createdStudentId}, admissionNumber: ${student.admissionNumber}, provisioningStatus: ${student.provisioningStatus})`,
    );

    // 5. Verify the credential works through auth.credentials.verify with the 10-digit phone
    const studentVerify = await firstValueFrom<VerifyCredentialsResponse>(
      authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
        identifier: 'zzsmoke_adm001',
        password: '9876543210',
      }),
    );
    if (
      studentVerify.userId !== student.id ||
      studentVerify.role !== Role.STUDENT ||
      !studentVerify.mustResetPassword
    ) {
      throw new Error(`Unexpected verify result for student: ${JSON.stringify(studentVerify)}`);
    }
    console.log('[PASS] 5. Verified credential works via auth.credentials.verify with 10-digit phone and mustResetPassword: true');

    // 6. Duplicate admission number returns CONFLICT
    let studentDuplicateCaught = false;
    try {
      await firstValueFrom(
        userClient.send(USER_ADMIN_PATTERNS.STUDENT.CREATE, {
          actor: adminActor,
          admissionNumber: 'zzsmoke_adm001',
          name: 'Another ZZ Student',
          phone: '+91 91234-56789',
          collegeEmail: 'zzsmoke.other@college.edu',
          batchId: createdBatchId,
        }),
      );
    } catch (err: any) {
      const code = err?.code || err?.error?.code;
      if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
        studentDuplicateCaught = true;
      } else {
        throw new Error(`Expected CONFLICT code on duplicate student admissionNumber, got: ${JSON.stringify(err)}`);
      }
    }
    if (!studentDuplicateCaught) {
      throw new Error('Duplicate student admissionNumber did not return CONFLICT');
    }
    console.log('[PASS] 6. Duplicate admission number returns CONFLICT');

    // 7. Change admission number and confirm old identifier fails and new one works
    const updatedStudent = await firstValueFrom<StudentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.STUDENT.UPDATE, {
        actor: adminActor,
        id: student.id,
        admissionNumber: 'zzsmoke_adm002',
      }),
    );
    if (updatedStudent.admissionNumber !== 'zzsmoke_adm002') {
      throw new Error(`Expected updated admissionNumber to be zzsmoke_adm002, got: ${updatedStudent.admissionNumber}`);
    }

    // Confirm old identifier fails
    let oldIdentifierFailed = false;
    try {
      await firstValueFrom(
        authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
          identifier: 'zzsmoke_adm001',
          password: '9876543210',
        }),
      );
    } catch {
      oldIdentifierFailed = true;
    }
    if (!oldIdentifierFailed) {
      throw new Error('Old loginIdentifier zzsmoke_adm001 still succeeded after update');
    }
    console.log('[PASS] 7a. Old identifier zzsmoke_adm001 fails verify');

    // Confirm new identifier works
    const newVerify = await firstValueFrom<VerifyCredentialsResponse>(
      authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
        identifier: 'zzsmoke_adm002',
        password: '9876543210',
      }),
    );
    if (newVerify.userId !== student.id) {
      throw new Error(`New identifier verify returned unexpected userId: ${newVerify.userId}`);
    }
    console.log('[PASS] 7b. New identifier zzsmoke_adm002 verifies successfully');

    // Student changes password from initial phone to custom password
    await firstValueFrom(
      authClient.send(AUTH_PATTERNS.PASSWORD.CHANGE, {
        userId: student.id,
        currentPassword: '9876543210',
        newPassword: 'StudentNewSecretPass2026!',
      }),
    );
    console.log('[PASS] 7c. Student changed password away from initial default');

    // 8. Deactivate and confirm verify fails
    await firstValueFrom<StudentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.STUDENT.SET_STATUS, {
        actor: adminActor,
        id: student.id,
        status: UserStatus.INACTIVE,
      }),
    );

    let inactiveVerifyFailed = false;
    try {
      await firstValueFrom(
        authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
          identifier: 'zzsmoke_adm002',
          password: 'StudentNewSecretPass2026!',
        }),
      );
    } catch {
      inactiveVerifyFailed = true;
    }
    if (!inactiveVerifyFailed) {
      throw new Error('Deactivated student credentials still passed verify');
    }
    console.log('[PASS] 8. Deactivated student verify fails as expected');

    // Reactivate student before testing reset-credentials
    await firstValueFrom<StudentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.STUDENT.SET_STATUS, {
        actor: adminActor,
        id: student.id,
        status: UserStatus.ACTIVE,
      }),
    );

    // 9. Reset credentials
    const resetStudentResp = await firstValueFrom<StudentResponse>(
      userClient.send(USER_ADMIN_PATTERNS.STUDENT.RESET_CREDENTIALS, {
        actor: adminActor,
        id: student.id,
      }),
    );
    if (!resetStudentResp.id) {
      throw new Error(`Reset credentials failed: ${JSON.stringify(resetStudentResp)}`);
    }

    // Confirm verify works with the last 10 digits of the phone number
    const resetVerify = await firstValueFrom<VerifyCredentialsResponse>(
      authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
        identifier: 'zzsmoke_adm002',
        password: '9876543210',
      }),
    );
    if (resetVerify.userId !== student.id || !resetVerify.mustResetPassword) {
      throw new Error(`Reset credential verify failed or mustResetPassword is false: ${JSON.stringify(resetVerify)}`);
    }
    console.log('[PASS] 9. reset-credentials resets to 10-digit phone number with mustResetPassword: true');

    // 10. Create Teacher and confirm one-time temporary password works
    const teacherResp = await firstValueFrom<CreateTeacherResponse>(
      userClient.send(USER_ADMIN_PATTERNS.TEACHER.CREATE, {
        actor: adminActor,
        name: 'ZZ Smoke Teacher',
        email: 'zzsmoke.teacher@college.edu',
        phone: '9876543211',
        employeeId: 'zzsmoke_emp001',
      }),
    );
    createdTeacherId = teacherResp.teacher.id;

    if (!teacherResp.temporaryPassword) {
      throw new Error('Expected teacher create response to contain one-time temporaryPassword');
    }
    if (teacherResp.temporaryPassword.length !== 14) {
      throw new Error(`Expected temporaryPassword to be 14 characters, got length: ${teacherResp.temporaryPassword.length}`);
    }
    if (teacherResp.teacher.provisioningStatus !== ProvisioningStatus.PROVISIONED) {
      throw new Error(`Expected teacher provisioningStatus to be PROVISIONED, got: ${teacherResp.teacher.provisioningStatus}`);
    }
    console.log(
      `[PASS] 10a. Create teacher with 14-char temporary password (id: ${createdTeacherId}, provisioningStatus: ${teacherResp.teacher.provisioningStatus})`,
    );

    const teacherVerify = await firstValueFrom<VerifyCredentialsResponse>(
      authClient.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
        identifier: 'zzsmoke.teacher@college.edu',
        password: teacherResp.temporaryPassword,
      }),
    );
    if (
      teacherVerify.userId !== teacherResp.teacher.id ||
      teacherVerify.role !== Role.TEACHER ||
      !teacherVerify.mustResetPassword
    ) {
      throw new Error(`Unexpected teacher verify result: ${JSON.stringify(teacherVerify)}`);
    }
    console.log('[PASS] 10b. Teacher verified successfully with one-time temporary password and mustResetPassword: true');

  } catch (globalErr: any) {
    allPassed = false;
    console.error('[FAIL] Smoke test encountered an error:', globalErr?.message || globalErr);
  } finally {
    // 11. Cleanup directly through Prisma in users schema
    console.log('Cleaning up test records directly via Prisma in users schema...');
    try {
      const deletedStudents = await prisma.student.deleteMany({
        where: {
          OR: [
            ...(createdStudentId ? [{ id: createdStudentId }] : []),
            { admissionNumber: { startsWith: 'zzsmoke' } },
            { collegeEmail: { startsWith: 'zzsmoke.' } },
          ],
        },
      });

      const deletedTeachers = await prisma.teacher.deleteMany({
        where: {
          OR: [
            ...(createdTeacherId ? [{ id: createdTeacherId }] : []),
            { email: { startsWith: 'zzsmoke.' } },
            { employeeId: { startsWith: 'zzsmoke' } },
          ],
        },
      });

      const deletedBatches = await prisma.batch.deleteMany({
        where: {
          OR: [
            ...(createdBatchId ? [{ id: createdBatchId }] : []),
            { code: { startsWith: 'ZZSMOKE' } },
          ],
        },
      });

      const deletedClusters = await prisma.cluster.deleteMany({
        where: {
          OR: [
            ...(createdClusterId ? [{ id: createdClusterId }] : []),
            { name: { startsWith: 'ZZ Smoke Cluster' } },
          ],
        },
      });

      const deletedDepartments = await prisma.department.deleteMany({
        where: {
          OR: [
            ...(createdDepartmentId ? [{ id: createdDepartmentId }] : []),
            { code: { startsWith: 'ZZSMOKE' } },
          ],
        },
      });

      console.log(
        `[PASS] Users schema cleanup complete. Removed: ${deletedStudents.count} student(s), ${deletedTeachers.count} teacher(s), ${deletedBatches.count} batch(es), ${deletedClusters.count} cluster(s), ${deletedDepartments.count} department(s).`,
      );
    } catch (cleanupErr: any) {
      console.error('[FAIL] Direct Prisma cleanup in users schema failed:', cleanupErr?.message || cleanupErr);
      allPassed = false;
    } finally {
      await prisma.$disconnect();
      await userClient.close();
      await authClient.close();
    }

    // Print the exact SQL to purge auth schema rows
    console.log('\n' + '='.repeat(80));
    console.log('SQL TO PURGE SMOKE ROWS FROM AUTH SCHEMA:');
    console.log('Run the following SQL in psql against the auth schema:');
    console.log('');
    console.log(`DELETE FROM auth."PasswordResetOtp" WHERE "userId" IN (SELECT "userId" FROM auth."Credential" WHERE "loginKey" LIKE 'zzsmoke%');`);
    console.log(`DELETE FROM auth."RefreshSession" WHERE "userId" IN (SELECT "userId" FROM auth."Credential" WHERE "loginKey" LIKE 'zzsmoke%');`);
    console.log(`DELETE FROM auth."Credential" WHERE "loginKey" LIKE 'zzsmoke%';`);
    console.log('='.repeat(80) + '\n');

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
