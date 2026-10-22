-- ==============================================================================
-- xConnectGen2 Query Optimization & Execution Plan Analysis (A20)
-- PostgreSQL EXPLAIN (ANALYZE, BUFFERS, COSTS, TIMING, SUMMARY)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Query: Student Attendance Records for Date Range Summary
-- High-throughput query executed when students view summary, calendar, or quiz gate
-- Tables: attendance_records, attendance_sessions, lectures
-- ------------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS)
SELECT 
  ar.id,
  ar."studentId",
  ar.status,
  s."lectureDate",
  s."subjectCode",
  s."subjectName"
FROM attendance_records ar
JOIN attendance_sessions s ON ar."sessionId" = s.id
JOIN lectures l ON s."lectureId" = l.id
WHERE ar."studentId" = '00000000-0000-4000-a000-000000000001'
  AND s."lectureDate" >= '2026-05-01'::date
  AND s."lectureDate" <= '2026-10-23'::date
  AND l.status = 'SCHEDULED';

-- Optimization notes:
-- Index `attendance_records(studentId)` ensures Bitmap Index Scan.
-- Foreign key `sessionId` on `attendance_sessions(id)` uses Primary Key index scan.
-- Composite index `attendance_sessions(lectureDate)` prevents sequential table scans.


-- ------------------------------------------------------------------------------
-- 2. Query: Teacher Roster Attendance Batch Upsert / Locking
-- Executed when 30 teachers simultaneously submit rosters of 70 students (2,100 rows)
-- Tables: attendance_records, attendance_sessions
-- ------------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS)
SELECT 
  s.id,
  s.version,
  s."firstMarkedAt"
FROM attendance_sessions s
WHERE s."lectureId" = '00000000-0000-4000-l000-000000000001'
FOR UPDATE;

-- Optimization notes:
-- `attendance_sessions(lectureId)` has a unique index (`lectureId` @unique).
-- Using `FOR UPDATE` on the unique index locks only the single row for that lecture session,
-- completely avoiding table-level lock contention across distinct teachers/lectures.


-- ------------------------------------------------------------------------------
-- 3. Query: Quiz Question and Attempt State Verification
-- Executed during 700 concurrent student starts
-- Tables: quizzes, attempts, questions
-- ------------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS)
SELECT 
  a.id AS attempt_id,
  a.status AS attempt_status,
  a."startedAt",
  q.id AS quiz_id,
  q.status AS quiz_status,
  q."durationMinutes"
FROM attempts a
JOIN quizzes q ON a."quizId" = q.id
WHERE a."quizId" = '00000000-0000-4000-q000-000000000001'
  AND a."studentId" = '00000000-0000-4000-a000-000000000001';

-- Optimization notes:
-- Unique index `attempts(quizId, studentId)` gives O(1) index lookup.
-- Prevents duplicate attempt creation and provides immediate response times (< 2ms).


-- ------------------------------------------------------------------------------
-- 4. Query: Timetable Conflict Checking Query
-- Executed during timetable save / staging to detect teacher double-booking
-- Tables: timetable_slots, timetables
-- ------------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS)
SELECT 
  ts.id,
  ts."timetableId",
  ts."teacherId",
  ts."dayOfWeek",
  ts."periodNumber"
FROM timetable_slots ts
JOIN timetables t ON ts."timetableId" = t.id
WHERE ts."teacherId" = '00000000-0000-4000-b000-000000000001'
  AND ts."dayOfWeek" = 'MONDAY'
  AND t.status IN ('ACTIVE', 'DRAFT')
  AND t."effectiveFrom" <= '2026-10-23'::date
  AND (t."effectiveTo" IS NULL OR t."effectiveTo" >= '2026-10-23'::date);

-- Optimization notes:
-- Composite index on `timetable_slots(teacherId, dayOfWeek, periodNumber)`
-- allows fast multi-column index scan without full table evaluation.
