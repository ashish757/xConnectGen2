# Agent instructions: College Quiz Platform (repo: xConnectGen2)

## What this project is
A web platform for a single college: timed quizzes, timetables and attendance across many batches, growing into a college management system. Teachers create quizzes and mark attendance; students attempt quizzes and view attendance; super admins (the developers) manage accounts, batches and timetables until a management role exists.

Read these before any task:
- `docs/PRD.md`: product requirements (source of truth for behaviour; Part C covers timetable, attendance and the quiz link)
- `docs/DECISIONS.md`: architecture decisions already made

If a task conflicts with either file, stop and ask instead of choosing silently.

## Tech stack
- Monorepo: npm workspaces + Turborepo. Package scope: `@xconnect`.
- Backend: NestJS (TypeScript), not Next.js. Nest microservices over TCP for now.
- Database: PostgreSQL with Prisma, one Postgres schema per service.
- Frontend: React + TypeScript + Vite, Redux Toolkit (RTK Query), shadcn/ui on Tailwind.

## Repo layout and ports
- `apps/gateway` (3000): public HTTP gateway for students and teachers
- `apps/admin-gateway` (3100): HTTP gateway for super admins only
- `apps/auth-service` (4001), `apps/user-service` (4002), `apps/quiz-service` (4003), `apps/academic-service` (4004): microservices on TCP
- `apps/web` (5173): React client for students and teachers
- `apps/admin-web` (5174): React client for super admins
- `packages/config`: shared TypeScript base config
- `packages/contracts`: service names, message names, payload types, error codes
- `packages/common`: shared guards, decorators, exception filter, CSRF guard, cookie helper, logging
- `packages/ui`, `packages/api-client`: shared by both web apps (when created)

## Architecture rules (do not break)
1. Every Nest app is a standalone package. Do NOT use Nest's own monorepo mode.
2. Microservices have no HTTP port; they handle messages. Only the gateways are HTTP apps.
3. Message names, service names and payload types live in `@xconnect/contracts`. Never hardcode them in an app.
4. Each service owns its data. It never reads or writes another service's tables; it asks through messages.
5. No database foreign keys across services. Store other services' ids as plain values plus display snapshots.
6. Microservices are never exposed publicly. Gateways verify tokens. Services re-check role and ownership from the actor in the message.
7. Admin logic lives in the service that owns the data, in admin handlers reached only through the Admin Gateway. No separate admin service.
8. Do not create a new service for a feature unless the data is separate and it does not need another service's data on every request. Timetable and attendance belong together in the Academic Service.
9. Ports, hosts and timeouts come from environment variables.
10. Every microservice answers `health.ping`; the gateways aggregate health.
11. Calendar-day logic uses Asia/Kolkata (IST); instants are stored in UTC; the server clock is the authority.
12. Records are deactivated, never deleted. Audit logs and attendance edit history are append-only (database trigger).

## Security rules
- No secrets, passwords, tokens or real personal data in the repo. `.env` files are git-ignored; commit only `.env.example`. Use obviously fake data in samples and tests.
- Validate every external input with DTOs (whitelist, reject unknown fields).
- Never return correct quiz answers to students.
- Never log passwords, OTPs, tokens, cookies, phone numbers, emails, file contents or request bodies. Log operation names and ids only.
- Authorization is enforced on the server on every request, never only in the UI.
- Spreadsheets and uploaded files are untrusted input. CSV exports must neutralise cells starting with =, +, - or @.

## Coding conventions
- TypeScript strict mode. No `any` without a comment saying why.
- Standard Nest structure: modules, controllers, providers; small focused files. Follow the existing patterns in the closest similar service instead of inventing new ones.
- Shared types go in `@xconnect/contracts`, not duplicated.
- Keep changes minimal and focused on the task; do not refactor unrelated code.

## Working rules
- Check whether a file exists before creating it.
- Do not add dependencies without saying which and why; install with `npm install <pkg> -w <workspace>` from the repo root. Run `npm audit` on new packages and report it.
- Do not edit `turbo.json`, the root `package.json` or `packages/config` unless the task says so.
- Use the current official documentation for libraries (Prisma, jose, Tailwind, shadcn/ui); do not rely on memory.
- Do not build features that belong to a later phase.
- Migrations only (`prisma migrate`), never `db push`.
- Every task ends with `npx turbo build`, the tests, and an honest report of exactly what you ran and what you could not verify. Do not claim something works unless you ran it.

