# Tasks: Phase 3 to Phase 7

Academic operations (timetable and attendance), the quiz and attendance link, the interfaces, and hardening. Task ids are A1 to A20. Save this file as `docs/TASKS.md` in the repo.

How the user uses it: tell the agent "Do task A3 from docs/TASKS.md", one task at a time, and review and commit after each task.

---

## 0. Read this first (instructions for the agent)

Before starting any task, read in this order: `AGENTS.md`, `docs/DECISIONS.md`, `docs/PRD.md` (Part C especially, sections 13 to 26), then the task you were asked to do, then sections 0 to 2 of this file.

### Ask-first protocol (mandatory)

The user has not yet supplied all the data the system needs. Do not invent data and do not guess.

1. Every task has an "Ask the user first" list. Before writing any code, check whether each item is already answered in `docs/PRD.md`, `docs/DECISIONS.md`, `AGENTS.md`, the existing code or the database (read-only checks only).
2. If anything is still unanswered, or anything in the task is ambiguous or conflicts with the code you find, STOP and ask the user all your questions in one message. Number them. Offer a default for each so the user can answer quickly ("default: X").
3. Also ask about anything else you believe is missing, risky or inconsistent, even if it is not on the list.
4. After the user answers, state in two or three lines what you will do, then proceed. Record any decision the user makes by proposing the exact line to add to `docs/DECISIONS.md` (do not edit that file yourself unless the task says so).
5. Never ask for something already answered in the docs. Never ask about secrets: if a secret is needed, tell the user which variable to set in their own `.env`.

### Report format (end of every task)

- The exact commands you ran and their output (mask personal data).
- A list of every file you created or changed.
- What you could not verify, and why.
- Any assumption you made and anything that should be added to `docs/DECISIONS.md`.

---

## 1. Information still needed from the user

These are the known gaps. Each task lists which ones it needs.

| Id | Information | Needed by |
|---|---|---|
| I1 | Exact start and end time of each of the 8 periods for Group 1 and for Group 2, and where every break (lunch and any short breaks) falls | A3, A5, A17 |
| I2 | Which batches belong to GROUP_1 and which to GROUP_2 (and what the existing batch group values in the database are) | A1, A3 |
| I3 | Whether a lab can span several consecutive periods (for example 3 periods), or is always one period | A4, A5 |
| I4 | Whether a lecture or lab can have two teachers at once | A4 |
| I5 | Timetable file format: day names (Mon / Monday / 1), date format (DD-MM-YYYY or ISO), and one row per slot or per batch | A7 |
| I6 | Confirmation of the assumptions in PRD section 26 (edit lock at end of the marking day, 30 days backdating limit, unmarked default screen, exempt like present and leave like absent for quizzes, optional quiz-lecture link, policy defaults, teachers see only their own lectures) | A11, A12, A15 |
| I7 | How a semester is defined for filtering attendance (admin-entered date ranges, or derived from timetable versions) | A12, A13 |
| I8 | Whether a quiz may start outside its lecture's time slot (but on the lecture's date) | A14 |
| I9 | Whether students are assigned G1 or G2 for all students, and what should happen to students with no sub-group in a lab roster | A1, A11 |
| I10 | Branding and navigation preferences for the admin web app; whether drag and drop and printing of timetables are required | A16, A17 |

---

## 2. Global rules for every task

- Follow the closest existing service as the pattern (user-service is the reference for Prisma, DTO validation with whitelist, the exception filter that maps errors to the contracts error codes, safe logging, the actor guard, tests, and dev-only smoke scripts).
- Message names, payload interfaces and error codes go in `@xconnect/contracts`. Every admin message carries an `actor`. Teacher and student messages carry the actor too, and the service re-checks the role and ownership.
- Time: use an injectable Clock service (never call `new Date()` directly in business code) and a time library that handles the Asia/Kolkata (IST) zone properly. Calendar days are IST dates, instants are stored in UTC. Test midnight boundaries.
- Migrations only (`prisma migrate`), never `db push`. UUID ids. `createdAt` and `updatedAt` on every model. Each service stays in its own Postgres schema. No foreign keys across services; store other services' ids as plain values with display snapshots.
- No hard deletes of business data. Audit logs and attendance edit history are append-only, enforced by a database trigger.
- Never log passwords, OTPs, tokens, cookies, phone numbers, emails, file contents or request bodies. Log operation names and ids only.
- Unit tests for every rule (Jest in backend, Vitest in frontend), with dependencies mocked. Dev-only smoke scripts must refuse to run when NODE_ENV is production and must clean up after themselves. Sample data is always obviously fake.
- Do not edit `turbo.json`, the root `package.json` or `packages/config` unless the task says so. Install packages with `npm install <pkg> -w <workspace>` from the repo root. Run `npm audit` for new packages and report the result. Look up current official documentation for libraries instead of relying on memory.
- Do not build features that belong to another task. At the end update only the "Current status" section of `AGENTS.md`.
- Every task must end with `npx turbo build` passing and the new tests passing.

---

## 3. Task index

