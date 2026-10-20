import * as dotenv from 'dotenv';
import * as path from 'path';

// Refuse to run if NODE_ENV is production
if (process.env.NODE_ENV === 'production') {
  console.error('[FAIL] set-recovery-email is dev-only and will not run when NODE_ENV is production.');
  process.exit(1);
}

// Explicitly load .env from auth-service
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const args = process.argv.slice(2);

if (args.length !== 2) {
  console.error('Usage: npm run set-recovery-email -- <identifier> <email>');
  process.exit(1);
}

const identifier = args[0].trim();
const email = args[1].trim().toLowerCase();

if (!identifier) {
  console.error('Error: A valid login identifier is required.');
  process.exit(1);
}

if (!email || !email.includes('@')) {
  console.error('Error: A valid recovery email address is required.');
  process.exit(1);
}

async function main() {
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

    if (!existing) {
      console.error(`Error: Credential with identifier "${identifier}" not found.`);
      process.exit(1);
    }

    const updated = await prisma.credential.update({
      where: { loginKey },
      data: { recoveryEmail: email },
    });

    console.log(
      `[PASS] Recovery email for "${updated.loginIdentifier}" set to "${updated.recoveryEmail}" (userId: ${updated.userId})`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[FAIL] set-recovery-email failed:', err?.message || err);
  process.exit(1);
});
