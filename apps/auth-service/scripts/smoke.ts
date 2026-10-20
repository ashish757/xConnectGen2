import * as dotenv from 'dotenv';
import * as path from 'path';
import * as crypto from 'crypto';
import * as jose from 'jose';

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
  AuthTokensResponse,
  CredentialResponse,
  ErrorCode,
  Role,
  TokenScope,
  VerifyCredentialsResponse,
} from '@xconnect/contracts';

async function main() {
  console.log('--- Starting auth-service Dev Smoke Test (Task 10) ---');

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
  const throwawayEmail = 'zztest.throwaway10@college.edu';
  const initialPassword = 'InitialSecretP@ss123';
  const tempPassword = 'TemporaryP@ssword456';
  const finalPassword = 'FinalSecretP@ssword789';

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

    // 2. Login with initial password & verify access token with public key
    let firstRefreshToken = '';
    try {
      const loginRes = await firstValueFrom<AuthTokensResponse>(
        client.send(AUTH_PATTERNS.LOGIN, {
          identifier: throwawayEmail,
          password: initialPassword,
          userAgent: 'SmokeTest/1.0',
        }),
      );

      if (
        loginRes.user.userId !== throwawayUserId ||
        loginRes.user.mustResetPassword !== true ||
        !loginRes.accessToken ||
        !loginRes.refreshToken
      ) {
        throw new Error(`Unexpected login response: ${JSON.stringify(loginRes)}`);
      }
      firstRefreshToken = loginRes.refreshToken;

      // Verify access token using public key
      const pubB64 = process.env.JWT_PUBLIC_KEY;
      if (!pubB64) {
        throw new Error('JWT_PUBLIC_KEY environment variable is missing');
      }
      const pubPem = Buffer.from(pubB64, 'base64').toString('utf8');
      const publicKey = await jose.importSPKI(pubPem, 'EdDSA');

      const { payload } = await jose.jwtVerify(loginRes.accessToken, publicKey, {
        issuer: 'xconnect-auth',
        audience: 'xconnect',
      });

      if (payload.sub !== throwawayUserId) {
        throw new Error(`sub claim mismatch: expected ${throwawayUserId}, got ${payload.sub}`);
      }
      if (payload.role !== Role.STUDENT) {
        throw new Error(`role claim mismatch: expected ${Role.STUDENT}, got ${payload.role}`);
      }
      if (payload.scope !== TokenScope.PASSWORD_CHANGE) {
        throw new Error(`scope claim mismatch: expected ${TokenScope.PASSWORD_CHANGE}, got ${payload.scope}`);
      }

      console.log('[PASS] Login OK and access token verified with EdDSA public key (scope: password-change)');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Login and token verification:', err?.message || err);
      throw err;
    }

    // 3. Refresh token rotation
    let secondRefreshToken = '';
    try {
      const refreshRes = await firstValueFrom<AuthTokensResponse>(
        client.send(AUTH_PATTERNS.TOKEN.REFRESH, {
          refreshToken: firstRefreshToken,
          userAgent: 'SmokeTest/2.0',
        }),
      );

      if (!refreshRes.refreshToken || refreshRes.refreshToken === firstRefreshToken) {
        throw new Error('Refresh did not rotate token');
      }
      secondRefreshToken = refreshRes.refreshToken;

      console.log('[PASS] Refresh token rotated successfully');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Refresh token rotation:', err?.message || err);
      throw err;
    }

    // 4. Replay old refresh token -> confirm reuse detection revokes entire family
    try {
      let replayedCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.TOKEN.REFRESH, {
            refreshToken: firstRefreshToken,
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
          replayedCaught = true;
        } else {
          throw new Error(`Expected AUTHENTICATION_FAILED on replay, got: ${JSON.stringify(err)}`);
        }
      }

      if (!replayedCaught) {
        throw new Error('Replaying old refresh token did not return AUTHENTICATION_FAILED');
      }

      // Now verify that newest token in the family was also revoked!
      let newestRevokedCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.TOKEN.REFRESH, {
            refreshToken: secondRefreshToken,
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
          newestRevokedCaught = true;
        }
      }

      if (!newestRevokedCaught) {
        throw new Error('Reuse detection failed to revoke the latest token in the family!');
      }

      console.log('[PASS] Replay detected: entire family revoked and newest token rejected');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Reuse detection verification:', err?.message || err);
      throw err;
    }

    // 5. Login again and logout
    try {
      const loginAgain = await firstValueFrom<AuthTokensResponse>(
        client.send(AUTH_PATTERNS.LOGIN, {
          identifier: throwawayEmail,
          password: initialPassword,
        }),
      );

      await firstValueFrom(
        client.send(AUTH_PATTERNS.LOGOUT, {
          refreshToken: loginAgain.refreshToken,
        }),
      );

      // Verify that logged-out token no longer works
      let loggedOutCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.TOKEN.REFRESH, {
            refreshToken: loginAgain.refreshToken,
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
          loggedOutCaught = true;
        }
      }

      if (!loggedOutCaught) {
        throw new Error('Logged out refresh token was not rejected!');
      }

      console.log('[PASS] Login again and logout OK (session revoked)');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Login and logout:', err?.message || err);
      throw err;
    }

    // 6. Login, change password, and confirm all sessions are revoked
    try {
      const sessionBeforeChange = await firstValueFrom<AuthTokensResponse>(
        client.send(AUTH_PATTERNS.LOGIN, {
          identifier: throwawayEmail,
          password: initialPassword,
        }),
      );

      // Change password
      await firstValueFrom(
        client.send(AUTH_PATTERNS.PASSWORD.CHANGE, {
          userId: throwawayUserId,
          currentPassword: initialPassword,
          newPassword: finalPassword,
        }),
      );

      // Verify old session token is now rejected
      let oldSessionCaught = false;
      try {
        await firstValueFrom(
          client.send(AUTH_PATTERNS.TOKEN.REFRESH, {
            refreshToken: sessionBeforeChange.refreshToken,
          }),
        );
      } catch (err: any) {
        const code = err?.code || err?.error?.code;
        if (code === ErrorCode.AUTHENTICATION_FAILED || code === 'AUTHENTICATION_FAILED') {
          oldSessionCaught = true;
        }
      }

      if (!oldSessionCaught) {
        throw new Error('Session was not revoked upon password change!');
      }

      // Login with new password and verify scope is now 'full'
      const newLogin = await firstValueFrom<AuthTokensResponse>(
        client.send(AUTH_PATTERNS.LOGIN, {
          identifier: throwawayEmail,
          password: finalPassword,
        }),
      );

      if (newLogin.user.mustResetPassword !== false) {
        throw new Error('mustResetPassword should be false after password change');
      }

      const pubB64 = process.env.JWT_PUBLIC_KEY!;
      const pubPem = Buffer.from(pubB64, 'base64').toString('utf8');
      const publicKey = await jose.importSPKI(pubPem, 'EdDSA');
      const { payload } = await jose.jwtVerify(newLogin.accessToken, publicKey);
      if (payload.scope !== TokenScope.FULL) {
        throw new Error(`Expected scope 'full' after password change, got: ${payload.scope}`);
      }

      console.log('[PASS] Password change revoked all active sessions and new login has scope full');
    } catch (err: any) {
      allPassed = false;
      console.error('[FAIL] Session revocation on password change:', err?.message || err);
      throw err;
    }

    // 7. Duplicate credential check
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
    // 8. Cleanup directly via Prisma
    console.log('Cleaning up test credentials and refresh sessions directly via Prisma...');
    try {
      const deletedSessions = await prisma.refreshSession.deleteMany({
        where: { userId: throwawayUserId },
      });
      const deletedCredentials = await prisma.credential.deleteMany({
        where: {
          OR: [
            { userId: throwawayUserId },
            { loginKey: throwawayEmail.toLowerCase() },
          ],
        },
      });
      console.log(
        `[PASS] Cleanup complete. Removed ${deletedSessions.count} session(s) and ${deletedCredentials.count} credential(s).`,
      );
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
