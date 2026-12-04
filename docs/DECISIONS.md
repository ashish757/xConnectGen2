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
- Local development uses an installed PostgreSQL; production/containerized deployment definitions also exist in `docker-compose.yml` + `docker/` (Nginx reverse proxy, multi-stage backend Dockerfiles, schema init SQL). Secrets stay in git-ignored `.env` files; only `.env.example` is committed.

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
- Global institutional DaySettings (`firstLectureStart`, `lectureMinutes`, `lunchMinutes`, `lecturesPerDay`, `shortBreaks: ShortBreakConfig[]`, plus deprecated fallback fields `breakAfterPeriod`, `breakMinutes`) define college schedule parameters.
- Each timetable specifies its own `lunchAfterPeriod` (1 to lecturesPerDay - 1). Period times are computed dynamically via `calculateAllPeriodTimes(daySettings, lunchAfterPeriod)`.
- **Student Section Partitions:** Beyond legacy `G1`/`G2` (`Student.subGroup`), batches support arbitrary named partitions in `users.student_sections` (`partition`, `code`, e.g., `LAB:G1`, `ELECTIVE:DV1`). Timetable slots and generated lectures index this via `subGroupKey` (`ALL`, `LAB:G1`, `<PARTITION>:<CODE>`), and attendance rosters filter accordingly.
- **Multi-Period Block Lectures:** Slots with `durationPeriods` (1 to 4) generate linked `Lecture` rows sharing `blockId`, `blockIndex` (1..N), and `blockSize`.
- Teacher clashes are detected by clock-time overlap, not period number, backed by a PostgreSQL exclusion constraint.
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
- Institutional schedule: 08:50 to 16:30 IST. 8 periods of 50 minutes each. Morning break 10:30–10:40 (10 min after period 2). Lunch break 50 min.
- Period times are calculated dynamically via `calculateAllPeriodTimes(daySettings, timetable.lunchAfterPeriod)`.
- Timetables with `lunchAfterPeriod = 4`: P1 (08:50-09:40), P2 (09:40-10:30), Break (10:30-10:40), P3 (10:40-11:30), P4 (11:30-12:20), Lunch (12:20-13:10), P5 (13:10-14:00), P6 (14:00-14:50), P7 (14:50-15:40), P8 (15:40-16:30).
- Timetables with `lunchAfterPeriod = 5`: P1 (08:50-09:40), P2 (09:40-10:30), Break (10:30-10:40), P3 (10:40-11:30), P4 (11:30-12:20), P5 (12:20-13:10), Lunch (13:10-14:00), P6 (14:00-14:50), P7 (14:50-15:40), P8 (15:40-16:30).
- Labs: Default 2 consecutive periods (100 min). Exactly one primary teacher per lecture or lab slot in v1.
- Sub-group assignment: For lab splits, batch students ordered alphabetically by name; first half assigned to G1, second half to G2. Students without a sub-group are omitted from lab rosters and flagged.
- Quiz-attendance integration: Passively linked with teacher control. Attempts are always captured; evaluation marks countedScore to 0 with voidReason ATTENDANCE if the student was marked absent.
- Development focus: Year 1 batches and students initially. Batch `ME202` mapped to `GROUP_1`.

## Calendar Days & One-Day Overrides (Task A6 Decisions)
- Creation Date Bounds: Past dates are allowed if and only if no attendance sessions exist in scope.
- Reason: Optional for both calendar days and overrides (can be blank or omitted).
- Calendar Day Scopes: `ALL` (entire college), `BATCH_GROUP` (optional branch subgroup), and `BATCHES` (array of batch IDs).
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

## Institutional Day Timings, Per-Timetable Lunch & Branch Subgroups (Fixes Round 2, Tasks D1–D4)

### 1. Institutional Day Timings (`DaySettings`)
- Institutional bell schedules (`BellSchedule` / `BellPeriod`) are completely removed from the domain model.
- College schedule parameters are stored as a single institutional configuration row in `academic.day_settings`:
  - `firstLectureStart` (e.g. '08:50', 24-hr IST)
  - `lectureMinutes` (e.g. 50 mins, range 20–120)
  - `breakAfterPeriod` (e.g. period 2, range 1–6)
  - `breakMinutes` (e.g. 10 mins, range 0–60)
  - `lunchMinutes` (e.g. 50 mins, range 10–120)
  - `lecturesPerDay` (e.g. 8 lectures, range 1–12)
