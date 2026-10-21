# @xconnect/admin-gateway

HTTP Gateway for Super Admins on port `3100`.

## Architecture & Responsibilities

- **Authentication & Guards**:
  - Requires Bearer token with audience `xconnect-admin` (`TOKEN_AUDIENCE.ADMIN`) and role `SUPER_ADMIN`.
  - Actor context (`userId`, `role`) is extracted solely from verified JWT claims.
  - Cookies configured with strict security defaults (`xc_admin_refresh`).
  - Responses include `Cache-Control: no-store` and `Pragma: no-cache`.
  - Body limits: Standard JSON requests enforce 100 KB limit; `/admin/timetables/:id/slots/replace-all` allows up to 1 MB.
  - Multipart file uploads: up to 5 MB for spreadsheet imports.

## Academic Routes

| Route | Method | Description |
|---|---|---|
| `/admin/subjects` | POST, GET | Create and list subjects with pagination and search |
| `/admin/subjects/:id` | GET, PATCH | Get subject by ID and update details |
| `/admin/subjects/:id/active` | PATCH | Activate or deactivate subject |
| `/admin/bell-schedules/:batchGroup` | GET, PUT | Get or replace bell schedule periods for batch group |
| `/admin/timetables` | POST, GET | Create and list weekly timetables |
| `/admin/timetables/:id` | GET, PATCH | Get timetable and update details |
| `/admin/timetables/:id/status` | PATCH | Transition timetable status (DRAFT, ACTIVE, ARCHIVED) |
| `/admin/timetables/:id/apply-from` | POST | Apply timetable pattern effective from a date |
| `/admin/timetables/:id/slots` | POST | Add individual slot to timetable |
| `/admin/timetables/:id/slots/:slotId` | PATCH, DELETE | Update or remove slot |
| `/admin/timetables/:id/slots/replace-all` | PUT | Replace all slots (1 MB body limit) |
| `/admin/lectures` | GET | List lectures with date, batch, teacher, and status filters |
| `/admin/lectures/:id` | GET | Get single lecture details |
| `/admin/lectures/generate-range` | POST | Generate lectures for a date range |
| `/admin/lectures/:id/override/change-teacher` | POST | Change teacher for a lecture |
| `/admin/lectures/:id/override/change-subject` | POST | Change subject for a lecture |
| `/admin/lectures/:id/override/swap` | POST | Swap two lectures |
| `/admin/lectures/:id/override/move` | POST | Move lecture to another period |
| `/admin/lectures/:id/override/cancel` | POST | Cancel lecture with reason |
| `/admin/lectures/override/extra` | POST | Add extra lecture |
| `/admin/overrides/revert` | POST | Revert date overrides to active timetable template |
| `/admin/calendar` | POST, GET | Declare holiday/shortened day and list calendar days |
| `/admin/calendar/:id` | GET, DELETE | Get calendar day and remove (restoring cancelled lectures) |
| `/admin/academic-imports` | POST, GET | Stage timetable spreadsheet upload (up to 5 MB) and list jobs |
| `/admin/academic-imports/:id` | GET | Get import job details |
| `/admin/academic-imports/:id/rows` | GET | List staged rows |
| `/admin/academic-imports/:id/rows/:rowId` | PATCH, DELETE | Edit or remove staged row |
| `/admin/academic-imports/:id/commit` | POST | Commit valid rows to active timetable |
| `/admin/academic-imports/:id/cancel` | POST | Cancel staged import job |
| `/admin/academic-audit` | GET | List append-only academic audit logs (max 90 days range) |
| `/admin/academic-audit/:id` | GET | Get single audit log entry |

## End-to-End Walkthrough Script

An automated bash walkthrough script is available at `scripts/walkthrough-a8.sh`:
```bash
./apps/admin-gateway/scripts/walkthrough-a8.sh
```

### Manual cURL Walkthrough with Cookie Jar

1. **Authenticate and Save Cookie Jar**:
```bash
COOKIE_JAR=$(mktemp /tmp/admin_cookies.XXXXXX)

LOGIN_RESPONSE=$(curl -s -c "$COOKIE_JAR" \
  -X POST http://localhost:3100/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"superadmin@college.edu","password":"AdminPassword123!"}')

ACCESS_TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r .accessToken)
AUTH_HEADER="Authorization: Bearer $ACCESS_TOKEN"
```

2. **Load / Replace Bell Schedule**:
```bash
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X PUT http://localhost:3100/admin/bell-schedules/GROUP_1 \
  -H "Content-Type: application/json" \
  -d '{
    "periods": [
      {"periodNumber": 1, "startTime": "09:00", "endTime": "09:55"},
      {"periodNumber": 2, "startTime": "09:55", "endTime": "10:50"},
      {"periodNumber": 3, "startTime": "11:05", "endTime": "12:00"},
      {"periodNumber": 4, "startTime": "12:00", "endTime": "12:55", "lunchAfter": true},
      {"periodNumber": 5, "startTime": "13:45", "endTime": "14:40"},
      {"periodNumber": 6, "startTime": "14:40", "endTime": "15:35"}
    ]
  }' | jq .
```

3. **Create Subjects**:
```bash
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/subjects \
  -H "Content-Type: application/json" \
  -d '{"code":"CS101","name":"Introduction to Computer Science"}' | jq .

curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/subjects \
  -H "Content-Type: application/json" \
  -d '{"code":"CS102","name":"Data Structures Lab"}' | jq .
```

4. **Upload and Commit Sample Timetable**:
```bash
# Upload and stage spreadsheet
STAGE_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/academic-imports \
  -F "file=@docs/samples/timetable-sample.csv;type=text/csv")
JOB_ID=$(echo "$STAGE_RES" | jq -r .id)

# Commit staged timetable
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/academic-imports/$JOB_ID/commit | jq .
```

5. **Declare Holiday & Verify Lectures Cancelled**:
```bash
# Declare college holiday
CAL_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/calendar \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-08-03","type":"HOLIDAY","reason":"Founders Day","scopeKind":"ALL"}')

# Verify scheduled lectures on that day were cancelled with HOLIDAY reason
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  "http://localhost:3100/admin/lectures?fromDate=2026-08-03&toDate=2026-08-03" | jq .
```

6. **Perform Teacher Substitution Override**:
```bash
# Override teacher for a lecture
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST http://localhost:3100/admin/lectures/<LECTURE_ID>/override/change-teacher \
  -H "Content-Type: application/json" \
  -d '{"teacherId":"<TEACHER_UUID>","reason":"Faculty emergency substitute"}' | jq .
```

7. **Inspect Append-Only Academic Audit Log**:
```bash
curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  "http://localhost:3100/admin/academic-audit?pageSize=20" | jq .
```
