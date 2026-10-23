import { Client } from 'pg';

async function run() {
  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://ashish@localhost:5432/xconnect?schema=public';

  const client = new Client({ connectionString });
  await client.connect();

  try {
    console.log('--- Migrating Academic Rows with BatchGroup IDs and Names ---');

    // 1. Fetch batch groups
    const bgRes = await client.query(`
      SELECT id, name FROM users.batch_groups ORDER BY name ASC;
    `);

    const groupMap = new Map<string, { id: string; name: string }>();
    for (const row of bgRes.rows) {
      if (row.name.toLowerCase().includes('1')) {
        groupMap.set('GROUP_1', row);
      } else if (row.name.toLowerCase().includes('2')) {
        groupMap.set('GROUP_2', row);
      }
    }

    console.log('Resolved groups:', Object.fromEntries(groupMap.entries()));

    for (const [enumVal, group] of groupMap.entries()) {
      // 2. Update bell_schedules
      const bsRes = await client.query(
        `UPDATE academic.bell_schedules
         SET "batchGroupId" = $1, "batchGroupName" = $2
         WHERE ("batchGroup"::text = $3 OR name ILIKE $4) AND ("batchGroupId" IS NULL OR "batchGroupId" = $1);`,
        [group.id, group.name, enumVal, `%${group.name}%`],
      );
      console.log(`Updated academic.bell_schedules for ${enumVal}: ${bsRes.rowCount} rows`);

      // 3. Update timetables
      const ttRes = await client.query(
        `UPDATE academic.timetables
         SET "batchGroupId" = $1, "batchGroupName" = $2
         WHERE "batchGroup"::text = $3 AND ("batchGroupId" IS NULL OR "batchGroupId" = $1);`,
        [group.id, group.name, enumVal],
      );
      console.log(`Updated academic.timetables for ${enumVal}: ${ttRes.rowCount} rows`);

      // 4. Update lectures
      const lecRes = await client.query(
        `UPDATE academic.lectures
         SET "batchGroupId" = $1, "batchGroupName" = $2
         WHERE "batchGroup"::text = $3 AND ("batchGroupId" IS NULL OR "batchGroupId" = $1);`,
        [group.id, group.name, enumVal],
      );
      console.log(`Updated academic.lectures for ${enumVal}: ${lecRes.rowCount} rows`);

      // 5. Update calendar_days
      const calRes = await client.query(
        `UPDATE academic.calendar_days
         SET "batchGroupId" = $1, "batchGroupName" = $2
         WHERE "batchGroup"::text = $3 AND ("batchGroupId" IS NULL OR "batchGroupId" = $1);`,
        [group.id, group.name, enumVal],
      );
      console.log(`Updated academic.calendar_days for ${enumVal}: ${calRes.rowCount} rows`);
    }

    console.log('Migration script completed successfully!');
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error('Migration script failed:', err);
  process.exit(1);
});
