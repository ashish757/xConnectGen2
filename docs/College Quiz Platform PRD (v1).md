# College Quiz Platform: Product Requirements Document

Version 1.0 draft, 19 October 2026. Scope: backend and frontend for the first release (quizzes), designed to grow into a college management system.

## 1. Overview

A web application for running timed, in-class-style quizzes in a single college across many batches. A teacher creates a quiz for one batch (or one sub-group of a batch), students attempt it on their phones or laptops within a fixed time window, and results are graded automatically. A super admin (the developers) manages all accounts and batches until a management role is introduced later.

The system is built as a Turborepo monorepo with a NestJS backend split into a public API Gateway, a separate Admin Gateway and three microservices (Auth, User, Quiz) using Nest's microservice support, one PostgreSQL database accessed through Prisma, and two React web clients (one for students and teachers, one for the super admin). A mobile client and Redis are planned later.

## 2. Goals and non-goals

**Goals for v1**

- Reliable, fair, server-timed quizzes for 70 students per batch, with 3 to 5 batches at once typically and 10 batches (700 students) as the worst case.
- Secure account handling: forced password reset, OTP recovery, short-lived tokens, strict authorization.
- Phone-first quiz-taking experience with automatic saving of answers.
- Bulk account and batch setup by the super admin from CSV or Excel files.
- A skeleton that makes adding future services (attendance, announcements, management) a repeatable routine.

**Non-goals for v1**

- Question bank, negative marking, per-question marks, subjective questions, multiple attempts.
- Anti-cheating measures (tab detection, full-screen, etc.): deferred, but the design must not block them.
- Multiple colleges, management role, attendance, announcements, schedules.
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
- **Batch**: the smallest class unit, such as CSE11 or CSE21. Each batch has a year, a cluster and a department. One cluster can mix departments (for example 5 CSE batches and 5 ECE batches in the same cluster).
- **Batch group**: batches of a semester are split into two groups that swap subjects between semesters (for example one group studies electrical in semester 1 and electronics in semester 2, the other the reverse). In v1 this is stored as an attribute of the batch so it is available later for schedules; it does not affect quizzes.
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

**5.4 Teacher creates a quiz.** The teacher picks a year, then a batch (filterable by department and cluster), optionally a sub-group, then enters title, start time and duration. They add questions in the question editor and save as a draft. They publish when ready.

**5.5 Student attempts a quiz.** The student sees the quiz on their dashboard. During the live window they open it, and the server records the attempt start. They answer in any order, each answer saves automatically, and the countdown always ends at the quiz's fixed end time. They can submit early; otherwise the attempt is finalised automatically at the end.

**5.6 Teacher reviews and corrects.** After the quiz closes, the teacher sees the results for their quiz. If a question's answer key is wrong, they change the correct option and all scores are recalculated.

**5.7 Cancellation.** A teacher can cancel a live or scheduled quiz. Its data is kept, but it is no longer attemptable and produces no results.

## 6. Quiz rules

**Lifecycle states**

- **Draft**: only visible to the owner teacher; fully editable.
- **Scheduled**: published, before the start time. Visible to the target students as upcoming. Editable by the owner until it starts (assumption, see open question 7).
- **Live**: between start time and end time. Read-only. Attemptable.
- **Closed**: after the end time. Read-only and not attemptable. Only the answer key can be changed, through a dedicated action.
- **Cancelled**: terminal. Data retained, no results.

Scheduled, Live and Closed are determined by comparing the server's current time with the quiz's start time and end time (end = start + duration), not by a flag that a job flips, so the state is always correct even if a background job is late.

**Questions**

- Single-correct multiple choice with 2 to 4 options (two options covers true/false).
- Question text and option text are Markdown with LaTeX math and fenced code blocks.
- Images are supported by embedding an image URL in the Markdown, once file storage is in place (see 9.8).
- Every question is worth 1 mark. No negative marking.
- Exactly one correct option per question. A quiz needs at least one question to be published.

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
- **Quiz Service** (NestJS microservice): owns quizzes, questions, attempts, answers, grading and results.
- **PostgreSQL** with Prisma. One database for now; each service owns its own tables.

* **Admin Gateway** (separate NestJS HTTP app): the entry point for super admins only. It runs on its own port and domain, serves only admin routes, and talks to the same services. See Admin access below.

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

### 9.5 Quiz authoring

- A teacher can list batches (with year, cluster and department) and create a quiz for any batch.
- Create, edit, delete (draft only), publish, and cancel quizzes. A teacher can only see and change their own quizzes; ownership is checked on every call.
- Validation: 2 to 4 options per question, exactly one correct, non-empty text, start time in the future when publishing, positive duration.
- Markdown content is stored as-is and sanitised on rendering; the server also rejects raw HTML inside Markdown.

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

Hosting (Azure or AWS) is undecided, so file storage is built behind a small interface: store a file, get a time-limited URL, delete a file. In development it uses local disk. A provider adapter (S3 or Azure Blob) is added once hosting is chosen, with no change to the rest of the code. Rules once enabled: authenticated teachers only, allowed types JPEG, PNG and WebP, size cap of a few megabytes, files re-encoded to strip metadata, random file names, and no direct execution paths. Image upload is therefore a gated feature in v1: the Markdown already accepts image URLs, but the upload endpoint ships once storage is decided.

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

- Dashboard: my quizzes by state (Draft, Scheduled, Live, Closed, Cancelled), with a create button.
- Create quiz: select year, then batch (filterable by department and cluster), optional sub-group (whole batch by default), title, start time, duration.
- Question editor: add, reorder and delete questions; 2 to 4 options; mark the correct one; Markdown input with a live preview that renders LaTeX and code blocks.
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
- **Later**: management role, attendance, announcements, schedules, Redis, anti-cheating measures, mobile client.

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
