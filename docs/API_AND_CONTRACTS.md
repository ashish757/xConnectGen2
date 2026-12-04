# xConnectGen2 — API, Contracts & Routing Reference

> **Audience:** AI Coding Agents and Developers integrating or debugging endpoints, TCP message patterns, frontend routes, and error codes.  
> **Source of Truth:** [`packages/contracts/src`](file:///Users/ashish/Developer/xConnectGen2/packages/contracts/src), [`apps/gateway/src`](file:///Users/ashish/Developer/xConnectGen2/apps/gateway/src), [`apps/admin-gateway/src`](file:///Users/ashish/Developer/xConnectGen2/apps/admin-gateway/src).

---

## 1. HTTP Gateways Overview

| Gateway | Base URL (Local) | Audience (`aud`) | Refresh Cookie | CSRF (`X-Requested-With`) | Body Limits |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Public Gateway** (`apps/gateway`) | `http://localhost:3000` | `xconnect` | `xc_refresh` | `xconnect-web` | `10mb` JSON/URL-encoded; `10mb` image upload |
| **Admin Gateway** (`apps/admin-gateway`) | `http://localhost:3100` | `xconnect-admin` | `xc_admin_refresh` | `xconnect-admin` | `100kb` default; `1mb` on `/slots/replace-all`; `5mb` multipart imports |

Both gateways use `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `helmet`, `ThrottlerGuard`, `AuthGuard`, `ScopeGuard`, `RolesGuard`, and `GlobalHttpExceptionFilter`.

---

## 2. Public Gateway HTTP Endpoints (`apps/gateway`, port 3000)

### Health & Auth
- `GET /health` (`@Public`) — Aggregates `health.ping` across `auth-service`, `user-service`, `quiz-service`, `academic-service` (`200 ok` or `503 degraded`).
- `POST /auth/login` (`@Public`, strict rate limit) — Student (admission number) or Teacher (email) login; sets `xc_refresh` cookie, returns `accessToken`.
- `POST /auth/refresh` (`@Public` + `CsrfGuard`) — Rotates `xc_refresh` cookie; returns new `accessToken`.
- `POST /auth/logout` (`@Public` + `CsrfGuard`) — Revokes current refresh session & clears cookie.
- `POST /auth/forgot-password` (`@Public`, rate-limited) — Requests 6-digit OTP to college email.
- `POST /auth/reset-password` (`@Public`) — Verifies OTP, resets password, revokes all sessions.
- `POST /auth/change-password` (`@Scope(TokenScope.PASSWORD_CHANGE, TokenScope.FULL)`) — Changes password; clears `mustResetPassword`.
- `GET /auth/me` (`@Scope(TokenScope.PASSWORD_CHANGE, TokenScope.FULL)`) — Returns `{ userId, role, scope }`.

### Teacher Catalog, Schedule, Attendance & Reports (`Role.TEACHER`)
- `GET /catalog/batches`, `GET /catalog/batches/:id`, `GET /catalog/filters`, `GET /catalog/branches` (`TEACHER`, `SUPER_ADMIN`) — Read-only batch & institutional filter lookups.
- `GET /teacher/profile` — Authenticated teacher's profile.
- `GET /teacher/lectures/today` — Today's (IST) scheduled lectures with `attendanceState` (`UNMARKED`, `MARKED_EDITABLE`, `LOCKED`).
- `GET /teacher/lectures/pending` — Past unmarked scheduled lectures within `maxBackdateDays` (oldest first).
- `GET /teacher/lectures/range?fromDate&toDate` — Teacher lectures across a range (max 31 days).
- `GET /teacher/lectures/:lectureId/roster` — Ownership-checked roster (filtered by sub-group/section) + existing session + `unassignedStudentsWarningCount`.
- `POST /teacher/attendance/:lectureId` — Atomic attendance mark for full roster.
- `PUT /teacher/attendance/:lectureId` — Same-day IST edit with optimistic `expectedVersion`.
- `GET /teacher/reports/lectures`, `/batches`, `/shortage`, `/unmarked`, `/late-marked` — Teacher-scoped attendance analytics (max 366 days).
- `GET /teacher/reports/export` — RFC-4180 CSV export with CWE-1236 formula neutralization.

### Student Profile, Attendance & Timetable (`Role.STUDENT`)
- `GET /student/profile` — Student's own profile (`user.catalog.students.profile`).
- `GET /me/attendance/summary` — Overall & per-subject attendance percentages under `AttendancePolicy`.
- `GET /me/attendance/calendar?month=YYYY-MM` — Month calendar view of daily lectures & statuses.
- `GET /me/attendance/records` — Paginated attendance records with date & subject filters.
- `GET /me/timetable?weekStart=YYYY-MM-DD` — Student's Mon–Sat weekly lectures (filtered by batch & sub-group/sections, teacher names resolved).

### Question Bank, Media Upload & Quizzes
- `GET /question-bank/subjects` (`TEACHER`, `SUPER_ADMIN`) — Active subjects with `taughtByMe` prioritization.
- `POST /question-bank`, `GET /question-bank`, `GET /question-bank/:id`, `PATCH /question-bank/:id`, `DELETE /question-bank/:id` (`TEACHER`, `SUPER_ADMIN`) — Question Bank CRUD.
- `POST /upload/image` (`TEACHER`, `SUPER_ADMIN`, 10 MB multipart or data URI) — Uploads quiz/question image (Cloudinary or local disk).
- `GET /uploads/quiz-images/:filename` (`@Public`) — Serves locally stored quiz images with `immutable` cache headers.
- **Teacher Quizzes (`Role.TEACHER`):**
  - `POST /quizzes`, `GET /quizzes`, `GET /quizzes/:id`, `PATCH /quizzes/:id`, `DELETE /quizzes/:id`
  - `POST /quizzes/:id/questions/from-bank`, `DELETE /quizzes/:id/questions/:questionId`, `POST /quizzes/:id/questions/reorder`
  - `POST /quizzes/:id/questions`, `PATCH /quizzes/:id/questions/:questionId`, `PUT /quizzes/:id/questions` *(direct question authoring compatibility)*
  - `POST /quizzes/:id/publish`, `POST /quizzes/:id/schedule`, `POST /quizzes/:id/unschedule`, `POST /quizzes/:id/cancel`
  - `POST /quizzes/:id/questions/:questionId/key` *(post-close key correction)*
  - `GET /quizzes/:id/results` *(triggers reconciliation + returns analytics)*
  - `GET /quizzes/:id/students/:studentId/attempt-view` *(read-only view of student's shuffled order)*
- **Student Quizzes (`Role.STUDENT`):**
  - `GET /student/quizzes`, `GET /student/quizzes/:id`, `POST /student/quizzes/:id/start`, `POST /student/quizzes/:id/answers`, `POST /student/quizzes/:id/submit`, `GET /student/quizzes/:id/result`.

---

## 3. Admin Gateway HTTP Endpoints (`apps/admin-gateway`, port 3100)

All routes below except `/health` and `/auth/{login,refresh,logout}` require `Role.SUPER_ADMIN` (`aud: xconnect-admin`).

- **Health & Auth:** `GET /health`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/me`.
- **Organization & Directory (`user-service`):**
  - `/admin/departments` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`)
  - `/admin/branches` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`)
  - `/admin/clusters` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`)
  - `/admin/batch-groups` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`)
  - `/admin/batches` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`, `GET structure-check`)
  - `/admin/sections`, `/admin/batches/:batchId/sections`, `/admin/sections/partitions`, `/admin/batches/:batchId/partitions` (`POST`/`GET` section partitioning)
  - `/admin/teachers` (`POST`, `GET`, `GET options`, `GET :id`, `PATCH :id`, `PATCH :id/status`, `POST :id/provision`, `POST :id/reset-credentials`)
  - `/admin/students` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`, `POST :id/provision`, `POST :id/reset-credentials`)
  - `/admin/imports` (`POST /` 5MB multipart, `GET`, `GET :id`, `GET :id/rows`, `PATCH :id/rows/:rowId`, `DELETE :id/rows/:rowId`, `POST :id/commit`, `POST :id/cancel`, `GET :id/credentials`)
  - `/admin/audit` (`GET`, `GET :id`) and `/admin/security` (`GET events`, `GET summary`, `POST purge`)