| Id | Phase | Task | Depends on |
|---|---|---|---|
| A1 | 3 | Prepare existing services (batch group, roster, lookups) | none |
| A2 | 3 | Academic Service skeleton | none |
| A3 | 3 | Subjects, Day Timings, Group Subjects, and academic audit log | A2 |
| A4 | 3 | Timetables and slots with conflict rules | A1, A3 |
| A5 | 3 | Lecture generation | A4 |
| A6 | 3 | Calendar days and one-day overrides | A5 |
| A7 | 3 | Timetable import | A1, A4 |
| A8 | 3 | Admin gateway routes and audit viewer for academic features | A3 to A7 |
| A9 | 4 | Attendance database and contracts | A5 |
| A10 | 4 | Teacher read side (today, pending, roster) | A1, A9 |
| A11 | 4 | Marking and editing attendance | A10 |
| A12 | 4 | Student views and statistics | A1, A11 |
| A13 | 4 | Reports and export | A11 |
| A14 | 5 | Quiz lecture link | A5 |
| A15 | 5 | Attempt gate and reconciliation | A11, A14 |
| A16 | 6 | Admin web app foundation and management screens | A8 |
| A17 | 6 | Timetable visualisation in the admin web app | A8, A16 |
| A18 | 6 | Teacher web: attendance, reports, quiz link | A10, A11, A13, A14 |
| A19 | 6 | Student web: attendance and timetable | A12, A15 |
| A20 | 7 | Hardening, load tests, security review, deployment notes | all |

---

## A1. Prepare the existing services (batch group, roster, lookups)

**Depends on:** nothing new.

**Ask the user first:** I2 (the batch to group mapping; first run a read-only query for the distinct existing `batchGroup` values and show them), I9 (sub-group assignment of students).

**Do:**
1. user-service migration: `Batch.batchGroup` becomes an enum `BatchGroup` (GROUP_1, GROUP_2), nullable. Convert existing values only using the mapping the user approved. Anything unmapped stays null and is reported. Update the admin create and update DTOs, the contracts, and the catalog responses (they already expose batchGroup).
2. Roster message `user.catalog.roster.get` (actor TEACHER or SUPER_ADMIN; payload batchId and optional subGroup): active students only; fields studentId, admissionNumber, name, subGroup; ordered by admission number; includes total; NOT_FOUND for an unknown batch. No phone, email or other personal data.
3. `user.catalog.student.me` (actor STUDENT): returns that student's own batchId, batchCode, batchGroup and subGroup. It uses only the actor id, never a payload id.
4. `user.catalog.teachers.by-ids` (actor TEACHER, STUDENT or SUPER_ADMIN; up to 200 ids): returns id and name only. Unknown ids are omitted.
5. Admin lookups for imports: `user.admin.lookup.batches-by-codes` (up to 500 codes; returns id, code, year, batchGroup, status) and `user.admin.lookup.teachers-by-emails` (up to 500 emails; returns id, name, email, status). Admin only.
6. Contracts, DTOs, guards and tests: wrong roles refused, size limits enforced, no personal data in any of these responses.

**Do not:** add gateway routes, touch quiz or auth services.

**Done when:** the migration applies; build and tests pass; each new message was called over TCP with correct and incorrect actors (show output); you report the group mapping applied and the batches left unmapped.

---

## A2. Academic Service skeleton

**Depends on:** nothing new.

**Ask the user first:** confirm port 4004 and the service name `academic` (default: yes).

**Do:**
1. Create `apps/academic-service`, package `@xconnect/academic-service`, following exactly how `apps/user-service` was set up (Nest CLI skipping git and install, standalone package, `dev` script, tsconfig extending the shared base, HTTP leftovers removed, TCP microservice on port 4004 from env with default 127.0.0.1).
2. One controller with the `health.ping` handler returning the standard health response. Add the service name constant for academic to `@xconnect/contracts`.
3. Register a TCP client for academic in both gateways (env ACADEMIC_HOST and ACADEMIC_PORT, default 127.0.0.1 and 4004) and add academic to the aggregate `/health` of both gateways (four services now), with tests updated.
4. `.env.example` for the new service, `.env` git-ignored. Update the README ports table and run instructions. Make sure `npm run dev` at the root starts it.

**Do not:** add a database, models or any feature.

**Done when:** build and tests pass; the service starts, `nc -z 127.0.0.1 4004` succeeds; both gateways' `/health` report academic as ok, and as down within about 2 seconds when academic is stopped.

---

## A3. Subjects, Day Timings, Group Subjects, and academic audit log

**Depends on:** A2.

**Do:**
1. Add Prisma to academic-service (own schema, client, migrations, `PrismaModule`, same approach as the other services).
2. Models: `Subject` (code unique and trimmed uppercase, name, departmentId, active); `DaySettings` (single institutional row for `firstLectureStart`, `lectureMinutes`, `breakAfterPeriod`, `breakMinutes`, `lunchMinutes`, `lecturesPerDay`); `GroupSubject` (`batchGroupId`, `subjectId` unique pair). Bell schedules are fully deprecated and removed.
3. `AuditEntry` in the academic schema, same design as the user-service audit table (append-only by database trigger, masking helper, same fields), and an `AuditService`. Every admin change in this service from here on writes an audit entry in the same transaction as the change.
4. Messages and handlers (admin only, actor required, same guard as user-service): subject create, update, get, list (search, active filter, pagination), set-active; `academic.day-settings.get` and `academic.day-settings.update` (validated parameters, applies from a chosen date, verifies teacher clock-time conflicts); `academic.group-subjects.get`, `academic.group-subjects.list-all`, `academic.group-subjects.set`, `academic.group-subjects.add`, `academic.group-subjects.swap`, and `academic.group-subjects.invalid-slots-report`; audit list and get.
5. Contracts, DTOs, pure period calculation via `calculateAllPeriodTimes(daySettings, lunchAfterPeriod)`, tests for DaySettings, GroupSubjects, and audit logging.

**Done when:** migrations apply; build and tests pass; tests verify day settings update, group subjects management and atomic swap, and pure period calculations.

---

## A4. Timetables and slots with conflict rules

**Depends on:** A1, A3.

**Ask the user first:** I3 (do labs span several periods? If yes, add `durationPeriods` to slots and design the conflict rules for it), I4 (two teachers at once? default: no, one teacher per slot), whether a timetable needs a semester name or dates beyond effective-from and effective-to (default: name plus effective dates).

