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

The project is structured as a Turborepo monorepo with 5 independent applications, 3 shared packages, and 1 local PostgreSQL database (`xconnect`) divided into dedicated schemas.

```
                    ┌───────────────────────────────┐
                    │      React Web Client         │
                    │   apps/web (Port 5173)        │
                    └──────────────┬────────────────┘
                                   │ HTTP
                                   ▼
                    ┌───────────────────────────────┐
                    │       Public Gateway          │
                    │   apps/gateway (Port 3000)    │
                    └──────────────┬────────────────┘
                                   │ TCP (Microservices)
          ┌────────────────────────┼────────────────────────┐
          │ (Port 4001)            │ (Port 4002)            │ (Port 4003)
          ▼                        ▼                        ▼
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│   Auth Service   │     │   User Service   │     │   Quiz Service   │
│ (schema: auth)   │     │ (schema: users)  │     │ (schema: quiz)   │
└──────────────────┘     └──────────────────┘     └──────────────────┘
          ▲                        ▲
          │ TCP                    │ TCP
          └────────────────────────┴────────────────────────┐
                                   │                        │
                    ┌──────────────┴────────────────┐       │
                    │        Admin Gateway          │       │
                    │ apps/admin-gateway (Port 3100)│───────┘
                    └───────────────────────────────┘
```

### Services & Port Allocations
| Service / App | Type | Port / Protocol | Postgres Schema | Description |
| :--- | :--- | :--- | :--- | :--- |
| **`apps/web`** | Frontend (Vite) | `http://localhost:5173` | — | Student & Teacher portal (React 19, RTK Query, Tailwind CSS, shadcn/ui) |
| **`apps/gateway`** | Public API (HTTP) | `http://localhost:3000` | — | Gateway for students and teachers (Auth, Catalog, Quizzes) |
| **`apps/admin-gateway`** | Admin API (HTTP) | `http://localhost:3100` | — | Restricted Gateway for Super Admins (Management, Imports, Audit Logs) |
| **`apps/auth-service`** | Microservice (TCP) | `127.0.0.1:4001` | `auth` | Credentials, Argon2id hashing, Ed25519 JWTs, OTPs, Refresh sessions |
| **`apps/user-service`** | Microservice (TCP) | `127.0.0.1:4002` | `users` | Departments, Clusters, Batches, Profiles, Import pipeline, Audit log |
| **`apps/quiz-service`** | Microservice (TCP) | `127.0.0.1:4003` | `quiz` | Quizzes, Questions, Options, Attempts, Grading |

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
# Frontend React / Vitest suite
npm test -w @xconnect/web

# Microservice unit & actor guard tests
npm test -w @xconnect/auth-service
npm test -w @xconnect/user-service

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
2. Generate Prisma clients for `auth-service`, `user-service`, and `quiz-service`.
3. Start all three microservices on ports `4001`, `4002`, `4003`.
4. Start both gateways on ports `3000` (public) and `3100` (admin).
5. Start Vite for the web frontend on `http://localhost:5173`.

### Option B: Running Individual Services in Separate Terminals
If you want isolated terminal logs for each service:

- **Terminal 1 (Auth Service)**: `npm run dev -w @xconnect/auth-service`
- **Terminal 2 (User Service)**: `npm run dev -w @xconnect/user-service`
- **Terminal 3 (Quiz Service)**: `npm run dev -w @xconnect/quiz-service`
- **Terminal 4 (Gateway)**: `npm run dev -w @xconnect/gateway`
- **Terminal 5 (Web UI)**: `npm run dev -w @xconnect/web`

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
    "quiz-service": { "status": "ok", "timestamp": "..." }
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

### ✅ Working & Implemented Features
- **Security & Identity**:
  - Asymmetric Ed25519 JWT signing and verification.
  - Argon2id password hashing.
  - Cookie-based refresh token rotation with reuse detection & family revocation.
  - Rate limiting & progressive login backoff with Throttler.
  - CSRF protection via double-submit / origin verification.
  - OTP password reset flow via email (console provider or SMTP).
  - Forced password reset on first login.