- **Academic Operations (`academic-service`):**
  - `/admin/day-settings` (`GET`, `PUT`)
  - `/admin/subjects` (`POST`, `GET`, `GET :id`, `PATCH :id`, `PATCH :id/status`)
  - `/admin/group-subjects` (`GET`, `GET all`, `PUT`, `POST`, `POST swap`, `GET invalid-slots-report`)
  - `/admin/timetables` (`POST`, `GET`, `GET needs-review`, `GET :id`, `PATCH :id`, `DELETE :id`, `PATCH :id/status`, `POST :id/apply-from`)
  - `/admin/timetables/:timetableId/slots` (`POST`, `PATCH :slotId`, `DELETE :slotId`, `PUT replace-all` [1 MB limit])
  - `/admin/lectures` (`GET`, `GET :id`, `POST generate-range`), `/admin/lectures/:id/override/{change-teacher,change-subject,change-room,swap,move,cancel}`, `/admin/overrides/{extra,revert}`
  - `/admin/calendar` (`POST`, `GET`, `GET :id`, `DELETE :id`)
  - `/admin/academic-imports` (`POST` 5MB multipart, `GET`, `GET :id`, `GET :id/rows`, `PATCH :id/rows/:rowId`, `DELETE :id/rows/:rowId`, `POST :id/commit`, `POST :id/cancel`, `POST :id/revalidate`)
  - `/admin/academic-audit` (`GET`, `GET :id`)
  - `/admin/attendance` (`POST mark`, `PUT edit`, `GET history/:lectureId`, `GET policy`, `PUT policy`)
  - `/admin/reports` (`GET overview`, `GET lectures`, `GET batches`, `GET shortage`, `GET unmarked`, `GET late-marked`, `GET export`)