**Do:**
1. Models and migration: `Timetable` (batchId plain value, batchCode and batchGroup snapshots, name, effectiveFrom date, effectiveTo date optional, status DRAFT, ACTIVE or ARCHIVED); `TimetableSlot` (timetable, dayOfWeek 1 to 5, periodNumber, subject, teacherId plain value with teacherName snapshot, kind LECTURE or LAB, subGroup null, G1 or G2). Unique per (timetable, dayOfWeek, periodNumber, subGroup key). Indexes on batchId, status and teacherId.
2. Handlers (admin only, audited): timetable create (validates the batch through `user.catalog.batches.get`), update, get (with slots), list (filters batch, status, date), set-status; slot add, update, remove, and replace-all for a timetable (atomic).
3. Validation: period number within 1..DaySettings.lecturesPerDay; subject exists and is active; subject belongs to batch's group list if segregated (unsegregated batches have unrestricted choices); teacher exists and is active (through the User Service lookup, batched); LAB slots may use G1 or G2 or none; a LECTURE slot has no sub-group; a whole-batch slot conflicts with any G1 or G2 slot in the same period; G1 and G2 slots in the same period are allowed.
4. Teacher conflicts at slot level: compare weekly time ranges computed dynamically via `calculateAllPeriodTimes(daySettings, timetable.lunchAfterPeriod)` (clock-time overlap, not period number), across all ACTIVE and DRAFT timetables whose effective date ranges overlap. Return the full list of conflicts (teacher, both batches, day, times) in the error details.
5. Activation (DRAFT to ACTIVE) runs the complete check: no other ACTIVE timetable for the batch overlapping in dates, no teacher or batch conflicts, and all slot subjects belong to the batch's group subject list. It fails with the complete list of problems.
6. Contracts, DTOs, tests for every rule including clock-time overlap and group subject restrictions.

**Do not:** generate lectures, handle holidays, build import.

**Done when:** migration applies; build and tests pass; a smoke run builds a timetable for a test batch, triggers each conflict type, activates it, and cleans up through Prisma.

---

## A5. Lecture generation

**Depends on:** A4.

**Ask the user first:** I1 and I3 if not answered; the generation horizon (default 21 days ahead); how far back to generate when a timetable is activated with a past effective-from date (default: back to the attendance backdating limit of 30 days, not further); the time of the nightly job (default 01:00 IST).

**Do:**
1. Model and migration: `Lecture` (batchId, batchCode, batchGroup, subGroupKey ALL, G1 or G2, lectureDate date, periodNumber, startsAt and endsAt as UTC instants computed from DaySettings and timetable.lunchAfterPeriod in IST, subject snapshot, teacherId and teacherName snapshot, kind, status SCHEDULED or CANCELLED, cancelReason optional enum HOLIDAY, ADMIN, SHORTENED_DAY, PATTERN_CHANGE, source TEMPLATE, OVERRIDE or EXTRA, timetableId and slotId optional, version). Unique on (batchId, lectureDate, periodNumber, subGroupKey).
2. In the migration add SQL for a database exclusion constraint preventing a teacher having two SCHEDULED lectures with overlapping time ranges (needs the btree_gist extension; check that it can be created with the database role you have, and if not, report it and implement a service-level check inside a serialised transaction instead). Comment this clearly.
3. Generation service, idempotent: for each ACTIVE timetable and each date in the range, skipping Saturday and Sunday, create missing lectures from the slots. Existing lectures are never duplicated. Lectures with source OVERRIDE or EXTRA are never modified by generation. (Calendar days are added in A6; leave a clearly marked hook.)
4. Triggers: when a timetable is activated (the range from effectiveFrom, limited as agreed), nightly with the Nest scheduler, and on demand with an admin message `academic.lecture.generate-range`.
5. Pattern changes: `academic.timetable.apply-from` (timetableId, date): for each affected (batch, date, period, sub-group) compute the desired state from the current slots and update in place, create if missing, or mark CANCELLED with reason PATTERN_CHANGE if no longer in the pattern. Never touch OVERRIDE or EXTRA lectures; return a list of the skipped ones. Never touch lectures that already have an attendance session (none exist yet, but add the check against a clearly named interface that A9 will implement).
6. Admin read messages: lecture list (filters batch, teacher, date range up to 62 days, status) and get.
7. Tests with the injectable Clock and IST to UTC conversion: idempotency, weekend skipping, group 1 and 2 time differences, pattern change cases, exclusion constraint behaviour.

**Do not:** build holidays or overrides, attendance, or teacher read messages.

**Done when:** build and tests pass; a smoke run generates lectures for a test batch, runs generation twice and shows no duplicates, and applies a pattern change; the exclusion constraint rejects an overlapping teacher lecture (show the SQL error).

---

## A6. Calendar days and one-day overrides

**Depends on:** A5.

**Ask the user first:** whether holidays can be created for past dates (default: only today or later, and never if any attendance session exists in scope); whether a holiday always needs a reason (default: yes); the exact scope options wanted (default: everyone, one batch group, or specific batches).

