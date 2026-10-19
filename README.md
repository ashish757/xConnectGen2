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
| `web` | `5173` | HTTP | React + Vite client application |
| `gateway` | `3000` | HTTP | NestJS API Gateway |
| `auth-service` | `4001` | TCP | NestJS Authentication Microservice |
| `user-service` | `4002` | TCP | NestJS User & Batch Management Microservice |
| `quiz-service` | `4003` | TCP | NestJS Quiz & Attempt Microservice |

## Environment Variables
Copy the `.env.example` file in each app workspace to `.env`:
```bash
cp apps/auth-service/.env.example apps/auth-service/.env
cp apps/user-service/.env.example apps/user-service/.env
cp apps/quiz-service/.env.example apps/quiz-service/.env
cp apps/gateway/.env.example apps/gateway/.env
cp apps/web/.env.example apps/web/.env
```

## Running the Project

### Development (Start All Services)
Start all microservices, API gateway, and web client concurrently:
```bash
npm run dev
```

### Build (All Packages and Apps)
Build all packages and applications:
```bash
npm run build
```

## Health Checks
- **API Gateway Endpoint**: [http://localhost:3000/health](http://localhost:3000/health)
  ```bash
  curl -i http://localhost:3000/health
  ```
  Returns `200 OK` with JSON `{ status: "ok", services: ... }` when all services are healthy, or `503 Service Unavailable` with `{ status: "degraded", services: ... }` if any service is down.
- **Web App Dashboard**: [http://localhost:5173/](http://localhost:5173/)
  Displays overall status and individual microservice health cards with live refresh.