- **Quiz Inspection (`quiz-service`):**
  - `/admin/quizzes` (`GET`, `GET :id`, `GET :id/results`)

---

## 4. TCP Message Patterns (`@xconnect/contracts`)

| Service | Pattern Namespace | Patterns |
| :--- | :--- | :--- |
| **All** | `HEALTH_PATTERNS` | `health.ping` |
| **auth-service** (`4001`) | `AUTH_PATTERNS` | `auth.login`, `auth.token.refresh`, `auth.logout`, `auth.logout-all`, `auth.credential.{create,set-status,reset-password,update-recovery-email,update-identifier}`, `auth.credentials.verify`, `auth.password.change`, `auth.password.forgot.{request,reset}`, `auth.security-event.{record,list,summary,purge}` |
| **user-service** (`4002`) | `USER_ADMIN_PATTERNS` | `user.admin.{department,branch,cluster,batch-group,batch,student,teacher}.*`, `user.admin.batch.structure-check`, `user.admin.teacher.options`, `user.admin.import.*`, `user.admin.lookup.{batches-by-codes,teachers-by-emails}`, `user.admin.audit.{list,get}` |
| **user-service** (`4002`) | `USER_CATALOG_PATTERNS` | `user.catalog.batches.{list,get,students}`, `user.catalog.{branches,departments,batch-groups}.list`, `user.catalog.{departments,batch-groups}.by-ids`, `user.catalog.roster.get`, `user.catalog.student.me`, `user.catalog.students.profile`, `user.catalog.teachers.{by-ids,by-short-codes}`, `user.catalog.filters.get`, `user.catalog.sections.{set-batch,list-batch,get-partitions}` |
| **academic-service** (`4004`) | `ACADEMIC_ADMIN_PATTERNS` | `academic.admin.day-settings.{get,update}`, `academic.admin.group-subjects.{get,list-all,set,add,swap,report-invalid-slots}`, `academic.admin.subject.*`, `academic.admin.timetable.*`, `academic.admin.slot.*`, `academic.admin.lecture.*`, `academic.admin.calendar-day.*`, `academic.admin.override.*`, `academic.admin.import.*`, `academic.admin.audit.*`, `academic.admin.attendance.*` |
| **academic-service** (`4004`) | `ACADEMIC_CATALOG_PATTERNS` | `academic.catalog.subjects.list`, `academic.catalog.day-settings.get`, `academic.catalog.timetable.get-current`, `academic.catalog.lectures.{batch,teacher,get}`, `academic.catalog.calendar-days.list` |
| **academic-service** (`4004`) | `ACADEMIC_TEACHER_PATTERNS` | `academic.teacher.lectures.{today,pending,range}`, `academic.teacher.lecture.roster`, `academic.attendance.{mark,edit}` |
| **academic-service** (`4004`) | `ACADEMIC_STUDENT_PATTERNS` | `academic.student.attendance.{summary,calendar,list}`, `academic.student.timetable.week` |
| **academic-service** (`4004`) | `ACADEMIC_REPORT_PATTERNS` | `academic.reports.teacher.{lectures,batches,shortage,unmarked,late-marked}`, `academic.reports.admin.{overview,lectures,batches,shortage,unmarked,late-marked}`, `academic.reports.export.csv` |
| **academic-service** (`4004`) | `ACADEMIC_INTERNAL_PATTERNS` / `ACADEMIC_LECTURE_PATTERNS` | `academic.attendance.status-for-student`, `academic.attendance.statuses-for-lecture`, `academic.lecture.validate-for-quiz` |
| **quiz-service** (`4003`) | `QUIZ_PATTERNS` | `quiz.{create-draft,update,get,list,delete,publish,schedule,unschedule,cancel}`, `quiz.questions.{add-from-bank,add-direct,update-direct,replace,remove,reorder}`, `quiz.teacher.{correct-key,get-results,get-student-attempt-view}`, `quiz.student.{list,get,start,submit,save-answer,get-result}`, `quiz.attendance.changed` |
| **quiz-service** (`4003`) | `BANK_PATTERNS` | `bank.{create,update,get,list,delete}` |

