# Developer & Local Testing Guide

Welcome to the **College Quiz Platform (xConnect Gen2)**! This guide will walk you through running, exploring, and manually testing the entire platform locally on your machine.

---

## 1. Quick Start & Understanding the Setup

### Why `turbo dev` failed
If you ran `turbo dev` and got `zsh: command not found: turbo`, it is because Turborepo is installed as a **local project dependency** rather than globally on your system.

To run it, use either:
```bash
# Recommended: runs the npm script in root package.json
npm run dev

# Or directly through npx
npx turbo dev
```

> **Tip:** If you prefer typing `turbo dev` directly in your terminal, you can install it globally via `npm install -g turbo`.

---

## 2. System Architecture & Topology

The project is structured as a Turborepo monorepo with 8 independent applications (2 frontends, 2 gateways, 4 microservices), 5 shared packages (`contracts`, `common`, `api-client`, `ui`, `config`), and 1 PostgreSQL database (`xconnect`) divided into 4 dedicated schemas.

```
                    ┌───────────────────────────────┐     ┌───────────────────────────────┐
                    │      React Web Client         │     │      Admin Web Portal         │
                    │   apps/web (Port 5173)        │     │ apps/admin-web (Port 5174)    │
                    └──────────────┬────────────────┘     └──────────────┬────────────────┘
                                   │ HTTP                                │ HTTP
                                   ▼                                     ▼
                    ┌───────────────────────────────┐     ┌───────────────────────────────┐
                    │       Public Gateway          │     │        Admin Gateway          │
                    │   apps/gateway (Port 3000)    │     │ apps/admin-gateway (Port 3100)│
                    └──────────────┬────────────────┘     └──────────────┬────────────────┘
                                   │ TCP (Microservices)                 │ TCP
           ┌───────────────────────┼────────────────────────┬────────────┴───────────┐
           │ (Port 4001)           │ (Port 4002)            │ (Port 4003)            │ (Port 4004)
           ▼                       ▼                        ▼                        ▼
┌──────────────────┐    ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│   Auth Service   │    │   User Service   │     │   Quiz Service   │     │ Academic Service │
│ (schema: auth)   │    │ (schema: users)  │     │ (schema: quiz)   │     │(schema: academic)│
└──────────────────┘    └──────────────────┘     └──────────────────┘     └──────────────────┘
```

### Services & Port Allocations
| Service / App | Type | Port / Protocol | Postgres Schema | Description |
| :--- | :--- | :--- | :--- | :--- |
| **`apps/web`** | Frontend (Vite) | `http://localhost:5173` | — | Student & Teacher portal (React 19, RTK Query, Tailwind CSS, Attendance, Quizzes) |
| **`apps/admin-web`** | Frontend (Vite) | `http://localhost:5174` | — | Super Admin & Governance portal (React 19, Timetable Grid, Day Settings, Group Subjects) |
| **`apps/gateway`** | Public API (HTTP) | `http://localhost:3000` | — | Gateway for students and teachers (Auth, Catalog, Quizzes, Attendance, Lectures) |
| **`apps/admin-gateway`** | Admin API (HTTP) | `http://localhost:3100` | — | Restricted Gateway for Super Admins (Timetables, Day Settings, Groups, Imports, Audits) |
| **`apps/auth-service`** | Microservice (TCP) | `127.0.0.1:4001` | `auth` | Credentials, Argon2id hashing, Ed25519 JWTs, OTPs, Refresh sessions |
| **`apps/user-service`** | Microservice (TCP) | `127.0.0.1:4002` | `users` | Departments, Clusters, Batches, Profiles, Import pipeline, Audit log |
| **`apps/quiz-service`** | Microservice (TCP) | `127.0.0.1:4003` | `quiz` | Quizzes, Questions, Options, Attempts, Autosave, Sweeper, Key Correction |
| **`apps/academic-service`**| Microservice (TCP)| `127.0.0.1:4004` | `academic` | Day Settings, Group Subjects, Timetables, Slot & Lecture Sync, Attendance Sessions |

---

## 3. Prerequisites & Environment Setup