**Do:**
1. Model `CalendarDay`: date, type HOLIDAY, NO_CLASSES or SHORTENED, scope kind ALL, BATCH_GROUP or BATCHES with the scope data, `shortenedAfterPeriod` for SHORTENED, reason, createdBy. Unique per (date, scope) to prevent duplicates.
2. Handlers (admin only, audited): create, remove, list (date range) and get. Effects: creating cancels all SCHEDULED lectures in scope on that date (reason HOLIDAY, or SHORTENED_DAY for periods after the cut-off). It is refused if any lecture in scope already has an attendance session (use the same interface as A5) and returns the list. Removing restores the cancelled lectures by regenerating them from the pattern (but not ones cancelled for another reason or by an override).
3. Hook A5's generation into calendar days so that generated lectures on a holiday are created as CANCELLED with the right reason.
4. Overrides for a specific batch and date, each with a mandatory reason, conflict validation (teacher clock-time overlap, batch period collisions), source OVERRIDE or EXTRA, and an audit entry with before and after: change teacher, change subject, swap two lectures of the same batch and date, move a lecture to a free period, cancel a lecture, add an extra lecture (batch, date, period, subject, teacher, kind, sub-group), and revert a batch and date to the weekly pattern.
5. Lectures that already have an attendance session cannot be cancelled, swapped or moved. Their teacher or subject may change with a reason.
6. Contracts, DTOs, tests: every scope, holiday removal restoring only what it cancelled, each override and its conflict failures, revert behaviour, audit entries.

**Do not:** build admin gateway routes (A8) or any screens.

**Done when:** build and tests pass; a smoke run marks a test holiday, shows lectures cancelled, removes it and shows them restored, performs a swap and a teacher change and then reverts the day; test data cleaned up.

---

## A7. Timetable import

**Depends on:** A1, A4.

**Ask the user first:** I5 (day and date formats, one row per slot), how to represent a lab for G1 and G2 in the same period (default: two rows with sub_group G1 and G2), whether subjects can be created implicitly by the import (default: yes, matched by code).

**Do:** reuse the design of the student and teacher import in user-service (staged import: parse, clean and validate, review and fix, commit in the background, resumable, row by row, privacy purge). Do not extract a shared library in this task; follow the same structure and tell the user if duplication is large.
1. Tables `ImportJob` and `ImportRow` in the academic schema (statuses UPLOADED, STAGED, COMMITTING, COMPLETED, CANCELLED; row status VALID or ERROR or REMOVED; outcome per row).
2. Limits and safety exactly as the other imports (5 MB, 5000 rows, first sheet only, content checks on the file type, formulas never evaluated, a maintained xlsx library, npm audit reported).
3. Headers (case-insensitive; spaces, hyphens and underscores alike): batch_code, day, period, subject_code, subject_name, teacher_email, kind, sub_group, effective_from, effective_to (optional). Parse the formats the user chose.
4. Validation per row: required fields; day 1 to 5; period valid for DaySettings; optional lunch_after_period parsed per row or defaulted; kind LECTURE or LAB; sub-group rules; batch code and teacher email resolved with the A1 bulk lookup messages; subject matched by code and verified against batch group subject list (reporting SUBJECT_NOT_IN_GROUP error code); all conflict rules from A4 within the file and against existing active timetables. Includes atomic revalidateImport endpoint.
5. Commit: grouped per batch. For each batch create a new Timetable version with all its slots and activate it from effective_from, ending any previous ACTIVE timetable for that batch the day before, then trigger lecture generation (A5) for the new range. A batch whose rows contain errors is skipped as a whole unless the admin fixed or removed the bad rows; report per batch outcomes.
6. Handlers for stage, list jobs, get job, list rows, update row, remove row, commit, cancel; admin only; audit entries for stage, commit start, commit end and cancel. A scheduled purge of staged row payloads after 7 days (env configurable).
7. A sample file `docs/samples/timetable-sample.csv` with clearly fake data using batch codes that exist, and tests as for the other imports plus conflict cases.

**Do not:** build gateway routes (A8) or screens.

**Done when:** migration applies; build and tests pass; a smoke run stages the sample file, fixes a row, commits, shows the new active timetable and generated lectures, and cleans up.

---

## A8. Admin gateway routes and audit viewer for the academic features

**Depends on:** A3 to A7.

**Ask the user first:** nothing new. If a message or payload from A3 to A7 looks wrong or awkward when you write the routes, ask before changing contracts.

**Do:** add to `apps/admin-gateway` (admin guards, `no-store` headers, actor from the token only, validation DTOs for request shape only, the shared exception filter, rate limits as for the other admin routes):
1. `/admin/subjects` (create, list, get, update, set-active), `/admin/day-settings` (get, update), and `/admin/group-subjects` (get, set, add, swap, invalid-slots-report). `/admin/bell-schedules` is deprecated and removed.
2. `/admin/timetables` (create, list, get, update, set-status, apply-from) and `/admin/timetables/:id/slots` (add, update, remove, replace-all). A larger body limit (for example 1 MB) only on the replace-all route.
3. `/admin/lectures` (list with filters, get, generate-range) and `/admin/calendar` (create, remove, list, get).
4. `/admin/lectures/:id/override/...` for change-teacher, change-subject, swap, move, cancel, add-extra, and `/admin/overrides/revert`.
5. `/admin/academic-imports` (multipart upload with the same limits and checks as the other imports, plus jobs, rows, row update and remove, commit and cancel).
6. `/admin/academic-audit` (list with filters and a maximum 90-day range, and get).
7. Tests with mocked clients: every route calls the expected message with the actor from the token; validation failures make no service call; wrong role and wrong audience get 401 or 403; the replace-all body limit applies only there.
8. A sample curl script or documented examples in the README for the main flows.

**Do not:** change the services' behaviour or build screens.

**Done when:** build and tests pass; with everything running, a curl walkthrough with the admin cookie jar does: load bell schedules, create subjects, import the sample timetable, mark a holiday and see lectures cancelled, do a teacher override, and read the audit entries. Show the commands and the output.

---

## A9. Attendance database and contracts

**Depends on:** A5.

**Ask the user first:** I6 (confirm the PRD assumptions: backdating limit default 30 days; policy defaults: exempt excluded from the total, leave not counted as present, minimum 75 percent).

