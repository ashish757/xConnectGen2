#!/usr/bin/env bash
set -e

# ==============================================================================
# Student Views and Statistics Live Walkthrough (Task A12)
#
# This script demonstrates:
# 1. Starting all required backend services
# 2. Authorization checks (401 unauthenticated, 403 for TEACHER on student /me endpoints)
# 3. Student login via Public Gateway (HTTP 3000)
# 4. Student Attendance Summary (/me/attendance/summary) with policy calculations
# 5. Student Attendance Calendar (/me/attendance/calendar?month=2026-10)
# 6. Student Attendance Records (/me/attendance/records) with pagination and filters
# 7. Student Weekly Timetable (/me/timetable?weekStart=2026-10-19) with subgroup filtering
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
STARTED_PIDS=()

cleanup() {
  echo ""
  echo "--- Cleaning up background processes ---"
  for pid in "${STARTED_PIDS[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      echo "Stopping background process (PID $pid)..."
      kill "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT INT TERM

wait_for_port() {
  local port=$1
  local name=$2
  local attempts=0
  local max_attempts=30

  while ! nc -z 127.0.0.1 "$port" 2>/dev/null; do
    attempts=$((attempts + 1))
    if [ "$attempts" -ge "$max_attempts" ]; then
      echo "ERROR: Timed out waiting for $name on port $port"
      exit 1
    fi
    sleep 0.5
  done
  echo "✓ $name is ready on port $port"
}

start_service_if_needed() {
  local port=$1
  local name=$2
  local dir=$3

  if nc -z 127.0.0.1 "$port" 2>/dev/null; then
    echo "✓ $name is already running on port $port"
  else
    echo "Starting $name on port $port..."
    (cd "$ROOT_DIR/$dir" && node dist/main.js > /dev/null 2>&1) &
    local pid=$!
    STARTED_PIDS+=("$pid")
    wait_for_port "$port" "$name"
  fi
}

echo "========================================================================"
echo "Starting required microservices..."
echo "========================================================================"

start_service_if_needed 4001 "Auth Service" "apps/auth-service"
start_service_if_needed 4002 "User Service" "apps/user-service"
start_service_if_needed 4004 "Academic Service" "apps/academic-service"
start_service_if_needed 3000 "Public Gateway" "apps/gateway"

GATEWAY_URL="http://127.0.0.1:3000"

echo ""
echo "========================================================================"
echo "Step 1: Authorization Checks (Security Enforcement)"
echo "========================================================================"

# 1a. Unauthenticated call
UNAUTH_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$GATEWAY_URL/me/attendance/summary")
echo "1a. Unauthenticated GET /me/attendance/summary status: $UNAUTH_CODE (expected 401)"
if [ "$UNAUTH_CODE" -ne 401 ]; then
  echo "FAIL: expected 401 Unauthorized"
  exit 1
fi

# 1b. Teacher trying to access student endpoint
TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "davis.prof@college.edu",
    "password": "AdminPassword123!"
  }')

TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log(res.accessToken || '');
")

TEACHER_FORBIDDEN_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$GATEWAY_URL/me/attendance/summary" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "1b. Teacher GET /me/attendance/summary status: $TEACHER_FORBIDDEN_CODE (expected 403)"
if [ "$TEACHER_FORBIDDEN_CODE" -ne 403 ]; then
  echo "FAIL: expected 403 Forbidden for TEACHER role"
  exit 1
fi

echo "✓ Role guard verified: Only STUDENT role can access /me/ endpoints"

echo ""
echo "========================================================================"
echo "Step 2: Student Login as Fake Student One (ZZIMP01)"
echo "========================================================================"

STUDENT_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "ZZIMP01",
    "password": "AdminPassword123!"
  }')

