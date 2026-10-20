import * as dotenv from 'dotenv';
import * as path from 'path';
import * as crypto from 'crypto';
import * as readline from 'readline';

// Refuse to run if NODE_ENV is production
if (process.env.NODE_ENV === 'production') {
  console.error('[FAIL] create-dev-user is dev-only and will not run when NODE_ENV is production.');
  process.exit(1);
}

// Explicitly load .env from auth-service
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/common/password.util';
import { Role } from '@xconnect/contracts';

const rawArgs = process.argv.slice(2);
const positionalArgs = rawArgs.filter((arg) => !arg.startsWith('--'));

if (positionalArgs.length !== 2) {
  console.error('Usage: npm run create-dev-user -- <STUDENT|TEACHER> <identifier> [--must-reset[=true|false]]');
  console.error('Note: The password must never be passed as an argument.');
  process.exit(1);
}

const roleArg = positionalArgs[0].toUpperCase();
if (roleArg !== Role.STUDENT && roleArg !== Role.TEACHER) {
  console.error(`Error: Invalid role "${roleArg}". Must be STUDENT or TEACHER.`);
  process.exit(1);
}

const identifier = positionalArgs[1].trim();
if (!identifier) {
  console.error('Error: A valid login identifier is required.');
  process.exit(1);
}

// Default: STUDENT requires reset, TEACHER does not require reset
let mustReset = roleArg === Role.STUDENT;

const mustResetFlag = rawArgs.find((arg) => arg.startsWith('--must-reset'));
if (mustResetFlag) {
  if (mustResetFlag === '--must-reset' || mustResetFlag === '--must-reset=true') {
    mustReset = true;
  } else if (mustResetFlag === '--must-reset=false') {
    mustReset = false;
  }
}

function promptHiddenPassword(query: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(query);

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding('utf8');

      let password = '';
      const onData = (ch: string) => {
        const c = ch.toString();
        if (c === '\n' || c === '\r' || c === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(password);
        } else if (c === '\u0003') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.exit(1);
        } else if (c === '\b' || c === '\x7f') {
          password = password.slice(0, -1);
        } else {
          password += c;
        }
      };
      process.stdin.on('data', onData);
    } else {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      (rl as any)._writeToOutput = () => {};
      rl.question('', (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    }
  });
}

async function main() {
  const password = await promptHiddenPassword(`Enter password for ${roleArg} (${identifier}): `);

  if (!password || password.length < 8 || password.length > 128) {
    console.error('Error: Password must be between 8 and 128 characters.');
    process.exit(1);
  }

  if (password.toLowerCase() === identifier.toLowerCase()) {
    console.error('Error: Password must differ from the login identifier.');
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined in environment variables');
  }

  let schema: string | undefined;
  try {
    const url = new URL(connectionString);
    schema = url.searchParams.get('schema') || undefined;
  } catch {
    // ignore
  }

  const adapter = new PrismaPg({ connectionString }, schema ? { schema } : undefined);
  const prisma = new PrismaClient({ adapter });

  try {
    const loginKey = identifier.toLowerCase();
    const existing = await prisma.credential.findUnique({
      where: { loginKey },
    });

    if (existing) {
      console.error(`Error: A credential with identifier "${identifier}" already exists.`);
      process.exit(1);
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);

    const credential = await prisma.credential.create({
      data: {
        userId,
        role: roleArg as Role,
        loginIdentifier: identifier,
        loginKey,
        passwordHash,
        mustResetPassword: mustReset,
        status: 'ACTIVE',
        failedAttempts: 0,
      },
    });

    console.log(
      `[PASS] Dev user created successfully (userId: ${credential.userId}, role: ${credential.role}, mustResetPassword: ${credential.mustResetPassword})`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[FAIL] create-dev-user failed:', err?.message || err);
  process.exit(1);
});
