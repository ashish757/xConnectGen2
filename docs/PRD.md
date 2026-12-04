# College Quiz Platform: Product Requirements Document

Version 1.0 draft, 19 October 2026. Scope: backend and frontend for the first release (quizzes), designed to grow into a college management system.

## 1. Overview

A web application for running timed, in-class-style quizzes in a single college across many batches. A teacher creates a quiz for one batch (or one sub-group of a batch), students attempt it on their phones or laptops within a fixed time window, and results are graded automatically. A super admin (the developers) manages all accounts and batches until a management role is introduced later.

The system is built as a Turborepo monorepo with a NestJS backend split into a public API Gateway, a separate Admin Gateway and three microservices (Auth, User, Quiz) using Nest's microservice support, one PostgreSQL database accessed through Prisma, and two React web clients (one for students and teachers, one for the super admin). A mobile client and Redis are planned later. Since the first draft, the scope has grown to include an Academic Service (timetable and attendance) and a link between attendance and quizzes. These are specified in Part C; where Part C conflicts with an earlier section, Part C wins.

## 2. Goals and non-goals

**Goals for v1**

- Reliable, fair, server-timed quizzes for 70 students per batch, with 3 to 5 batches at once typically and 10 batches (700 students) as the worst case.
- Secure account handling: forced password reset, OTP recovery, short-lived tokens, strict authorization.
- Phone-first quiz-taking experience with automatic saving of answers.
- Bulk account and batch setup by the super admin from CSV or Excel files.
- A skeleton that makes adding future services (attendance, announcements, management) a repeatable routine.

**Non-goals for v1**

- Negative marking, per-question custom marks, subjective questions, multiple attempts. (Question Bank was delivered in Phase 2.5).
- Anti-cheating measures (tab detection, full-screen, etc.): deferred, but the design must not block them.
- Multiple colleges, management role, announcements. (Attendance, the timetable and the quiz-attendance link were first listed here and are now in scope: see Part C.)
- WebSockets and Redis.
- Mobile client.
- A full-featured super admin panel in the first release (the design includes a separate admin web app, built after the backend admin endpoints; see sections 11 and 12).

## 3. Roles

| Role | Who | Can do |
| --- | --- | --- |
| Super admin | The 3 to 4 developers | Create and edit everything: batches, departments, clusters, students, teachers; run imports; see all quizzes. Not publicly visible or self-registerable. Uses a separate admin web app and admin gateway. |
| Teacher | College staff | Create and manage their own quizzes for any batch; view results of their own quizzes; change answer keys after a quiz closes. |
| Student | College students | See quizzes for their batch, attempt live quizzes, view their own outcome. |

A user has exactly one role in v1. The management role will be added later as a new role value.

## 4. Academic structure

The college's structure, as described, is modelled as follows.

- **Department**: for example CSE, ECE, Data Science, AIML, IT.
- **Year**: first, second, third.
- **Cluster**: a division of batches within a year (Cluster 1, 2, 3; the number varies). Clusters are year-scoped.
- **Batch group (Branch Subgroups)**: Optional groupings within a branch (e.g. Group 1, Group 2 in large departments like CSE with 30 batches; omitted in smaller departments like Mechanical with 3 batches). When configured for a branch, each subgroup has a curated group subject list that rotates between semesters. Batches assigned to a group are restricted to that group's subjects in their timetable. Batches in branches without subgroups have `batchGroupId = null` (unsegregated) and enjoy unrestricted subject selection. Batch groups do not dictate bell schedules or lunch timings.
- **Sub-group (G1 / G2)**: a split within a batch, mainly for labs. Each student carries a sub-group value, which may be empty.

Rules:

- A student belongs to exactly one batch.
- The super admin creates and renames batches and assigns students to them.
- Batch year is an editable attribute, so promoting a batch to the next year is an edit, not a new batch (see open question 3).
- A quiz targets one batch and, optionally, one sub-group of it. The default is the whole batch.

## 5. Key user flows

**5.1 First login (student).** The student enters their admission number and phone number (the default password). The system detects that a password reset is required and forces them through a new-password screen before anything else. Afterwards they log in with admission number and their new password.

**5.2 First login (teacher).** The teacher logs in with their email and a temporary password shared by the admin, then must set a new password.

**5.3 Forgot password.** The user enters their admission number (student) or email (teacher). An OTP is sent to the college-provided email on record. After entering the OTP they set a new password. All existing sessions are invalidated.

**5.4 Teacher creates a quiz.** The teacher creates questions beforehand in the centralized Question Bank (with subject, unit 1–5, visibility, and math tools). When creating a quiz, the teacher chooses the batch (and optional lecture link), and selects between saving as a **Draft** (no time or duration needed) or **Scheduling** (requires future IST start time, duration, and at least one question). In the quiz editor, questions are imported from the Question Bank via the "Add questions" dialog filtered by subject and unit; questions are standalone copies and can be reordered or removed.

**5.5 Student attempts a quiz.** The student sees the quiz on their dashboard. During the live window they open it, and the server records the attempt start. They answer in any order, each answer saves automatically, and the countdown always ends at the quiz's fixed end time. They can submit early; otherwise the attempt is finalised automatically at the end.

**5.6 Teacher reviews and corrects.** After the quiz closes, the teacher sees the results for their quiz. If a question's answer key is wrong, they change the correct option and all scores are recalculated.

**5.7 Cancellation.** A teacher can cancel a live or scheduled quiz. Its data is kept, but it is no longer attemptable and produces no results.

## 6. Quiz rules

**Lifecycle states**

- **Draft**: created without requiring start time, duration, or questions. Only visible to the owner teacher; fully editable.
- **Scheduled**: published with stored status PUBLISHED, requires a start time at least 2 minutes in the future (IST), a duration (1–300 minutes), and at least one question. Visible to the target students as upcoming. A scheduled quiz can be rescheduled or returned to draft status prior to its start time.
- **Live**: between start time and end time. Read-only. Attemptable.
- **Closed**: after the end time. Read-only and not attemptable. Only the answer key can be changed, through a dedicated action.
- **Cancelled**: terminal. Data retained, no results.