- Updates to `DaySettings` require an apply-from date (`applyFrom`, default tomorrow, never past). The system validates teacher clock-time overlap across all active lectures from `applyFrom`; conflicts refuse the update with the full conflict list.

### 2. Per-Timetable Lunch Break (`Timetable.lunchAfterPeriod`)
- Lunch is an attribute of the weekly timetable, not of a batch group or bell schedule.
- `Timetable.lunchAfterPeriod` is an integer specifying after which period lunch occurs (typically 4 or 5; valid range `1` to `lecturesPerDay - 1`).
- Different batches—even within the same branch or subgroup—can have different lunch break positions.
- Changing `lunchAfterPeriod` requires an apply-from date and performs teacher conflict checks against upcoming scheduled lectures before regenerating future lectures.

### 3. Pure Period Time Calculation (`calculateAllPeriodTimes`)
- Period start and end times are never stored as static records. They are derived purely on demand:
  `calculateAllPeriodTimes(settings: DaySettingsConfig, lunchAfterPeriod: number): PeriodTimeRange[]`
- Period times proceed sequentially from `firstLectureStart`, inserting morning break after `breakAfterPeriod` and lunch break after `lunchAfterPeriod`.
- Shared identically across backend (`academic-service`), gateway (`admin-gateway`), and frontend (`admin-web`) via `@xconnect/contracts`.

### 4. Branch Subgroups & Optionality
- Batch groups represent academic subject-rotation cohorts within a branch, created optionally by the super admin (`users."BatchGroup".branchId`).
- Subgroups are optional per branch:
  - Branches with many batches (e.g. CSE with 30 batches) create subgroups (e.g. Group 1, Group 2) to rotate lab and theory subjects.
  - Branches with few batches (e.g. Mechanical with 3 batches) do not need segregation; super admins create no subgroups for the branch.
- Batches in unsegregated branches have `batchGroupId = null`. In the UI, they display an "Unsegregated" badge and have unrestricted access to all active subjects.

### 5. Group Subject Lists & Slot Subject Rule
- Subgroup offerings are stored in `academic.group_subjects` (`batchGroupId`, `subjectId`).
- Super admins manage group lists via `/admin/group-subjects` (add, atomically replace, or atomically swap between two groups with audit logging).
- **The Slot Rule:** Adding or updating a slot on a timetable whose batch has a `batchGroupId` strictly requires the subject to be in the group's subject list. Violations return error code `SUBJECT_NOT_IN_GROUP`.
- Unsegregated batches (`batchGroupId = null`) are not restricted by this rule.
- Existing slots that violate new group rules remain intact but are reported via `academic.group-subjects.invalid-slots-report` for review in the admin banner.

### 6. Shared Pickers
- **Faculty Selection:** Shared `TeacherSelect` component with automatic department filtering based on the subject's owning department, plus a toggle to show all teachers across the institution.
- **Subject Selection:** Unified subject picker restricted to group subjects when segregated (with an inline "+ Add to this group's subjects" quick action and link to group subjects management), or showing all active catalog subjects when unsegregated.

### 7. Automated Timetable Slot & Lecture Synchronization
- **Zero-Manual-Action Architecture:** There is NO manual "Apply to Lectures" or sync button on the admin timetable UI. Whenever an ACTIVE timetable is modified—whether adding a slot (`addSlot`), updating a slot (`updateSlot`), removing a slot (`removeSlot`), bulk replacing all slots (`replaceAllSlots`), or activating a draft timetable (`setStatus -> ACTIVE`)—the system automatically triggers background lecture synchronization via `LectureGenerationService.applyTimetableFrom`.
- **Dynamic Dependency Resolution:** In NestJS, circular references between `TimetableModule` and `LectureModule` are resolved safely via `ModuleRef` dynamic provider resolution (`getLectureGenService()`), guaranteeing reliable execution without circular bootstrap deadlocks.
- **Safe Exclusion-Constraint-Aware Ordering:**
  - PostgreSQL enforces a strict exclusion constraint:
    `no_overlapping_teacher_scheduled_lectures EXCLUDE USING gist (teacherId WITH =, tstzrange(startsAt, endsAt, '[)') WITH &&) WHERE (status = 'SCHEDULED')`.
  - In `applyTimetableFrom`, existing lectures on that date that are no longer part of the desired timetable pattern must be **cancelled first** (`status = CANCELLED`, `cancelReason = PATTERN_CHANGE`).
  - Cancelling outdated lectures first frees the teacher's schedule on those time intervals. Only then are desired new or updated slots created or refreshed.
  - This prevents `23P01 (exclusion constraint violation)` errors when slots change rooms, teachers, or subgroup partitions (e.g. converting a lab partition to a whole-batch lecture).
