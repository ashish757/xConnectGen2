# xConnectGen2

Single-college academic operations and assessment platform (timed online quizzes, centralized question bank, weekly timetables, lecture calendar, attendance tracking, shortage analytics, and bulk roster/timetable imports).

## Prerequisites
- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- PostgreSQL `16+` (local instance or via Docker Compose)

## Installation
Install dependencies across all workspaces from the repository root:
```bash
npm install
```

## Documentation Map (Start Here for AI Agents & Engineers)

| Document | Purpose |
| :--- | :--- |
| [`AGENT.md`](file:///Users/ashish/Developer/xConnectGen2/AGENT.md) | AI agent rules, invariants, domain summary, and current implementation status |
| [`docs/ARCHITECTURE.md`](file:///Users/ashish/Developer/xConnectGen2/docs/ARCHITECTURE.md) | Deep-dive into internal mechanics, business + technical glossary, DB triggers, crons, and cross-service flows |
| [`docs/API_AND_CONTRACTS.md`](file:///Users/ashish/Developer/xConnectGen2/docs/API_AND_CONTRACTS.md) | Complete HTTP gateway endpoints, TCP message patterns, frontend routes, and `ErrorCode` mappings |
| [`docs/DECISIONS.md`](file:///Users/ashish/Developer/xConnectGen2/docs/DECISIONS.md) | Architectural Decision Records (ADRs) across all phases |
| [`docs/PRD.md`](file:///Users/ashish/Developer/xConnectGen2/docs/PRD.md) | Product Requirements Document (Parts A, B, and C) |
| [`docs/GUIDE.md`](file:///Users/ashish/Developer/xConnectGen2/docs/GUIDE.md) | Local development, seeding scripts, manual testing walkthroughs, and troubleshooting |
| [`docs/DEPLOYMENT.md`](file:///Users/ashish/Developer/xConnectGen2/docs/DEPLOYMENT.md) | Production network topology, cloud hosting, migrations, key rotation, and backups |
| [`docs/RUNBOOK.md`](file:///Users/ashish/Developer/xConnectGen2/docs/RUNBOOK.md) | Incident triage, emergency admin reset, stalled import & timetable sync remediation |
| [`docs/DATA_RETENTION.md`](file:///Users/ashish/Developer/xConnectGen2/docs/DATA_RETENTION.md) | Personal data inventory, retention windows, and DPDP Act 2023 alignment |
| [`docs/QUESTION_BANK.md`](file:///Users/ashish/Developer/xConnectGen2/docs/QUESTION_BANK.md) | Question Bank, draft/schedule lifecycle, and KaTeX math specification (Tasks F1–F6) |
| [`docs/QUIZ_DELIVERY.md`](file:///Users/ashish/Developer/xConnectGen2/docs/QUIZ_DELIVERY.md) | Per-attempt shuffling and quiz content cache specification (Tasks G1–G4) |
| [`load-tests/README.md`](file:///Users/ashish/Developer/xConnectGen2/load-tests/README.md) | k6 concurrency suites, benchmark script, and PostgreSQL EXPLAIN optimization |

## Monorepo Layout & Ports

| Application / Package | Port / Type | Description |
| :--- | :--- | :--- |
| `apps/web` | `5173` (HTTP) | React 19 + Vite client application (Student & Faculty Portal) |
| `apps/admin-web` | `5174` (HTTP) | React 19 + Vite client application (Super Admin Portal) |
| `apps/gateway` | `3000` (HTTP) | NestJS Public API Gateway (Students & Teachers) |
| `apps/admin-gateway` | `3100` (HTTP) | NestJS Admin API Gateway (Super Admin only) |
| `apps/auth-service` | `4001` (TCP) | NestJS Authentication Microservice (`auth` schema) |
| `apps/user-service` | `4002` (TCP) | NestJS User, Organization & Import Microservice (`users` schema) |
| `apps/quiz-service` | `4003` (TCP) | NestJS Question Bank, Quiz & Attempt Engine (`quiz` schema) |
| `apps/academic-service` | `4004` (TCP) | NestJS Timetables, Lectures, Overrides & Attendance (`academic` schema) |
| `packages/contracts` | Shared pkg | Service names, TCP message patterns, DTO/payload types, `ErrorCode`, `timing.ts` |
| `packages/common` | Shared pkg | Guards (`AuthGuard`, `RolesGuard`, `ScopeGuard`, `CsrfGuard`), `GlobalHttpExceptionFilter`, decorators |
| `packages/api-client` | Shared pkg | Single-flight `createSessionManager` (in-memory token + proactive refresh) |
| `packages/ui` | Shared pkg | Shared shadcn/Tailwind components + `MathText` (KaTeX + `mhchem`) |
| `packages/config` | Shared pkg | Shared TypeScript base configuration |

> **Note on Tokens & Cookies:** Admin authentication tokens (audience `xconnect-admin`) and cookies (`xc_admin_refresh`) are strictly isolated from public gateway tokens (audience `xconnect`) and cookies (`xc_refresh`).

## Running the Project

### Local Development (All Services)
Copy `.env.example` to `.env` in each app workspace (see [`docs/GUIDE.md`](file:///Users/ashish/Developer/xConnectGen2/docs/GUIDE.md) for required keys), run Prisma migrations, and start everything concurrently:
```bash
npm run dev
```

- **Student and Teacher Portal**: [http://localhost:5173/](http://localhost:5173/)
- **Admin Portal**: [http://localhost:5174/](http://localhost:5174/)

### Docker Compose (Containerized Stack)
A full containerized stack (`postgres`, `migrations`, 4 microservices, both gateways, and `nginx` on port `80`) is defined in [`docker-compose.yml`](file:///Users/ashish/Developer/xConnectGen2/docker-compose.yml):
```bash
docker compose up --build
```

## Build, Lint & Test
```bash
npm run build   # Builds all shared packages and apps via Turborepo
npm run lint    # Runs workspace linters
npm run test    # Runs Jest & Vitest suites across workspaces
```

## Health Checks
- **Public API Gateway**: `curl -i http://localhost:3000/health`
- **Admin API Gateway**: `curl -i http://localhost:3100/health`

Both return `200 OK` (`{ status: "ok", ... }`) when all 4 microservices respond to `health.ping`, or `503 Service Unavailable` (`{ status: "degraded", ... }`) if any microservice is unreachable.
