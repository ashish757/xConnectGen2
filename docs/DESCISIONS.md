# Architecture decisions

## Monorepo
- npm workspaces + Turborepo. Each Nest app is a normal standalone package, not Nest monorepo mode, because Turborepo already handles build order and caching, and separate packages deploy independently.
- Shared packages compile to `dist` and are imported by name (`@xconnect/contracts`). Build order uses `dependsOn: ["^build"]`.

## Backend shape
- Public API Gateway (HTTP) + three microservices: Auth, User, Quiz. A separate Admin Gateway and admin web app are added later; admin logic lives inside the owning services in dedicated admin handlers.
- Transport: TCP for now; Redis or gRPC later. The transport is swappable because names and payloads live in `@xconnect/contracts`.
- Ports: gateway 3000, auth 4001, user 4002, quiz 4003.
- Health checks go over the transport: each microservice answers `health.ping`; the gateway's `/health` calls all three and reports the results.

## Data
- One PostgreSQL database initially, one Prisma schema per service, each service owning its own tables. No cross-service foreign keys. Not set up in Phase 0.
- Batches live in the User Service for now (no separate Academic service).
- One local PostgreSQL database (`xconnect`) with one Postgres schema per service: `auth`, `users`, `quiz`. Each service connects with `DATABASE_URL=...?schema=<name>` and keeps its own Prisma schema, client and migrations, so migration histories never collide. Migrations only (`prisma migrate`), never `db push`. Ids are UUIDs.

## Auth (Phase 1)
- Gateway verifies the access token (short-lived JWT); services trust the gateway for identity and enforce role and ownership rules.
- Refresh token in an httpOnly cookie, rotated on every use. Argon2id password hashing.
- Students log in with admission number (initial password is their phone number, forced reset); teachers with email and a temporary password. OTP reset goes to the college email.

## Quizzes (Phase 2 and 3)
- The server owns the clock. A fixed start and end for everyone; late starters get less time.
- Every answer autosaves; a background sweeper finalises attempts after the end time.
- Scores are computed from stored chosen options and the current answer key, so key corrections can recalculate everything.
- No WebSockets in v1. Questions are Markdown with LaTeX; one mark each; no negative marking.
- Quiz states: DRAFT and PUBLISHED and CANCELLED are stored; Scheduled, Live and Closed are derived from the current server time against startsAt and startsAt plus duration. Teachers may edit a published quiz until it starts. The answer key may be corrected only after the quiz closes. Students see their own score after the quiz closes, never correct answers. Times are stored in UTC and displayed in IST. Questions are replaced as a whole set (not one at a time), maximum 100 questions per quiz, 2 to 4 options each, exactly one correct, 1 mark each.

## Frontend
- React + Vite + Redux Toolkit with RTK Query, shadcn/ui on Tailwind, mobile-first. A separate admin web app comes later.