Scheduled, Live and Closed are determined by comparing the server's current time with the quiz's start time and end time (end = start + duration), not by a flag that a job flips, so the state is always correct even if a background job is late.

**Questions**

- Single-correct multiple choice with 2 to 4 options (two options covers true/false).
- Question text and option text are Markdown with LaTeX math and fenced code blocks.
- Images are supported by embedding an image URL in the Markdown, once file storage is in place (see 9.8).
- Every question is worth 1 mark. No negative marking.
- Exactly one correct option per question. Questions are authored in the Question Bank and imported into quizzes as immutable copies. A quiz needs at least one question to be scheduled.

**Attempts**

- One attempt per student per quiz.
- Fixed window: everyone's attempt ends at the quiz's end time, regardless of when they start. A student who joins late simply has less time.
- Students navigate freely between questions.
- Students never receive correct answers, in any API response.

## Part A: Backend

## 7. Architecture

**Components**

- **API Gateway** (NestJS HTTP app): the public entry point for students and teachers, with no admin routes. Verifies the access token, applies rate limiting, validates request bodies, and forwards calls to the services as messages. Aggregates health checks.
- **Auth Service** (NestJS microservice): owns credentials, login, token issuing and refresh, password reset and OTPs.
- **User Service** (NestJS microservice): owns user profiles for students and teachers, departments, clusters, batches, and the import pipeline.
- **Quiz Service** (NestJS microservice): owns quizzes, questions, attempts, answers, grading and results, and the link from a quiz to a timetable lecture (see Part C).
- **PostgreSQL** with Prisma. One database for now; each service owns its own tables.

* **Academic Service** (NestJS microservice, TCP port 4004, Postgres schema academic): owns subjects, timetables, the lecture calendar (holidays and one-day changes) and attendance. See Part C.

- **Admin Gateway** (separate NestJS HTTP app): the entry point for super admins only. It runs on its own port and domain, serves only admin routes, and talks to the same services. See Admin access below.

**Transport.** Services are created as Nest microservices and talk to the gateway through Nest's client proxy. Start with TCP so health checks and basic wiring are quick to verify, then switch to Redis or gRPC later; message names and payload types live in a shared contracts package so the swap does not touch business code.

**Service independence rules**

- Each service reads and writes only its own tables. Other services ask through messages.
- No database foreign keys across services. Other services' identifiers (user id, batch id, teacher id) are stored as plain values.
- The Quiz Service needs to know a student's batch to decide eligibility. It asks the User Service when an attempt starts or a dashboard loads, with a short in-memory cache.
- The Auth Service keeps its own credential record with the login identifier (admission number or email), the user id and the role. The User Service creates it through a message when an account is created. This small duplication is deliberate and keeps login independent of the User Service.

**Shared library.** A common package holds the role guard and decorators, DTO validation helpers, the logging interceptor, error types and the contracts. Services trust the gateway for identity: the gateway forwards the verified user id and role inside each message, and the services enforce role and ownership rules on top. Services must never be reachable from outside the private network.

**Admin access.** Super admin power is exposed through its own entry point instead of routes on the public gateway. The Admin Gateway can be restricted by IP or VPN, applies stricter login rules (two-factor authentication recommended, shorter sessions), and the public gateway contains no admin routes at all. The admin logic is not a separate service: each admin operation is written in the service that owns the data (student, teacher and batch operations in the User Service, quiz operations in the Quiz Service), in dedicated admin handlers that re-check the super admin role. Super admin accounts live in the Auth Service with their own role value, so there is a single login system. The Admin Gateway is added in Phase 1, when the first admin endpoint is needed, and reuses the shared guards, contracts and logging packages.

**Health.** Each service exposes a basic health check, and the gateway exposes an aggregate health endpoint that reports the state of all three.

## 8. Data model (logical)

**Auth Service**

- Credential: id, user id, login identifier, role, password hash, must-reset flag, status, last login.
- Refresh session: id, user id, hashed token, expiry, rotated-from, revoked flag, device info.
- OTP request: id, user id, hashed OTP, expiry, attempts, used flag.

**User Service**

- Department: id, name, code.
- Cluster: id, year, name.
- Batch: id, code (for example CSE11), year, cluster id, department id, batch group, status.
- Student profile: user id, admission number (unique), name, phone, college email, batch id, sub-group, status.
- Teacher profile: user id, name, email (unique), employee id (optional), status.
- Import job and staged rows: id, uploader, file name, status, per-row data, per-row errors.
- Admin audit entry: who, what changed, before and after, when.

**Quiz Service**

- Quiz: id, title, owner teacher id, batch id, sub-group (nullable), start time, duration, state flag (draft, published, cancelled), created and updated times.
- Question: id, quiz id, position, text (Markdown).
- Option: id, question id, position, text (Markdown), is-correct flag.
- Attempt: id, quiz id, student id, started at, submitted at, finalised flag, final score (cached).
- Answer: attempt id, question id, selected option id, updated at. Unique on attempt and question.
- Key change log: quiz id, question id, old option, new option, changed by, changed at.

Indexes: attempt by quiz and student (unique), answer by attempt and question (unique), quiz by batch and start time, quiz by owner.

## 9. Backend functional requirements

### 9.1 Authentication and sessions

- Login accepts an identifier and password. Students use their admission number; teachers and super admins use their email.
- Passwords are hashed with a modern slow hash (Argon2id). The initial password for a student is their phone number, stored only as a hash and flagged must-reset. Teachers receive a temporary password, also flagged must-reset.
- While must-reset is set, the only action allowed is setting a new password. The new password must meet a minimum policy and differ from the initial one.
- Access token: short-lived (around 10 to 15 minutes), carries user id and role, verified at the gateway.
- Refresh token: long-lived, delivered only in an httpOnly, secure, same-site cookie, stored server-side hashed, rotated on every use with reuse detection (a reused token revokes the whole session family).
- Logout revokes the refresh session. Password change or reset revokes all sessions.
- Login attempts are rate limited per identifier and per IP, with progressive backoff after repeated failures.
- Error messages never reveal whether an identifier exists.

