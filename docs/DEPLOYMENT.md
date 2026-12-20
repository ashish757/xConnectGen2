# xConnectGen2 Production Deployment & Infrastructure Guide

This guide details the deployment options, network architecture, environment variable inventory, database migrations, cryptographic key rotation, and backup strategy for xConnectGen2.

---

## 1. Network Topology & Port Mapping

xConnectGen2 enforces strict network segmentation. Internal microservices communicate over internal TCP channels and **must never** be exposed to public ingress.

```mermaid
graph TD
  UserBrowser["Student / Teacher Browser"] -->|HTTPS :443| CaddyEdge["Caddy TLS Edge (:80 / :443)"]
  AdminBrowser["Super Admin Browser"] -->|HTTPS :443 + CIDR Lock| CaddyEdge

  subgraph "Docker Internal Network (xconnect-net)"
    CaddyEdge -->|HTTP :8080| NginxRouter["Unprivileged Nginx (:8080)\nSPA Static + Rate Limits"]
    NginxRouter -->|/api/* & /uploads/*| PublicGateway["Public Gateway :3000"]
    NginxRouter -->|/admin-api/*| AdminGateway["Admin Gateway :3100"]

    PublicGateway -->|TCP :4001| AuthService["Auth Service :4001"]
    PublicGateway -->|TCP :4002| UserService["User Service :4002"]
    PublicGateway -->|TCP :4003| QuizService["Quiz Service :4003"]
    PublicGateway -->|TCP :4004| AcademicService["Academic Service :4004"]

    AdminGateway -->|TCP :4001| AuthService
    AdminGateway -->|TCP :4002| UserService
    AdminGateway -->|TCP :4003| QuizService
    AdminGateway -->|TCP :4004| AcademicService

    AuthService -->|Schema: auth| PostgreSQL[("PostgreSQL 16+")]
    UserService -->|Schema: users| PostgreSQL
    QuizService -->|Schema: quiz| PostgreSQL
    AcademicService -->|Schema: academic| PostgreSQL
  end
```

### Port Allocation
| Service / App | Role | Public Ingress | Internal Port | Protocol |
| :--- | :--- | :--- | :--- | :--- |
| `apps/web` | Student / Teacher Frontend SPA | Yes (via CloudFront / S3 / CDN) | N/A | HTTPS |
| `apps/admin-web` | Super Admin Frontend SPA | Restricted (VPN / IP-allowlist) | N/A | HTTPS |
| `apps/gateway` | Public HTTP API Gateway | Yes (Load Balancer / Ingress) | 3000 | HTTP / HTTPS |
| `apps/admin-gateway` | Admin HTTP API Gateway | Restricted (Internal ALB / VPN) | 3100 | HTTP / HTTPS |
| `apps/auth-service` | Authentication Microservice | **No** (Private subnet only) | 4001 | TCP NestJS |
| `apps/user-service` | User Catalog & Audit Microservice | **No** (Private subnet only) | 4002 | TCP NestJS |
| `apps/quiz-service` | Quiz & Attempt Engine Microservice | **No** (Private subnet only) | 4003 | TCP NestJS |
| `apps/academic-service`| Timetable & Attendance Microservice| **No** (Private subnet only) | 4004 | TCP NestJS |
| PostgreSQL 16+ | Primary Relational Database | **No** (Private subnet only) | 5432 | TCP |

---

## 2. Cloud Hosting Options

### Option A: Zero-Downtime Docker Compose on Azure VM (Default Active Pipeline)
1. **Edge & Automatic HTTPS (`docker/Caddyfile`)**: Unprivileged Caddy terminates TLS (`80`/`443`), auto-provisions & renews Let's Encrypt certificates when `SITE_ADDRESS=<your-domain>` is set in `.env`, sends HSTS, and enforces optional `ADMIN_ALLOWED_CIDRS` IP allowlisting across both `/admin/*` and `/admin-api/*`.
2. **Internal Router & SPAs (`docker/Dockerfile.nginx`, `docker/nginx.conf`)**: Serves `apps/web` at `/` and `apps/admin-web` at `/admin/` (built with isolated `VITE_BASE_PATH=/admin/`), proxies `/api/`, `/admin-api/`, and `/uploads/quiz-images/`, unwraps real client IPs from Caddy for accurate per-IP rate limiting, and transparently retries upstream reads during rolling updates.
3. **Zero-Downtime Deploys (`scripts/deploy.sh`)**: Pre-validates `.env` and `.env.docker` (`scripts/validate-env.sh`), takes a verified backup, runs Prisma migrations in an isolated container, and performs scale-up-then-drain (`1 -> 2 -> wait healthy -> SIGTERM drain -> 1`) across all stateless services so live quiz sessions are never interrupted.
4. **Scheduled Encrypted Offsite Backups (`scripts/backup.sh`, `scripts/install-backup-cron.sh`)**: Installs `/etc/cron.d/xconnect-backup` (`02:00 AM IST` daily), verifies `pg_dump` archives with `pg_restore --list`, optionally encrypts with AES-256-CBC (PBKDF2 600k iterations via `BACKUP_PASSPHRASE`), and uploads directly to Azure Blob Storage (`BACKUP_AZURE_SAS_URL`) or S3/Cloudflare R2 (`BACKUP_S3_URI`).

