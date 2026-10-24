import * as dotenv from 'dotenv';
import * as path from 'path';
import * as crypto from 'crypto';
import { Pool } from 'pg';
import { hashPassword } from '../../auth-service/src/common/password.util';

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

interface TeacherSeedData {
  name: string;
  initial: string;
  email: string;
}

const teachersToInsert: TeacherSeedData[] = [
  {
    name: 'Ms. Abhilasha Varshney',
    initial: 'AV',
    email: 'abhilasha.av@college.edu',
  },
  {
    name: 'Dr. Shweta Roy',
    initial: 'SR',
    email: 'shweta.sr@college.edu',
  },
  {
    name: 'Ms. Nepali Singhla',
    initial: 'NS',
    email: 'nepali.ns@college.edu',
  },
  {
    name: 'Mr. Vivek Kumar',
    initial: 'VK',
    email: 'vivek.vk@college.edu',
  },
  {
    name: 'Dr. Somya Srivastava',
    initial: 'SOS',
    email: 'somya.sos@college.edu',
  },
  {
    name: 'Dr. Disha Mohini Pathak',
    initial: 'DMP',
    email: 'disha.dmp@college.edu',
  },
  {
    name: 'Ms. Swati Sheron',
    initial: 'SW',
    email: 'swati.sw@college.edu',
  },
  {
    name: 'Mr. Dhaneshwar Kumar',
    initial: 'DK',
    email: 'dhaneshwar.dk@college.edu',
  },
  {
    name: 'Dr. Seema Verma',
    initial: 'SV',
    email: 'seema.sv@college.edu',
  },
  {
    name: 'Dr. Anshika Agarwal',
    initial: 'AA',
    email: 'anshika.aa@college.edu',
  },
  {
    name: 'Mr. Chandrahas Mishra',
    initial: 'CHM',
    email: 'chandrahas.chm@college.edu',
  },
];

async function main() {
  console.log(`[START] Inserting teachers into database...`);

  const baseDbUrl =
    process.env.DATABASE_URL?.split('?')[0] ||
    'postgresql://ashish@localhost:5432/xconnect';
  const pool = new Pool({ connectionString: baseDbUrl });
  const client = await pool.connect();

  try {
    // 1. Verify Department
    const deptRes = await client.query<{ id: string; name: string; code: string }>(
      `SELECT id, name, code FROM users."Department" WHERE code = 'CSE' LIMIT 1;`
    );

    if (deptRes.rows.length === 0) {
      throw new Error(`Department with code 'CSE' not found in users."Department"!`);
    }

    const cseDept = deptRes.rows[0];
    console.log(`[VERIFIED] Department: ${cseDept.name} (${cseDept.code}) -> ID: ${cseDept.id}`);

    // 2. Prepare default credentials password hash
    const defaultPassword = '12345678';
    const passwordHash = await hashPassword(defaultPassword);
    console.log(`[VERIFIED] Generated Argon2id password hash for default credentials.`);

    await client.query('BEGIN');

    for (const t of teachersToInsert) {
      const teacherId = crypto.randomUUID();
      const credId = crypto.randomUUID();

      // Upsert teacher in users."Teacher"
      const res = await client.query(
        `
        INSERT INTO users."Teacher" (
          "id",
          "name",
          "email",
          "shortCode",
          "departmentId",
          "status",
          "provisioningStatus",
          "createdAt",
          "updatedAt"
        ) VALUES (
          $1, $2, $3, $4, $5, 'ACTIVE', 'PROVISIONED', NOW(), NOW()
        )
        ON CONFLICT ("email") DO UPDATE SET
          "name" = EXCLUDED."name",
          "shortCode" = EXCLUDED."shortCode",
          "departmentId" = EXCLUDED."departmentId",
          "status" = 'ACTIVE',
          "provisioningStatus" = 'PROVISIONED',
          "updatedAt" = NOW()
        RETURNING id, name, email, "shortCode";
        `,
        [teacherId, t.name, t.email, t.initial, cseDept.id]
      );

      const actualTeacherId = res.rows[0].id;

      // Upsert credential in auth."Credential"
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
          "recoveryEmail",
          "createdAt",
          "updatedAt"
        ) VALUES (
          $1, $2, 'TEACHER', $3, $4, $5, false, 'ACTIVE', $3, NOW(), NOW()
        )
        ON CONFLICT ("loginKey") DO UPDATE SET
          "passwordHash" = EXCLUDED."passwordHash",
          "status" = 'ACTIVE',
          "updatedAt" = NOW();
        `,
        [credId, actualTeacherId, t.email, t.email.toLowerCase(), passwordHash]
      );

      console.log(`[INSERTED] ${t.name} (${t.initial}) | Email: ${t.email}`);
    }

    await client.query('COMMIT');
    console.log(`[SUCCESS] All ${teachersToInsert.length} teachers inserted and provisioned successfully!`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`[ERROR] Failed to insert teachers:`, err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