### 9.2 Password reset by OTP

- A request sends a 6-digit OTP to the college email on record. The response to the request is identical whether or not the account exists.
- OTPs are stored hashed, expire in about 10 minutes, allow a limited number of wrong attempts, and are single-use. Requests are rate limited per account.
- Email sending sits behind a provider interface so the delivery service (SMTP, SES, Azure) can be chosen later.

### 9.3 User and batch management (super admin)

- Create, edit, deactivate and list departments, clusters and batches.
- Create, edit, deactivate and list students and teachers, and assign students to batches and sub-groups.
- Every admin change is written to the audit log.
- Editing is done through validated, per-entity admin endpoints, not raw table access. This gives the same power with validation and an audit trail, which matters for a system holding student data.

These operations are implemented as admin handlers in the User Service and are reachable only through the Admin Gateway.

### 9.4 Bulk import

Import is a staged pipeline:

1. Upload a CSV or Excel file with a declared type (students or teachers).
2. The server parses it and cleans it: trims whitespace, normalises phone numbers and emails, standardises batch codes, detects duplicates inside the file and against existing records.
3. Rows are stored as staged rows with row-level validation errors (missing fields, unknown batch code, duplicate admission number).
4. The super admin reviews the staged table (in v1, through the API response; in the admin panel later) and fixes or removes bad rows.
5. On confirmation, valid rows are inserted in one transaction. The operation is idempotent by admission number (students) or email (teachers) so re-running a file does not create duplicates.
6. The result is a summary of inserted, updated and rejected rows.

Creating a student account triggers creation of the matching credential in the Auth Service with the phone-number default password.

### 9.5 Question Bank and Quiz Authoring

- **Question Bank**:
  - Centralized repository of questions categorized by academic subject and unit (Unit 1 to 5).
  - Owned by teachers (`authorTeacherId`), with visibility either `PRIVATE` (default, visible only to author) or `SHARED` (usable by all faculty in the institution).
  - Subject lookup prioritizes subjects taught by the faculty based on active timetable slots (`taughtByMe`).
  - Authoring includes rich math formula tools: visual editor, categorized symbol palette, direct LaTeX typing, and live rendering with KaTeX.
  - Soft deletion / archiving preserves integrity for historical references.
- **Quiz Construction**:
  - Primary workflow adds questions from the bank via `POST /quizzes/:id/questions/from-bank`. Adding questions creates a full standalone copy of the text, `imageUrl`, options, and correctness flag with `bankQuestionId` tracked with `onDelete: SetNull`.
  - Existing questions in a quiz can be removed (`DELETE /quizzes/:id/questions/:questionId`) or reordered (`POST /quizzes/:id/questions/reorder`).
  - Direct quiz question authoring/editing endpoints (`POST /quizzes/:id/questions`, `PATCH /quizzes/:id/questions/:questionId`, `PUT /quizzes/:id/questions`) remain supported in the backend and `QuizModal` for inline compatibility.
  - Quiz options include `shuffleQuestions`, `shuffleOptions`, and `showImmediateResult` (all default `true`), plus stored per-attempt Fisher-Yates shuffling (`crypto.randomInt`) on `Attempt`.
  - Maximum 100 questions per quiz.
- **Draft vs. Schedule**:
  - Saving a draft does not require `startsAt` or `durationMinutes`.
  - Scheduling requires `startsAt` (>= 2 minutes in future), `durationMinutes` (1–300 mins), and `>= 1` question.
  - Scheduled quizzes can be returned to draft before they start via `POST /quizzes/:id/unschedule`.

### 9.6 Attempting

- A student can list quizzes for their own batch (and sub-group, where the quiz is targeted) in the states Scheduled, Live and Closed.
- Starting an attempt is allowed only while the quiz is Live, only for eligible students, and only once. The server creates the attempt on the first open and returns the questions without correct answers, the quiz's end time, and the current server time.
- Saving an answer sets the selected option for one question. It is accepted only while the attempt is open and before the end time plus a small configurable grace period (a few seconds) to absorb network delay.
- Submit finalises the attempt immediately. A repeated submit is harmless.
- The server never trusts client-side time.

### 9.7 Timer, finalisation and grading

- A background sweeper runs every few seconds. It finds closed quizzes with unfinalised attempts, finalises them, and computes scores. It is database-driven rather than relying on in-memory timers, so it survives restarts. When several instances run, row locking (skip-locked claims) ensures each attempt is handled once.
- Scores are computed from the student's stored selected options compared with the current answer key, and cached on the attempt.
- **Key correction**: after a quiz closes, the owner teacher can change the correct option of a question. In a single transaction the system records the change in the key change log, updates the question, and recomputes the scores of every attempt for that quiz with one set-based update. The action is idempotent.
- Results for a teacher: a list of students with admission number, name, score and submission time, plus the percentage who answered each question correctly. A CSV export is a candidate (open question 6).
- Results for a student: see open question 6; correct answers are never shown.

### 9.8 File storage (for question images)

Image uploads for questions and options are implemented in `apps/gateway` (`POST /upload/image`, max 10 MB, restricted to `TEACHER` and `SUPER_ADMIN`). When `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` are configured, images upload to Cloudinary; otherwise `UploadService` falls back to local disk (`uploads/quiz-images/`) served publicly at `GET /uploads/quiz-images/:filename`.

## 10. Non-functional requirements

**Load and performance**

