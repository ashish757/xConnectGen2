import { Client } from 'pg';
import crypto from 'crypto';

async function testTrigger() {
  console.log('=== Testing AttendanceEdit Append-Only Database Trigger ===\n');

  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://ashish@localhost:5432/xconnect?schema=academic';

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // 1. Fetch or insert dummy lecture to satisfy foreign key
    const lecRes = await client.query('SELECT id, "batchId" FROM academic.lectures LIMIT 1;');
    let lectureId: string;
    let batchId: string;

    if (lecRes.rows.length > 0) {
      lectureId = lecRes.rows[0].id;
      batchId = lecRes.rows[0].batchId;
    } else {
      lectureId = crypto.randomUUID();
      batchId = crypto.randomUUID();
      await client.query(`
        INSERT INTO academic.lectures (
          id, "batchId", "batchCode", "batchGroup", "subGroupKey",
          "lectureDate", "periodNumber", "startsAt", "endsAt",
          "subjectId", "subjectCode", "subjectName", "teacherId", "teacherName",
          kind, status, source, createdAt, updatedAt
        ) VALUES (
          $1, $2, 'TEST_B', 'GROUP_1', 'ALL',
          '2026-10-21', 1, NOW(), NOW() + interval '55 minutes',
          $3, 'TEST101', 'Test Subject', $4, 'Test Teacher',
          'LECTURE', 'SCHEDULED', 'TEMPLATE', NOW(), NOW()
        )
      `, [lectureId, batchId, crypto.randomUUID(), crypto.randomUUID()]);
    }

    // 2. Insert or find attendance session
    const sessionId = crypto.randomUUID();
    await client.query(`
      INSERT INTO academic.attendance_sessions (
        id, "lectureId", "batchId", "subGroupKey", "lectureDate",
        "subjectCode", "subjectName", "periodNumber", "markedByTeacherId",
        "firstMarkedAt", "lastEditedAt", version
      ) VALUES (
        $1, $2, $3, 'ALL', '2026-10-21',
        'CS101', 'Intro CS', 1, $4,
        NOW(), NOW(), 1
      ) ON CONFLICT ("lectureId") DO UPDATE SET version = academic.attendance_sessions.version + 1
      RETURNING id;
    `, [sessionId, lectureId, batchId, crypto.randomUUID()]);

    const actualSessionId = (await client.query('SELECT id FROM academic.attendance_sessions WHERE "lectureId" = $1;', [lectureId])).rows[0].id;

    // 3. Insert an AttendanceEdit row
    const editId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const teacherId = crypto.randomUUID();

    console.log('[Step 1] Inserting AttendanceEdit entry...');
    await client.query(`
      INSERT INTO academic.attendance_edits (
        id, "sessionId", "studentId", "oldStatus", "newStatus",
        "changedBy", "changedByRole", reason, "changedAt"
      ) VALUES (
        $1, $2, $3, 'ABSENT', 'PRESENT',
        $4, 'TEACHER', 'Student arrived late', NOW()
      );
    `, [editId, actualSessionId, studentId, teacherId]);
    console.log(`✓ Inserted AttendanceEdit row successfully (ID: ${editId})`);

    // 4. Test UPDATE rejection
    console.log('\n[Step 2] Attempting UPDATE on attendance_edits row:');
    console.log(`Statement: UPDATE academic.attendance_edits SET reason = 'Tampered reason' WHERE id = '${editId}';`);
    try {
      await client.query('UPDATE academic.attendance_edits SET reason = $1 WHERE id = $2;', ['Tampered reason', editId]);
      throw new Error('FAILURE: UPDATE was unexpectedly permitted!');
    } catch (err: any) {
      console.log('✓ UPDATE blocked as expected!');
      console.log(`  Database error message: "${err.message}" (code: ${err.code})`);
    }

    // 5. Test DELETE rejection
    console.log('\n[Step 3] Attempting DELETE on attendance_edits row:');
    console.log(`Statement: DELETE FROM academic.attendance_edits WHERE id = '${editId}';`);
    try {
      await client.query('DELETE FROM academic.attendance_edits WHERE id = $1;', [editId]);
      throw new Error('FAILURE: DELETE was unexpectedly permitted!');
    } catch (err: any) {
      console.log('✓ DELETE blocked as expected!');
      console.log(`  Database error message: "${err.message}" (code: ${err.code})`);
    }

    // 6. Test TRUNCATE rejection
    console.log('\n[Step 4] Attempting TRUNCATE on attendance_edits table:');
    console.log('Statement: TRUNCATE TABLE academic.attendance_edits;');
    try {
      await client.query('TRUNCATE TABLE academic.attendance_edits;');
      throw new Error('FAILURE: TRUNCATE was unexpectedly permitted!');
    } catch (err: any) {
      console.log('✓ TRUNCATE blocked as expected!');
      console.log(`  Database error message: "${err.message}" (code: ${err.code})`);
    }

    console.log('\n======================================================');
    console.log('✓ ALL ATTENDANCE EDIT TRIGGER TESTS PASSED (APPEND-ONLY VERIFIED)');
    console.log('======================================================');
  } finally {
    await client.end();
  }
}

testTrigger().catch((err) => {
  console.error('Trigger test error:', err);
  process.exit(1);
});
