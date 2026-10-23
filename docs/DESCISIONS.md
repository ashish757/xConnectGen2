# Architecture decisions

## Monorepo
- npm workspaces + Turborepo. Each Nest app is a standalone package, not Nest monorepo mode (Turborepo already handles build order and caching, and separate packages deploy independently).
- Shared packages compile to `dist` and are imported by name (`@xconnect/contracts`). Build order uses `dependsOn: ["^build"]`.

## Backend shape
- Public API Gateway (HTTP, port 3000) and a separate Admin Gateway (HTTP, port 3100). Services: Auth (4001), User (4002), Quiz (4003), Academic (4004). Services are Nest microservices on TCP (Redis or gRPC later; the transport is swappable because names and payloads live in `@xconnect/contracts`).
- Services are never exposed publicly. Gateways verify tokens; services trust the gateway for identity and re-check roles and ownership. Every admin message carries an actor and user-service rejects admin messages without a SUPER_ADMIN actor.
- Admin logic lives inside the service that owns the data, in dedicated admin handlers, reached only through the Admin Gateway. There is no separate "admin service".
- Health: each microservice answers `health.ping`; both gateways expose `/health` that aggregates all services.
- Do not create a service per feature. Create a service when the data is separate, the load or failure profile differs, and it does not need another service's data on every request. Timetable and attendance share data and rules, so they live together in the Academic Service. Quizzes stay in the Quiz Service because their load is bursty and time-critical.

## Data
- One local PostgreSQL database (`xconnect`), one Postgres schema per service: `auth`, `users`, `quiz`, `academic`. Each service connects with `DATABASE_URL=...?schema=<name>` and keeps its own Prisma schema, client and migrations. Migrations only, never `db push`. Ids are UUIDs.
- No foreign keys across services. Other services' ids are stored as plain values with display snapshots (batch code, subject code, and so on).
- Batches, departments, clusters, students and teachers live in the User Service.
- Local development uses an installed PostgreSQL (no Docker for now). Secrets stay in git-ignored `.env` files; only `.env.example` is committed.

## Time
- All calendar-day logic (lecture dates, attendance edit windows, quiz dates) uses Asia/Kolkata (IST). Instants are stored in UTC. The server clock is the authority. Tests must cover midnight boundaries.

## Auth
- Gateway verifies a short-lived access token (EdDSA or RS256 JWT, signed by auth-service, verified with the public key). Audience differs per gateway: public gateway and `xconnect-admin`.
- Refresh token is an opaque random value in an httpOnly cookie, stored only as a hash, rotated on every use, with reuse detection that revokes the whole session family. Admin sessions use shorter lifetimes.
- Argon2id password hashing, lockout with growing delays, one generic authentication-failed error everywhere.
- Students log in with admission number (initial password is the 10-digit phone number, forced reset); teachers with email and a temporary password. Super admins log in only through the Admin Gateway. Forgot-password uses a 6-digit OTP sent to the college email, stored as a keyed hash, single use, 10-minute expiry.
- Passwords, OTPs and tokens are never logged.

## Accounts and imports
- Super admin creates accounts (one by one or by CSV/Excel import). Imports are staged: upload, clean and validate, review and fix, then commit in the background row by row through the same create and update code. Teacher temporary passwords are stored encrypted until retrieved once, then wiped.
- Creating a person creates the profile first as PENDING, then the credential in auth-service (idempotent), then marks it PROVISIONED. Updates call auth-service first, then update the profile.
- Records are deactivated, never deleted.

## Audit
- Admin actions are recorded in an append-only audit table in the User Service, enforced by a database trigger, written in the same transaction as the change, with sensitive values masked. The attendance edit history uses the same approach in the Academic Service.

## Quizzes
- Stored states: DRAFT, PUBLISHED, CANCELLED. Scheduled, Live and Closed are derived from server time. Teachers may edit a published quiz until it starts. The answer key may be corrected only after the quiz closes. Students see their own score after the quiz closes, never the correct answers.
- The server owns the clock: fixed start and end for everyone, every answer autosaves, a background sweeper finalises attempts. No WebSockets in v1. Questions are Markdown with LaTeX, 2 to 4 options, exactly one correct, 1 mark each, no negative marking.
- Scores are computed from stored chosen options and the current answer key.