- Design target: 700 students attempting at once (10 batches of 70), with 3 to 5 batches as the normal case.
- The worst moments are the quiz start (everyone opening at once) and the final seconds (everyone saving or submitting). Answer saves are single-row upserts on an indexed pair, which Postgres handles comfortably at this scale.
- The question payload of a quiz is identical for every student, so it can be cached in memory per quiz; Redis takes over that role later.
- Use database connection pooling and keep the gateway stateless so it can run as several instances.
- Phase 4 includes a load test simulating 700 concurrent students, including a thundering-herd start and a burst at the end.

**Reliability**

- No answer is lost because of a slow submit: every selection is saved as it is made.
- Background finalisation guarantees every attempt is scored even if the student's device vanished.
- Health checks for every service; structured logging with a request id carried across services.

**Security** (top priority)

- HTTPS only, HSTS, secure headers, and CORS restricted to a configured list of origins from environment settings, not hardcoded.
- Strict request validation that rejects unknown fields; parameterised queries through Prisma.
- Authorization checked on every request: role, teacher-owns-quiz, student-in-batch. Never rely on hiding screens in the frontend.
- Rate limiting at the gateway, tighter on login, OTP and answer-save endpoints.
- Secrets only from environment configuration; none in the repository.
- Internal services on a private network, never exposed publicly.
- No passwords, OTPs or tokens in logs; phone numbers masked in logs.
- Audit logging for admin edits and key changes.
- Dependency vulnerability scanning in CI.
- The data includes students' phone numbers and emails, which are personal data. India's Digital Personal Data Protection Act applies in principle, so have the data handling reviewed before launch (this is a flag, not legal advice).

## Part B: Frontend

## 11. Frontend requirements

**Stack**: React with TypeScript, Vite, Redux Toolkit (with RTK Query for server data), React Router, shadcn/ui on Tailwind, react-hook-form with a schema validator, react-markdown with math and code-highlighting plugins and HTML sanitisation.

**Principles**

- Mobile-first layouts, working well on a narrow screen, scaling up cleanly to laptop. Large tap targets for answer options.
- Access token kept in memory only; the refresh cookie is handled by the browser. On a page reload the app silently refreshes the session.
- Role-based routing: separate route trees for student, teacher and (later) admin, with redirects for the wrong role.
- Accessibility basics: keyboard use, labels, sufficient contrast.

**Screens**

*Shared*

- Login: one form with an identifier field and password; label text adapts (admission number or email).
- Forced password reset: shown immediately after a first login; cannot be skipped.
- Forgot password: identifier, then OTP, then new password.

*Student*

- Dashboard: quizzes for my batch, grouped as Live, Upcoming and Past, with start time and duration. A Live quiz has a prominent button.
- Quiz attempt (see below).
- Quiz outcome: depends on open question 6.

*Teacher*

- Dashboard: my quizzes by state (Draft, Scheduled, Live, Closed, Cancelled), with a create button, and direct access to Question Bank. Scheduled quizzes display "Reschedule" and "Return to Draft" actions.
- Question Bank: List view with search, subject filter, unit multi-select filter (Units 1–5), "My Questions Only" toggle, and "Add Question" modal with symbol palette, visual equation tools, and KaTeX preview.
- Create/Edit quiz: select year, then batch (filterable by department and cluster), optional sub-group (whole batch by default), title, and When section with Draft or Schedule (IST) segmented toggle.
- Quiz Questions Manager: displays questions imported from the bank with "From Bank" badge, reorder actions, remove action, and "Add Questions from Bank" modal with subject filter, unit multi-select, and live counter.
- Quiz detail: summary, publish, cancel, and for closed quizzes the results table and the answer-key correction action with a confirmation that explains it will recalculate everyone's score.

*Super admin (separate admin web app)*

- Its own React app on its own domain, so students and teachers never download admin code. It shares UI components and the API client with the main web app through shared packages.
- Login with email, password and a second factor (recommended).
- Manage departments, clusters, batches, students and teachers: list, search, create, edit, deactivate, and assign students to batches and sub-groups.
- Import: upload a CSV or Excel file, review the cleaned rows in a table with row-level errors, fix or remove rows, confirm, then see the result summary.
- Audit log viewer for admin changes and answer-key corrections.

**Quiz attempt screen (the most critical screen)**

- Shows one question at a time with large options, a question palette (answered, unanswered), previous and next, and a submit button with a confirmation.
- A countdown based on the server's end time. At load the client computes the difference between its clock and the server's clock and corrects for it, and re-syncs periodically. The countdown is cosmetic; the server is the authority.
- Every selection is saved immediately with a small request; a status indicator shows Saved, Saving or Offline. Failed saves are retried automatically and queued in memory while offline, and the student is warned if unsaved answers remain.
- On reload or reconnect, the screen restores the student's saved answers from the server.
- At time zero the screen shows a closing state and moves to the outcome view.
- Markdown is rendered safely: raw HTML is not allowed and links open safely.

**State management**

- RTK Query for fetching and caching server data, with optimistic updates for answer selection.
- Redux slices for auth/session, the active attempt (answers, sync status, clock offset) and UI state.

## 12. Monorepo, delivery plan and open items

**Monorepo layout (npm workspaces with Turborepo)**

- apps: web (React, for students and teachers), admin-web (React, for super admins), gateway (public), admin-gateway (admin only), auth-service, user-service, quiz-service; a mobile app is added later.
- packages: common (guards, interceptors, errors, logging), contracts (message names and payload types), config (shared lint and TypeScript settings), ui (shared shadcn/ui components), api-client (typed API calls shared by both web apps), and the database schema package.
- One schema file per service, with each service's tables in its own Postgres schema, so a later split into separate databases is straightforward. Check Prisma's current support for multiple schemas in its documentation when setting this up.

**Phases**

