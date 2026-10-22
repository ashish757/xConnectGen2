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
