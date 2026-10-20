import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { USER_ADMIN_PATTERNS, Role } from '@xconnect/contracts';
import { randomUUID } from 'crypto';

async function main() {
  console.log('--- Manual Verification of Actor Enforcement on user.admin.* ---');

  const userClient = ClientProxyFactory.create({
    transport: Transport.TCP,
    options: {
      host: '127.0.0.1',
      port: 4002,
    },
  });

  await userClient.connect();
  console.log('Connected to user-service on TCP port 4002.');

  // Test 1: TCP message sent WITHOUT actor
  console.log('\n[TEST 1] Sending user.admin.department.list WITHOUT an actor...');
  try {
    const res = await firstValueFrom(
      userClient.send(USER_ADMIN_PATTERNS.DEPARTMENT.LIST, {}),
    );
    console.error('UNEXPECTED SUCCESS: Message without actor succeeded!', res);
    process.exit(1);
  } catch (err: any) {
    const errorPayload = err?.error || err;
    console.log('[RESULT 1 - REFUSED WITH FORBIDDEN]:', JSON.stringify(errorPayload, null, 2));
    if (errorPayload?.code === 'FORBIDDEN') {
      console.log('==> Confirmed: Request without actor correctly rejected with FORBIDDEN.');
    } else {
      console.error('==> Error code was not FORBIDDEN:', errorPayload);
      process.exit(1);
    }
  }

  // Test 2: TCP message sent WITH SUPER_ADMIN actor
  const actor = {
    userId: randomUUID(),
    role: Role.SUPER_ADMIN,
  };
  console.log(`\n[TEST 2] Sending user.admin.department.list WITH SUPER_ADMIN actor (${actor.userId})...`);
  try {
    const res = await firstValueFrom(
      userClient.send(USER_ADMIN_PATTERNS.DEPARTMENT.LIST, { actor }),
    );
    console.log('[RESULT 2 - SUCCESS]:', JSON.stringify(res, null, 2));
    console.log('==> Confirmed: Request with SUPER_ADMIN actor succeeded.');
  } catch (err: any) {
    console.error('UNEXPECTED FAILURE: Message with SUPER_ADMIN actor failed!', err);
    process.exit(1);
  } finally {
    await userClient.close();
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
