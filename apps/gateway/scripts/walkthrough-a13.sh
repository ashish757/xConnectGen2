#!/usr/bin/env bash
set -e

# ==============================================================================
# Reports and Export Live Walkthrough (Task A13)
#
# This script demonstrates:
# 1. Starting all required backend services (4001, 4002, 4004, 3000, 3100)
# 2. Authorization and role enforcement (401 unauthenticated, 403 cross-role)
# 3. Teacher reports:
#    - Per-lecture summary (/teacher/reports/lectures)
#    - Per-batch and subject summary (/teacher/reports/batches)
#    - Shortage list (/teacher/reports/shortage)
#    - Unmarked lectures (/teacher/reports/unmarked)
#    - Late-marked lectures (/teacher/reports/late-marked)
# 4. CSV Export & Formula Injection Protection (CWE-1236):
#    - Neutralizing cells starting with '=', '+', '-', '@' using a leading apostrophe (')
# 5. Admin reports:
#    - College-wide overview (/admin/reports/overview)
#    - Lectures summary (/admin/reports/lectures)
#    - Batches summary (/admin/reports/batches)
#    - Shortage report (/admin/reports/shortage)
#    - Unmarked lectures (/admin/reports/unmarked)
#    - Late-marked lectures (/admin/reports/late-marked)
#    - Admin CSV export (/admin/reports/export)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
STARTED_PIDS=()
COOKIE_JAR=$(mktemp)

cleanup() {
  echo ""
  echo "--- Cleaning up background processes ---"
  rm -f "$COOKIE_JAR"
  # Restore student name if altered
  psql -h localhost -U ashish -d xconnect -c "UPDATE users.\"Student\" SET name = 'Fake Student One' WHERE \"admissionNumber\" = 'ZZIMP01';" > /dev/null 2>&1 || true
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
start_service_if_needed 3100 "Admin Gateway" "apps/admin-gateway"

GATEWAY_URL="http://127.0.0.1:3000"
ADMIN_GATEWAY_URL="http://127.0.0.1:3100"

echo ""
echo "========================================================================"
echo "Step 1: Security & Role Boundaries"
echo "========================================================================"

# 1a. Unauthenticated teacher report access
UNAUTH_TEACHER=$(curl -s -o /dev/null -w "%{http_code}" "$GATEWAY_URL/teacher/reports/lectures")
echo "1a. Unauthenticated GET /teacher/reports/lectures -> $UNAUTH_TEACHER (expected 401)"
if [ "$UNAUTH_TEACHER" -ne 401 ]; then
  echo "FAIL: expected 401 Unauthorized"
  exit 1
fi

# 1b. Student token accessing teacher reports
STUDENT_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"ZZIMP01","password":"AdminPassword123!"}')

STUDENT_TOKEN=$(echo "$STUDENT_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log(res.accessToken || '');
")

STUDENT_FORBIDDEN=$(curl -s -o /dev/null -w "%{http_code}" "$GATEWAY_URL/teacher/reports/lectures" \
  -H "Authorization: Bearer $STUDENT_TOKEN")
echo "1b. Student GET /teacher/reports/lectures -> $STUDENT_FORBIDDEN (expected 403)"
if [ "$STUDENT_FORBIDDEN" -ne 403 ]; then
  echo "FAIL: expected 403 Forbidden for STUDENT"
  exit 1
fi

# 1c. Unauthenticated admin overview access
UNAUTH_ADMIN=$(curl -s -o /dev/null -w "%{http_code}" "$ADMIN_GATEWAY_URL/admin/reports/overview" \
  -H "X-Requested-With: xconnect-admin")
echo "1c. Unauthenticated GET /admin/reports/overview -> $UNAUTH_ADMIN (expected 401)"
if [ "$UNAUTH_ADMIN" -ne 401 ]; then
  echo "FAIL: expected 401 Unauthorized"
  exit 1
fi

# 1d. Teacher token accessing admin reports
TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"davis.prof@college.edu","password":"AdminPassword123!"}')

TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log(res.accessToken || '');
")

TEACHER_ADMIN_FORBIDDEN=$(curl -s -o /dev/null -w "%{http_code}" "$ADMIN_GATEWAY_URL/admin/reports/overview" \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H "X-Requested-With: xconnect-admin")
echo "1d. Public teacher token on admin route -> $TEACHER_ADMIN_FORBIDDEN (expected 401 or 403)"
if [ "$TEACHER_ADMIN_FORBIDDEN" -ne 401 ] && [ "$TEACHER_ADMIN_FORBIDDEN" -ne 403 ]; then
  echo "FAIL: expected 401 or 403 for TEACHER on admin route"
  exit 1
fi

echo "✓ Authorization and role boundaries verified."

echo ""
echo "========================================================================"
echo "Step 2: Teacher Reports (GET /teacher/reports/...)"
echo "========================================================================"

# 2a. Per-lecture summary
echo "2a. Teacher Per-Lecture Summary:"
LECTURES_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/lectures" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "$LECTURES_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total lectures in window:', d.total);
if (d.items && d.items.length > 0) {
  const item = d.items[0];
  console.log('Sample item:', {
    lectureDate: item.lectureDate,
    periodNumber: item.periodNumber,
    subjectCode: item.subjectCode,
    subjectName: item.subjectName,
    batchCode: item.batchCode,
    present: item.present,
    absent: item.absent,
    percentage: item.percentage
  });
}
"

# 2b. Batch & Subject summary
echo ""
echo "2b. Teacher Batch & Subject Summary:"
BATCHES_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/batches" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "$BATCHES_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total batch-subject pairs:', d.total);
if (d.items && d.items.length > 0) {
  console.log('Sample batch-subject:', d.items[0]);
}
"

# 2c. Shortage list
echo ""
echo "2c. Teacher Shortage List (students below policy minimum):"
SHORTAGE_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/shortage" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "$SHORTAGE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total students below minimum attendance:', d.total);
if (d.items && d.items.length > 0) {
  console.log('Sample shortage student:', d.items[0]);
}
"

# 2d. Unmarked lectures
echo ""
echo "2d. Teacher Unmarked Lectures:"
UNMARKED_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/unmarked" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "$UNMARKED_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total unmarked lectures in range:', d.total);
if (d.items && d.items.length > 0) {
  console.log('Sample unmarked lecture:', d.items[0]);
}
"

# 2e. Late-marked lectures
echo ""
echo "2e. Teacher Late-Marked Lectures:"
LATE_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/late-marked" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "$LATE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total late-marked lectures:', d.total);
if (d.items && d.items.length > 0) {
  console.log('Sample late-marked lecture:', d.items[0]);
}
"

# 2f. CSV Export (Lectures)
echo ""
echo "2f. Teacher CSV Export (Per-Lecture Summary):"
CSV_LECTURES=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/export?reportType=LECTURES" \
  -H "Authorization: Bearer $TEACHER_TOKEN")
echo "--- First 3 lines of LECTURES CSV Export ---"
echo "$CSV_LECTURES" | head -n 3

echo ""
echo "========================================================================"
echo "Step 3: CSV Formula Injection Protection (CWE-1236)"
echo "========================================================================"

# Temporarily set malicious formula name on student ZZIMP01
MALICIOUS_NAME="=SUM(1+2)+cmd_calc"
psql -h localhost -U ashish -d xconnect -c "UPDATE users.\"Student\" SET name = '$MALICIOUS_NAME' WHERE \"admissionNumber\" = 'ZZIMP01';" > /dev/null

echo "Simulated student name with formula payload: $MALICIOUS_NAME"
CSV_SHORTAGE=$(curl -s -X GET "$GATEWAY_URL/teacher/reports/export?reportType=SHORTAGE" \
  -H "Authorization: Bearer $TEACHER_TOKEN")

echo ""
echo "--- Exported SHORTAGE CSV (showing neutralized formula cell) ---"
echo "$CSV_SHORTAGE" | grep -F "ZZIMP01" || echo "$CSV_SHORTAGE"