- **Phase 0, skeleton**: monorepo, the gateway, the three services and the web app boot, shared packages wired, TCP transport, health check on each service and an aggregate health endpoint. No features.
- **Phase 1, identity**: Auth and User services, login, forced reset, OTP recovery, departments, clusters, batches, accounts, import endpoints, audit log, and the admin gateway that exposes the admin endpoints. The admin web app follows once those endpoints work.
- **Phase 2, authoring**: quiz CRUD, Markdown editor, lifecycle, teacher screens.
- **Phase 3, attempting and grading**: attempt flow, autosave, sweeper, scoring, results, key correction, student screens.
- **Phase 4, hardening**: load test at 700 concurrent students, security review, backups and monitoring plan, deployment once hosting is chosen.
- **Later**: management role, announcements, Redis, anti-cheating measures, mobile client.

**Assumptions made in this draft**

- One batch per student; one attempt per student per quiz.
- Scheduled quizzes are editable by the owner until they start.
- A short grace period is applied to saves arriving right at the end time.
- Answer-key correction is allowed only after a quiz closes.

**Open questions (please confirm or decide)**

1. Hosting (Azure or AWS), which decides the email provider, file storage adapter and deployment approach.
2. Whether batch groups (the electrical and electronics swap) should do anything in v1 beyond being stored.
3. How year promotion works each academic year: editing the batch's year (assumed here), or creating new batches.
4. Whether the admin web app must be ready before the first launch, or whether API-driven imports through the admin gateway are enough at first.
5. Whether super admin accounts should require two-factor authentication (recommended).
6. What students see after a quiz: their score only after it closes (recommended), score immediately after submit, or nothing until the teacher releases it. And what teachers need beyond the results table: per-question statistics and a CSV export.
7. Whether teachers may edit a published quiz before it starts, and whether the answer key may also be corrected while the quiz is still live.
8. Whether sub-group (G1/G2) should be a required column in the student import file.

## Part C: Academic operations (timetable, attendance, quiz link)

## 13. Scope and principles

This part adds the academic side of the college to the platform: a weekly timetable per batch, a day-by-day lecture calendar with holidays and one-day changes, production-grade attendance, and a rule that links quizzes to attendance. It is implemented by a new Academic Service. Everything in Parts A and B still applies, and the Quiz Service stays a separate service.

**Goals**

- Model the real college timetable: 8 lectures a day, two batch groups with different lunch positions, and labs split into G1 and G2.
- Let the super admin build and change timetables, and change a single day without touching the weekly pattern.
- Let teachers record attendance per lecture, only for lectures assigned to them, with controlled edits and a full history.
- Let students and teachers see attendance, statistics and timetables.
- Connect attendance to quizzes: absent students cannot attempt a quiz, and an absent student's quiz result counts as zero.

**Non-goals for this phase**

- Draft attendance and substitute-teacher attendance with approval (the design leaves room for them).
- Management role screens (the super admin acts as management for now).
- Leave application workflows (leave is only an attendance status), biometric or location-based attendance, and notifications to students or parents (a later announcements feature).
- Rooms, room clashes and exam timetables.

**Principles**

- The Academic Service owns timetable and attendance data. Batches, students and teachers stay in the User Service. The Academic Service stores their ids as plain values with display snapshots, and asks the User Service for rosters and lookups.
- Calendar-day logic always uses India Standard Time (Asia/Kolkata) and the server clock is the authority. Instants are stored in UTC.
- Every change to a timetable, a holiday or an attendance record is audited, and the attendance edit history is append-only.

## 14. College facts the system must model

- Classes run Monday to Friday. Saturday and Sunday are off.
- **Institutional Day Timings:** The college defines a single global day timing configuration (`DaySettings`): first lecture start time (e.g. 08:50), lecture duration (e.g. 50 mins), generalized short breaks (`shortBreaks: ShortBreakConfig[]`, e.g. 10 mins after period 2, plus deprecated fallback fields `breakAfterPeriod`/`breakMinutes`), lunch break duration (e.g. 50 mins), and total lectures per day (e.g. 8). All period clock times across the institution are dynamically calculated from this institutional configuration plus each timetable's individual lunch break position.
- **Per-Timetable Lunch Break:** Each weekly timetable specifies its own lunch break position via `lunchAfterPeriod` (typically after period 4 or period 5, but configurable to any period 1 to N-1). Batches from the same or different subgroups can have distinct lunch positions.
- Every batch has its own timetable (CSE15, CSE16 and so on each have one).
- A lecture is either a normal lecture for the whole batch (`subGroupKey = 'ALL'`), a lab for one sub-group (`G1` or `G2`), or a split across arbitrary named student section partitions (`users.student_sections` `partition` + `code`, encoded in `subGroupKey` as `<PARTITION>:<CODE>`). In a partitioned period, non-overlapping splits can have different teachers, subjects, and rooms at the same time.
- Each lecture has a subject (name and code), a teacher, a period number, and start and end times.

Batch groups are dynamic records created optionally per branch by super admins, not hardcoded enums.

## 15. Timetable data model

All of these live in the Academic Service.

- **DaySettings:** A single institutional configuration specifying `firstLectureStart`, `lectureMinutes`, `breakAfterPeriod`, `breakMinutes`, `lunchMinutes`, and `lecturesPerDay`. Period clock times are computed dynamically via `calculateAllPeriodTimes(daySettings, timetable.lunchAfterPeriod)`.
- **Subject:** code (unique), name, and owning department.
- **Timetable:** belongs to one batch. It has a name (for example the semester), an effective-from date, an optional effective-to date, a status (DRAFT, ACTIVE, ARCHIVED), and a mandatory `lunchAfterPeriod` integer specifying when the batch's lunch break occurs. A batch can have only one ACTIVE timetable on any given date.
- **GroupSubject:** Curated subject offerings mapped to a batch group (`batchGroupId`, `subjectId`). Slots for batches with an assigned subgroup must select subjects from this list. Batches without a subgroup are unsegregated and unrestricted.
- **TimetableSlot:** a repeating weekly slot with timetable, day of week (Monday to Friday), period number, subject, teacher, kind (LECTURE or LAB), and sub-group (none for the whole batch, or G1 or G2).
- **Lecture:** a concrete lecture on a date, generated from the slots. It has a batch id and batch code snapshot, a sub-group key (ALL, G1 or G2), the lecture date (a calendar date), the period number, start and end instants, snapshots of the subject code and name, the teacher id, the kind, a status (SCHEDULED or CANCELLED with a reason such as HOLIDAY, ADMIN or SHORTENED\_DAY) and a source (TEMPLATE, OVERRIDE or EXTRA). Attendance and quizzes refer to lectures, never to weekly slots, so history stays stable when timetables change.
- **CalendarDay:** a date marked as a holiday, no-classes day or shortened day, with its scope (everyone, one batch group, or specific batches) and a reason.