## Current status
- Phase 0 (skeleton), Phase 1 (identity: accounts, login, tokens, OTP reset, imports, audit log, login screens), and Phase 2 (quizzes: authoring, attempts, grading and results) are complete.
- Phase 3 in progress:
  - Task A1 (Prepare existing services: BatchGroup enum migration, roster message, student.me, teacher lookups, and admin import lookups) is complete.
  - Task A2 (Academic Service skeleton on TCP port 4004 with health check, gateways integration, and tests) is complete.
  - Task A3 (Subjects, bell schedules with confirmed times, append-only academic audit log with DB trigger, ClockService for IST, unit tests, and live TCP smoke tests) is complete.
  - Task A4 (Timetables and slots with conflict rules: Weekly Timetable & TimetableSlot models, subGroupKey indexing, slot kind & subgroup validation, lunch break boundary validation, intra-batch collision rules, teacher clock-time overlap detection across batch groups, activation conflict validation, append-only audit entries, unit tests and TCP smoke tests) is complete.
  - Task A5 (Lecture generation: Lecture model with PostgreSQL btree_gist exclusion constraint preventing overlapping teacher scheduled lectures, idempotent lecture generation for active timetables, weekend skipping, UTC instant conversions, activation triggers, nightly 01:00 IST cron, admin range generation, applyTimetableFrom atomic pattern updates, catalog lecture query endpoints, unit tests and TCP smoke test verification) is complete.
  - Task A6 (Calendar days and one-day overrides: CalendarDay model and migrations, scope kind filtering, holiday/shortened day lecture cancellation and restoration hooks, override operations for teacher/subject changes, lecture swaps, period moves, admin cancellation, extra lectures, and day reversion to timetable pattern, attendance session protection, append-only audit entries, unit tests and live TCP smoke tests) is complete.
  - Task A7 (Timetable import from spreadsheet: ImportJob and ImportRow models in academic schema with audit tracking, CSV/XLSX streaming parsing with formula evaluation disabled, flexible day & date parsing, concurrent lab handling, batch/teacher/subject bulk resolution, bell schedule & lunch boundary checks, intra-file and external active timetable teacher collision checks, staged review and row updating/removal, atomic batch commit creating active Timetables with slots, terminating previous active timetables, triggering lecture generation, 7-day row payload and 90-day job privacy purge cron, sample file docs/samples/timetable-sample.csv, unit tests and live TCP smoke tests) is complete.
  - Task A8 (Admin gateway routes and audit viewer for academic features: Subjects, bell schedules, timetables, slots with 1MB replace-all limit and 100KB default limit, lectures, overrides, calendar days, multipart academic timetable imports up to 5MB, and append-only academic audit querying with 90-day max range limit; unit/integration tests with mocked clients; full live curl walkthrough script and documentation) is complete.
  - Task A9 (Attendance database and contracts: AttendanceSession, AttendanceRecord, AttendanceEdit with append-only PostgreSQL database trigger rejecting UPDATE/DELETE/TRUNCATE, AttendancePolicy with defaults seed, PrismaAttendanceSessionChecker wired into Lecture/Calendar/Override modules, complete attendance contracts and error codes in @xconnect/contracts, AttendancePolicyService and admin handlers with audit logging, trigger test, and unit tests) is complete.
  - Task A10 (Teacher read side: today, pending, range, and roster with sub-group filtering and unassigned student warning count, ownership verification, IST lock/editability calculation, public gateway routes, unit & gateway tests, and live curl walkthrough) is complete.
  - Task A11 (Marking and editing attendance: atomic creation of session and records, edit window locking at 23:59:59 IST of marking day, optimistic concurrency version checks, append-only AttendanceEdit logs, admin mark & edit overrides with mandatory reason and audit recording, AttendanceChangedNotifier hook, public gateway write routes, admin gateway override & history routes, unit tests, and live curl walkthrough) is complete.
  - Task A12 (Student views and statistics: pure percentage calculation function driven by AttendancePolicy with all combination unit tests, academic service student attendance summary, calendar, paginated records list, and weekly timetable with subgroup filtering and user-service teacher name resolution, public gateway routes under /me/ with STUDENT role enforcement, integration tests, and live curl walkthrough) is complete.
  - Task A13 (Reports and export: Teacher reports scoped to own lectures for per-lecture summary, batch-subject summary, shortage list below policy minimum, unmarked lectures, and late-marked lectures; Admin reports across all batches plus college-wide overview; high-performance SQL aggregates verified via EXPLAIN ANALYZE at <0.2ms; RFC-4180 CSV generation with CWE-1236 formula injection protection prefixing =, +, -, @ cells with leading apostrophe; student name & admission number included while phone & email are strictly excluded; 366-day date range enforcement; Public Gateway routes under /teacher/reports/ and Admin Gateway routes under /admin/reports/; unit and integration tests; and live curl walkthrough script apps/gateway/scripts/walkthrough-a13.sh) is complete.
  - Task A14 (Quiz lecture link: Quiz model migration adding lectureId, lectureDate, attendanceRule enum NONE/ENFORCED, and display snapshots subjectCode, subjectName, periodNumber; TCP client for Academic Service in quiz-service; Academic handler academic.lecture.validate-for-quiz confirming teacher ownership, non-cancelled status, and returning batch/subgroup/subject/period details; Quiz createDraft and update enforcing IST calendar date matching, batchId and subGroup match, and published quiz lecture immutability; GlobalHttpExceptionFilter mapped for QUIZ_LECTURE_MISMATCH, LECTURE_NOT_FOUND, and CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE; Public Gateway DTOs updated; standalone unlinked quizzes fully supported with attendanceRule NONE; comprehensive unit/controller/integration tests; and live curl walkthrough script apps/gateway/scripts/walkthrough-a14.sh covering creation, publishing, unlinking, and all 5 business rejection cases) is complete.
  - Task A15 (Attempt gate and reconciliation: Internal Academic handlers for student attendance status and lecture attendance map; Quiz schema migration adding attendanceState to Quiz and countedScore, voidReason, attendanceCheck to Attempt; Attempt gate on quiz start with 1.5s timeout blocking ABSENT/LEAVE with 403 ATTENDANCE_BLOCKED and failing open with SKIPPED when Academic Service is unavailable; academic service never on answer-saving path; pull-based idempotent reconciliation recomputing scores against current answer keys and voiding/restoring countedScore; triggers on fire-and-forget TCP event quiz.attendance.changed, 5-minute cron for closed quizzes, and teacher results view; student scorecard with polite void message and no privacy leakage; teacher results with attendance state and provisional flags; GlobalHttpExceptionFilter updated; 100% test coverage with 396 passed unit tests; and live E2E walkthrough script apps/gateway/scripts/walkthrough-a15.sh verifying all gates, fail-open resilience, voiding, and restoration) is complete.
- Next: Task A16 (Admin web app foundation and management screens).

## Out of scope for now
Redis, WebSockets, file uploads and image storage, anti-cheating measures, the management role, draft and substitute attendance, announcements, mobile client.