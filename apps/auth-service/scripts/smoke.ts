import * as dotenv from 'dotenv';
import * as path from 'path';
import * as crypto from 'crypto';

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
  CredentialResponse,
  ErrorCode,
  Role,
  VerifyCredentialsResponse,
} from '@xconnect/contracts';

async function main() {
  console.log('--- Starting auth-service Dev Smoke Test ---');

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined in environment variables');
  }

  let schema: string | undefined;
  try {
    const url = new URL(connectionString);
    schema = url.searchParams.get('schema') || undefined;
  } catch {
    // Ignore error
  }

  const adapter = new PrismaPg({ connectionString }, schema ? { schema } : undefined);
  const prisma = new PrismaClient({ adapter });

  const port = Number(process.env.PORT) || 4001;
  const host = process.env.HOST || '127.0.0.1';

  const client = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host,
      port,
    },
  });

  const throwawayUserId = crypto.randomUUID();
  const throwawayEmail = 'zztest.throwaway@college.edu';
  const initialPassword = 'InitialSecretP@ss123';
  const tempPassword = 'TemporaryP@ssword456';
  const newPassword = 'NewSecretP@ssword789';

  let allPassed = true;

  try {
    console.log(`Connecting to auth-service on ${host}:${port}...`);
    await client.connect();
    console.log('[PASS] Connected to auth-service over TCP');

    // 1. Create throwaway credential
    try {
      const res = await firstValueFrom<CredentialResponse>(
        client.send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
          userId: throwawayUserId,
          loginIdentifier: throwawayEmail,
          role: Role.STUDENT,
          initialPassword,
          mustResetPassword: true,
        }),
      );
      if (
        res.userId !== throwawayUserId ||
        res.role !== Role.STUDENT ||
        res.mustResetPassword !== true
      ) {
        throw new Error(`Unexpected create response: ${JSON.stringify(res)}`);
      }
      console.log(`[PASS] Create credential (userId: ${throwawayUserId})`);
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Create credential:', err?.message || err);
      throw err;
    }

    // 2. Verify OK with initial password
    try {
      const res = await firstValueFrom<VerifyCredentialsResponse>(
        client.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
          identifier: throwawayEmail,
          password: initialPassword,
        }),
      );
      if (
        res.userId !== throwawayUserId ||
        res.role !== Role.STUDENT ||
        res.mustResetPassword !== true
      ) {
        throw new Error(`Unexpected verify response: ${JSON.stringify(res)}`);
      }
      console.log('[PASS] Verify credential OK with initial password');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Verify credential with initial password:', err?.message || err);
      throw err;
    }

    // 3. Verify wrong password 5 times and confirm lockout
    try {
      for (let attempt = 1; attempt <= 5; attempt++) {
        let caught = false;
        try {
          await firstValueFrom(
            client.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
              identifier: throwawayEmail,
              password: 'WrongPassword123!',
            }),
          );
        } catch (err: any) {
          const code = err?.code || err?.error?.code;
          if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
            caught = true;
          } else {
            throw new Error(`Expected AUTHENTICATION_FAILED, got: ${JSON.stringify(err)}`);
          }
        }
        if (!caught) {
          throw new Error(`Wrong password attempt ${attempt} did not fail!`);
        }
      }
      console.log('[PASS] Wrong password rejected 5 consecutive times');

      // Now verify that the account is LOCKED: even the CORRECT password must be rejected!
      let lockedCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
            identifier: throwawayEmail,
            password: initialPassword,
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
          lockedCaught = true;
        } else {
          throw new Error(`Expected AUTHENTICATION_FAILED on locked account, got: ${JSON.stringify(err)}`);
        }
      }
      if (!lockedCaught) {
        throw new Error('Locked account did not reject correct password!');
      }
      console.log('[PASS] Lockout confirmed: correct password rejected while locked');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Lockout progression verification:', err?.message || err);
      throw err;
    }

    // 4. Reset password (admin sets temporary password and clears lockout)
    try {
      const res = await firstValueFrom<{ userId: string; mustResetPassword: boolean }>(
        client.send(AUTH_PATTERNS.CREDENTIAL.RESET_PASSWORD, {
          userId: throwawayUserId,
          temporaryPassword: tempPassword,
        }),
      );
      if (res.mustResetPassword !== true) {
        throw new Error(`Unexpected reset-password response: ${JSON.stringify(res)}`);
      }
      console.log('[PASS] Reset password (temporary password set, lock cleared)');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Reset password:', err?.message || err);
      throw err;
    }

    // 5. Verify with the new temporary password
    try {
      const res = await firstValueFrom<VerifyCredentialsResponse>(
        client.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
          identifier: throwawayEmail,
          password: tempPassword,
        }),
      );
      if (res.userId !== throwawayUserId || res.mustResetPassword !== true) {
        throw new Error(`Unexpected verify response: ${JSON.stringify(res)}`);
      }
      console.log('[PASS] Verify with new temporary password OK');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Verify with temporary password:', err?.message || err);
      throw err;
    }

    // 6. Change password (sets mustResetPassword to false)
    try {
      const res = await firstValueFrom<{ userId: string; mustResetPassword: boolean }>(
        client.send(AUTH_PATTERNS.PASSWORD.CHANGE, {
          userId: throwawayUserId,
          currentPassword: tempPassword,
          newPassword,
        }),
      );
      if (res.mustResetPassword !== false) {
        throw new Error(`Unexpected change-password response: ${JSON.stringify(res)}`);
      }
      console.log('[PASS] Change password OK (mustResetPassword set to false)');

      // Verify with the changed password
      const verifyRes = await firstValueFrom<VerifyCredentialsResponse>(
        client.send(AUTH_PATTERNS.CREDENTIALS.VERIFY, {
          identifier: throwawayEmail,
          password: newPassword,
        }),
      );
      if (verifyRes.userId !== throwawayUserId || verifyRes.mustResetPassword !== false) {
        throw new Error(`Unexpected verify after change response: ${JSON.stringify(verifyRes)}`);
      }
      console.log('[PASS] Verify with changed password OK (mustResetPassword is false)');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Change password:', err?.message || err);
      throw err;
    }

    // 7. Duplicate checks: confirm CONFLICT
    try {
      let duplicateCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.CREDENTIAL.CREATE, {
            userId: throwawayUserId,
            loginIdentifier: 'another@college.edu',
            role: Role.TEACHER,
            initialPassword: 'AnotherPassword123!',
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.CONFLICT || code === 'CONFLICT') {
          duplicateCaught = true;
        } else {
          throw new Error(`Expected CONFLICT code, got: ${JSON.stringify(err)}`);
        }
      }
      if (!duplicateCaught) {
        throw new Error('Duplicate userId did not return CONFLICT');
      }
      console.log('[PASS] Duplicate credential creation returns CONFLICT');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Duplicate check failed:', err?.message || err);
      throw err;
    }
  } catch (globalErr: any) {
    allPassed = false;
    console.error('[FAIL] Smoke test encountered an unhandled error:', globalErr?.message || globalErr);
  } finally {
    // 8. Direct Prisma cleanup
    console.log('Cleaning up test credentials directly via Prisma...');
    try {
      const deleted = await prisma.credential.deleteMany({
        where: {
          OR: [
            { userId: throwawayUserId },
            { loginKey: throwawayEmail.toLowerCase() },
          ],
        },
      });
      console.log(`[PASS] Cleanup complete. Removed ${deleted.count} credential(s).`);
    } catch (cleanupErr: any) {
      console.error('[FAIL] Direct Prisma cleanup failed:', cleanupErr?.message || cleanupErr);
      allPassed = false;
    } finally {
      await prisma.$disconnect();
      await client.close();
    }

    if (!allPassed) {
      console.error('--- auth-service Dev Smoke Test Finished WITH FAILURES ---');
      process.exit(1);
    } else {
      console.log('--- auth-service Dev Smoke Test Finished Successfully (ALL PASSED) ---');
      process.exit(0);
    }
  }
}

main().catch((err) => {
  console.error('[FATAL] Unhandled error in smoke test:', err);
  process.exit(1);
});