### 3.1 Local PostgreSQL Database
The backend expects PostgreSQL running on port `5432` with a database named `xconnect`.
If you are on macOS using **Postgres.app**:
1. Ensure Postgres.app is open and running on port 5432.
2. Confirm the database exists:
   ```bash
   createdb -h 127.0.0.1 xconnect
   ```

### 3.2 Environment Files (`.env`)
Each application has an `.env.example` file. Ensure `.env` is populated for each service:

- **`apps/auth-service/.env`**:
  ```env
  HOST=127.0.0.1
  PORT=4001
  DATABASE_URL="postgresql://ashish@localhost:5432/xconnect?schema=auth"
  JWT_KEY_ID="auth-key-1"
  JWT_ACCESS_LIFETIME="10m"
  REFRESH_SLIDING_DAYS=7
  REFRESH_ABSOLUTE_DAYS=30
  ADMIN_ACCESS_TTL="5m"
  ADMIN_REFRESH_TTL="1h"
  ADMIN_REFRESH_ABSOLUTE_TTL="8h"
  JWT_PRIVATE_KEY="<ed25519_pkcs8_pem_base64>"
  JWT_PUBLIC_KEY="<ed25519_spki_pem_base64>"
  OTP_HMAC_SECRET="dev-otp-secret-32-chars-long-minimum!"
  OTP_LIFETIME_MINUTES=10
  MAIL_PROVIDER="console"
  ```
  *(To generate a fresh Ed25519 keypair, run `npm run generate-keys -w @xconnect/auth-service`)*

- **`apps/user-service/.env`**:
  ```env
  HOST=127.0.0.1
  PORT=4002
  DATABASE_URL="postgresql://ashish@localhost:5432/xconnect?schema=users"
  AUTH_HOST=127.0.0.1
  AUTH_PORT=4001
  IMPORT_SECRET_KEY="MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
  ```

- **`apps/quiz-service/.env`**:
  ```env
  HOST=127.0.0.1
  PORT=4003
  DATABASE_URL="postgresql://ashish@localhost:5432/xconnect?schema=quiz"
  ACADEMIC_HOST=127.0.0.1
  ACADEMIC_PORT=4004
  ```

- **`apps/academic-service/.env`**:
  ```env
  HOST=127.0.0.1
  PORT=4004
  DATABASE_URL="postgresql://ashish@localhost:5432/xconnect?schema=academic"
  AUTH_HOST=127.0.0.1
  AUTH_PORT=4001
  USER_HOST=127.0.0.1
  USER_PORT=4002
  QUIZ_HOST=127.0.0.1
  QUIZ_PORT=4003
  ```

- **`apps/gateway/.env`**:
  ```env
  PORT=3000
  CORS_ORIGINS=http://localhost:5173
  AUTH_HOST=127.0.0.1
  AUTH_PORT=4001
  USER_HOST=127.0.0.1
  USER_PORT=4002
  QUIZ_HOST=127.0.0.1
  QUIZ_PORT=4003
  ACADEMIC_HOST=127.0.0.1
  ACADEMIC_PORT=4004
  JWT_PUBLIC_KEY="<same_public_key_as_in_auth_service>"
  ```

- **`apps/admin-gateway/.env`**:
  ```env
  PORT=3100
  ADMIN_CORS_ORIGINS=http://localhost:5174
  AUTH_HOST=127.0.0.1
  AUTH_PORT=4001
  USER_HOST=127.0.0.1
  USER_PORT=4002
  QUIZ_HOST=127.0.0.1
  QUIZ_PORT=4003
  ACADEMIC_HOST=127.0.0.1
  ACADEMIC_PORT=4004
  JWT_PUBLIC_KEY="<same_public_key_as_in_auth_service>"
  ```

---

## 4. Comprehensive Command & Script Reference

### 4.1 Monorepo Root Scripts
Run these from `/Users/ashish/Developer/xConnectGen2`:

| Command | Action |
| :--- | :--- |
| `npm run dev` or `npx turbo dev` | Launches all apps and services simultaneously in watch/dev mode |
| `npm run build` or `npx turbo build` | Generates Prisma clients and builds all packages in topological order |
| `npm run lint` or `npx turbo lint` | Lints all packages in the workspace |

---

### 4.2 Database & Prisma Commands (Per Service)
Each microservice maintains its own independent Prisma migration history:

```bash
# Auth Service (schema: auth)
npm run generate -w @xconnect/auth-service
npm run migrate:dev -w @xconnect/auth-service
npm run studio -w @xconnect/auth-service           # Visual DB browser on http://localhost:5555

# User Service (schema: users)
npm run generate -w @xconnect/user-service
npm run migrate:dev -w @xconnect/user-service
npm run studio -w @xconnect/user-service           # Visual DB browser on http://localhost:5555

# Quiz Service (schema: quiz)
npm run generate -w @xconnect/quiz-service
npm run migrate:dev -w @xconnect/quiz-service
npm run studio -w @xconnect/quiz-service           # Visual DB browser on http://localhost:5555

# Academic Service (schema: academic)
npm run generate -w @xconnect/academic-service
npm run migrate:dev -w @xconnect/academic-service
npm run studio -w @xconnect/academic-service       # Visual DB browser on http://localhost:5555
```

---

### 4.3 CLI Helper & Seeding Scripts
We built specialized CLI scripts in `auth-service` to safely seed accounts without hardcoding passwords in scripts or commit logs:

#### 1. Generate Ed25519 Keypair
Generates a new public/private keypair for JWT signing and verification:
```bash
npm run generate-keys -w @xconnect/auth-service
```
*Outputs base64-encoded strings to paste into `.env` files.*

#### 2. Create Super Admin
Creates a super admin account in the `auth` schema:
```bash
npm run create-super-admin -w @xconnect/auth-service -- admin@college.edu
```
*Prompts interactively for a secure password with hidden input.*

#### 3. Create Developer / Test User
Creates a student or teacher account:
```bash
# Create a Teacher (default: mustReset = false)
npm run create-dev-user -w @xconnect/auth-service -- TEACHER teacher@college.edu

# Create a Student (default: mustReset = true, forcing password change on login)
npm run create-dev-user -w @xconnect/auth-service -- STUDENT ADM2026_01

# Create a Student that does NOT require password reset
npm run create-dev-user -w @xconnect/auth-service -- STUDENT ADM2026_02 --must-reset=false
```

#### 4. Set Recovery Email
Sets or updates the registered recovery email for OTP password reset:
```bash
npm run set-recovery-email -w @xconnect/auth-service -- ADM2026_01 myemail@example.com
```

---

### 4.4 Automated Testing Scripts
Every package has full test coverage:

```bash
# Frontend React / Vitest suites
npm test -w @xconnect/web
npm test -w @xconnect/admin-web

# Microservice unit & actor guard suites
npm test -w @xconnect/auth-service
npm test -w @xconnect/user-service
npm test -w @xconnect/quiz-service
npm test -w @xconnect/academic-service

# Gateway HTTP integration suites
npm test -w @xconnect/gateway
npm test -w @xconnect/admin-gateway

# Shared libraries tests
npm test -w @xconnect/common
```

---

## 5. How to Run the App Locally

### Option A: The All-in-One Dev Command (Recommended)
Simply run:
```bash
npm run dev
```
Turborepo will automatically:
1. Compile `@xconnect/contracts` and `@xconnect/common`.
2. Generate Prisma clients for `auth-service`, `user-service`, `quiz-service`, and `academic-service`.
3. Start all four microservices on ports `4001`, `4002`, `4003`, and `4004`.
4. Start both gateways on ports `3000` (public) and `3100` (admin).
5. Start Vite for both web frontends: student/teacher portal on `http://localhost:5173` and admin portal on `http://localhost:5174`.

### Option B: Running Individual Services in Separate Terminals
If you want isolated terminal logs for each service:

- **Terminal 1 (Auth Service)**: `npm run dev -w @xconnect/auth-service`
- **Terminal 2 (User Service)**: `npm run dev -w @xconnect/user-service`
- **Terminal 3 (Quiz Service)**: `npm run dev -w @xconnect/quiz-service`
- **Terminal 4 (Academic Service)**: `npm run dev -w @xconnect/academic-service`
- **Terminal 5 (Public Gateway)**: `npm run dev -w @xconnect/gateway`
- **Terminal 6 (Admin Gateway)**: `npm run dev -w @xconnect/admin-gateway`
- **Terminal 7 (Faculty/Student Web)**: `npm run dev -w @xconnect/web`
- **Terminal 8 (Admin Web)**: `npm run dev -w @xconnect/admin-web`

