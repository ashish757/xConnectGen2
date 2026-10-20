# Agent instructions: College Quiz Platform (repo: xConnectGen2)

## What this project is
A web application for running timed quizzes in a single college across many batches. Teachers create quizzes for a batch, students attempt them within a fixed server-timed window, and grading is automatic. It will grow into a college management system (attendance, announcements, management role).

Read these before starting any task:
- `docs/PRD.md`: product requirements (source of truth for behaviour)
- `docs/DECISIONS.md`: architecture decisions already made

If a task conflicts with either file, stop and ask instead of choosing silently.

## Tech stack
- Monorepo: npm workspaces + Turborepo. Package scope: `@xconnect`.
- Backend: NestJS (TypeScript). Not Next.js.
- Microservices: Nest's built-in microservices support, TCP transport for now (Redis or gRPC later).
- Database: PostgreSQL with Prisma (not introduced yet; Phase 1).
- Frontend: React + TypeScript + Vite, Redux Toolkit (RTK Query), shadcn/ui on Tailwind. Mobile-first.

## Repo layout
- `apps/gateway`: public HTTP API gateway (port 3000)
- `apps/auth-service`: microservice, TCP port 4001
- `apps/user-service`: microservice, TCP port 4002
- `apps/quiz-service`: microservice, TCP port 4003
- `apps/web`: React client for students and teachers
- Planned later: `apps/admin-gateway`, `apps/admin-web`
- `packages/config`: shared TypeScript base config (`tsconfig.base.json`)
- `packages/contracts`: service names, message names and payload types shared by all apps
- `packages/common`: shared guards, interceptors, logging, errors
- Planned later: `packages/ui`, `packages/api-client`

## Architecture rules (do not break)
1. Every Nest app is a standalone package inside the Turborepo workspace. Do NOT use Nest's own monorepo mode (no `projects` in `nest-cli.json`).
2. Microservices have no HTTP port. They listen on a transport and handle messages with `@MessagePattern` / `@EventPattern`. Only the gateways are HTTP apps.
3. Message names and payload types live in `@xconnect/contracts`. Never hardcode message strings or service names in an app.
4. Each service owns its own data. A service never reads or writes another service's tables. It asks through messages.
5. No database foreign keys across services. Store other services' ids (user id, batch id) as plain values.
6. Microservices are never exposed publicly. Only gateways face the outside.
7. Ports and hosts come from environment variables, with the defaults listed above and host `127.0.0.1`.
8. Every microservice answers the health message `health.ping` (name from contracts) with `{ service, status: "ok", timestamp }`.

## Security rules
- No secrets, passwords, tokens or real personal data in the repo. Use `.env` files (git-ignored) and commit only `.env.example`.
- Validate every external input with DTOs and a validation pipe that rejects unknown fields.
- Never return a quiz's correct answers to students.
- Never log passwords, OTPs, tokens or full phone numbers.
- Authorization is enforced on the server on every request, never only in the UI.

## Coding conventions
- TypeScript strict mode. No `any` unless unavoidable, with a comment saying why.
- Follow standard Nest structure: modules, controllers, providers. Small focused files.
- Shared types go in `@xconnect/contracts`, not duplicated between apps.
- Keep changes minimal and focused on the task. Do not refactor unrelated code.

## Working rules
- Before creating a file, check whether it already exists.
- Do not add dependencies without saying which and why. Install with `npm install <pkg> -w <workspace>` from the repo root.
- Do not edit `turbo.json`, root `package.json`, or anything in `packages/config` unless the task says so.
- Do not create features that belong to a later phase.
- Run scripts from the repo root through Turborepo (`npx turbo build`, `npx turbo dev`).
- Every task ends with: run `npx turbo build`, and report the exact result and anything you could not verify. Do not claim something works unless you ran it.

## Current status
Phase 1 in progress: Task 18 completed. Implemented an append-only admin audit log in `user-service` and exposed read endpoints (`GET /admin/audit`, `GET /admin/audit/:id`) on `admin-gateway`. Added `AuditEntry` model to `schema.prisma` with indexes on `occurredAt`, `actorId`, and `(entityType, entityId)` via migration `add_audit_log`, along with PostgreSQL triggers (`audit_entry_no_update_delete` and `audit_entry_no_truncate`) enforcing immutability by throwing an exception on any `UPDATE`, `DELETE`, or `TRUNCATE`. Updated `@xconnect/contracts` with `AuditAction` enum, `AuditEntryItem`, `AuditChange`, and message patterns `user.admin.audit.list` and `user.admin.audit.get` (no audit mutation patterns). Implemented `AuditService` in `user-service` with transactional atomicity for entity changes and resilient fallback for non-transactional/background tasks. Enforced data masking before persisting: phone numbers show only last 4 digits (`******3210`), emails show first char and domain (`a***@example.org`), and sensitive fields (`password`, `temporaryPassword`, `secret`, `token`, `otp`, `hash`) are replaced with `[redacted]`, with zero logging of audit contents. Registered audit logging across departments, clusters, batches, students, teachers, and imports (stage, commit started, commit completed, cancelled, credentials retrieved with count only; no per-row import audit logging). Added read-only endpoints on `admin-gateway` (`GET /admin/audit` with UUID validation, max 100 pageSize, and max 90-day date range validation; `GET /admin/audit/:id` with 404 for non-existent entries; strictly no POST/PUT/PATCH/DELETE routes). All 27 test suites (317 tests) across the monorepo pass, `npx turbo build` succeeds cleanly, trigger immutability verified via psql, and live curl flow verified end-to-end.

## Out of scope for now
Database and Prisma, authentication logic, Redis, WebSockets, file uploads, anti-cheating measures, admin gateway and admin web app.