**Generation.** Lectures are created from the active timetable's slots by an idempotent job: when a timetable is activated, nightly, and on demand for any past or present date that has none yet. The horizon ahead is configurable (default 21 days). Re-running the job never duplicates a lecture or overwrites an overridden one.

**Conflict rules (enforced on every change)**

- A teacher cannot have two SCHEDULED lectures whose time ranges overlap. This is enforced by clock-time overlap (calculated dynamically from `DaySettings` and each timetable's `lunchAfterPeriod`), backed by a PostgreSQL exclusion constraint (`tsrange` on `startsAt` and `endsAt`) and service-level validation.
- A batch cannot have two lectures in the same period for the same sub-group key, and a whole-batch lecture conflicts with any G1 or G2 lecture in the same period. A G1 lab and a G2 lab in the same period are allowed.
- A batch cannot have two ACTIVE timetables on the same date.
- **Break-Spanning Constraints:**
  - Multi-period regular lectures (`SlotKind.LECTURE`, duration >= 2 periods) are permitted to span across the morning short break (e.g. 10-minute break after period 2).
  - Multi-period lab sessions (`SlotKind.LAB`, duration >= 2 periods) are strictly prohibited from spanning short breaks, as labs require uninterrupted laboratory continuity.
  - Neither `LECTURE` nor `LAB` slots may ever span across the lunch break.

## 16. Timetable changes, holidays and one-day overrides

The weekly pattern and one-day changes are separate things.

**Automated weekly pattern synchronization.** Editing a timetable's slots (adding, updating, removing, or bulk replacing) on an ACTIVE timetable automatically triggers background lecture synchronization (`applyTimetableFrom`). There is zero requirement for manual "Apply to Lectures" actions. The synchronization applies from the effective date (or today, respecting the backdating limit) forward and never alters the past.
- **Exclusion-Constraint-Safe Ordering:** To satisfy PostgreSQL's exclusion constraint (`no_overlapping_teacher_scheduled_lectures`), the sync algorithm first identifies and cancels (`status = CANCELLED`, `cancelReason = PATTERN_CHANGE`) all existing lectures on that date that are no longer part of the desired timetable pattern. This immediately frees the teacher's schedule before creating or updating the desired slots, preventing database collision errors.
- **Override and Attendance Protection:** Any lecture with existing attendance records or marked with source `OVERRIDE` or `EXTRA` is strictly preserved and never cancelled or overwritten by the automated synchronization.

**Holidays and shortened days (super admin).** The admin can mark a single date as:

- HOLIDAY: every lecture in the scope on that date is cancelled with the reason HOLIDAY.
- NO CLASSES for a batch group or specific batches, for example an event or exam day.
- SHORTENED DAY: only the first N periods run, and later ones are cancelled with the reason SHORTENED\_DAY.

Removing the marker restores the cancelled lectures. Only that date is affected, never the weekly pattern. A date cannot be marked if any lecture in scope already has an attendance session. The admin must resolve those first.

**One-day lecture overrides.** For a specific batch and date the admin can change the teacher, change the subject, swap two lectures of the same batch, move a lecture to another period, cancel a lecture, or add an extra lecture. Each override requires a reason, is checked against all the conflict rules, is marked with source OVERRIDE (or EXTRA), and is audited. A lecture that already has attendance cannot be cancelled or swapped. Its teacher or subject can be changed with a reason, and the attendance record keeps showing who marked it. An admin action can also revert a date and batch to the weekly pattern.

## 17. Timetable visualisation and screens

The admin web app gets a proper schedule experience, and teachers and students get read-only views.

- **Weekly grid per batch:** Days across and periods down, with period start/end times derived from institutional day timings and a distinctive lunch line drawn after `timetable.lunchAfterPeriod`. The slot editor restricts subjects to the batch's group subject list (or allows all active subjects if unsegregated). Faculty is selected via `TeacherSelect` with automatic department filtering and an all-teachers toggle.
- **Day overview:** A single day across batches (batches as rows, periods as columns), where each batch calculates period times and places its lunch marker from its active timetable's `lunchAfterPeriod`.
- **Teacher week view:** a teacher's lectures across all their batches, which also helps detect overload.
- **Calendar:** a month grid showing holidays, no-class days and shortened days, where the admin can add or remove them with a reason.
- **Editing aids:** swap and move on the day view (drag and drop is welcome but optional), a clear preview of what a change affects before saving, and a visible history of changes.
- **Students and teachers:** a read-only week view of their own lectures. On narrow screens the grid becomes a day-by-day list.

## 18. Timetable import

The admin can import a timetable from CSV or Excel, using the same staged approach as the student and teacher import: upload, clean and validate, review and fix rows, then commit in the background. Columns: required (`day_of_week`, `period_number`, `batch_code`, `subject_code`, `teacher_email`), optional (`lunch_after_period`, `room`, `slot_kind`, `sub_group`). Staged imports provide a default `lunch_after_period` selector (defaults to 4) for batches without existing timetables, enforce the `SUBJECT_NOT_IN_GROUP` rule with direct links to Group Subjects management, and feature an atomic Re-validate action. Batch codes and teacher emails are resolved through lookup messages to the User Service. Validation covers unknown batches, teachers or subjects, malformed values, and every conflict rule. Importing for a batch that already has an active timetable creates a new version effective from the given date and ends the old one the day before. Subjects are matched by code and created when new. The same upload limits and safety rules as the other imports apply, and staged rows are cleaned up on the same schedule.

## 19. Attendance: model and rules

Entities (Academic Service):

- **AttendanceSession:** one per lecture (unique on the lecture). Fields: lecture id, the teacher who marked it, first-marked timestamp, last-edited timestamp, a version number for optimistic concurrency, and a snapshot of batch, sub-group, subject and period.
- **AttendanceRecord:** session, student id, status (PRESENT, ABSENT, EXEMPT, LEAVE) and timestamps. Unique on session and student.
- **AttendanceEdit:** an append-only log (enforced with a database trigger, like the audit log) with session, student, old status, new status, who, when, and a reason (mandatory for admin overrides).

Rules:

- **Who can mark:** only the teacher assigned to the lecture (after any override). The roster contains only the students of that batch, or only the sub-group for a lab lecture. A super admin can mark or correct any lecture, with a mandatory reason and an audit entry.
- **When (Intraday Rule):** any time on the lecture's date (IST), regardless of whether the lecture's scheduled period has started or finished. Never for a future date. Never for a CANCELLED lecture.
- **Late marking:** a lecture on a past date that has no session yet can still be marked, up to a configurable number of days back (default 30).
- **Completeness:** saving a session requires a status for every student on the roster. The marking screen starts unmarked, with a quick action to set everyone present.
- **Editing:** the teacher can edit until 23:59:59 IST of the day the session was first marked. After that the session is locked for teachers, and only a super admin can change it, with a reason.
- **Roster changes:** the roster comes from the User Service at the time of marking. A student added to the batch later has no record until someone adds one. Inside the edit window a teacher can add missing students.
- **Block Lectures:** Multi-period lectures (e.g. 2 consecutive periods) share a common `blockId`, `blockIndex`, and `blockSize`. Marking attendance once applies across the entire multi-period block session.
- **Concurrency:** two simultaneous saves are detected with the session version, and the second is asked to reload.
- **Timestamps:** both the lecture date and the exact time of marking and of each edit are stored.

## 20. Attendance: teacher and student experience

**Teacher (laptop-first, usable on a phone)**

- **Faculty Weekly Timetable:** The teacher's weekly schedule across all assigned batches with period numbers, timings, rooms, and attendance state indicators (Unmarked, Marked, Locked).
  - **Future Schedule Protection:** Cards for future dates are non-clickable and disabled (`cursor-default`) with a tooltip stating `"Attendance cannot be marked for future schedules"`. Clicking a future schedule does not trigger navigation or error messages.
- **Today:** the teacher's lectures for today in time order, with the current and next lecture highlighted, each showing Unmarked, Marked (editable until the end of the day) or Locked. For lab lectures the sub-group is shown and only that group's roster opens.
- **Pending:** a list of past lectures that were never marked, oldest first, within the allowed window.
- **Marking screen:** a roster list with admission number, name and a status for each student. Keyboard entry: type 1 for present, 0 for absent, E for exempt and L for leave (P and A are also accepted), and the cursor moves to the next student. For touch: four small colour buttons per student. Actions at the top: mark all present, mark all absent, set the remaining. Live counts of each status, a warning on unsaved changes, and a confirmation summary before saving. A saved session shows when it was marked and until when it can be edited.
- **History and reports:** past sessions, and per-lecture and per-batch summaries for the batches the teacher teaches.

**Student**

- Overall attendance percentage and a per-subject breakdown.
- A month calendar view showing each day's statuses, and a list view by date with period, subject and status.
- Filters by month, semester and subject.
- Students only ever see their own attendance. Their timetable view shows lectures and cancellations.

## 21. Attendance: statistics, percentage and policy

An AttendancePolicy holds the rules that colleges argue about, so they are configuration and not code:

- `exemptExcludedFromTotal` (default true): EXEMPT lectures are left out of both numerator and denominator.
- `leaveCountsAsPresent` (default false): by default LEAVE counts as not present in the percentage, but is displayed separately.
- `minimumPercentage` (default 75): the threshold for shortage lists and student warnings.

Percentage = present lectures divided by counted lectures, by the policy above. Only lectures that have a marked session count. Unmarked or cancelled lectures are not in the denominator.

Reports (teachers: only the lectures and batches they teach; super admin: everything):

- Per lecture, per day, per subject and per batch summaries.
- A shortage list: students below the minimum percentage, by batch and subject.
- Date-range reports and a CSV export that neutralises cells beginning with equals, plus, minus or at-sign.
- A list of unmarked lectures and of late-marked ones, so that missing attendance is visible.

## 22. Quiz and attendance link

College rule: quizzes are online, so a student could take one from home. The system prevents that by tying every classroom quiz to a lecture and to attendance.

- **Linking.** When creating a quiz, the teacher picks one of their own lectures. The Quiz Service stores the lecture id and the lecture date, and asks the Academic Service to confirm that the teacher owns that lecture and that the batch and sub-group match. The quiz must start on the lecture's date (IST).
- **Attempt gate.** When a student starts an attempt, the Quiz Service asks the Academic Service for that student's status for the lecture. PRESENT, EXEMPT or unmarked: allowed. ABSENT or LEAVE: blocked with a clear message. If the Academic Service cannot be reached, the attempt is allowed (fail open), because the later check still catches absentees and an attendance outage must not break an exam.
- **Reconciliation.** Whenever attendance for the lecture is marked or changed, and also from a background job on closed quizzes and whenever a teacher opens results, the Quiz Service recomputes the attempts. For a student whose status is ABSENT or LEAVE the counted score becomes zero with the reason ATTENDANCE, and the raw score is kept. If the attendance is corrected to PRESENT or EXEMPT, the counted score is restored. The recomputation is idempotent and pull-based (it fetches the current statuses), so a lost notification only delays the fix.
- **Results.** Each attempt shows a raw score, a counted score and an attendance state. Results are provisional while the lecture has no marked attendance, and final once attendance is marked and its edit window has closed. A student whose score was voided sees: Not counted, marked absent for this lecture.
- **Optional link.** A quiz may be created without a lecture (for example a take-home test). In that case no attendance rule applies, and teachers see clearly which mode a quiz is in.
- The counted score first takes answer-key corrections into account, then applies the attendance rule.

## 23. Services, messages and access

- **Academic Service:** port 4004, schema academic, a health.ping handler, and the same actor guard, validation, exception filter, logging and testing patterns as the other services. Message groups: `academic.subject.*`, `academic.day-settings.*`, `academic.group-subjects.*`, `academic.timetable.*`, `academic.calendar.*`, `academic.lecture.*`, `academic.attendance.*`, `academic.report.*` and `academic.import.*`.
- **User Service additions:** a roster message for teachers and admins (student id, admission number, name and sub-group only, never phone or email), bulk lookup messages used by imports (batch codes to batches, teacher emails to teachers), and the validated batch group values.
- **Quiz Service additions:** the lecture reference on a quiz, counted score and void reason on an attempt, the reconciliation job, and calls to the Academic Service for lecture validation and attendance status.
- **Gateways:** the public gateway gets teacher routes (my lectures, pending lectures, roster, mark and edit attendance, history, reports) and student routes (my attendance, my timetable). The admin gateway gets subjects, day settings, group subjects, timetables, imports, calendar days, lecture overrides, attendance overrides and the edit-history view.

Access summary:

| Action | Student | Teacher | Super admin |
| --- | --- | --- | --- |
| View own attendance and timetable | yes | n/a | n/a |
| View my lectures and the roster of my lecture | no | own lectures only | all |
| Mark and edit attendance | no | own lectures, within the rules | any, with a reason |
| Reports | own data only | own lectures and batches | all |
| Timetable, holidays, overrides, subjects | read own | read own | full control |
| Link a quiz to a lecture | no | own lectures | no (v1) |

Internal service-to-service calls travel on the private network and carry the actor, as before.

## 24. Additional non-functional requirements

- **Dates:** all calendar-day logic uses IST. Tests must cover midnight boundaries and the edit-lock rule.
- **Volume:** roughly 30 batches times 8 lectures times about 70 students is under 20,000 attendance records a day. Saving a session is one bulk upsert in one transaction. Index by session, by student and date, and by lecture date and teacher.
- **Integrity:** the unique constraints and the exclusion constraint described in section 15, and a trigger protecting the attendance edit history.
- **Privacy:** attendance is personal data. Students see only their own, teachers only their own lectures and batches, exports and logs contain no more than needed, and no personal data goes into logs.
- **Availability:** the quiz attempt path must keep working when the Academic Service is down.
- **Audit:** timetable changes, calendar days, overrides, attendance marks and every edit are recorded with actor and time.

## 25. Updated delivery plan

Phases 0 and 1 (skeleton and identity) are complete. Phase 2 (quiz authoring, attempts, grading and results) is largely built and is being finished.

- **Phase 3, Academic foundation:** the Academic Service skeleton, subjects, day settings, timetables and conflict rules, lecture generation, calendar days and overrides, timetable import.
- **Phase 4, Attendance:** marking rules, teacher flows, student views, reports and policy.
- **Phase 5, Integration:** the quiz-attendance link and reconciliation.
- **Phase 6, Interfaces:** the admin web app (management screens, timetable visualisation, imports, audit viewers), and the teacher and student screens for timetable and attendance.
- **Phase 7, Hardening:** load and midnight-boundary tests, security review, backup and deployment plan.

## 26. Assumptions made and open questions

**Assumptions made in this draft (please confirm or change)**

1. Edits lock at the end of the day on which the attendance was first marked.
2. A missed lecture can be marked up to 30 days back (configurable).
3. The marking screen starts unmarked and every student must have a status before saving.
4. For the quiz rule, EXEMPT counts like present and LEAVE counts like absent.
5. Quizzes can be created without a lecture link. Linked quizzes must start on the lecture's date.
6. Percentage policy defaults: exempt excluded, leave not counted as present, 75 percent minimum.
7. Timetable changes apply from a chosen date and never alter past lectures.
8. A teacher can only see attendance data for the lectures and batches they teach.

**Resolved questions & architectural decisions**

1. *Period Timings:* Standardized on institutional `DaySettings` (08:50 start, 50 min lectures, 10 min break after Period 2, 50 min lunch, 8 periods/day). Period times are computed dynamically via `calculateAllPeriodTimes(settings, timetable.lunchAfterPeriod)`.
2. *Batch Groups:* Modelled as dynamic database entities optionally created per branch. Batches in segregated branches reference `batchGroupId` and follow the `SUBJECT_NOT_IN_GROUP` slot rule. Unsegregated batches have `batchGroupId = null` and unrestricted subject access.
3. *Quiz Schedule vs Lecture Time:* Quizzes linked to a lecture must start on the lecture's calendar date (IST).
4. *Lab Subgroup Rosters:* Subgroup lab lectures load strictly that subgroup's student roster (`G1` or `G2`).
5. *Student Visibility:* Attendance is reflected in real-time on student dashboards and bunks calculators once marked.
6. *Break-Spanning:* Regular lectures (`LECTURE`) can span across the morning short break. Labs (`LAB`) cannot span short breaks. Neither can span across lunch.
7. *Lecture Synchronization:* Synchronizing active timetable slot changes to dated lectures is 100% automated in the background with zero manual action required. Outdated lectures are cancelled before creating/updating slots to satisfy the PostgreSQL teacher exclusion constraint.