---

## 5. ErrorCode HTTP Mapping (`GlobalHttpExceptionFilter`)

Implemented in [`http-exception.filter.ts`](file:///Users/ashish/Developer/xConnectGen2/packages/common/src/filters/http-exception.filter.ts):

| HTTP Status | `ErrorCode` Values |
| :--- | :--- |
| `400 Bad Request` | `VALIDATION_FAILED`, `INVALID_OR_EXPIRED_CODE`, `FUTURE_DATE`, `TOO_OLD`, `ROSTER_MISMATCH`, `QUIZ_LECTURE_MISMATCH`, `QUIZ_NOT_LIVE`, `QUIZ_TIME_EXPIRED`, `QUIZ_NOT_EDITABLE`, `QUIZ_NOT_CLOSED`, `QUIZ_CANNOT_CANCEL`, `QUIZ_CANNOT_DELETE`, `QUIZ_INVALID_QUESTION_COUNT`, `QUIZ_INVALID_OPTIONS` |
| `401 Unauthorized` | `AUTHENTICATION_FAILED` |
| `403 Forbidden` | `FORBIDDEN`, `NOT_ASSIGNED_TEACHER`, `ATTENDANCE_BLOCKED` |
| `404 Not Found` | `NOT_FOUND`, `LECTURE_NOT_FOUND`, `QUIZ_NOT_FOUND`, `QUIZ_OPTION_NOT_FOUND`, `QUIZ_ATTEMPT_NOT_FOUND` |
| `409 Conflict` | `CONFLICT`, `LECTURE_CANCELLED`, `ATTENDANCE_LOCKED`, `VERSION_MISMATCH`, `ALREADY_MARKED`, `CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE`, `QUIZ_ALREADY_SUBMITTED`, `QUIZ_ALREADY_PUBLISHED` |
| `502 Bad Gateway` | `PROVISIONING_FAILED` |
| `503 Service Unavailable` | TCP `ECONNREFUSED` / RxJS `TimeoutError` (`SERVICE_UNAVAILABLE`) |
| `500 Internal Server Error` | `INTERNAL` or unmapped codes *(e.g. `DEPENDENTS_EXIST`, `SUBJECT_NOT_IN_GROUP`, `SCHEDULE_REQUIRED`, `START_TOO_SOON`, `NO_QUESTIONS`—note: verify mapping if returning directly from RPC)* |

---

## 6. Frontend Routes

- **Public Portal (`apps/web`, port `5173`):**
  - Public/Auth: `/login`, `/forgot-password`, `/reset-password`, `/change-password`, `/status`.
  - Student (`Role.STUDENT`): `/student` (Dashboard w/ BunkCalculator & urgent quiz banners), `/student/quizzes`, `/student/attendance`, `/student/timetable`, `/student/profile`.
  - Teacher (`Role.TEACHER`): `/teacher` (Faculty Hub), `/teacher/quizzes` (Quizzes + `?tab=bank` Question Bank), `/teacher/attendance/:lectureId`, `/teacher/reports`, `/teacher/timetable`, `/teacher/profile`.
- **Admin Portal (`apps/admin-web`, port `5174`):**
  - Auth: `/login`, `/change-password`.
  - Super Admin (`Role.SUPER_ADMIN`): `/`, `/departments`, `/branches`, `/clusters`, `/batch-groups`, `/batches`, `/batches/:batchId/sections`, `/subjects`, `/timetables`, `/timetables/:id/edit`, `/day-overview`, `/teacher-week`, `/calendar`, `/teachers`, `/students`, `/imports`, `/timetable-imports`, `/quizzes`, `/audit`.