**Do:**
1. Models and migration in the academic schema: `AttendanceSession` (lectureId unique, batchId, subGroupKey, lectureDate, subjectCode, subjectName, periodNumber snapshots, markedByTeacherId, firstMarkedAt, lastEditedAt, version integer default 1); `AttendanceRecord` (sessionId, studentId plain value, status enum PRESENT, ABSENT, EXEMPT, LEAVE; unique on (sessionId, studentId); indexes on studentId and on session); `AttendanceEdit` (sessionId, studentId, oldStatus nullable, newStatus, changedBy, changedByRole, reason optional, changedAt); `AttendancePolicy` (a single-row table: exemptExcludedFromTotal, leaveCountsAsPresent, minimumPercentage, maxBackdateDays, with the agreed defaults).
2. Raw SQL in the migration: a trigger making `AttendanceEdit` append-only (rejects UPDATE, DELETE, TRUNCATE), as for the audit tables. Index `AttendanceSession(lectureDate)` and a composite index to serve student queries by date.
3. Implement the interface that A5 and A6 reference ("does this lecture have an attendance session?") against the new table, and wire it into the places that left a hook.
4. Contracts: all attendance and policy messages and interfaces, with the actor on every payload: teacher (today, pending, range, roster, mark, edit), student (summary, calendar, list, timetable week), admin (mark and edit overrides, policy get and update, edit history), reports (summary, shortage, unmarked, export), and internal (status for student, statuses for lecture, validate lecture for quiz). Add error codes: ATTENDANCE_LOCKED, FUTURE_DATE, LECTURE_CANCELLED, NOT_ASSIGNED_TEACHER, ROSTER_MISMATCH, VERSION_MISMATCH, TOO_OLD, ALREADY_MARKED, ATTENDANCE_BLOCKED. Interfaces only for messages whose handlers come in later tasks.
5. Handlers now for the policy only: admin get and update (audited, values validated, for example 0 to 100 for the minimum).
6. Tests: trigger blocks updates and deletes, policy validation, the session-exists interface.

**Do not:** implement marking, reads or reports.

**Done when:** migration applies; the trigger test is shown (statements and error); build and tests pass.

---

## A10. Teacher read side (today, pending, roster)

**Depends on:** A1, A9.

**Ask the user first:** how cancelled lectures should show on the teacher's day (default: shown greyed with the reason); whether the teacher should see lectures from all days of the current week or only today (default: today, pending and an explicit date range).

