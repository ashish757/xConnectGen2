import { PrismaClient } from '../apps/user-service/src/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../apps/user-service/.env') });

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined');
  }

  let schema: string | undefined;
  try {
    const url = new URL(connectionString);
    schema = url.searchParams.get('schema') || undefined;
  } catch {}

  const adapter = new PrismaPg({ connectionString }, schema ? { schema } : undefined);
  const prisma = new PrismaClient({ adapter });

  try {
    const batches = await prisma.batch.findMany({
      include: {
        cluster: true,
      },
    });

    const mismatches = batches.filter((b) => b.cluster && b.year !== b.cluster.year);
    console.log(`TOTAL_BATCHES: ${batches.length}`);
    console.log(`MISMATCHED_BATCHES: ${mismatches.length}`);
    for (const m of mismatches) {
      console.log(`MISMATCH: Batch ${m.code} (year ${m.year}) != Cluster ${m.cluster.name} (year ${m.cluster.year})`);
    }
  } catch (err) {
    console.error('Error querying batches:', err);
  } finally {
    await prisma.$disconnect();
  }
}

main();