### Option B: AWS Managed Multi-Cluster Deployment
1. **Compute**: AWS ECS Fargate with dual clusters (Public Ingress cluster for Gateways; Internal cluster for microservices).
2. **Database**: Amazon RDS for PostgreSQL (Multi-AZ, db.t4g.medium or larger, automated backups enabled).
3. **Frontend Hosting**: Amazon S3 + Amazon CloudFront (with Origin Access Control).
4. **Secrets & Config**: AWS Secrets Manager (for `JWT_PRIVATE_KEY`, `DATABASE_URL`) + AWS Systems Manager Parameter Store.
5. **Backups**: AWS Backup (automated daily snapshots with 35-day retention + S3 glacier vault).

### Option C: Microsoft Azure Container Apps Deployment
1. **Compute**: Azure Container Apps (ACA) in an Internal Virtual Network environment.
2. **Database**: Azure Database for PostgreSQL Flexible Server (Zone redundant, General Purpose D2ds_v5).
3. **Frontend Hosting**: Azure Static Web Apps or Azure Blob Storage + Azure Front Door.
4. **Secrets & Config**: Azure Key Vault integrated via ACA secret references.
5. **Backups**: Azure Backup vault with geo-redundant storage (GRS).

---

## 3. Environment Variable Inventory

### Shared Global Secrets
- `JWT_PRIVATE_KEY`: Base64-encoded PKCS#8 Ed25519 private key (used by `auth-service` only).
- `JWT_PUBLIC_KEY`: Base64-encoded SPKI Ed25519 public key (used by all gateways for stateless verification).
- `COOKIE_SECRET`: High-entropy 32-byte secret for signed cookies.

### `apps/gateway` (Public Gateway)
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Listening HTTP port | `3000` |
| `JWT_PUBLIC_KEY` | Ed25519 SPKI public key (base64) | `MCowBQYDK2VwAyEA...` |
| `CORS_ORIGINS` | Comma-separated allowed web origins | `https://portal.college.edu` |
| `COOKIE_NAME` | Refresh token cookie name | `xc_refresh` |
| `AUTH_HOST`, `AUTH_PORT` | Auth microservice TCP host/port | `auth-service`, `4001` |
| `USER_HOST`, `USER_PORT` | User microservice TCP host/port | `user-service`, `4002` |
| `QUIZ_HOST`, `QUIZ_PORT` | Quiz microservice host/port | `quiz-service`, `4003` |
| `ACADEMIC_HOST`, `ACADEMIC_PORT` | Academic microservice host/port | `academic-service`, `4004` |
| `THROTTLE_LIMIT` | Global rate limit ceiling per IP/min | `300` |
| `THROTTLE_LOGIN_LIMIT` | Login rate limit per IP/15min | `5` |
| `THROTTLE_FORGOT_LIMIT`| OTP request rate limit per IP/15min | `3` |

### `apps/admin-gateway` (Admin Gateway)
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Listening HTTP port | `3100` |
| `JWT_PUBLIC_KEY` | Ed25519 SPKI public key (base64) | `MCowBQYDK2VwAyEA...` |
| `ADMIN_CORS_ORIGINS` | Allowed admin portal origin | `https://admin.college.edu` |
| `COOKIE_NAME` | Admin refresh cookie name | `xc_admin_refresh` |
| `AUTH_HOST`, `AUTH_PORT` | Auth microservice host/port | `auth-service`, `4001` |
| `USER_HOST`, `USER_PORT` | User microservice host/port | `user-service`, `4002` |
| `QUIZ_HOST`, `QUIZ_PORT` | Quiz microservice host/port | `quiz-service`, `4003` |
| `ACADEMIC_HOST`, `ACADEMIC_PORT` | Academic microservice host/port | `academic-service`, `4004` |
| `THROTTLE_LIMIT` | Admin rate limit ceiling per IP/min | `600` |