**Do:**
1. Handlers (actor TEACHER; the teacher id always comes from the actor):
   - `academic.teacher.lectures.today`: today's (IST) lectures for this teacher in time order, each with batch, sub-group, subject, period, times, kind, status and an attendance state: UNMARKED, MARKED_EDITABLE (with `editableUntil`), or LOCKED.
   - `academic.teacher.lectures.pending`: past lectures within the backdating window that are SCHEDULED and have no session, oldest first.
   - `academic.teacher.lectures.range`: date range up to 31 days.
   - `academic.teacher.lecture.roster`: validates that the lecture belongs to this teacher, is not cancelled and not in the future, then fetches the roster from the User Service (`user.catalog.roster.get`, filtered by the lecture's sub-group) and returns it together with the existing session (statuses, version, editableUntil) when there is one.
2. Compute editability with the injectable Clock using the IST rule agreed in I6.
3. Public gateway routes (TEACHER role): GET `/teacher/lectures/today`, `/teacher/lectures/pending`, `/teacher/lectures/range`, `/teacher/lectures/:lectureId/roster`. Validate query parameters; actor from the token.
4. Tests: ownership (another teacher's lecture is NOT_FOUND), cancelled, future, sub-group rosters, state computation around midnight and at the lock moment, pagination or limits, gateway role tests.

**Do not:** implement marking or editing.

**Done when:** build and tests pass; with everything running and generated lectures in place, a curl walkthrough as a teacher shows today's lectures, pending ones, and a roster for a whole-batch lecture and for a G1 lab (the roster has only G1 students). Show output with names masked.

---

## A11. Marking and editing attendance

**Depends on:** A10.

**Ask the user first:** I6 (confirm all assumptions), I9 (what to do with students who have no sub-group on a lab roster; default: they are excluded from lab rosters and listed as a warning to the admin).

**Do:**
1. `academic.attendance.mark` (actor TEACHER; lectureId and records of studentId and status): requires the actor to be the lecture's teacher, the lecture not cancelled, the lecture date today or in the past (IST) and within the backdating limit, and no existing session (otherwise ALREADY_MARKED). The roster is fetched fresh from the User Service. Every roster student must have exactly one status and no unknown students are allowed (ROSTER_MISMATCH with the lists). In one transaction create the session and bulk insert the records. Return the session with version and editableUntil.
2. `academic.attendance.edit` (actor TEACHER; lectureId, expectedVersion, changes): allowed only until 23:59:59 IST of the day the session was first marked (otherwise ATTENDANCE_LOCKED); version mismatch returns VERSION_MISMATCH; changes may also add missing roster students inside the edit window; each change writes an `AttendanceEdit` row; update lastEditedAt and increment the version, all in one transaction.
3. Admin overrides: `academic.admin.attendance.mark` and `academic.admin.attendance.edit` (actor SUPER_ADMIN): any lecture that is not in the future and not cancelled, ignoring the lock and the backdating limit, reason mandatory (stored in the edit log and an audit entry).
4. After a successful mark or edit, call a clearly named notifier interface (`AttendanceChangedNotifier`) with the lecture id. Provide a no-op implementation now; A15 will connect it to the Quiz Service. A failing notifier must never fail the attendance write.
5. Public gateway routes (TEACHER): POST `/teacher/attendance/:lectureId` (mark), PUT `/teacher/attendance/:lectureId` (edit). Admin gateway routes under `/admin/attendance/...` for the overrides and for reading a lecture's edit history. A tighter rate limit on write routes. Normal body size.
6. Tests with the injectable Clock: marking on the lecture day and on a later day within the limit, too old, future, cancelled, wrong teacher, incomplete or unknown roster, edit at 23:59:59 and at 00:00:00, a backdated lecture marked today and edited today, version conflicts, add-missing-student, admin override with and without reason, the transaction rolling back fully on failure, notifier failure being ignored.

**Do not:** build student views, reports or the quiz link.

**Done when:** build and tests pass; a curl walkthrough marks a whole-batch lecture and a G1 lab, edits within the window, shows ATTENDANCE_LOCKED when the clock is moved past the end of the day in a test, and shows admin override with the edit history. Show output with names masked.

---

## A12. Student views and statistics

**Depends on:** A1, A11.

**Ask the user first:** I6 (policy defaults), I7 (semester filtering), and whether a student sees a lecture's status immediately after it is marked (default: yes).

**Do:**
1. A pure, well-tested percentage function driven by the policy table: present over counted lectures, EXEMPT excluded when configured, LEAVE counted as present only when configured, unmarked and cancelled lectures excluded.
2. Handlers (actor STUDENT; the student id always comes from the actor):
   - `academic.student.attendance.summary` (optional date range or semester): overall percentage, per-subject counts per status and percentage, and a flag for below the minimum.
   - `academic.student.attendance.calendar` (month): per day list of lectures with period, subject and status.
   - `academic.student.attendance.list` (date range, subject filter, pagination).
   - `academic.student.timetable.week` (week start date): the student's lectures for the week, using `user.catalog.student.me` for the batch and sub-group, including cancelled lectures with reasons, with teacher names from `user.catalog.teachers.by-ids`.
3. Public gateway routes (STUDENT role): `/me/attendance/summary`, `/me/attendance/calendar`, `/me/attendance/records`, `/me/timetable`.
4. Tests: percentage with every policy combination, one student can never read another's data, date range limits, performance sanity on a large dataset created by the test.

**Do not:** build screens.

**Done when:** build and tests pass; a curl walkthrough as a student shows summary, calendar and timetable for seeded fake data.

---

## A13. Reports and export

**Depends on:** A11.

**Ask the user first:** I7, the report formats wanted (default: JSON for screens and CSV export), and whether a teacher should see the whole batch's statistics or only their own lectures' (default: only lectures they teach, matching the PRD).

**Do:**
1. Teacher reports (actor TEACHER; scope derived from the lectures table): per-lecture summary, per-batch and subject summary, shortage list (students below the policy minimum, for the teacher's lectures), unmarked lectures, late-marked lectures (first marked on a day later than the lecture date). Admin reports (actor SUPER_ADMIN): the same across all batches plus a college-wide overview.
2. Date range limit of 366 days, pagination, SQL aggregates (no loading everything in memory), and the indexes needed (show `EXPLAIN` for the heaviest query).
3. CSV export messages returning a CSV text with a size cap. Cells beginning with `=`, `+`, `-` or `@` are neutralised with a leading apostrophe. Student names and admission numbers are included, phone and email never.
4. Gateway routes: public gateway `/teacher/reports/...` and admin gateway `/admin/reports/...`, with validation, role checks and rate limits.
5. Tests: scope enforcement (a teacher cannot see another teacher's lectures), policy applied, CSV injection neutralisation, limits.

**Do not:** build screens.

**Done when:** build and tests pass; a curl walkthrough shows each report as a teacher and as an admin, and a CSV with a malicious-looking fake name shown neutralised.

---

## A14. Quiz lecture link

**Depends on:** A5.

**Ask the user first:** I8 (may a quiz start outside the lecture's time slot, default: only the date must match), whether a quiz without a lecture is allowed (default: yes, with no attendance rule), and then inspect the existing quiz code and tell the user what you found about the current quiz model before changing it.

**Do:**
1. quiz-service migration: add to `Quiz` the optional `lectureId` (UUID plain value), `lectureDate` (date) and `attendanceRule` (enum NONE, ENFORCED; ENFORCED when a lecture is linked). Existing quizzes stay NONE.
2. Add a TCP client for academic to quiz-service (env host, port, a short timeout).
3. Academic handler `academic.lecture.validate-for-quiz` (actor TEACHER): confirms the teacher owns the lecture, it is not cancelled, and returns batchId, subGroupKey, lectureDate, subject snapshot, period and times.
4. Quiz create and update accept an optional `lectureId`: the quiz's batch and sub-group must equal the lecture's (or the quiz fields are derived from it), the quiz start must fall on the lecture's IST date (and inside the slot only if the user said so), the lecture can be set only while the quiz is DRAFT or still editable. A published quiz cannot change its lecture. Store the snapshots needed for display (subject, period).
5. The quiz read responses (owner view) include the linked lecture summary and the attendance rule.
6. Public gateway: update the quiz DTOs; the teacher's lecture picker uses the A10 routes.
7. Tests: valid and invalid links, wrong teacher, cancelled lecture, wrong date, unlinked quizzes unchanged, existing tests still pass.

**Do not:** implement the attempt gate or reconciliation.

**Done when:** migration applies; build and all quiz tests pass; a curl walkthrough creates a linked quiz and shows each rejection case.

---

## A15. Attempt gate and reconciliation

**Depends on:** A11, A14.

**Ask the user first:** I6 (EXEMPT counts like present and LEAVE like absent for the quiz rule, fail-open when the Academic Service is unreachable), and the reconciliation job interval (default every 5 minutes for closed linked quizzes whose attendance is not FINAL, for up to 7 days after the quiz).

**Do:**
1. Academic handlers (internal, actor passed through): `academic.attendance.status-for-student` (lectureId, studentId: returns PRESENT, ABSENT, EXEMPT, LEAVE or UNMARKED plus the session state) and `academic.attendance.statuses-for-lecture` (lectureId: a map of studentId to status, plus the session state UNMARKED, MARKED or FINAL, where FINAL means the edit window has closed).
2. Quiz attempt start: for an ENFORCED quiz call `status-for-student` with a short timeout (about 1.5 seconds, env). ABSENT or LEAVE: refuse with the ATTENDANCE_BLOCKED error and a clear, safe message. Any error or timeout: allow the attempt (fail open) and record `attendanceCheck = SKIPPED` on the attempt for the reconciliation to catch up. Never put the Academic Service on the answer-saving path.
3. Attempt columns (migration): keep the existing raw score, add `countedScore` and `voidReason` (nullable, ATTENDANCE). Counted score is computed from the stored chosen options and the current answer key first (so answer-key corrections still apply), then set to zero when the student's status is ABSENT or LEAVE.
4. Reconciliation service, idempotent and pull-based: for a quiz, fetch `statuses-for-lecture`, recompute the counted score and void reason for every finalised attempt, restore it when the status becomes PRESENT or EXEMPT, and store the quiz-level attendance state (NOT_APPLICABLE, UNMARKED which means provisional, MARKED, FINAL). Triggers: (a) a message `quiz.attendance.changed` (lectureId) which the academic `AttendanceChangedNotifier` from A11 now sends fire-and-forget over TCP, (b) a scheduled job for closed linked quizzes that are not FINAL, (c) when a teacher opens the results of a quiz.
5. Results: the teacher sees for each student the raw score, counted score, attendance status and a provisional or final label; students see their counted score and, when voided, the message "Not counted: marked absent for this lecture", plus a provisional note while attendance is not final. Update the gateway DTOs. Never include other students' attendance in a student response.
6. Tests: gate decisions for every status and for unmarked, fail-open on timeout and on error, reconciliation voiding and restoring, idempotency, interaction with answer-key correction (correct the key, then reconcile, and the other way around), concurrent reconciliation, notification loss recovered by the job, existing quiz tests still pass.

**Do not:** build screens.

**Done when:** build and all tests pass; a smoke run with a linked quiz shows: an absent student blocked, a present and an unmarked student allowed, a later absent mark voiding an existing submission, a corrected mark restoring it, and the academic service stopped giving fail-open. Show the output.

---

## A16. Admin web app foundation and management screens

**Depends on:** A8.

**Ask the user first:** I10 (name and branding, navigation preferences). Confirm the port 5174 and the app name `admin-web`. Ask which management screens are needed first (default: departments, clusters, batches, students, teachers, imports, audit).

**Do, in three sub-steps, running the tests and reporting after each:**
1. Foundation: create `apps/admin-web` (Vite, React, TypeScript, Redux Toolkit with RTK Query, React Router, Tailwind, shadcn/ui). Create `packages/ui` (shared shadcn components) and `packages/api-client` (typed API helpers, the single-flight refresh logic) and move the shared pieces out of `apps/web` WITHOUT changing the behaviour or tests of `apps/web` (run its tests before and after). The admin app uses the admin gateway (env URL), the header `X-Requested-With: xconnect-admin`, the cookie handling from the admin gateway, an access token kept in memory only, silent refresh at startup, one shared in-flight refresh. Pages: login, change password, a desktop-first layout with a sidebar and a role guard, an error boundary and a loading state.
2. Management screens: departments, clusters and batches (tables with filters, create and edit dialogs, status toggles); students and teachers (search, filters, pagination, create and edit forms, status toggle, provision and reset-credentials actions; one-time temporary passwords are shown once in a dialog with a copy button and are cleared from state when the dialog closes).
3. Imports and audit: the import wizard for students and teachers (upload, staged rows table with an errors-only filter, inline row fix, remove row, commit with progress polling, a one-time teacher credentials retrieval with a clear warning and a CSV download that neutralises formula characters), and the audit viewers (user-service and academic) with filters.

**Do not:** build timetable or attendance screens (A17), and do not call public gateway routes from the admin app.

**Done when:** `npx turbo build` passes; tests pass for both web apps (show output); with everything running, verify in a browser and report what you could not verify: login and logout, reload staying logged in, creating and editing a batch, importing the sample student file end to end, the one-time password dialog, and that nothing auth-related is in localStorage or sessionStorage.

---

## A17. Timetable visualisation in the admin web app

**Depends on:** A8, A16.

**Ask the user first:** I10 (drag and drop required, printing or PDF export of timetables, colour accessibility needs), and the exact bell times (I1) so the grid shows the real breaks.

**Do:**
1. Screens for subjects, Day Timings modal, and Group Subjects page (card per group, search, multi-select, and atomic swap).
2. Timetable list per batch with status and effective dates, and the weekly grid editor: Batch Picker (Year, Branch, Cluster, Batch Group filters, and code search), days across, periods down, dynamic period times from DaySettings, the lunch break drawn at the timetable's chosen `lunchAfterPeriod` dropdown (periods 4 and 5 prioritized), stable subject colours derived from the subject code, lab cells split into G1 and G2, a cell editor with group-restricted subject picker and shared `TeacherSelect` with department filter and all-teachers toggle, inline "+ Add to this group's subjects", server conflict errors shown inline on the affected cells, and an activation flow with conflict reporting.
3. Day overview: batches as rows and periods as columns for a chosen date, using each batch timetable's dynamic period times and lunch markers, with filters (year, department, cluster, batch group).
4. Teacher week view: all lectures of one teacher across batches.
5. Calendar: a month grid showing holidays, no-class days and shortened days, with dialogs to add and remove them (reason required) and a preview of how many lectures are affected.
6. Override dialogs on a day or lecture: change teacher, change subject, swap, move, cancel, add extra, revert, each with a reason and a preview, and a change history panel (audit entries for the batch and date).
7. The timetable import wizard (reuse the import UI patterns from A16).
8. Pure functions for the grid layout, colour assignment and conflict highlighting with unit tests. Make the day overview usable with 30 batches. Desktop-first; keyboard accessible.

**Do not:** change backend code. If a backend gap blocks a screen, report it instead of working around it.

**Done when:** build and tests pass; browser verification of building a weekly timetable for a test batch, activating it, seeing generated lectures, adding a holiday and an override, and checking the day overview. Report what you could not verify.

---

## A18. Teacher web: attendance, reports, quiz link

**Depends on:** A10, A11, A13, A14.

**Ask the user first:** the marking screen design: typed codes (1 present, 0 absent, E exempt, L leave, also P and A) plus four colour buttons per row, with the screen starting unmarked and a quick "mark all present" action (confirm or change); whether student photos are wanted (default: no); anything about the teacher dashboard layout.

**Do (in `apps/web`):**
1. Teacher dashboard: Today's lectures list (current and next highlighted, each showing Unmarked, Marked and editable until a time, or Locked, with the sub-group for labs) and the Pending list.
2. Marking screen: a roster table (admission number, name) with keyboard entry (type a code, the cursor moves to the next student, arrows and Enter work), a segmented row of four colour buttons per student for touch, top actions (mark all present, mark all absent, set the remaining), live counts per status, a block on saving until every student has a status, an unsaved-changes guard, a confirmation summary, handling of VERSION_MISMATCH (reload prompt), ATTENDANCE_LOCKED (read-only), and an edit mode with the "editable until" time. Usable from 360 px wide, best on laptops.
3. History and reports pages: past sessions, per-lecture and per-batch summaries, shortage list, unmarked lectures, CSV download.
4. Teacher timetable week view.
5. Quiz creation form: a lecture picker (the teacher's lectures), a clear explanation of the attendance rule, an option to create a quiz with no lecture if allowed; the quiz detail and results show the linked lecture and, per student, raw score, counted score, attendance status and a provisional or final label.
6. Tests: keyboard entry logic, bulk actions, completeness validation, lock and version states, the results labels.

**Do not:** change backend code.

**Done when:** build and tests pass; browser verification at laptop and 360 px widths of marking a whole-batch lecture and a G1 lab, editing, being locked, and a linked quiz result with a voided student. Report what you could not verify.

---

## A19. Student web: attendance and timetable

**Depends on:** A12, A15.

**Ask the user first:** whether the percentage warning colour should use the policy minimum from the API (default: yes), and whether the student may see the teacher's name in the timetable (default: yes).

**Do (in `apps/web`):**
1. Attendance summary page: overall percentage, per-subject cards with progress and a warning below the minimum, filters for date range or semester as agreed.
2. A month calendar view with per-day statuses (colour plus text, not colour alone), and a list view by date with period, subject and status.
3. Timetable week view (a day-by-day list on narrow screens) showing cancelled lectures and holiday reasons.
4. Quiz screens: a clear blocked message when an attempt is refused for attendance (ATTENDANCE_BLOCKED), and a results view showing the counted score, the "Not counted: marked absent for this lecture" message when voided, and a provisional note while attendance is not final.
5. Mobile-first (360 px), accessible, with tests for the percentage display, the calendar rendering and the quiz messages.

**Do not:** change backend code.

**Done when:** build and tests pass; browser verification as a student on a phone-sized view for each page and for the blocked and voided quiz messages. Report what you could not verify.

---

## A20. Hardening, load tests, security review, deployment notes

**Depends on:** all previous tasks.

**Ask the user first:** the expected real maximum of concurrent students and teachers (default: 700 students taking quizzes at once, 30 teachers marking attendance within the same five minutes), hosting choice (Azure or AWS, undecided: if still undecided, write options for both), and where backups should go.

**Do:**
1. Load tests in `load-tests/` (look up a current tool such as k6; script with fake data, never real data): (a) 700 students starting a quiz, saving answers and submitting, including the attendance gate; (b) 30 teachers marking sessions for 70-student rosters at the same time; (c) an admin generating lectures and importing a timetable. Report p95 latency, error rates, database connection use and slow queries (`EXPLAIN` for any query that is slow), and fix or report bottlenecks.
2. A midnight-boundary test suite for the IST rules (edit lock, late marking, quiz date, lecture generation) using the injectable Clock.
3. An automated authorization matrix test: every route of both gateways against each role and against missing, expired and wrong-audience tokens.
4. Security review checklist executed and reported: dependency audit of all workspaces, secrets scan of the repo and history, cookie flags, CORS lists from env, security headers, rate limits, log scan proving no personal data or secrets appear in logs, internal services not reachable from outside, backup and restore test of the database.
5. Auth-service security events: an append-only `SecurityEvent` table (login failure and success counts without identifiers for failures, lockouts, refresh token reuse detected, password changes and resets, session revocations) with retention, and an admin read route.
6. Documentation to produce: `docs/DEPLOYMENT.md` (options for the chosen hosting, the full environment variable inventory per service, ports and network layout, how to run migrations safely, key generation and rotation, backups), `docs/RUNBOOK.md` (what to do when a service is down, how to reset a super admin, how to fix PENDING provisioning, how to recover a failed import), and a data-retention note listing what personal data is stored and for how long, for the user to review (including any legal review of India's DPDP Act).
7. Final consistency pass: list any difference between `docs/PRD.md`, `docs/DECISIONS.md`, `AGENTS.md` and the code, and propose the exact text changes. Do not edit the docs yourself.

**Do not:** add features.

**Done when:** all of the above are produced, build and all tests pass in every workspace, and the report lists each load-test result, each security check result, and every open risk.