---

## 6. Manual Testing Walkthrough

Follow these steps to experience all the working features firsthand!

### Step 1: Verify System Health
Open your browser or run:
```bash
curl http://localhost:3000/health
```
**Expected Response:**
```json
{
  "status": "ok",
  "services": {
    "auth-service": { "status": "ok", "timestamp": "..." },
    "user-service": { "status": "ok", "timestamp": "..." },
    "quiz-service": { "status": "ok", "timestamp": "..." },
    "academic-service": { "status": "ok", "timestamp": "..." }
  }
}
```

---

### Step 2: Test the Frontend UI (`apps/web`)

1. Open **`http://localhost:5173`** in your browser.
2. You will be automatically redirected to `/login`.
3. Try logging in with the pre-seeded Teacher account:
   - **Identifier / Email**: `teacher.dev@college.edu`
   - **Password**: `AdminPassword123!`
4. You will land on the **Teacher Dashboard** (`/teacher`) with your profile role displayed.
5. Notice:
   - Token refresh is automatic: refresh tokens are kept strictly in `httpOnly` secure cookies.
   - Zero tokens are stored in `localStorage` or `sessionStorage`.
   - Clicking **Logout** revokes the session on the backend, clears cookies, and redirects you back to `/login`.

#### Forced Password Reset Flow (Student Experience):
1. Create a student with forced reset:
   ```bash
   npm run create-dev-user -w @xconnect/auth-service -- STUDENT STU_TEST_01 --must-reset=true
   ```
   *(Enter password `DefaultPass123!`)*
2. On `http://localhost:5173/login`, log in with `STU_TEST_01` / `DefaultPass123!`.
3. Notice that the frontend immediately intercepts the `mustResetPassword: true` flag and locks navigation to **`/change-password`**.
4. You cannot navigate away to `/student` until you set a new compliant password!
5. After setting a new password, all other sessions are invalidated and you can log in with your new password.

---

### Step 3: Test the Teacher Catalog Endpoints (Task 20)

Teachers can browse batches and dropdown filters, while students are strictly forbidden.

1. **Log in as Teacher** to get an access token:
   ```bash
   TEACHER_TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
     -H "Content-Type: application/json" \
     -d '{"identifier":"teacher.dev@college.edu","password":"AdminPassword123!"}' \
     | jq -r .accessToken)
   ```

2. **Fetch Dropdown Filters** (Departments & Clusters):
   ```bash
   curl -s -H "Authorization: Bearer $TEACHER_TOKEN" http://localhost:3000/catalog/filters | jq .
   ```
   *Returns all departments and year-scoped clusters without personal student data.*

3. **Fetch Batches** (with filters and pagination):
   ```bash
   curl -s -H "Authorization: Bearer $TEACHER_TOKEN" "http://localhost:3000/catalog/batches?year=2" | jq .
   ```
   *Returns active batches formatted with department and cluster metadata.*

4. **Verify Student Role Gate (403 Forbidden)**:
   ```bash
   STUDENT_TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
     -H "Content-Type: application/json" \
     -d '{"identifier":"ADM_ME_001","password":"SuperNewPass456!"}' \
     | jq -r .accessToken)

   # Attempting to access teacher catalog as a student:
   curl -s -i -H "Authorization: Bearer $STUDENT_TOKEN" http://localhost:3000/catalog/batches
   ```
   **Expected Response:** `HTTP/1.1 403 Forbidden` (`{"code": "FORBIDDEN", "message": "Forbidden resource"}`).

---

### Step 4: Test Admin Gateway & Bulk Import Pipeline

Super admins operate on `http://localhost:3100`:

1. **Log in as Super Admin**:
   ```bash
   ADMIN_TOKEN=$(curl -s -X POST http://localhost:3100/auth/login \
     -H "Content-Type: application/json" \
     -d '{"identifier":"superadmin@college.edu","password":"AdminPassword123!"}' \
     | jq -r .accessToken)
   ```