- **Protection of Overrides and Attendance:** Lectures with existing attendance sessions or source `OVERRIDE` / `EXTRA` are never touched or cancelled by the automated synchronization.

### 8. Multi-Period Slots & Break Spanning Rules
- **Short Break vs. Lunch Break Rules:**
  - Multi-period regular lectures (`SlotKind.LECTURE`, duration >= 2 periods) **are explicitly permitted** to span across the morning short break (e.g. 10-minute break between Period 2 and Period 3).
  - Multi-period lab sessions (`SlotKind.LAB`, duration >= 2 periods) **are strictly prohibited** from spanning across short breaks (labs require continuous, unbroken laboratory work).
  - **Neither `LECTURE` nor `LAB` slots may ever span across the lunch break.** A lecture or lab cannot start before lunch and continue after lunch.
- **Enforcement Across Stack:**
  - Backend validation in `TimetableConflictService.resolveSlotTimes` and `ImportValidatorService`.
  - Frontend validation and visual grid layout helpers in `timetableLayout.ts`.
  - Test suites enforce this distinction (`timetable-conflict.service.spec.ts` and `timetableLayout.spec.ts`).

### 9. Faculty Portal Timetable & Attendance Experience
- **Intraday Attendance Marking:** Teachers are permitted to mark attendance for their assigned lectures at **any time** on the lecture's calendar date (Asia/Kolkata). Marking is not restricted by period start or end times (e.g., morning lectures can be marked in the afternoon, or vice versa).
- **Future Dates Safeguard:** Attendance marking is strictly prohibited for any future calendar date (`lectureDate > todayDateStr`). In the Faculty Portal Timetable UI:
  - Future lecture cards are non-clickable and disabled.
  - The cursor remains `default` (no pointer).
  - A descriptive tooltip informs the faculty: `"Attendance cannot be marked for future schedules"`.
  - Clicking on a future lecture card does not navigate away to `/teacher/attendance/:id` and never triggers 404 or error screens.
- **Past Date Backdating Limit:** Unmarked past lectures can be marked up to the institutional backdating policy limit (configurable in `AttendancePolicy`, default 30 days).
- **Same-Day Edit Lock:** Once marked, teachers can edit attendance until 23:59:59 IST of the day it was first marked. Afterward, the session locks and can only be amended by super admins with mandatory audit reasoning.
- **Block Lecture Integration:** Multi-period lectures (e.g., 2 consecutive periods) share a single `blockId` with `blockIndex` and `blockSize`, enabling teachers to take attendance once for the entire block session.

### 10. Audit Logging & Identity Schema Compatibility
- The `AuditService` in `academic-service` writes audit entries atomically with data masking.
- When resolving actor identity across different RPC contexts, `actorRole` is safely extracted using `input.actor.role || (input.actor as any).roles?.[0] || 'SYSTEM'`, ensuring type-safe persistence and eliminating schema mismatch crashes.

## Question Bank, Quiz Copy Integrity, Math Authoring & Draft Scheduling (Task F1–F6 Decisions)

### 1. Centralized Question Bank & Visibility Model
- Questions are created and maintained in a centralized Question Bank (`quiz.bank_questions` and `quiz.bank_options`), not inside individual quizzes.
- Questions are scoped by Subject (`subjectId`, `subjectCode`, `subjectName`) and Syllabus Unit (`unit` between 1 and 5 enforced by database CHECK constraint).
- Visibility is `PRIVATE` (default; visible only to author) or `SHARED` (visible to all faculty for quiz authoring; editable only by author).
- Author identity (`authorTeacherId`, `authorName`) is snapshotted to attribute contribution.
- Deletions are soft-archived (`status = 'ARCHIVED'`) to ensure historical references remain discoverable.

