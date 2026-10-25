# xConnectGen2 Operations Runbook

This operational runbook provides step-by-step procedures for handling critical system incidents, account recovery, provisioning reconciliation, and failed background jobs.

---

## 1. Incident: Service Outage / Degraded Health

### Symptoms
- Gateway `/health` endpoint returns `503 Service Unavailable`.
- Users report `Gateway Timeout (504)` or `Service Unavailable (503)` on specific features.

### Triage & Diagnosis
1. Inspect the `/health` payload to pinpoint the failing microservice:
   ```bash
   curl -s http://localhost:3000/health | jq
   ```
   Example response:
   ```json
   {
     "status": "error",
     "info": {
       "user-service": { "status": "up" },
       "academic-service": { "status": "up" },
       "quiz-service": { "status": "up" }
     },
     "error": {
       "auth-service": { "status": "down", "message": "Connection refused on 127.0.0.1:4001" }
     }
   }
   ```

2. Check service process logs:
   ```bash
   # In Docker / Container environments
   docker logs --tail 100 -f xconnect-auth-service
   # In systemd / local environments
   journalctl -u xconnect-auth -n 100 -f
   ```

3. Common Causes & Fixes:
   - **Database Connection Exhaustion**: Check PostgreSQL active connections:
     ```sql
     SELECT count(*), state FROM pg_stat_activity GROUP BY state;
     ```
     *Fix*: Terminate idle or orphaned connections; restart the affected service.
   - **TCP Port Collision or Microservice Crash**: Verify the microservice process is running and bound to its assigned port (4001, 4002, 4003, or 4004).

---

## 2. Emergency Procedure: Resetting a Super Administrator

If all Super Admin credentials or MFA factors are lost or locked out, an administrator can be reset directly through the secure database console.

### Step 1: Locate or Designate the Super Admin User
```sql
-- In users schema
SELECT id, email, "fullName", "isActive" 
FROM users.teachers 
WHERE email = 'admin@college.edu';
```

### Step 2: Generate an Argon2id Password Hash
Run the local CLI utility script or Node command:
```bash
node -e "
const argon2 = require('argon2');
argon2.hash('EmergencyNewAdminPassword2026!', {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4
}).then(console.log);
"
```

### Step 3: Update the Credential in `auth` Schema
```sql
UPDATE auth.credentials
SET 
  "passwordHash" = '<ARGON2ID_HASH_FROM_ABOVE>',
  "failedLoginAttempts" = 0,
  "lockedUntil" = NULL,
  "mustResetPassword" = TRUE,
  "updatedAt" = NOW()
WHERE "userId" = (SELECT id FROM users.teachers WHERE email = 'admin@college.edu');

-- Invalidate all active sessions for this admin
DELETE FROM auth.refresh_tokens 
WHERE "userId" = (SELECT id FROM users.teachers WHERE email = 'admin@college.edu');
```

The super administrator can now log in at `/admin/login` using the temporary password, and will be prompted to reset their password on first login.

---

## 3. Incident: Resolving PENDING User Provisioning

### Background
Account creation follows a 3-step saga:
1. Profile created in `users` schema with `provisioningStatus = PENDING`.
2. Credential created in `auth` schema.
3. Profile updated to `provisioningStatus = PROVISIONED`.

If step 2 or 3 fails (e.g., temporary network interruption between user-service and auth-service), the profile remains `PENDING`.

### Detection
```sql
SELECT id, "admissionNumber", "fullName", "createdAt"
FROM users.students
WHERE "provisioningStatus" = 'PENDING'
  AND "createdAt" < NOW() - INTERVAL '15 minutes';

SELECT id, email, "fullName", "createdAt"
FROM users.teachers
WHERE "provisioningStatus" = 'PENDING'
  AND "createdAt" < NOW() - INTERVAL '15 minutes';
```

### Resolution
1. Verify if the credential was already created in `auth.credentials`:
   ```sql
   SELECT "userId", role, "createdAt" 
   FROM auth.credentials 
   WHERE "userId" = '<STUDENT_OR_TEACHER_UUID>';
   ```
2. If credential exists:
   ```sql
   UPDATE users.students 
   SET "provisioningStatus" = 'PROVISIONED', "updatedAt" = NOW() 
   WHERE id = '<STUDENT_UUID>';
   ```
3. If credential is missing:
   Trigger the idempotent provisioning repair via Admin Gateway or create the credential record and mark `PROVISIONED`.

---

