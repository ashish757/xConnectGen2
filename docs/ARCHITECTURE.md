# xConnectGen2 — Architecture, Internal Mechanics & Domain Guide

> **Audience:** AI Coding Agents, Backend/Frontend Engineers, and Technical Leads.  
> **Purpose:** Single authoritative reference explaining *how* xConnectGen2 works internally—covering business domain terminology, technical architecture, database schemas, cross-service workflows, invariants, concurrency controls, and security boundaries as actually implemented in the codebase.

---

## 1. System Overview & Topology

**xConnectGen2** is a single-college academic operations and assessment platform. In business terms, it unifies **Institutional Structure & User Directories**, **Weekly Timetables & Daily Lecture Calendars**, **Lecture-Level Attendance & Shortage Analytics**, and **Timed Online Quizzes linked to Lecture Attendance** with a **Centralized Question Bank**.

Technically, the repository is an **npm workspaces + Turborepo** monorepo (`@xconnect/*`) composed of:
- **2 React + Vite SPAs**: Student/Teacher portal ([`apps/web`](file:///Users/ashish/Developer/xConnectGen2/apps/web)) and Super Admin portal ([`apps/admin-web`](file:///Users/ashish/Developer/xConnectGen2/apps/admin-web)).
- **2 NestJS HTTP Gateways**: Public Gateway ([`apps/gateway`](file:///Users/ashish/Developer/xConnectGen2/apps/gateway), port `3000`) and Admin Gateway ([`apps/admin-gateway`](file:///Users/ashish/Developer/xConnectGen2/apps/admin-gateway), port `3100`).
- **4 NestJS TCP Microservices** (no public HTTP ports):
  - `auth-service` (`4001`, Postgres schema `auth`)
  - `user-service` (`4002`, Postgres schema `users`)
  - `quiz-service` (`4003`, Postgres schema `quiz`)
  - `academic-service` (`4004`, Postgres schema `academic`)
- **5 Shared Workspace Packages**:
  - [`@xconnect/contracts`](file:///Users/ashish/Developer/xConnectGen2/packages/contracts) — Service names, TCP message patterns, TypeScript payload/response interfaces, enums, `ErrorCode`, and pure period-time calculation (`timing.ts`).
  - [`@xconnect/common`](file:///Users/ashish/Developer/xConnectGen2/packages/common) — `AuthGuard` (Ed25519 JWT), `RolesGuard`, `ScopeGuard`, `CsrfGuard`, `GlobalHttpExceptionFilter`, cookie utilities, and parameter decorators (`@CurrentUser`, `@Roles`, `@Public`, `@Scope`).
  - [`@xconnect/api-client`](file:///Users/ashish/Developer/xConnectGen2/packages/api-client) — Framework-agnostic `createSessionManager` with in-memory access token storage, proactive refresh timer, and single-flight refresh mutex.
  - [`@xconnect/ui`](file:///Users/ashish/Developer/xConnectGen2/packages/ui) — Shared shadcn/Tailwind UI primitives plus [`MathText`](file:///Users/ashish/Developer/xConnectGen2/packages/ui/src/components/math-text.tsx) (KaTeX + `mhchem` safe math/Markdown renderer).
  - [`@xconnect/config`](file:///Users/ashish/Developer/xConnectGen2/packages/config) — Shared TypeScript base configuration (`tsconfig.base.json`).

```mermaid
flowchart LR
  subgraph Browsers
    Web["apps/web (:5173)\nStudent & Teacher SPA"]
    AdminWeb["apps/admin-web (:5174)\nSuper Admin SPA"]
  end

  subgraph Edge ["Reverse Proxy (Prod Docker)"]
    Nginx["Nginx (:80)\n/ -> web, /admin -> admin-web\n/api -> gateway, /admin-api -> admin-gateway"]
  end

  subgraph Gateways ["HTTP Gateways (Stateless, Ed25519 JWT Verify)"]
    PublicGW["apps/gateway (:3000)\naud: xconnect | cookie: xc_refresh"]
    AdminGW["apps/admin-gateway (:3100)\naud: xconnect-admin | cookie: xc_admin_refresh\nIpAllowlist + NoCache"]
  end

  subgraph Services ["Private TCP Microservices"]
    AuthSvc["auth-service (:4001)\nschema: auth"]
    UserSvc["user-service (:4002)\nschema: users"]
    QuizSvc["quiz-service (:4003)\nschema: quiz"]
    AcadSvc["academic-service (:4004)\nschema: academic"]
  end

  PG[("PostgreSQL 16\nDatabase: xconnect\n(4 isolated schemas)")]

  Web --> PublicGW
  AdminWeb --> AdminGW
  Nginx -.-> PublicGW
  Nginx -.-> AdminGW

  PublicGW -->|TCP| AuthSvc
  PublicGW -->|TCP| UserSvc
  PublicGW -->|TCP| QuizSvc
  PublicGW -->|TCP| AcadSvc

  AdminGW -->|TCP| AuthSvc
  AdminGW -->|TCP| UserSvc
  AdminGW -->|TCP| QuizSvc
  AdminGW -->|TCP| AcadSvc

  UserSvc -->|TCP: create/update cred| AuthSvc
  QuizSvc -->|TCP: roster/student| UserSvc
  QuizSvc -->|TCP: validate lecture & gate| AcadSvc
  AcadSvc -->|TCP: roster/lookups| UserSvc
  AcadSvc -->|TCP fire-and-forget: attendance changed| QuizSvc

  AuthSvc --> PG
  UserSvc --> PG
  QuizSvc --> PG
  AcadSvc --> PG
```

---

## 2. Business & Technical Domain Glossary

Every concept in xConnectGen2 has both an institutional (business) meaning and a concrete technical representation.

| Business Term | Institutional Meaning | Technical Representation |
| :--- | :--- | :--- |
| **Department** | Academic faculty unit employing teachers and owning subjects (e.g., CSE, ECE, ME). | `users."Department"` (`code`, `name`, `status`); `academic.subjects` stores `departmentId` plain UUID + `departmentCode`/`departmentName` snapshots. |
| **Branch** | Degree programme students enroll into (e.g., B.Tech CSE, ECE). Not scoped to a single year. | `users."Branch"` (`code`, `name`, optional `homeDepartmentId`). |
| **Cluster** | Year-scoped grouping of batches within a college year (e.g., `Cluster 1 (Year 2)`). | `users."Cluster"` (`year`, `name`, `@@unique([year, name])`). |
| **Batch** | A class section of ~70 students (e.g., `CSE14`, `ME202`). Its academic year is strictly derived from its `Cluster.year`. | `users."Batch"` (`code`, `year`, `clusterId`, `branchId`, `departmentId`, `batchGroupId`). |
| **Batch Group (Branch Subgroup)** | Optional subject-rotation cohort within a large branch (e.g., Group 1 vs Group 2 in CSE) so batches rotate theory/lab curricula across semesters. Small branches omit this (`batchGroupId = null`, "Unsegregated"). | `users."BatchGroup"` (`branchId`, `name`); `academic.group_subjects` maps `batchGroupId` ↔ `subjectId`. Legacy enum `BatchGroup` (`GROUP_1`/`GROUP_2`) retained for backwards compatibility in snapshots. |
| **Sub-Group / Section Partition** | Splits *within* a single batch for labs or parallel electives. Classic labs split into `G1` and `G2`; generalized partitions support arbitrary splits (e.g. `LAB:G1`, `ELECTIVE:DV1`). | `Student.subGroup` (`G1`/`G2`) + `users.student_sections` (`partition`, `code`). Slots/Lectures encode this in `subGroupKey` (`"ALL"`, `"LAB:G1"`, `"<PARTITION>:<CODE>"`). |
| **Institutional Day Timings** | Global bell structure for the entire college: first lecture start (`08:50` IST), period duration (`50m`), lunch duration (`50m`), periods per day (`8`), and short break(s) (e.g., `10m` after period `2`). | Single row `academic.day_settings` (`id = "default"`), storing `shortBreaks` JSON array (`ShortBreakConfig[]`) and legacy `breakAfterPeriod`/`breakMinutes`. Period clock times are computed dynamically via `calculateAllPeriodTimes()`. |
| **Per-Timetable Lunch Break** | Each batch's weekly timetable independently declares which period lunch follows (e.g., after Period 4 or Period 5). | `Timetable.lunchAfterPeriod` (integer `1..lecturesPerDay - 1`). |
| **Weekly Timetable & Slot** | The repeating Mon–Fri template for a batch over an effective date range (`effectiveFrom`..`effectiveTo`). | `academic.timetables` (`DRAFT`, `ACTIVE`, `ARCHIVED`) and `academic.timetable_slots` (`dayOfWeek` 1–5, `periodNumber`, `durationPeriods` 1–4, `kind` `LECTURE`/`LAB`, `room`/`roomLabel`). |
| **Lecture (Concrete Instance)** | A dated, scheduled class on a specific IST calendar date generated from a `TimetableSlot` (or created via `EXTRA`/`OVERRIDE`). Attendance and quizzes bind to *Lectures*, never weekly slots. | `academic.lectures` (`lectureDate`, `startsAt`/`endsAt` UTC, `status` `SCHEDULED`/`CANCELLED`, `source` `TEMPLATE`/`OVERRIDE`/`EXTRA`). |
| **Block Lecture** | A multi-period slot (`durationPeriods` 2–4, e.g., a 2-period lab). Generated as linked `Lecture` rows sharing a `blockId` with `blockIndex` (1..N) and `blockSize`. | `Lecture.blockId`, `Lecture.blockIndex`, `Lecture.blockSize`. |
| **Calendar Day** | Institution-wide, group-wide, or batch-specific exception day: `HOLIDAY`, `NO_CLASSES`, or `SHORTENED` (cancels periods after `shortenedAfterPeriod`). | `academic.calendar_days` (`scopeKind`: `ALL`, `BATCH_GROUP`, `BATCHES`). |
| **One-Day Override** | Date-specific adjustment to a batch's schedule (change teacher/subject/room, swap, move, cancel, add extra, or revert day to template) without altering the weekly pattern. | Handled by `OverrideService`; marks lecture `source = OVERRIDE` or `EXTRA` and records an `AuditEntry`. |
| **Attendance Session & Edit Window** | Roll call for a single lecture (`PRESENT`, `ABSENT`, `EXEMPT`, `LEAVE`). Teachers can mark anytime on the lecture's IST date (or backdate up to 30 days) and edit until `23:59:59.999` IST of the marking day. | `academic.attendance_sessions` (optimistic lock `version`), `academic.attendance_records`, `academic.attendance_edits` (append-only via DB trigger). |
| **Attendance Policy** | Configurable rules governing attendance percentage calculations and backdating limits. | Single row `academic.attendance_policies` (`exemptExcludedFromTotal: true`, `leaveCountsAsPresent: false`, `minimumPercentage: 75.0`, `maxBackdateDays: 30`). |
| **Bunk Calculator** | Student dashboard tool computing how many upcoming lectures a student can skip or must attend to stay above a target percentage. | [`BunkCalculator.tsx`](file:///Users/ashish/Developer/xConnectGen2/apps/web/src/components/attendance/BunkCalculator.tsx) in `apps/web`. |
| **Question Bank** | Institutional repository of MCQ questions organized by subject and syllabus unit (`1..5`), `PRIVATE` or `SHARED`, with LaTeX math and optional images. | `quiz.bank_questions` and `quiz.bank_options`. |
| **Quiz & Attendance Gate** | Timed assessment for a batch (and optional sub-group). When linked to a lecture (`attendanceRule = ENFORCED`), students marked `ABSENT` or `LEAVE` are blocked at start (`ATTENDANCE_BLOCKED`) and have their `countedScore` zeroed during reconciliation. | `quiz."Quiz"`, `quiz."Question"`, `quiz."Option"`, `quiz."Attempt"`, `quiz."Response"`, `quiz."KeyChangeLog"`. |
| **Provisional vs Final Results** | A linked quiz's scores are *provisional* (`UNMARKED` or `MARKED`) until the lecture's attendance session is marked and its same-day edit window closes (`FINAL`). | `Quiz.attendanceState` (`NOT_APPLICABLE`, `UNMARKED`, `MARKED`, `FINAL`). |

---

## 3. Core Architectural Rules & Invariants

These invariants are enforced across services and must never be broken by future changes:

1. **Strict Schema & Data Ownership:** One PostgreSQL database (`xconnect`) with 4 isolated schemas (`auth`, `users`, `quiz`, `academic`). No database foreign keys exist across schemas—cross-service references store plain UUIDs plus display snapshots (e.g., `batchCode`, `subjectCode`, `teacherName`). *(Note: `LectureGenerationService` contains one read-only raw query check against `users.batches` to detect `batchGroupId` drift and flag `needsReview = true`; all writes stay strictly within the owning service.)*
2. **Gateway vs Service Trust Boundary:**
   - Only `gateway` (`3000`) and `admin-gateway` (`3100`) expose HTTP endpoints.
   - Gateways verify Ed25519 JWTs (`AuthGuard`), token scope (`ScopeGuard`), route roles (`RolesGuard`), and CSRF (`CsrfGuard` on cookie routes), then forward an `ActorContext` (`{ userId, role }`) inside every TCP payload.
   - Microservices enforce their own `@AllowedRoles(...)` / `@AdminOnly()` guards on every `@MessagePattern`, validate `actor.userId` is a UUID and `actor.role` matches, strip `actor` before DTO `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, and re-verify resource ownership (e.g., `quiz.ownerTeacherId === actor.userId`, `lecture.teacherId === actor.userId`).
3. **IST Calendar Authority, UTC Storage:**
   - All calendar-day decisions (lecture dates, attendance intraday/backdate/lock windows, quiz-lecture date matching, 01:00 IST lecture generation) use `Asia/Kolkata` (`ClockService` via Luxon).
   - All timestamps (`startsAt`, `endsAt`, `firstMarkedAt`, `submittedAt`) are persisted as `TIMESTAMPTZ` in UTC.
4. **No Hard Deletes & Append-Only Ledgers:**
   - Entities are soft-deactivated (`ACTIVE` / `INACTIVE`) or archived (`ARCHIVED`). Deactivation checks within-service active dependents (`DEPENDENTS_EXIST`).
   - `users."AuditEntry"`, `academic.audit_entries`, `academic.attendance_edits`, and `auth."SecurityEvent"` are protected by PostgreSQL triggers rejecting `UPDATE`, `DELETE`, and `TRUNCATE`.
5. **Privacy & Security Hygiene:**
   - Sensitive data (passwords, OTPs, JWTs, cookies, phones, emails, CSV contents) is never logged. Audit masking (`audit-masking.util.ts`) redacts sensitive fields before persisting diffs.
   - Student rosters and reports exposed to teachers exclude student phone numbers and emails; CSV exports neutralize CWE-1236 formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## 4. Internal Mechanics & Cross-Service Workflows

### 4.1 Authentication, Sessions & CSRF Isolation

1. **Asymmetric Ed25519 Tokens:** `auth-service` (`TokenService`) signs JWTs with an Ed25519 private key (`JWT_PRIVATE_KEY`) using `jose`. Gateways verify signatures statelessly using `JWT_PUBLIC_KEY`.
   - Public gateway enforces `aud: "xconnect"` (`TOKEN_AUDIENCE.DEFAULT`), `10m` default access TTL (`JWT_ACCESS_LIFETIME`).
   - Admin gateway enforces `aud: "xconnect-admin"` (`TOKEN_AUDIENCE.ADMIN`), `5m` default access TTL (`ADMIN_ACCESS_TTL`).
   - `SessionService.login()` enforces strict profile separation: `SUPER_ADMIN` cannot log into `default` session profile, and `STUDENT`/`TEACHER` cannot log into `admin` profile.
2. **Forced Password Reset Scope:** If `Credential.mustResetPassword === true`, `TokenService` issues a JWT with `scope: "password-change"` (`TokenScope.PASSWORD_CHANGE`). `ScopeGuard` blocks all routes except `@Scope(TokenScope.PASSWORD_CHANGE)` (`POST /auth/change-password`, `POST /auth/logout`, `GET /auth/me`).
3. **Refresh Token Rotation & Reuse Detection:**
   - Refresh tokens are opaque random secrets stored in `httpOnly` cookies (`xc_refresh` on public, `xc_admin_refresh` on admin with `SameSite=Strict`). Only a SHA-256 hash (`tokenHash`) is stored in `auth."RefreshSession"`.
   - Every refresh rotates the token (`replacedById`, `rotatedAt`) within a `familyId`. If an already-rotated token is presented again, `SessionService` detects token theft (`REFRESH_REUSE_DETECTED`), revokes the entire `familyId`, and records a `SecurityEvent`.
4. **Lockout & Timing-Safe Verification:** `CredentialService` hashes passwords with Argon2id, performs a dummy hash comparison (`performDummyHashComparison`) when an identifier is unknown to prevent user enumeration, and applies progressive account lockout after failed attempts.
5. **Frontend Single-Flight Session Manager:** [`createSessionManager`](file:///Users/ashish/Developer/xConnectGen2/packages/api-client/src/sessionManager.ts) keeps the access token strictly in JS memory (never `localStorage`/`sessionStorage`), schedules proactive refresh 30 seconds before expiry, deduplicates concurrent `401` refreshes via a single shared `refreshPromise`, and sends `X-Requested-With: xconnect-web` (or `xconnect-admin`) to satisfy `CsrfGuard`.
6. **Admin Edge Controls:** `admin-gateway` attaches `IpAllowlistMiddleware` (optional `ADMIN_IP_ALLOWLIST` CIDR/IP filter) and `NoCacheMiddleware` (`Cache-Control: no-store`) to every route.

### 4.2 User Provisioning Saga & Bulk Roster Imports

1. **Account Creation Saga (`user-service` -> `auth-service`):**
   - Creating a Student or Teacher first persists their profile in `users` with `provisioningStatus = PENDING`.
   - Next, `user-service` sends `auth.credential.create` over TCP (idempotent by `userId`). Students receive their 10-digit phone number as initial password (`mustResetPassword: true`); teachers receive a random temporary password (`mustResetPassword: true`).
   - On success, `user-service` updates `provisioningStatus = PROVISIONED` and records an `AuditEntry`. If step 2/3 fails, an admin can re-trigger `user.admin.student.provision` or `user.admin.teacher.provision` (`PROVISIONING_FAILED` recovery).
2. **Staged Bulk Imports (Students, Teachers, Timetables):**
   - Both `user-service` (`STUDENTS`, `TEACHERS`) and `academic-service` (`TIMETABLES`) implement a 4-stage pipeline:
     1. **Stage (`UPLOADED` -> `STAGED`):** Parses CSV/XLSX (`xlsx` library with formula evaluation disabled, 5 MB / 5,000 rows max), normalizes headers & values, runs intra-file and cross-service validation, and persists `ImportJob` + `ImportRow` (`VALID` / `ERROR`).
     2. **Review & Fix:** Admins filter error rows, edit fields inline (`updateRow` / `removeRow`), or run `revalidate` (academic imports).
     3. **Commit (`COMMITTING` -> `COMPLETED`):** Processes rows idempotently, creating profiles/credentials or batch timetables. In `user-service`, newly generated teacher temporary passwords are encrypted with AES-256-GCM (`IMPORT_SECRET_KEY`) in `ImportRow.secret`, retrieved **once** via `retrieve-credentials`, and immediately wiped (`null`).
     4. **Retention Cleanup:** Daily midnight `@Cron` jobs nullify `raw`/`normalized` payloads after 7 days (`IMPORT_CLEANUP_RETENTION_DAYS`) and purge old completed/cancelled jobs after 90 days (`IMPORT_PURGE_RETENTION_DAYS`).

### 4.3 Dynamic Day Timings, Timetable Rules & Automated Lecture Sync

1. **Pure Period Clock Calculation:**
   - [`calculatePeriodTimes` and `calculateAllPeriodTimes`](file:///Users/ashish/Developer/xConnectGen2/packages/contracts/src/timing.ts) compute each period's `[startMinutes, endMinutes)` purely from `DaySettings` (`firstLectureStart`, `lectureMinutes`, `lunchMinutes`, `lecturesPerDay`, `shortBreaks[]`) and the timetable's `lunchAfterPeriod`.
   - Updating `DaySettings` (`academic.admin.day-settings.update`) validates that no short break overlaps a timetable's `lunchAfterPeriod` and checks all scheduled lectures from `applyFrom` for teacher clock-time overlaps before committing.
2. **Slot Validation & Break-Spanning Rules ([`TimetableConflictService`](file:///Users/ashish/Developer/xConnectGen2/apps/academic-service/src/timetable/timetable-conflict.service.ts)):**
   - **Duration:** `1 <= durationPeriods <= 4`, and `periodNumber + durationPeriods - 1 <= lecturesPerDay`.
   - **Break-Spanning:**
     - Regular `LECTURE` slots (`durationPeriods >= 2`) **may** span across short breaks (e.g., Periods 2–3 across the 10:30–10:40 break).
     - `LAB` slots (`durationPeriods >= 2`) **cannot** span across any short break.
     - **Neither** `LECTURE` nor `LAB` may span across the timetable's `lunchAfterPeriod`.
   - **Partitions / Sub-Groups (`subGroupKey`):**
     - Whole-batch slots use `subGroupKey = "ALL"`.
     - Sub-group/section splits specify either legacy `subGroup` (`G1`/`G2` -> `LAB:G1`/`LAB:G2`) or generalized `sectionPartition` + `sectionCode` (supports comma-separated multi-codes sorted deterministically, e.g., `ELECTIVE:B1,B2`).
     - A whole-batch slot collides with any partitioned slot in overlapping periods; distinct non-overlapping partitions (e.g., `LAB:G1` and `LAB:G2`, or `ELECTIVE:DV1`, `ELECTIVE:DV2`, `ELECTIVE:FCC`) are allowed in the same period.
   - **Curriculum Rule (`SUBJECT_NOT_IN_GROUP`):** If the batch belongs to a `BatchGroup` (`batchGroupId != null`), every slot's `subjectId` must exist in `academic.group_subjects` for that `batchGroupId`. Unsegregated batches (`batchGroupId = null`) may use any active subject.
   - **Teacher Clock-Time Overlap:** Compared across all `DRAFT` and `ACTIVE` timetables whose `[effectiveFrom, effectiveTo]` date ranges overlap—using actual computed clock intervals `[startMinutes, endMinutes)` rather than period numbers (essential because different batches have different `lunchAfterPeriod` positions).
3. **Zero-Manual-Action Lecture Synchronization & PostgreSQL Exclusion Constraint:**
   - PostgreSQL enforces:
     ```sql
     EXCLUDE USING gist ("teacherId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
     WHERE ("status" = 'SCHEDULED')
     ```
   - Whenever an `ACTIVE` timetable is activated or its slots are modified (`addSlot`, `updateSlot`, `removeSlot`, `replaceAllSlots`), `TimetableService` dynamically resolves `LectureGenerationService` via Nest `ModuleRef` and calls `applyTimetableFrom(timetableId, syncFromDate)`.
   - **Exclusion-Safe Ordering:** `applyTimetableFrom` **cancels** (`status = CANCELLED`, `cancelReason = PATTERN_CHANGE`) outdated `TEMPLATE` lectures first to free the teacher's `tstzrange` slots, and only then creates/updates desired lectures.
   - Lectures with `source = OVERRIDE` or `EXTRA`, or lectures that already have an `AttendanceSession`, are strictly preserved and skipped.
   - A nightly `@Cron('0 1 * * *', { timeZone: 'Asia/Kolkata' })` job rolls lecture generation forward across the 21-day horizon (`GENERATION_HORIZON_DAYS`), skipping Saturdays/Sundays and respecting `CalendarDay` holidays/shortened days.

### 4.4 Attendance Lifecycle, Locks, Policy & Reporting

1. **Teacher Marking & Same-Day Edit Window ([`AttendanceMarkingService`](file:///Users/ashish/Developer/xConnectGen2/apps/academic-service/src/attendance/attendance-marking.service.ts)):**
   - Teachers can mark attendance anytime on the lecture's IST calendar date (`lectureDate <= todayIst`), up to `AttendancePolicy.maxBackdateDays` (default `30`) in the past, provided the lecture is `SCHEDULED` and unmarked.
   - Roster is fetched live from `user-service` (`user.catalog.roster.get`) and filtered by `subGroupKey` / `sectionPartition` / `sectionCode` / `subGroup`. Every student on the filtered roster must receive one status (`PRESENT`, `ABSENT`, `EXEMPT`, `LEAVE`), otherwise `ROSTER_MISMATCH`.
   - Once marked, the session is `MARKED_EDITABLE` until `23:59:59.999` IST on the calendar date of `firstMarkedAt`. After midnight IST, it transitions to `LOCKED` (`ATTENDANCE_LOCKED`).
   - Edits require matching `expectedVersion` (`VERSION_MISMATCH` on stale concurrent saves) and insert append-only rows into `academic.attendance_edits` in the same transaction.
   - Super Admins can mark or edit any non-future, non-cancelled lecture regardless of lock or backdating limit, with a mandatory `reason`.
2. **Percentage Formula ([`calculateAttendancePercentage`](file:///Users/ashish/Developer/xConnectGen2/apps/academic-service/src/attendance/attendance-calculation.ts)):**
   $$\text{effectivePresent} = \text{present} + (\text{leaveCountsAsPresent} \; ? \; \text{leave} : 0)$$
   $$\text{totalCounted} = \text{present} + \text{absent} + \text{leave} + (\text{exemptExcludedFromTotal} \; ? \; 0 : \text{exempt})$$
   - Unmarked and cancelled lectures are excluded. If `totalCounted === 0`, percentage defaults to `100.0` (`belowMinimum = false`). Rounded to 2 decimal places; `belowMinimum = percentage < policy.minimumPercentage`.
3. **Reporting & CWE-1236 CSV Sanitization:**
   - `AttendanceReportService` runs SQL aggregate queries over `academic.lectures`, `attendance_sessions`, and `attendance_records` (max 366-day window), scoped to `actor.userId` for teachers and institution-wide for admins.
   - [`csv-sanitizer.ts`](file:///Users/ashish/Developer/xConnectGen2/apps/academic-service/src/attendance/csv-sanitizer.ts) prefixes any cell matching `/^[=+\-@\t\r]/` with a leading apostrophe `'`.

### 4.5 Question Bank, Quiz Lifecycle, Shuffling & Attendance Reconciliation

1. **Question Bank & Quiz Authoring Modes:**
   - `quiz-service` manages `BankQuestion` / `BankOption` (subject code/name snapshots, unit `1..5` enforced by DB `CHECK`, `isPrivate` visibility, `imageUrl`, LaTeX text). `academic.catalog.subjects.list` tags `taughtByMe: true` for subjects the teacher has in active timetable slots and sorts them first.
   - **Quiz Copy Integrity:** Adding questions via `POST /quizzes/:id/questions/from-bank` copies question & option text/images/correctness into `Question` & `Option` with `bankQuestionId` (`ON DELETE SET NULL`), isolating live/historical quizzes from later bank edits.
   - **Direct Question Authoring Compatibility:** While the Question Bank is the primary workflow, `quiz-service`, `gateway`, and [`QuizModal.tsx`](file:///Users/ashish/Developer/xConnectGen2/apps/web/src/components/quiz/QuizModal.tsx) also retain direct quiz question endpoints (`POST /quizzes/:id/questions`, `PATCH /quizzes/:id/questions/:questionId`, `PUT /quizzes/:id/questions`) with `UnifiedQuestionEditor` (symbol palette, KaTeX live preview, image upload).
   - **Image Storage:** [`UploadController`](file:///Users/ashish/Developer/xConnectGen2/apps/gateway/src/upload/upload.controller.ts) (`POST /upload/image`, 10 MB limit, TEACHER/SUPER_ADMIN) uploads to Cloudinary when `CLOUDINARY_*` env vars are set, falling back to local disk under `apps/gateway/uploads/quiz-images` served at `GET /uploads/quiz-images/:filename`.
2. **Draft vs Schedule State Machine:**
   - `Quiz` has stored `status` (`DRAFT`, `PUBLISHED`, `CANCELLED`) and DB constraint `CHECK ("status" = 'DRAFT' OR ("startsAt" IS NOT NULL AND "durationMinutes" IS NOT NULL AND "endsAt" IS NOT NULL))`.
   - Drafts require only title & batch (plus optional `subGroup`, `lectureId`, `shuffleQuestions`, `shuffleOptions`, `showImmediateResult`).
   - Scheduling (`POST /quizzes/:id/schedule`) requires >= 1 question, `durationMinutes` in `1..300`, `startsAt` >= 2 minutes in the future (`START_TOO_SOON`), and if linked to a lecture, matching IST calendar date (`QUIZ_LECTURE_MISMATCH`).
   - Published quizzes derive runtime state (`SCHEDULED` -> `LIVE` -> `CLOSED`) purely from server UTC time vs `[startsAt, endsAt]`.
3. **Stored Per-Attempt Shuffling ([`shuffle.util.ts`](file:///Users/ashish/Developer/xConnectGen2/apps/quiz-service/src/quiz/shuffle.util.ts)):**
   - On `student.start`, `generateAttemptOrders` uses Node's `crypto.randomInt` (unbiased Fisher-Yates) respecting `quiz.shuffleQuestions` and `quiz.shuffleOptions`, persisting `questionOrder` (JSON array of question UUIDs) and `optionOrder` (JSON map `questionId -> optionId[]`) atomically on `Attempt`.
   - Concurrent double-starts hit `Attempt`'s `@@unique([quizId, studentId])` (`P2002`) and return the existing attempt & stored order.
   - Student payloads strip `isCorrect` and original positions, renumbering `1..N` / `1..M`. Answers save by `(questionId, selectedOptionId)`, so grading & key correction are order-independent. Teachers retain original authoring order in aggregate analytics and can inspect any student's exact presented order via `GET /quizzes/:id/students/:studentId/attempt-view`.
4. **Attempt Attendance Gate, Sweeper, Key Correction & Reconciliation:**
   - **Gate (Attempt Start):** If `attendanceRule === ENFORCED`, `quiz-service` calls `academic.attendance.status-for-student` with a `1500ms` timeout (`ACADEMIC_ATTENDANCE_TIMEOUT_MS`). `ABSENT` or `LEAVE` throws `ATTENDANCE_BLOCKED` (`403`). `PRESENT`, `EXEMPT`, or `UNMARKED` is allowed (`CHECKED`). Any timeout/error **fails open** (`attendanceCheck = SKIPPED`) so an academic outage never halts an exam.
   - **Answer Save & Sweeper:** `saveStudentAnswer` upserts `Response` within `endsAt + 2 min` grace period (no Academic Service dependency on the save path). [`SweeperService`](file:///Users/ashish/Developer/xConnectGen2/apps/quiz-service/src/quiz/sweeper.service.ts) polls every `5s` to finalize `IN_PROGRESS` attempts past `endsAt + 2 min` as `TIMED_OUT`.
   - **Key Correction:** Allowed only after quiz closes (`correctKey`). Atomically updates `Option.isCorrect`, inserts `KeyChangeLog`, recomputes `Response.isCorrect`, `Attempt.score`, and `Attempt.countedScore`, then triggers reconciliation if lecture-linked.
   - **Idempotent Pull-Based Reconciliation ([`ReconciliationService`](file:///Users/ashish/Developer/xConnectGen2/apps/quiz-service/src/quiz/reconciliation.service.ts)):** Triggered by (a) `academic-service` fire-and-forget TCP event `quiz.attendance.changed`, (b) a 5-minute `setInterval` sweep of non-`FINAL` closed linked quizzes, and (c) teacher opening `getTeacherQuizResults`. It fetches `academic.attendance.statuses-for-lecture`, sets `countedScore = 0` & `voidReason = ATTENDANCE` for `ABSENT`/`LEAVE` students (preserving raw `score`), restores `countedScore = score` if corrected to `PRESENT`/`EXEMPT`, and updates `Quiz.attendanceState` (`UNMARKED`, `MARKED`, `FINAL`).

---

## 5. Background Jobs, Database Triggers & Constraints

### 5.1 Scheduled Jobs & Timers

| Service | Mechanism | Schedule | Responsibility |
| :--- | :--- | :--- | :--- |
| `auth-service` | `@Cron(EVERY_HOUR)` (`ForgotPasswordService`) | Hourly | Purges expired/used `PasswordResetOtp` rows. |
| `auth-service` | `@Cron(EVERY_DAY_AT_MIDNIGHT)` (`SessionCleanupService`) | Daily 00:00 | Removes expired/revoked `RefreshSession` rows past retention. |
| `user-service` | `@Cron(EVERY_DAY_AT_MIDNIGHT)` (`ImportCleanupService`) | Daily 00:00 | Nullifies staged row payloads (`raw`/`normalized`/`secret`) after 7d; purges old jobs after 90d. |
| `academic-service` | `@Cron('0 1 * * *', { timeZone: 'Asia/Kolkata' })` (`LectureGenerationService`) | Daily 01:00 IST | Generates missing `TEMPLATE` lectures across active timetables up to 21 days ahead. |
| `academic-service` | `@Cron(EVERY_DAY_AT_MIDNIGHT)` (`ImportCleanupService`) | Daily 00:00 | Nullifies staged timetable import row payloads after 7d; purges jobs after 90d. |
| `quiz-service` | `setInterval(..., 5000)` (`SweeperService`) | Every 5s | Auto-finalizes and scores `IN_PROGRESS` attempts past `endsAt + 2 min` grace period. |
| `quiz-service` | `setInterval(..., 300_000)` (`ReconciliationService`) | Every 5m | Reconciles closed `ENFORCED` quizzes whose `attendanceState !== FINAL`. |

### 5.2 Database-Level Triggers & Constraints

| Schema & Table | Constraint / Trigger | Purpose |
| :--- | :--- | :--- |
| `auth."SecurityEvent"` | `security_event_no_update_delete`, `security_event_no_truncate` | Append-only security ledger (blocks `UPDATE`, `DELETE`, `TRUNCATE`). |
| `users."AuditEntry"` | `audit_entry_no_update_delete`, `audit_entry_no_truncate` | Append-only admin audit log. |
| `academic.audit_entries` | `audit_entries_no_update_delete`, `audit_entries_no_truncate` | Append-only academic operations audit log. |
| `academic.attendance_edits` | `attendance_edits_no_update_delete`, `attendance_edits_no_truncate` | Append-only attendance edit history. |
| `academic.lectures` | `no_overlapping_teacher_scheduled_lectures` (`EXCLUDE USING gist`) | Prevents overlapping `SCHEDULED` `[startsAt, endsAt)` intervals per `teacherId` (requires `btree_gist`). |
| `quiz."Quiz"` | `quiz_timing_required_unless_draft`, `quiz_duration_minutes_check` | Enforces `startsAt`/`durationMinutes`/`endsAt` on non-`DRAFT` quizzes and `durationMinutes` in `1..300`. |
| `quiz.bank_questions` | `bank_questions_unit_check` | Enforces `unit` between `1` and `5`. |
| `quiz."Question"` / `"Option"` | `question_position_check`, `option_position_check` | Enforces 1-based positions (`position >= 1`, options `1..4`). |
