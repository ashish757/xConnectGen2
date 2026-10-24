import * as dotenv from 'dotenv';
import * as path from 'path';
import * as crypto from 'crypto';
import { Pool } from 'pg';
import { hashPassword } from '../src/common/password.util';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

async function main() {
  const adminEmail = 'admin@college.edu';
  const adminPassword = '12345678';

  console.log(`[START] Resetting database data...`);
  console.log(`Target Super Admin: ${adminEmail}`);

  // Base connection string without schema param to access all schemas
  const baseDbUrl = process.env.DATABASE_URL?.split('?')[0] || 'postgresql://ashish@localhost:5432/xconnect';
  const pool = new Pool({ connectionString: baseDbUrl });

  const client = await pool.connect();
  try {
    // 1. Get all tables in schemas auth, users, academic, quiz
    const { rows: tableRows } = await client.query<{ schemaname: string; tablename: string }>(`
      SELECT schemaname, tablename 
      FROM pg_catalog.pg_tables 
      WHERE schemaname IN ('auth', 'users', 'academic', 'quiz')
        AND tablename NOT LIKE '_prisma_%';
    `);

    console.log(`Found ${tableRows.length} tables to truncate.`);

    if (tableRows.length > 0) {
      const tableList = tableRows
        .map((r) => `"${r.schemaname}"."${r.tablename}"`)
        .join(', ');
      
      console.log(`Truncating all data with CASCADE (bypassing triggers)...`);
      await client.query(`SET session_replication_role = 'replica';`);
      try {
        await client.query(`TRUNCATE TABLE ${tableList} CASCADE;`);
      } finally {
        await client.query(`SET session_replication_role = 'origin';`);
      }
      console.log(`[PASS] All tables truncated successfully.`);
    }

    // 2. Hash super admin password
    const passwordHash = await hashPassword(adminPassword);
    const userId = crypto.randomUUID();
    const loginKey = adminEmail.toLowerCase();

    // 3. Insert the super admin credential into auth."Credential"
    await client.query(
      `
      INSERT INTO auth."Credential" (
        "id",
        "userId",
        "role",
        "loginIdentifier",
        "loginKey",
        "passwordHash",
        "mustResetPassword",
        "status",
        "failedAttempts",
        "createdAt",
        "updatedAt"
      ) VALUES (
        $1, $2, 'SUPER_ADMIN', $3, $4, $5, false, 'ACTIVE', 0, NOW(), NOW()
      );
      `,
      [crypto.randomUUID(), userId, adminEmail, loginKey, passwordHash],
    );

    console.log(`[PASS] Super admin created: ${adminEmail} (password: ${adminPassword})`);

    // 4. Verify counts
    console.log('\n--- Verification Summary ---');
    for (const r of tableRows) {
      const countRes = await client.query(`SELECT COUNT(*)::int as cnt FROM "${r.schemaname}"."${r.tablename}"`);
      const count = countRes.rows[0].cnt;
      if (r.schemaname === 'auth' && r.tablename === 'Credential') {
        console.log(`"${r.schemaname}"."${r.tablename}": ${count} row(s) [EXPECTED: 1]`);
      } else if (count > 0) {
        console.warn(`WARNING: "${r.schemaname}"."${r.tablename}": ${count} row(s) [EXPECTED: 0]`);
      }
    }

    console.log('\n[DONE] Database has been completely reset with only super admin retained.');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[FAIL] Reset script failed:', err);
  process.exit(1);
});