## 4. Incident: Recovering a Failed or Stalled CSV Import

### Background
Academic timetable and roster imports use a staged state machine (`UPLOADED` -> `STAGED` -> `COMMITTING` -> `COMPLETED` / `CANCELLED`).

### Detecting Stalled Imports
If a worker crashes while an import is in `COMMITTING` status, the job may remain locked:
```sql
SELECT id, type, status, "totalRows", "lockedAt", "createdAt"
FROM academic.import_jobs
WHERE status = 'COMMITTING'
  AND "lockedAt" < NOW() - INTERVAL '30 minutes';
```

### Recovery Procedure
1. Check the outcome of committed rows:
   ```sql
   SELECT outcome, count(*) 
   FROM academic.import_rows 
   WHERE "jobId" = '<JOB_ID>' 
   GROUP BY outcome;
   ```
2. If the import was partially committed:
   - Identify rows with `outcome = 'PENDING'`.
   - Admin can resume commit via Admin Web UI or Admin Gateway API:
     ```bash
     curl -X POST "http://localhost:3100/admin/imports/timetables/<JOB_ID>/commit" \
       -H "Authorization: Bearer <ADMIN_TOKEN>" \
       -H "X-Requested-With: xconnect-admin"
     ```
3. If the import file was corrupted or cannot be completed:
   - Mark the job as `CANCELLED` so administrators can re-upload:
     ```sql
     UPDATE academic.import_jobs 
     SET status = 'CANCELLED', "lockedAt" = NULL, "updatedAt" = NOW()
     WHERE id = '<JOB_ID>';
     ```

---

## 5. Security Event Review & High-Volume Lockout Mitigation

When brute-force attacks or automated credential stuffing occurs, check the Security Event summary:
```bash
curl -s "http://localhost:3100/admin/security/summary" \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "X-Requested-With: xconnect-admin" | jq
```

If legitimate user accounts are locked due to repeated bad password attempts:
```sql
-- Unlock single user
UPDATE auth.credentials
SET "failedLoginAttempts" = 0, "lockedUntil" = NULL
WHERE "userId" = '<USER_UUID>';
```

---

## 6. Incident: Timetable Sync Discrepancy & Exclusion Constraint Violations

### Symptoms
- Timetable slots edited in Admin UI, but the faculty portal displays old rooms or cancelled lectures still appear as `SCHEDULED`.
- Microservice logs show PostgreSQL error code `23P01`:
  `conflicting key value violates exclusion constraint "no_overlapping_teacher_scheduled_lectures"`.
- Sync warning in logs: `Lecture synchronization on addSlot/updateSlot warned: ...`.

### Background
PostgreSQL enforces a strict exclusion constraint:
```sql
EXCLUDE USING gist (
  "teacherId" WITH =,
  tstzrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" = 'SCHEDULED');
```
If a slot is changed (e.g. from a lab partition `LAB:G1,G2` to a whole-batch lecture `ALL`, or moving room/teacher), creating the new `SCHEDULED` lecture before cancelling the old `SCHEDULED` lecture causes an instant collision. The system automatically cancels removed slots first, but if an external script or interrupted transaction leaves an orphaned scheduled lecture, reconciliation is required.

### Triage & SQL Inspection
1. Find overlapping scheduled lectures for the teacher on that date:
   ```sql
   SELECT id, "lectureDate", "periodNumber", "subGroupKey", room, status, "source"
   FROM academic.lectures
   WHERE "teacherId" = '<TEACHER_UUID>'
     AND "lectureDate" >= CURRENT_DATE
     AND status = 'SCHEDULED'
   ORDER BY "lectureDate", "periodNumber";
   ```
2. Verify against the active timetable slots:
   ```sql
   SELECT s.id, s."dayOfWeek", s."periodNumber", s."durationPeriods", s.room, s."subGroupKey"
   FROM academic.timetable_slots s
   JOIN academic.timetables t ON s."timetableId" = t.id
   WHERE t.id = '<TIMETABLE_UUID>';
   ```

### Remediation
1. **Trigger Automated Sync via Admin API**:
   Trigger synchronization from the effective date (e.g. today or timetable start date):
   ```bash
   curl -X POST "http://localhost:3100/admin/timetables/<TIMETABLE_UUID>/apply-from" \
     -H "Authorization: Bearer <ADMIN_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{"fromDate":"2026-10-26"}'
   ```