### 2. Standalone Copy Integrity & Dual Authoring Compatibility
- Adding a bank question to a quiz copies the question text, `imageUrl`, and all options into the quiz's `Question` and `Option` tables in one atomic transaction.
- `Question.bankQuestionId` is a nullable foreign key pointing to `BankQuestion(id)` with `ON DELETE SET NULL`.
- Edits or archival of bank questions NEVER mutate existing quizzes, historical attempts, or student scorecards.
- Quizzes support adding questions from bank (`POST /quizzes/:id/questions/from-bank`), removing questions (`DELETE /quizzes/:id/questions/:questionId`), and reordering (`POST /quizzes/:id/questions/reorder`).
- **Implementation Note:** For backwards compatibility and inline authoring flexibility, direct quiz question endpoints (`POST /quizzes/:id/questions`, `PATCH /quizzes/:id/questions/:questionId`, `PUT /quizzes/:id/questions`) remain active in `quiz-service`, `gateway`, and `QuizModal.tsx` alongside the Question Bank workflow.

### 3. Draft vs. Schedule Lifecycle & Quiz Options
- `Quiz.startsAt`, `Quiz.durationMinutes`, and `Quiz.endsAt` are nullable in the database.
- A database CHECK constraint guarantees that any quiz whose status is not `DRAFT` must have all three scheduling columns populated:
  `CHECK ("status" = 'DRAFT' OR ("startsAt" IS NOT NULL AND "durationMinutes" IS NOT NULL AND "endsAt" IS NOT NULL))`
- Saving as Draft allows creating and structuring a quiz without a scheduled date or duration.
- Scheduling (`POST /quizzes/:id/schedule`) requires:
  1. Start time >= 2 minutes in the future (India Standard Time).
  2. Duration between 1 and 300 minutes.
  3. At least 1 question assigned to the quiz (`NO_QUESTIONS`).
  4. Matching calendar date if linked to a lecture (`QUIZ_LECTURE_MISMATCH`).
- A scheduled quiz can be returned to draft before it starts (`POST /quizzes/:id/unschedule`).
- `Quiz` includes `shuffleQuestions` (default `true`), `shuffleOptions` (default `true`), and `showImmediateResult` (default `true`).

### 4. Quiz Delivery: Stored Per-Attempt Shuffle & Content Cache (Task G1 Complete, G2 Pending)
- **Stored Per-Attempt Shuffle (`shuffle.util.ts`):** On attempt creation (`quiz.student.start`), `generateAttemptOrders` executes an unbiased Fisher-Yates shuffle using Node's `crypto.randomInt` (respecting `shuffleQuestions` and `shuffleOptions`), storing `questionOrder` and `optionOrder` (JSONB) on `Attempt` in the same transaction. Concurrent starts collide on `@@unique([quizId, studentId])` (`P2002`) and return the persisted attempt & order unchanged.
- **Student-Safe Projection & Teacher Inspection:** Student payloads renumber questions/options `1..N` / `1..M` and strip `isCorrect` and original positions. Grading and key correction operate by question/option UUIDs, unaffected by presentation order. Teachers view aggregate analytics in original authoring order and can inspect a student's exact presented order read-only via `GET /quizzes/:id/students/:studentId/attempt-view`.
- **Quiz Content Cache (Task G2 — Designed, Not Yet Implemented):** Per `docs/QUIZ_DELIVERY.md`, a single-flight in-memory `QuizContentCache` (abstracted behind an interface so Redis can replace it later) and response compression remain pending for Task G2.

### 5. Media Uploads (Quiz & Question Images)
- Image uploads are implemented via `UploadModule` in `apps/gateway` (`POST /upload/image`, max 10 MB, `TEACHER` / `SUPER_ADMIN`). Images upload to Cloudinary when `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are configured, falling back to local server disk (`uploads/quiz-images/`) served publicly at `GET /uploads/quiz-images/:filename`.

### 6. Math Authoring Tools & KaTeX Rendering
- Math is stored as Markdown with LaTeX (inline `$...$`, block `$$...$$`).
- Formula authoring tools (symbol palette in `UnifiedQuestionEditor.tsx` covering algebra, Greek letters, calculus, relations/sets, chemistry, plus LaTeX paste auto-wrapping) and live preview are provided in the question editor.
- Formulas are rendered safely across all views (Question Bank, Add to Quiz selector, Quiz Preview, Student Attempt screen, and Results) via `MathText` using bundled KaTeX + `mhchem` with `trust: false`, `maxSize: 50`, `maxExpand: 100`, `output: 'htmlAndMathml'`, and inline error fallback handling.
- Raw HTML in questions and options remains forbidden.

### 7. Subject Catalog & Timetable Prioritization
- Academic catalog subject listing (`academic.catalog.subjects.list`) accepts `teacherId`.
- Active timetable slots are checked to tag `taughtByMe: true`.
- Subjects taught by the teacher are sorted first, followed alphabetically by code.