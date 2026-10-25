# College Quiz Platform (xConnectGen2)

A web application for running timed quizzes in a single college across many batches.
Teachers create quizzes for a batch, students attempt them within a fixed server-timed window, and grading is automatic.

## Prerequisites
- Node.js `>= 20.0.0`
- npm `>= 10.0.0`

## Installation
Install dependencies across all workspaces from the repository root:
```bash
npm install
```

## Ports

| Application | Port | Type | Description |
| --- | --- | --- | --- |
| `web` | `5173` | HTTP | React + Vite client application (Student & Faculty Portal) |
| `admin-web` | `5174` | HTTP | React + Vite client application (Super Admin Portal) |
| `gateway` | `3000` | HTTP | NestJS Public API Gateway (Students & Teachers) |
| `admin-gateway` | `3100` | HTTP | NestJS Admin API Gateway (Super Admin only) |
| `auth-service` | `4001` | TCP | NestJS Authentication Microservice |
| `user-service` | `4002` | TCP | NestJS User & Batch Management Microservice |
| `quiz-service` | `4003` | TCP | NestJS Quiz & Attempt Microservice |
| `academic-service` | `4004` | TCP | NestJS Academic Operations (Timetables, Lectures, Attendance) Microservice |

> **Note on Tokens & Cookies:** Admin authentication tokens (audience claim `xconnect-admin`) and cookies (`xc_admin_refresh`) are strictly isolated from the public gateway tokens (audience `xconnect`) and cookies (`xc_refresh`). A public gateway session cannot access `admin-gateway`, and admin sessions cannot be used on the public gateway.

## Environment Variables
Copy the `.env.example` file in each app workspace to `.env`:
```bash
cp apps/auth-service/.env.example apps/auth-service/.env
cp apps/user-service/.env.example apps/user-service/.env
cp apps/quiz-service/.env.example apps/quiz-service/.env
cp apps/academic-service/.env.example apps/academic-service/.env
cp apps/gateway/.env.example apps/gateway/.env
cp apps/admin-gateway/.env.example apps/admin-gateway/.env
cp apps/web/.env.example apps/web/.env
cp apps/admin-web/.env.example apps/admin-web/.env
```

## Running the Project

### Development (Start All Services)
Start all microservices, API gateways (public & admin), and web client concurrently:
```bash
npm run dev
```

### Build (All Packages and Apps)
Build all packages and applications:
```bash
npm run build
```

## Health Checks
- **Public API Gateway Endpoint**: [http://localhost:3000/health](http://localhost:3000/health)
  ```bash
  curl -i http://localhost:3000/health
  ```
- **Admin API Gateway Endpoint**: [http://localhost:3100/health](http://localhost:3100/health)
  ```bash
  curl -i http://localhost:3100/health
  ```
  Both return `200 OK` with JSON `{ status: "ok", services: ... }` when all microservices are healthy, or `503 Service Unavailable` with `{ status: "degraded", services: ... }` if any service is down.
- **Web App Dashboard**: [http://localhost:5173/](http://localhost:5173/)
  Displays overall status and individual microservice health cards with live refresh.