### `apps/auth-service`
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Microservice listening port | `4001` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/xconnect?schema=auth` |
| `JWT_PRIVATE_KEY` | Base64 PKCS#8 Ed25519 private key | `MC4CAQAwBQYDK2VwBCIEI...` |
| `SECURITY_EVENT_RETENTION_DAYS` | Security event retention window | `90` |

### `apps/user-service`
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Microservice listening port | `4002` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/xconnect?schema=users` |
| `TEACHER_TEMP_PASSWORD_KEY` | 32-byte AES key for temp passwords | `<base64-32-bytes>` |

### `apps/quiz-service`
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Microservice listening port | `4003` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/xconnect?schema=quiz` |

### `apps/academic-service`
| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Microservice listening port | `4004` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@host:5432/xconnect?schema=academic` |
| `TIMEZONE` | Authoritative institution timezone | `Asia/Kolkata` |

---

## 4. Database Migrations & Safe Deployment

### Multi-Schema Isolation
All services connect to the same PostgreSQL cluster, but use isolated schemas (`auth`, `users`, `academic`, `quiz`). This preserves strict domain boundaries without distributed transactions.

### Running Migrations Safely
Migrations must **never** be run from application startup hooks. Run migrations as a pre-deployment step:

```bash
# In CI/CD deployment pipeline or migration init-container:
npx prisma migrate deploy --schema=apps/auth-service/prisma/schema.prisma
npx prisma migrate deploy --schema=apps/user-service/prisma/schema.prisma
npx prisma migrate deploy --schema=apps/academic-service/prisma/schema.prisma
npx prisma migrate deploy --schema=apps/quiz-service/prisma/schema.prisma
```

### Zero-Downtime Migration Rules
1. **Expand and Contract**:
   - Step 1: Add new nullable columns or tables. Deploy application code that writes to both old and new columns.
   - Step 2: Backfill existing records.
   - Step 3: Deploy application code reading from new columns.
   - Step 4: Drop old unused columns in a subsequent release.
2. **Lock Timeouts**: Always execute migrations with statement timeouts to prevent table locks from blocking production queries:
   ```sql
   SET lock_timeout = '5s';
   ```

---

## 5. Key Generation and Rotation

xConnectGen2 uses Ed25519 (EdDSA) asymmetrical keypairs for JWT issuance and verification.

### Generating a New Ed25519 Keypair
```bash
# Generate private key (PKCS#8 PEM)
openssl genpkey -algorithm ED25519 -out private.pem

# Extract public key (SPKI PEM)
openssl pkey -in private.pem -pubout -out public.pem

# Base64 encode for environment injection:
cat private.pem | base64 | tr -d '\n' > private_base64.txt
cat public.pem | base64 | tr -d '\n' > public_base64.txt
```

### Zero-Downtime Key Rotation Procedure
1. Generate new keypair `Key-B`.
2. Update Gateways: Configure gateways to accept either `Key-A` or `Key-B` public keys for verification.
3. Update `auth-service`: Switch `JWT_PRIVATE_KEY` to `Key-B`. Newly issued tokens are signed by `Key-B`.
4. Wait 15 minutes (maximum access token lifetime). All active access tokens signed with `Key-A` naturally expire.
5. Retire `Key-A` from gateway verification configurations.

---

## 6. Database Backups and Disaster Recovery

### Backup Strategy
1. **Point-In-Time Recovery (PITR)**:
   - Continuous WAL (Write-Ahead Logging) archiving with 1-minute granularity, retained for 14 days.
2. **Daily Physical Backups**:
   - Automated full snapshots taken at 02:00 AM IST. Retained for 35 days.
3. **Cross-Region Replication**:
   - Secondary read-replica or daily cold snapshot copied to an alternate cloud region.

### Backup & Restore Smoke Test Procedure
```bash
# 1. Export database dump
pg_dump -h localhost -U postgres -d xconnect --format=custom -f /backups/xconnect_snapshot.dump

# 2. Test restore into a temporary scratch database
createdb -h localhost -U postgres xconnect_test_restore
pg_restore -h localhost -U postgres -d xconnect_test_restore /backups/xconnect_snapshot.dump

# 3. Verify row counts and integrity
psql -h localhost -U postgres -d xconnect_test_restore -c "SELECT count(*) FROM users.students;"
psql -h localhost -U postgres -d xconnect_test_restore -c "SELECT count(*) FROM academic.attendance_records;"

# 4. Clean up test database
dropdb -h localhost -U postgres xconnect_test_restore
```