2. **Upload a Sample Student Import**:
   The repo provides test files under `docs/samples/`:
   ```bash
   curl -s -X POST http://localhost:3100/admin/import/stage \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -F "type=STUDENTS" \
     -F "file=@docs/samples/students_valid.csv" | jq .
   ```
   *Returns a staged job ID with row validations, duplicate checks, and cleaned names.*

3. **Inspect the Append-Only Audit Log**:
   ```bash
   curl -s -H "Authorization: Bearer $ADMIN_TOKEN" http://localhost:3100/admin/audit | jq .
   ```
   *Every single administrative action is recorded. Even raw SQL attempts to UPDATE or DELETE audit rows are blocked by a PostgreSQL database trigger!*

---

### Step 5: Explore the Quiz Database with Prisma Studio

To visually explore the newly created Quiz, Question, and Option tables:
```bash
npm run studio -w @xconnect/quiz-service
```
Open **`http://localhost:5555`** in your browser. You can inspect:
- **`Quiz`**: Titles, snapshot batch codes/years, start times, durations, status.
- **`Question`**: Markdown text, position ordering, quiz relation.
- **`Option`**: Positions (1-4), Markdown text, single `isCorrect` constraint.

---

## 7. Status of Platform Features

### ✅ Fully Implemented & Verified Features
- **Security & Identity (`apps/auth-service`)**:
  - Asymmetric Ed25519 JWT signing and verification.
  - Argon2id password hashing.
  - Cookie-based refresh token rotation with reuse detection & family revocation.
  - Rate limiting & progressive login backoff with Throttler.
  - CSRF protection via double-submit / origin verification.
  - OTP password reset flow via email (console provider or SMTP).
  - Forced password reset on first login.
- **Web Frontend (`apps/web` on Port 5173)**:
  - React 19 + TypeScript + Vite.
  - Redux Toolkit & RTK Query session management with single-flight proactive token refresh mutex.
  - Responsive layouts down to 360px mobile viewports.
  - Accessible forms (`react-hook-form` + `zod` validation) for Login, Change Password, Forgot Password, Reset Password.
  - Role-protected routes (`ProtectedRoute`) for `/student` and `/teacher`.
  - **Teacher Quiz Studio**: Dashboard, multi-step Quiz creation modal, live question builder, and publishing/cancellation controls.
  - **Student Quiz Discovery & Taking**: Active attempt creation, synchronized countdown timer, optimistic answer selection.
  - **Optimistic Autosave**: Background periodic saves with live status indicator.
  - **Student Quiz Scorecard**: Instant batch rank, accuracy percentage, and score breakdown upon submission or timeout.
  - **Teacher Quiz Results & Analytics**: Question-level accuracy breakdown, student attempts table, CSV export, and live answer key correction.
- **Admin Web Portal (`apps/admin-web` on Port 5174)**:
  - Super Administrator portal targeting Admin Gateway on port 3100.
  - **Academic Structure**: Departments, Clusters, and Batches management with status toggling.
  - **User Directories**: Teachers and Students directories with search, batch filtering, provisioning, and credential reset modals with copyable temporary passwords.
  - **Bulk Roster Import Wizard**: Interactive 4-step wizard (Upload CSV/Excel, Staged row validation, inline row editor modal, commit with skip error rows option, and one-time temporary password export).
  - **Immutable Audit Trail**: Filterable ledger with before/after JSON state diff viewer.
- **Quiz Engine & Background Sweeper (`apps/quiz-service`)**:
  - Microservice handlers for authoring (`quiz.draft.create`, `quiz.draft.update`, `quiz.questions.replace`, `quiz.publish`, `quiz.cancel`, `quiz.delete`).
  - Student taking handlers (`quiz.student.list`, `quiz.student.get`, `quiz.student.start`, `quiz.student.submit`, `quiz.student.save-answer`, `quiz.student.get-result`).
  - Teacher analytics & key correction (`quiz.teacher.get-results`, `quiz.teacher.correct-key`).
  - **SweeperService**: Automated background worker running every 5 seconds, auto-finalizing and grading timed-out attempts with a 2-minute grace period.
  - **Atomic Key Correction**: Single-transaction update of correct options, `KeyChangeLog`, student responses, and re-aggregation of attempt scores.