# Verify neutralization: cell must begin with single quote
if echo "$CSV_SHORTAGE" | grep -q "ZZIMP01,'="; then
  echo ""
  echo "✓ Formula injection successfully NEUTRALIZED: cell is prefixed with leading apostrophe (')"
else
  echo "FAIL: Expected formula cell to be neutralized with leading single quote"
  exit 1
fi

# Restore student name
psql -h localhost -U ashish -d xconnect -c "UPDATE users.\"Student\" SET name = 'Fake Student One' WHERE \"admissionNumber\" = 'ZZIMP01';" > /dev/null
echo "✓ Restored student name."

echo ""
echo "========================================================================"
echo "Step 4: Admin Reports (GET /admin/reports/... on port 3100)"
echo "========================================================================"

# Admin login
ADMIN_LOGIN_RES=$(curl -s -X POST "$ADMIN_GATEWAY_URL/auth/login" \
  -c "$COOKIE_JAR" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"superadmin@college.edu","password":"AdminPassword123!"}')

ADMIN_TOKEN=$(echo "$ADMIN_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log(res.accessToken || '');
")

if [ -z "$ADMIN_TOKEN" ]; then
  echo "ERROR: Failed to authenticate as super admin"
  exit 1
fi
echo "✓ Super Admin authenticated."

ADMIN_AUTH="Authorization: Bearer $ADMIN_TOKEN"
ADMIN_CSRF="X-Requested-With: xconnect-admin"

# 4a. Admin Overview
echo ""
echo "4a. Admin College-wide Overview:"
ADMIN_OVERVIEW=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/overview" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_OVERVIEW" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('College Overview Metrics (' + d.startDate + ' to ' + d.endDate + '):');
console.log(' - Total Scheduled Lectures:', d.totalScheduledLectures);
console.log(' - Total Marked Lectures:', d.totalMarkedLectures);
console.log(' - Total Unmarked Lectures:', d.totalUnmarkedLectures);
console.log(' - Total Late-Marked Lectures:', d.totalLateMarkedLectures);
console.log(' - Overall Attendance %:', d.overallAttendancePercentage + '%');
console.log(' - Total Students In Shortage:', d.totalStudentsInShortage);
"

# 4b. Admin Lectures
echo ""
echo "4b. Admin Lectures Report (College-wide):"
ADMIN_LECTURES=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/lectures" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_LECTURES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total lectures in system:', d.total);
"

# 4c. Admin Batches
echo ""
echo "4c. Admin Batches Report (College-wide):"
ADMIN_BATCHES=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/batches" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_BATCHES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total batch-subject combinations:', d.total);
"

# 4d. Admin Shortage Report
echo ""
echo "4d. Admin Shortage Report (College-wide):"
ADMIN_SHORTAGE=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/shortage" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_SHORTAGE" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total students below minimum across college:', d.total);
if (d.items && d.items.length > 0) {
  console.log('Sample shortage item:', d.items[0]);
}
"

# 4e. Admin Unmarked Lectures
echo ""
echo "4e. Admin Unmarked Lectures (College-wide):"
ADMIN_UNMARKED=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/unmarked" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_UNMARKED" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total unmarked lectures across college:', d.total);
"

# 4f. Admin Late-Marked Lectures
echo ""
echo "4f. Admin Late-Marked Lectures (College-wide):"
ADMIN_LATE=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/late-marked" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "$ADMIN_LATE" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Total late-marked lectures across college:', d.total);
"

# 4g. Admin CSV Export
echo ""
echo "4g. Admin CSV Export (Shortage List):"
ADMIN_CSV=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/reports/export?reportType=SHORTAGE" \
  -H "$ADMIN_AUTH" \
  -H "$ADMIN_CSRF")
echo "--- First 3 lines of Admin CSV Export ---"
echo "$ADMIN_CSV" | head -n 3

echo ""
echo "========================================================================"
echo "✓ Task A13 live walkthrough completed successfully!"
echo "========================================================================"