- **Web Frontend (`apps/web`)**:
  - React 19 + TypeScript + Vite.
  - Redux Toolkit & RTK Query session management with automatic token refresh mutex.
  - Responsive layouts down to 360px mobile viewports.
  - Accessible forms (`react-hook-form` + `zod` validation) for Login, Change Password, Forgot Password, Reset Password.
  - Role-protected routes (`ProtectedRoute`) for `/student` and `/teacher`.
- **Academic Hierarchy & User Management**:
  - Departments, Clusters, and Batches management.
  - Student and Teacher profiles with phone normalization and batch assignments.
- **Bulk CSV / Excel Import Engine**:
  - Staged upload pipeline (`exceljs` & `csv-parse`) with per-row validation and deduplication.
  - Commit machinery creating accounts and auth credentials.
  - AES-256-GCM encryption of generated teacher credentials with one-time retrieval.
- **Database Architecture & Integrity**:
  - Append-only audit logging with PostgreSQL database trigger preventing modifications.
  - Multi-schema PostgreSQL isolation (`auth`, `users`, `quiz`).
  - Read-only Teacher batch & catalog lookup with data sanitization.
  - Quiz Authoring Schema with check constraints on duration (1-300 mins) and options (1-4) plus partial unique index for single correct option.
  - Authoring contracts in `@xconnect/contracts` for draft creation, question sets, publishing, and cancellation.

---

### ⏳ In Progress & Yet to be Implemented
- **Quiz Authoring Business Handlers** (Coming in the next tasks):
  - Microservice handlers for `quiz.create-draft`, `quiz.update`, `quiz.questions.replace`, `quiz.publish`, and `quiz.cancel`.
  - Gateway routes exposing quiz authoring to teachers.
- **Quiz Taking & Attempt Engine** (Phase 2):
  - Student eligibility checks against batch and subgroup.
  - Server-synchronized timer (countdown clock).
  - Autosaving answers per question during active window.
  - Background sweeper worker finalising expired attempts and computing grades.
  - Answer key correction and automatic score recalculation.
- **Admin Web App** (`apps/admin-web`):
  - A separate React dashboard for super admins (all administrative actions are currently tested and fully operational via the HTTP API in `apps/admin-gateway`).
- **Deferred / Non-Goals for v1**:
  - Redis cache & WebSockets.
  - Anti-cheating measures (tab switching detection, full-screen lock).
  - Question bank, subjective questions, negative marking.
  - Mobile apps (iOS/Android).

---

## 8. Troubleshooting & Common Pitfalls

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| `zsh: command not found: turbo` | Turborepo is not installed globally | Run `npm run dev` or `npx turbo dev` |
| `P1001: Can't reach database server at localhost:5432` | PostgreSQL is not running | Start Postgres.app or run `brew services start postgresql` |
| `Port 3000 / 4001 / 5173 is already in use` | A previous background process is still bound to the port | Run `lsof -i :3000 -i :4001 -i :5173` and kill the PID via `kill -9 <PID>` |
| `CSRF rejection` on POST /auth/refresh | Request missing `X-Requested-With` or wrong `Origin` | Ensure `Origin: http://localhost:5173` and `X-Requested-With: XMLHttpRequest` are sent |
| `403 Forbidden` on `/catalog/batches` | Calling endpoint with a Student token or missing token | Log in as a Teacher (`Role.TEACHER`) to access catalog lookup |

---
*Happy testing! For questions on requirements, consult [`docs/College Quiz Platform PRD (v1).md`](file:///Users/ashish/Developer/xConnectGen2/docs/College%20Quiz%20Platform%20PRD%20%28v1%29.md) and [`docs/DESCISIONS.md`](file:///Users/ashish/Developer/xConnectGen2/docs/DESCISIONS.md).*