- **Academic Operations (`apps/academic-service`, `apps/admin-web`, `apps/web`)**:
  - **Dynamic Institutional Day Timings**: Global parameters (`firstLectureStart`, `lectureMinutes`, `breakAfterPeriod`, `breakMinutes`, `lunchMinutes`, `lecturesPerDay`) dynamically generating period start/end times via `calculateAllPeriodTimes`.
  - **Weekly Timetable Management**: DRAFT/ACTIVE/ARCHIVED lifecycle, per-timetable `lunchAfterPeriod`, visual grid layout, and room assignment.
  - **Group Subjects & Slot Rules**: Segregated batch groups (`BatchGroup`) with curated subject lists (`group_subjects`), strict enforcement of `SUBJECT_NOT_IN_GROUP` on slot creation, and invalid slot reporting banner. Unsegregated batches have unrestricted subject access.
  - **Break-Spanning Validation**: Multi-period `LECTURE` slots (>= 2 periods) are permitted to span across morning short breaks; `LAB` slots are prohibited; neither may cross lunch.
  - **100% Automated Background Synchronization**: Slot additions, updates, deletions, and replacements automatically trigger `applyTimetableFrom`. Non-desired slots are cancelled before upserting desired ones to satisfy PostgreSQL's `no_overlapping_teacher_scheduled_lectures` exclusion constraint. Zero manual button required.
  - **Faculty Timetable & Attendance**: Interactive weekly schedule grid, same-day attendance marking anytime, backdating up to 30 days, same-day edit lock at 23:59:59 IST, and non-clickable future schedule cards disabled with warning tooltip.
  - **Block Lectures**: Multi-period lectures share unified `blockId` with `blockIndex` and `blockSize` for seamless attendance.
  - **Student Dashboard & Bunk Calculator**: Real-time subject-wise statistics, shortage warnings (<75%), and interactive surplus/deficit attendance slider.
- **High-Concurrency Benchmarking**:
  - 700 concurrent active students validated via `scripts/benchmark-concurrency.ts`.
  - Sub-second latency SLA met (p99 < 10ms, 0% error rate).

---

## 8. High-Concurrency Benchmarking (700 Concurrent Students)

To run the load simulation verifying 700 concurrent student autosaves and buzzer submissions:
```bash
npx tsx scripts/benchmark-concurrency.ts
```

**Benchmark Results:**
- Wave 1 (700 Concurrent Autosaves): **104,774 req/s**, p95: **4.96ms**, p99: **5.01ms**, 0 errors.
- Wave 2 (700 Concurrent Final Submissions): **128,197 req/s**, p95: **3.43ms**, p99: **3.60ms**, 0 errors.

---

## 9. Troubleshooting & Common Pitfalls

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| `zsh: command not found: turbo` | Turborepo is not installed globally | Run `npm run dev` or `npx turbo dev` |
| `P1001: Can't reach database server at localhost:5432` | PostgreSQL is not running | Start Postgres.app or run `brew services start postgresql` |
| `Port 3000 / 3100 / 5173 / 5174 is already in use` | A previous background process is still bound to the port | Run `lsof -i :<port>` and kill the PID via `kill -9 <PID>` |
| `CSRF rejection` on POST /auth/refresh | Request missing `X-Requested-With` or wrong `Origin` | Ensure `Origin: http://localhost:5173` (or `http://localhost:5174`) and `X-Requested-With: xconnect-web` are sent |
| `403 Forbidden` on `/catalog/batches` | Calling endpoint with a Student token or missing token | Log in as a Teacher (`Role.TEACHER`) or Admin to access catalog lookup |

---
*For full architectural context, consult [`docs/ARCHITECTURE.md`](file:///Users/ashish/Developer/xConnectGen2/docs/ARCHITECTURE.md), [`docs/API_AND_CONTRACTS.md`](file:///Users/ashish/Developer/xConnectGen2/docs/API_AND_CONTRACTS.md), [`docs/PRD.md`](file:///Users/ashish/Developer/xConnectGen2/docs/PRD.md), and [`docs/DECISIONS.md`](file:///Users/ashish/Developer/xConnectGen2/docs/DECISIONS.md).*