2. **Manual Cleanup of Orphaned Duplicate Scheduled Lectures (if needed)**:
   If an orphaned lecture without attendance was left in `SCHEDULED` status due to a manual DB intervention:
   ```sql
   UPDATE academic.lectures
   SET status = 'CANCELLED', "cancelReason" = 'PATTERN_CHANGE', "updatedAt" = NOW()
   WHERE id = '<ORPHANED_LECTURE_UUID>'
     AND status = 'SCHEDULED'
     AND id NOT IN (SELECT "lectureId" FROM academic.attendance_sessions);
   ```

---

## 7. Incident: Inconsistent Group Subject Slots (Invalid Slot Report)

### Symptoms
- Admin portal displays an urgent banner: *"N slots in active timetables violate group subject rules"*.
- The endpoint `GET /admin/group-subjects/report-invalid-slots` returns affected slots.

### Background
When a super admin swaps or replaces the subject list for a batch group, existing timetables may have slots assigned to subjects that are no longer part of that group's curriculum. To prevent breaking operational timetables mid-semester, existing slots are not automatically deleted, but are flagged for administrative review.

### Diagnosis
Fetch the report of invalid slots:
```bash
curl -s -H "Authorization: Bearer <ADMIN_TOKEN>" \
  http://localhost:3100/admin/group-subjects/report-invalid-slots | jq .
```
Response lists affected timetable IDs, batch codes, period numbers, and invalid subject codes.

### Resolution
Choose one of two remediation paths:
- **Option A (Re-add subject to Group)**: If the subject was removed by mistake, re-add it to the group's subject offerings:
  ```bash
  curl -X POST "http://localhost:3100/admin/group-subjects" \
    -H "Authorization: Bearer <ADMIN_TOKEN>" \
    -H "Content-Type: application/json" \
    -d '{"batchGroupId":"<GROUP_UUID>","subjectId":"<SUBJECT_UUID>"}'
  ```
- **Option B (Update Slot on Timetable)**: In the Admin Web Timetable Grid (`http://localhost:5174/timetables`), edit the flagged slot and select an approved subject from the group's subject dropdown.

---

## 8. Incident: Microservice Port & TCP Connection Failure (`ECONNREFUSED` / Port 4004)

### Symptoms
- Gateway logs show: `Error: connect ECONNREFUSED 127.0.0.1:4004` (or port 4001/4002/4003).
- HTTP requests to `/admin/timetables`, `/admin/day-settings`, `/admin/subjects` return `503 Service Unavailable`.

### Standard Port Mapping
- `auth-service`: `127.0.0.1:4001`
- `user-service`: `127.0.0.1:4002`
- `quiz-service`: `127.0.0.1:4003`
- `academic-service`: `127.0.0.1:4004`
- `public-gateway`: `http://localhost:3000`
- `admin-gateway`: `http://localhost:3100`

### Triage & Resolution
1. Verify whether the process is listening on the port:
   ```bash
   lsof -i :4004
   ```
2. If the process is absent or crashed, check the terminal output where `npm run dev` is running, or inspect service logs for TypeScript/NestJS compile errors:
   ```bash
   npx tsc --noEmit -p apps/academic-service
   ```
3. Look for common type mismatches:
   - Accessing `input.actor.roles` instead of `input.actor.role` (NestJS `ActorContext` defines `role: Role`).
   - Circular module imports (must use dynamic provider resolution via `ModuleRef`).
4. Restart the service:
   ```bash
   npm run dev -w @xconnect/academic-service
   ```

---

## 9. Incident: Emergency Attendance Unlocking & Admin Overrides

### Background
Teachers can edit marked attendance sessions until 23:59:59 IST of the date first marked. After this cutoff, the session status transitions to `LOCKED`.

### Procedure for Super Admin Override
If a college principal or dean orders an emergency attendance correction for an expired or locked session:
1. Super admins use the Admin Gateway endpoint with a mandatory justification:
   ```bash
   curl -X POST "http://localhost:3100/admin/attendance/override" \
     -H "Authorization: Bearer <ADMIN_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{
       "sessionId": "<SESSION_UUID>",
       "studentId": "<STUDENT_UUID>",
       "newStatus": "PRESENT",
       "reason": "Medical certificate verified by Dean of Academics (Ref #MED-2026-89)"
     }'
   ```
2. The change is atomically appended to `academic.attendance_edits` via database trigger.
3. If a linked quiz exists, the background reconciliation job automatically re-evaluates the student's quiz attempt and restores their counted score.