## Timetable
- A weekly Timetable per batch (versioned by effective dates) with TimetableSlots, plus generated dated Lectures. Attendance and quizzes refer to Lectures, never to weekly slots.
- Two batch groups (GROUP_1: lunch after lecture 4; GROUP_2: lunch after lecture 5) with their own bell schedules. Monday to Friday, 8 lectures of 50 minutes.
- Teacher clashes are detected by clock-time overlap, not period number, ideally with a database exclusion constraint.
- Weekly pattern changes apply from a chosen date and never alter the past. Holidays, shortened days and one-day overrides edit lectures for specific dates only and are audited.

## Attendance
- One session per lecture; statuses PRESENT, ABSENT, EXEMPT, LEAVE. Only the assigned teacher can mark. Not for the future, not for cancelled lectures. Late marking of an unmarked past lecture is allowed within a configurable limit (default 30 days). Teachers can edit until the end of the day (IST) on which the session was first marked; after that only a super admin, with a reason.
- Percentage rules are configuration (AttendancePolicy): exempt excluded, leave not counted as present, 75 percent minimum by default.

## Quiz and attendance link
- A linked quiz belongs to one lecture. ABSENT or LEAVE students cannot attempt it; PRESENT, EXEMPT and unmarked can. If the Academic Service is unreachable the attempt is allowed. Absent or on-leave students' counted score is zero with the raw score kept, recomputed by an idempotent pull-based reconciliation (on notification, by a background job, and when results are opened). Results are provisional until attendance is marked and its edit window has closed.

## Frontend
- React + Vite + Redux Toolkit (RTK Query), shadcn/ui on Tailwind, mobile-first for students and teachers; desktop-first for the admin web app. Access token in memory only, silent refresh on load, one shared in-flight refresh request. A separate admin web app (port 5174) shares `ui` and `api-client` packages.
- Student dashboard: Attendance is the primary landing view, featuring subject-wise, daily, and overall statistics, a target attendance percentage slider / bunk calculator (surplus lectures skippable or deficit lectures required), and an urgent banner for quizzes that are currently live or starting within 1 hour.

## Academic Operations (Confirmed Decisions)
- College schedule: 08:50 to 16:30 IST. 8 periods of 50 minutes each. Morning break 10:30–10:40 (10 min). No afternoon break. Lunch break 50 min.
- Batch Group 1: P1 (08:50-09:40), P2 (09:40-10:30), Break (10:30-10:40), P3 (10:40-11:30), P4 (11:30-12:20), Lunch (12:20-13:10), P5 (13:10-14:00), P6 (14:00-14:50), P7 (14:50-15:40), P8 (15:40-16:30).
- Batch Group 2: P1 (08:50-09:40), P2 (09:40-10:30), Break (10:30-10:40), P3 (10:40-11:30), P4 (11:30-12:20), P5 (12:20-13:10), Lunch (13:10-14:00), P6 (14:00-14:50), P7 (14:50-15:40), P8 (15:40-16:30).
- Labs: Default 2 consecutive periods (100 min). Exactly one primary teacher per lecture or lab slot in v1.
- Sub-group assignment: For lab splits, batch students ordered alphabetically by name; first half assigned to G1, second half to G2. Students without a sub-group are omitted from lab rosters and flagged.
- Quiz-attendance integration: Passively linked with teacher control. Attempts are always captured; evaluation marks countedScore to 0 with voidReason ATTENDANCE if the student was marked absent.
- Development focus: Year 1 batches and students initially. Batch `ME202` mapped to `GROUP_1`.

