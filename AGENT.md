# Agent instructions: College Quiz Platform (repo: xConnectGen2)

## What this project is
A web platform for a single college: timed quizzes, timetables and attendance across many batches, growing into a college management system. Teachers create quizzes and mark attendance; students attempt quizzes and view attendance; super admins (the developers) manage accounts, batches and timetables until a management role exists.

Read these before any task:
- `docs/ARCHITECTURE.md`: end-to-end internal workings, domain glossary (business + technical terms), triggers, crons, and cross-service flows
- `docs/API_AND_CONTRACTS.md`: HTTP gateway routes, TCP message patterns, frontend routes, and `ErrorCode` mappings
- `docs/PRD.md`: product requirements (source of truth for behaviour; Part C covers timetable, attendance and the quiz link)
- `docs/DECISIONS.md`: architecture decisions already made

If a task conflicts with `docs/PRD.md` or `docs/DECISIONS.md`, stop and ask instead of choosing silently.

## Tech stack
- Monorepo: npm workspaces + Turborepo. Package scope: `@xconnect`.
- Backend: NestJS (TypeScript), not Next.js. Nest microservices over TCP for now.
- Database: PostgreSQL with Prisma, one Postgres schema per service (`auth`, `users`, `quiz`, `academic`).
- Frontend: React + TypeScript + Vite, Redux Toolkit (RTK Query), shadcn/ui on Tailwind, KaTeX (`@xconnect/ui`).

