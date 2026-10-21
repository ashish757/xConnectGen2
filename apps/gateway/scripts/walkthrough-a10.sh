#!/usr/bin/env bash
set -e

# ==============================================================================
# Public Gateway & Teacher Lectures Live Walkthrough (Task A10)
#
# This script demonstrates:
# 1. Teacher login via Public Gateway (/auth/login)
# 2. Today's lectures retrieval (/teacher/lectures/today)
# 3. Pending unmarked lectures retrieval (/teacher/lectures/pending)
# 4. Explicit date range retrieval (/teacher/lectures/range)
# 5. Whole-batch lecture roster (/teacher/lectures/:lectureId/roster)
# 6. G1 Lab roster with subgroup filtering and unassigned warning count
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

BASE_URL="http://127.0.0.1:3000"

echo ""
echo "========================================================================"
echo "Step 1: Logging in as Teacher Prof. Davis (davis.prof@college.edu)"
echo "========================================================================"

LOGIN_RES=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "davis.prof@college.edu",
    "password": "AdminPassword123!"
  }')

ACCESS_TOKEN=$(echo "$LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
if (!res.accessToken) {
  console.error('Login failed:', JSON.stringify(res));
  process.exit(1);
}
console.log(res.accessToken);
")

echo "✓ Successfully authenticated. JWT Access Token obtained."

echo ""
echo "========================================================================"
echo "Step 2: GET /teacher/lectures/today"
echo "========================================================================"

TODAY_RES=$(curl -s -X GET "$BASE_URL/teacher/lectures/today" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "$TODAY_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Today lectures count:', data.length);
data.forEach((l, idx) => {
  console.log(\`  [\${idx + 1}] Period \${l.periodNumber}: \${l.subjectCode} (\${l.subjectName}) | SubGroup: \${l.subGroupKey} | Kind: \${l.kind} | State: \${l.attendanceState} | ID: \${l.id}\`);
});
"

WHOLE_BATCH_LEC_ID=$(echo "$TODAY_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const lec = data.find(l => l.subGroupKey === 'ALL');
console.log(lec ? lec.id : '');
")

G1_LAB_LEC_ID=$(echo "$TODAY_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const lec = data.find(l => l.subGroupKey === 'G1');
console.log(lec ? lec.id : '');
")

echo ""
echo "========================================================================"
echo "Step 3: GET /teacher/lectures/pending"
echo "========================================================================"

PENDING_RES=$(curl -s -X GET "$BASE_URL/teacher/lectures/pending" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "$PENDING_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Pending past unmarked lectures count:', data.length);
data.slice(0, 5).forEach((l, idx) => {
  console.log(\`  [\${idx + 1}] Date: \${l.lectureDate} | Period \${l.periodNumber}: \${l.subjectCode} | SubGroup: \${l.subGroupKey} | State: \${l.attendanceState}\`);
});
if (data.length > 5) {
  console.log(\`  ... and \${data.length - 5} more pending lectures\`);
}
"

echo ""
echo "========================================================================"
echo "Step 4: GET /teacher/lectures/range?fromDate=2026-10-15&toDate=2026-10-25"
echo "========================================================================"

RANGE_RES=$(curl -s -X GET "$BASE_URL/teacher/lectures/range?fromDate=2026-10-15&toDate=2026-10-25" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "$RANGE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Lectures in range count:', data.length);
data.forEach((l, idx) => {
  console.log(\`  [\${idx + 1}] Date: \${l.lectureDate} | Period \${l.periodNumber}: \${l.subjectCode} | SubGroup: \${l.subGroupKey} | State: \${l.attendanceState}\`);
});
"

echo ""
echo "========================================================================"
echo "Step 5: GET /teacher/lectures/:lectureId/roster (Whole-Batch Lecture CS101)"
echo "========================================================================"

ROSTER_WHOLE_RES=$(curl -s -X GET "$BASE_URL/teacher/lectures/$WHOLE_BATCH_LEC_ID/roster" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "$ROSTER_WHOLE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Lecture:', data.lecture.subjectCode, '| SubGroup:', data.lecture.subGroupKey, '| State:', data.lecture.attendanceState);
console.log('Roster count:', data.roster.length);
console.log('Unassigned warning count:', data.unassignedStudentsWarningCount);
console.log('Students (names masked):');
data.roster.forEach(s => {
  const maskedName = s.name ? s.name.charAt(0) + '***' + s.name.slice(-1) : '***';
  console.log(\`  - ID: \${s.id} | Adm: \${s.admissionNumber} | Name: \${maskedName} | SubGroup: \${s.subGroup || 'UNASSIGNED'} | Status: \${s.status || 'UNMARKED'}\`);
});
"

echo ""
echo "========================================================================"
echo "Step 6: GET /teacher/lectures/:lectureId/roster (G1 Lab CS102)"
echo "========================================================================"

ROSTER_LAB_RES=$(curl -s -X GET "$BASE_URL/teacher/lectures/$G1_LAB_LEC_ID/roster" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "$ROSTER_LAB_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Lecture:', data.lecture.subjectCode, '| SubGroup:', data.lecture.subGroupKey, '| State:', data.lecture.attendanceState);
console.log('Roster count (G1 only):', data.roster.length);
console.log('Unassigned warning count:', data.unassignedStudentsWarningCount);
console.log('Students (names masked):');
data.roster.forEach(s => {
  const maskedName = s.name ? s.name.charAt(0) + '***' + s.name.slice(-1) : '***';
  console.log(\`  - ID: \${s.id} | Adm: \${s.admissionNumber} | Name: \${maskedName} | SubGroup: \${s.subGroup} | Status: \${s.status || 'UNMARKED'}\`);
});
"

echo ""
echo "========================================================================"
echo "✓ Task A10 Live Walkthrough Completed Successfully!"
echo "========================================================================"