STUDENT_TOKEN=$(echo "$STUDENT_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
if (!res.accessToken) {
  console.error('Student login failed:', JSON.stringify(res));
  process.exit(1);
}
console.log(res.accessToken);
")
echo "✓ Student logged in successfully. Access token obtained."

echo ""
echo "========================================================================"
echo "Step 3: Student Attendance Summary (GET /me/attendance/summary)"
echo "========================================================================"

SUMMARY_RES=$(curl -s -X GET "$GATEWAY_URL/me/attendance/summary" \
  -H "Authorization: Bearer $STUDENT_TOKEN")

echo "$SUMMARY_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Overall Percentage:', res.overallPercentage + '%');
console.log('Minimum Required:', res.minimumRequired + '%');
console.log('Below Minimum Flag:', res.belowMinimum);
console.log('\nPer-Subject Breakdown:');
res.subjects.forEach(s => {
  console.log('  [' + s.subjectCode + '] ' + s.subjectName);
  console.log('    Present: ' + s.present + ', Absent: ' + s.absent + ', Exempt: ' + s.exempt + ', Leave: ' + s.leave);
  console.log('    Total Counted: ' + s.totalCounted + ', Percentage: ' + s.percentage + '%, Below Min: ' + s.belowMinimum);
});
"

echo ""
echo "========================================================================"
echo "Step 4: Student Attendance Calendar (GET /me/attendance/calendar?month=2026-10)"
echo "========================================================================"

CALENDAR_RES=$(curl -s -X GET "$GATEWAY_URL/me/attendance/calendar?month=2026-10" \
  -H "Authorization: Bearer $STUDENT_TOKEN")

echo "$CALENDAR_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Month:', res.month);
console.log('Days with recorded attendance:', res.days.length);
res.days.forEach(d => {
  console.log('  Date:', d.date);
  d.lectures.forEach(l => {
    console.log('    Period ' + l.periodNumber + ': [' + l.subjectCode + '] ' + l.subjectName + ' -> Status: ' + l.status);
  });
});
"

echo ""
echo "========================================================================"
echo "Step 5: Student Attendance Records List (GET /me/attendance/records)"
echo "========================================================================"

RECORDS_RES=$(curl -s -X GET "$GATEWAY_URL/me/attendance/records?page=1&pageSize=10" \
  -H "Authorization: Bearer $STUDENT_TOKEN")

echo "$RECORDS_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Total Records:', res.total, '(Page ' + res.page + ', PageSize ' + res.pageSize + ')');
res.items.forEach((item, idx) => {
  console.log('  ' + (idx + 1) + '. ' + item.date + ' Period ' + item.periodNumber + ' [' + item.subjectCode + '] ' + item.subjectName);
  console.log('     Teacher: ' + item.teacherName + ' | Status: ' + item.status);
});
"

echo ""
echo "========================================================================"
echo "Step 6: Student Weekly Timetable (GET /me/timetable?weekStart=2026-10-19)"
echo "========================================================================"

TIMETABLE_RES=$(curl -s -X GET "$GATEWAY_URL/me/timetable?weekStart=2026-10-19" \
  -H "Authorization: Bearer $STUDENT_TOKEN")

echo "$TIMETABLE_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Week Starting:', res.weekStart);
console.log('Total Lectures for Student (ALL + Subgroup G1):', res.lectures.length);
res.lectures.forEach((l, idx) => {
  const subGroupTag = l.subGroup ? ' [' + l.subGroup + ']' : ' [ALL]';
  const attTag = l.attendanceStatus ? ' | Attendance: ' + l.attendanceStatus : ' | (Unmarked)';
  console.log('  ' + (idx + 1) + '. ' + l.date + ' Period ' + l.periodNumber + subGroupTag + ' ' + l.subjectCode + ' - ' + l.subjectName);
  console.log('     Teacher: ' + l.teacherName + ' | Kind: ' + l.kind + ' | Status: ' + l.status + attTag);
});
"

echo ""
echo "========================================================================"
echo "✓ Task A12 Live Walkthrough completed successfully!"
echo "========================================================================"