## Repo layout and ports
- `apps/gateway` (3000): public HTTP gateway for students and teachers
- `apps/admin-gateway` (3100): HTTP gateway for super admins only
- `apps/auth-service` (4001), `apps/user-service` (4002), `apps/quiz-service` (4003), `apps/academic-service` (4004): microservices on TCP
- `apps/web` (5173): React client for students and teachers
- `apps/admin-web` (5174): React client for super admins
- `packages/config`: shared TypeScript base config
- `packages/contracts`: service names, message names, payload types, error codes
- `packages/common`: shared guards, decorators, exception filter, CSRF guard, cookie helper, logging
- `packages/ui`: shared shadcn/Tailwind components plus `MathText` (KaTeX + `mhchem` renderer)
- `packages/api-client`: shared `createSessionManager` (in-memory token, single-flight refresh) used by both web apps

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
  - Task A3 (Subjects, Day Timings, Group Subjects, and append-only academic audit log with DB trigger, ClockService for IST, unit tests, and live TCP smoke tests) is complete. Bell schedules are deprecated and removed.
  - Task A4 (Timetables and slots with conflict rules: Weekly Timetable & TimetableSlot models, subGroupKey indexing, slot kind & subgroup validation, dynamic period calculation, intra-batch collision rules, teacher clock-time overlap detection across timetables, activation conflict validation, append-only audit entries, unit tests and TCP smoke tests) is complete.
  - Task A5 (Lecture generation: Lecture model with PostgreSQL btree_gist exclusion constraint preventing overlapping teacher scheduled lectures, idempotent lecture generation for active timetables, weekend skipping, UTC instant conversions, activation triggers, nightly 01:00 IST cron, admin range generation, applyTimetableFrom atomic pattern updates, catalog lecture query endpoints, unit tests and TCP smoke test verification) is complete.
  - Task A6 (Calendar days and one-day overrides: CalendarDay model and migrations, scope kind filtering, holiday/shortened day lecture cancellation and restoration hooks, override operations for teacher/subject changes, lecture swaps, period moves, admin cancellation, extra lectures, and day reversion to timetable pattern, attendance session protection, append-only audit entries, unit tests and live TCP smoke tests) is complete.
  - Task A7 (Timetable import from spreadsheet: ImportJob and ImportRow models in academic schema with audit tracking, CSV/XLSX streaming parsing with formula evaluation disabled, flexible day & date parsing, concurrent lab handling, batch/teacher/subject bulk resolution, optional lunch_after_period column & default selector, group subject validation with SUBJECT_NOT_IN_GROUP error and atomic revalidation, intra-file and external active timetable teacher collision checks, staged review and row updating/removal, atomic batch commit creating active Timetables with slots, terminating previous active timetables, triggering lecture generation, 7-day row payload and 90-day job privacy purge cron, sample file docs/samples/timetable-sample.csv, unit tests and live TCP smoke tests) is complete.
  - Task A8 (Admin gateway routes and audit viewer for academic features: Subjects, Day Settings, Group Subjects, timetables, slots with 1MB replace-all limit and 100KB default limit, lectures, overrides, calendar days, multipart academic timetable imports up to 5MB with revalidation, and append-only academic audit querying with 90-day max range limit; unit/integration tests with mocked clients; full live curl walkthrough script and documentation) is complete.
  - Fixes Round 2 (Tasks D1–D5: Teacher and Subject shared pickers with department scoping; DaySettings institutional timings and per-timetable lunchAfterPeriod with complete removal of bell schedules; Group Subjects management with atomic swap and SUBJECT_NOT_IN_GROUP slot rule; branch-level optional subgroups where unsegregated batches have unrestricted subjects; Admin Web Timetable workspace, Group Subjects management, and Import Wizard revalidation; and documentation sync) is complete.
  - Task A9 (Attendance database and contracts: AttendanceSession, AttendanceRecord, AttendanceEdit with append-only PostgreSQL database trigger rejecting UPDATE/DELETE/TRUNCATE, AttendancePolicy with defaults seed, PrismaAttendanceSessionChecker wired into Lecture/Calendar/Override modules, complete attendance contracts and error codes in @xconnect/contracts, AttendancePolicyService and admin handlers with audit logging, trigger test, and unit tests) is complete.
  - Task A10 (Teacher read side: today, pending, range, and roster with sub-group filtering and unassigned student warning count, ownership verification, IST lock/editability calculation, public gateway routes, unit & gateway tests, and live curl walkthrough) is complete.
  - Task A11 (Marking and editing attendance: atomic creation of session and records, edit window locking at 23:59:59 IST of marking day, optimistic concurrency version checks, append-only AttendanceEdit logs, admin mark & edit overrides with mandatory reason and audit recording, AttendanceChangedNotifier hook, public gateway write routes, admin gateway override & history routes, unit tests, and live curl walkthrough) is complete.
  - Task A12 (Student views and statistics: pure percentage calculation function driven by AttendancePolicy with all combination unit tests, academic service student attendance summary, calendar, paginated records list, and weekly timetable with subgroup filtering and user-service teacher name resolution, public gateway routes under /me/ with STUDENT role enforcement, integration tests, and live curl walkthrough) is complete.
  - Task A13 (Reports and export: Teacher reports scoped to own lectures for per-lecture summary, batch-subject summary, shortage list below policy minimum, unmarked lectures, and late-marked lectures; Admin reports across all batches plus college-wide overview; high-performance SQL aggregates verified via EXPLAIN ANALYZE at <0.2ms; RFC-4180 CSV generation with CWE-1236 formula injection protection prefixing =, +, -, @ cells with leading apostrophe; student name & admission number included while phone & email are strictly excluded; 366-day date range enforcement; Public Gateway routes under /teacher/reports/ and Admin Gateway routes under /admin/reports/; unit and integration tests; and live curl walkthrough script apps/gateway/scripts/walkthrough-a13.sh) is complete.
  - Task A14 (Quiz lecture link: Quiz model migration adding lectureId, lectureDate, attendanceRule enum NONE/ENFORCED, and display snapshots subjectCode, subjectName, periodNumber; TCP client for Academic Service in quiz-service; Academic handler academic.lecture.validate-for-quiz confirming teacher ownership, non-cancelled status, and returning batch/subgroup/subject/period details; Quiz createDraft and update enforcing IST calendar date matching, batchId and subGroup match, and published quiz lecture immutability; GlobalHttpExceptionFilter mapped for QUIZ_LECTURE_MISMATCH, LECTURE_NOT_FOUND, and CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE; Public Gateway DTOs updated; standalone unlinked quizzes fully supported with attendanceRule NONE; comprehensive unit/controller/integration tests; and live curl walkthrough script apps/gateway/scripts/walkthrough-a14.sh covering creation, publishing, unlinking, and all 5 business rejection cases) is complete.
  - Task A16 (Admin web app foundation and management screens: extracted shared @xconnect/ui and @xconnect/api-client packages without breaking existing apps/web suite; built @xconnect/admin-web on port 5174 targeting admin gateway on port 3100 with X-Requested-With: xconnect-admin CSRF header; in-memory token storage with proactive refresh timer and silent startup re-auth via httpOnly cookies; ErrorBoundary, LoadingState, SUPER_ADMIN role guard, and ChangePasswordPage; full management screens for Departments, Clusters, Batches, Teachers, and Students with search, filters, pagination, create/edit modals, status toggles, and one-time password/credential reset modals with instant clipboard copy and state clearing on close; Bulk Imports wizard for students and teachers with staged row editing, error filtering, and RFC-4180 CSV export with CWE-1236 formula neutralization for one-time teacher credentials retrieval; dual-domain audit viewers for User & Identity Service and Academic Operations with field-level change inspection; 100% test pass across apps/web [52 tests], apps/admin-web [18 tests], and all 12 monorepo packages in turbo build; and end-to-end browser walkthrough verification) is complete.
  - Task A18 (Teacher web: attendance, reports, quiz link: full RTK Query endpoints for teacher lectures today/pending/range, lecture roster, attendance marking [POST] & editing [PUT], and all 5 report endpoints; AttendanceMarkingPage with hybrid 4-color segmented buttons [P/A/L/E], keyboard shortcuts [1/P, 0/A, L, E with auto-advance and arrow navigation], bulk actions [Mark All Present, Mark All Absent, Fill Remaining Present], live counters with percentage, version conflict handling [409 / VERSION_MISMATCH], lock enforcement, unsaved changes guard, and confirmation modal; TeacherTimetablePage with weekly grid [P1-P8] and responsive list view; TeacherReportsPage with 5 dedicated tabs [Per-Lecture, Batches, Shortage <75%, Unmarked, Late-Marked], date/batch/subject filters, and CWE-1236 RFC-4180 CSV export; upgraded TeacherDashboardPage with unified Faculty Academic Hub banner, pending unmarked lectures alert card with quick mark buttons, and Today's Schedule & Attendance grid with live status badges; updated QuizModal with lecture picker and attendance enforcement notice, and TeacherQuizResultsModal with linked lecture header, provisional vs final status, attendance badge, raw score vs counted score, and void reason indicators; 100% test pass across apps/web with 58 tests; clean monorepo turbo build; and end-to-end browser subagent walkthrough verification) is complete.
  - Task A19 (Student web: attendance, timetable, quiz integration: full RTK Query endpoints for /me/attendance/summary, /me/attendance/calendar, /me/attendance/records, and /me/timetable; StudentDashboardPage with Attendance as the primary landing view, target attendance percentage slider / BunkCalculator for surplus lectures skippable or deficit lectures required, and urgent live/upcoming (<1h) assessment banners; StudentAttendancePage with cumulative overall percentage, policy minimum threshold warning below institutional target, per-subject breakdown cards with progress and shortage badges, quick presets [All Time, Last 30 Days, This Month, Semester 1] and date range/semester filters, accessible month calendar view with WCAG color plus text chips [Present, Absent, Leave, Exempt] and day detail inspection, and paginated records history list with subject filtering; StudentTimetablePage with Monday through Saturday schedule, teacher names displayed per user requirement, slot kind badges, cancelled lecture notices and holiday reasons, mobile-first 360px day-selector jumping, and desktop grid/list view toggle; StudentDashboardPage and StudentNavbar unifying navigation across Quizzes, Attendance, and Timetable, with explicit Attendance Gate handling [ATTENDANCE_BLOCKED alert dialog directing to attendance tracker]; StudentScorecardModal enhanced with counted score vs raw score, voided absent banner "Not counted: marked absent for this lecture", and provisional status note; 100% test pass across apps/web with 73 tests across 17 test files; clean monorepo turbo build; and browser verification on phone-sized 360px viewport) is complete.
  - Tasks F1–F6 (Question Bank, Draft vs Schedule, Math & KaTeX authoring, and Quiz Question Management) are complete:
    - Task F1: Draft vs Schedule lifecycle (`startsAt`/`durationMinutes` nullable on drafts with DB check constraint; 2-min lead time validation; schedule/unschedule endpoints and UI segmented toggle).
    - Task F2: Centralized Question Bank backend in `quiz-service` and `gateway` with Units 1–5, subject lookup with `taughtByMe` prioritization, visibility model, and snapshotting.
    - Task F3: Quizzes built from the bank with standalone copy integrity, question removal, and safe position reordering; deprecated `quiz.questions.replace`.
    - Task F4: KaTeX math support bundled locally with `MathText` component, symbol palette, visual equation insertion, and live preview in Question Bank.
    - Task F5: Teacher Question Bank management page, "Add questions from bank" dialog with multi-unit filter, and quiz question list management.
    - Task F6: Full documentation sync across PRD, DECISIONS, and AGENT instructions.
  - Task G1 (Stored per-attempt shuffle: migration adding nullable `questionOrder` and `optionOrder` JSONB to `Attempt`; pure Fisher-Yates shuffle with `crypto.randomInt` and uniformity tests; deterministic order generation and atomic persistence on attempt creation with P2002 concurrency race condition handling; student payload built with student-safe 1..N / 1..M positions stripping `isCorrect` and `originalPosition`; backward compatibility for legacy null-order attempts; teacher read-only inspection endpoint `quiz.teacher.get-student-attempt-view` via `/quizzes/:id/students/:studentId/attempt-view` preserving original authoring analysis while revealing student-specific presented order and responses; 100% test pass with 90 tests in quiz-service, 27 tests in gateway; full monorepo turbo build; and live curl walkthrough script `apps/gateway/scripts/walkthrough-g1.sh` verifying distinct per-student orders, reload stability, grading by option id, and security boundaries) is complete.
  - **Implemented enhancements beyond original task specs (verified in codebase):**
    - Generalized `DaySettings.shortBreaks` (`ShortBreakConfig[]`) alongside deprecated `breakAfterPeriod`/`breakMinutes`.
    - Arbitrary student section partitioning (`users.student_sections` `partition` + `code`) integrated into timetables (`subGroupKey`: `ALL`, `LAB:G1`, `LAB:G2`, `<PARTITION>:<CODE>`), lecture generation, attendance rosters, and `admin-web` (`BatchSectionsPage`).
    - Multi-period block lectures (`blockId`, `blockIndex`, `blockSize`) and room labels (`room`/`roomLabel`).
    - Quiz image uploads (`apps/gateway/src/upload`, Cloudinary with local disk fallback `/uploads/quiz-images/:filename`), `Quiz` toggles (`shuffleQuestions`, `shuffleOptions`, `showImmediateResult`), and retained direct question authoring (`add-direct`, `update-direct`, `replace`) alongside Question Bank import (`from-bank`).
    - Docker Compose + Nginx reverse proxy (`docker-compose.yml`, `docker/`) and k6/Node load-test suite (`load-tests/`).
- Next: Task G2 (Quiz content cache, compression and load check).

## Out of scope for now
Redis, WebSockets, anti-cheating measures, the management role, draft and substitute attendance, announcements, mobile client.