## Calendar Days & One-Day Overrides (Task A6 Decisions)
- Creation Date Bounds: Past dates are allowed if and only if no attendance sessions exist in scope.
- Reason: Optional for both calendar days and overrides (can be blank or omitted).
- Calendar Day Scopes: `ALL` (entire college), `BATCH_GROUP` (`GROUP_1` or `GROUP_2`), and `BATCHES` (array of batch IDs).
- Calendar Day Types: `HOLIDAY` (all lectures in scope cancelled with reason `HOLIDAY`), `NO_CLASSES` (cancelled with reason `HOLIDAY`), `SHORTENED` (cancelled for periods strictly after `shortenedAfterPeriod` with reason `SHORTENED_DAY`).
- Restoring on Removal: Removing a CalendarDay restores lectures cancelled due to that day (`HOLIDAY` or `SHORTENED_DAY`) by regenerating them from the active weekly timetable pattern, leaving lectures cancelled for other reasons or overrides intact.
- One-Day Overrides: Support change teacher, change subject, swap two lectures of the same batch and date, move a lecture to a free period, cancel a lecture, add an extra lecture (source `EXTRA`), and revert a batch and date to the weekly pattern.
- Overrides Attendance Protection: Lectures with attendance sessions cannot be cancelled, swapped, or moved. Their teacher or subject can be changed.
- Overrides Conflict Validation: Teacher clock-time overlap across batch groups and batch period collisions must be strictly checked and rejected with `CONFLICT`.

## Timetable Import (Task A7 Decisions)
- Day & Date Formats (I5): Flexible day parsing supports Mon-Fri, Monday-Friday, or numbers 1-5. Date parsing supports ISO (YYYY-MM-DD) and DD-MM-YYYY formats.
- Concurrent Labs: Two separate rows with the same batch, day, and period, specifying `sub_group` 'G1' and 'G2' respectively.
- Pre-existing Subjects: Subjects referenced in the import must already exist in `academic-service`. Unknown subject codes are rejected during validation (no implicit subject creation).
- Architecture & Safety: Follow the staged import pattern established in `user-service` (`ImportJob` and `ImportRow` in the `academic` schema, statuses `UPLOADED`, `STAGED`, `COMMITTING`, `COMPLETED`, `CANCELLED`; rows `VALID`, `ERROR`, `REMOVED`; 5 MB file size limit, max 5,000 rows, formula evaluation disabled, privacy purge after configurable days). Admin audited.
- Batch Atomicity on Commit: Rows are grouped by batch. For each batch, a new Timetable version is created with its slots and activated from `effective_from`, ending any previous active timetable for that batch on `effective_from - 1 day`, and triggering lecture generation. If a batch has any error rows, that batch is skipped as a whole.

## Domain Model Fixes Round 1 (Tasks B0-B9 Decisions)
- Branch & Home Department: A Branch represents an academic programme (CSE, ECE, ME, CE, ...). It belongs to user-service with unique uppercase code, name, status, and an optional `homeDepartmentId` foreign key to Department. It does NOT belong to a year.
- Department Meaning: Departments are academic departments of the college (Computer Science, Mathematics, Mechanical, etc.). They employ teachers and own subjects.
- Cluster & Year: A Cluster belongs to one academic year (years 1 to 4, max configurable). Cluster display label is "Name (Year N)".
- Batch Year Derived: `Batch.year` is strictly derived from its associated `Cluster.year`. Year is rejected on batch creation/update input. Mismatched batches have cluster year win.
- Batch Groups as Managed Records: `BatchGroup` is a dynamic database entity managed by super admins (unique case-insensitive name, status). Hardcoded enum `BatchGroup` (GROUP_1, GROUP_2) is removed. Bell schedules are keyed by `batchGroupId` UUID. Lunch position is a marker on a bell period, not hardcoded text. If a batch is moved to another group while having an active timetable, lecture generation flags the timetable for review.
- Deactivation Policy: Soft deactivate/reactivate everywhere (ACTIVE/INACTIVE), no hard deletes. Within-service dependants block deactivation (Department checks active teachers, Branch checks active batches, Cluster checks active batches, BatchGroup checks active batches, Batch checks active students). Inactive references rejected on create/update.
- Subjects: Owned by a Department (`departmentId` plain UUID plus snapshot `departmentCode`, `departmentName`). A subject belongs to exactly one department. The subject `color` field is removed everywhere; frontend derives color dynamically from subject code. Existing subjects with null department stay null; new subjects require department.
- Teachers: Must belong to a Department (`departmentId` foreign key in user-service). Existing teachers may have null department until edited; new teachers require department. No constraint forcing subject department to match teacher department.
- Imports: Teacher import requires `department_code` for new teachers. Timetable import requires `subject_department_code` for new subjects. Batch structure check endpoint reports structural integrity issues.