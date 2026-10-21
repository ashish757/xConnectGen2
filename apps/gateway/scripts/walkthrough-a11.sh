#!/usr/bin/env bash
set -e

# ==============================================================================
# Attendance Marking & Editing Live Walkthrough (Task A11)
#
# This script demonstrates:
# 1. Teacher login via Public Gateway (HTTP 3000)
# 2. Marking attendance for a whole-batch lecture (/teacher/attendance/:lectureId)
# 3. Marking attendance for a G1 lab with subgroup filtering
# 4. Editing attendance within the same-day window (/teacher/attendance/:lectureId)
# 5. Concurrency protection (VERSION_MISMATCH)
# 6. Admin login via Admin Gateway (HTTP 3100)
# 7. Admin mark override (/admin/attendance/:lectureId/mark)
# 8. Admin edit override (/admin/attendance/:lectureId/edit)
# 9. Querying append-only attendance edit history (/admin/attendance/:lectureId/history)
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
start_service_if_needed 3100 "Admin Gateway" "apps/admin-gateway"

GATEWAY_URL="http://127.0.0.1:3000"
ADMIN_GATEWAY_URL="http://127.0.0.1:3100"

echo ""
echo "========================================================================"
echo "Step 1: Logging in as Teacher Prof. Davis (davis.prof@college.edu)"
echo "========================================================================"

TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "davis.prof@college.edu",
    "password": "AdminPassword123!"
  }')

TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
if (!res.accessToken) {
  console.error('Teacher login failed:', JSON.stringify(res));
  process.exit(1);
}
console.log(res.accessToken);
")
echo "✓ Teacher authenticated successfully."

echo ""
echo "========================================================================"
echo "Step 2: Fetching Today's Lectures & Rosters"
echo "========================================================================"

TODAY_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/lectures/today" \
  -H "Authorization: Bearer $TEACHER_TOKEN")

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

ROSTER_WHOLE_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/lectures/$WHOLE_BATCH_LEC_ID/roster" \
  -H "Authorization: Bearer $TEACHER_TOKEN")

ROSTER_LAB_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/lectures/$G1_LAB_LEC_ID/roster" \
  -H "Authorization: Bearer $TEACHER_TOKEN")

echo "Whole-batch lecture ID: $WHOLE_BATCH_LEC_ID"
echo "G1 Lab lecture ID: $G1_LAB_LEC_ID"

echo ""
echo "========================================================================"
echo "Step 3: Marking Attendance for Whole-Batch Lecture CS101"
echo "========================================================================"

MARK_WHOLE_PAYLOAD=$(echo "$ROSTER_WHOLE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const records = data.roster.map((s, idx) => ({
  studentId: s.id,
  status: idx === 0 ? 'ABSENT' : 'PRESENT'
}));
console.log(JSON.stringify({ records }));
")

MARK_WHOLE_RES=$(curl -s -X POST "$GATEWAY_URL/teacher/attendance/$WHOLE_BATCH_LEC_ID" \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$MARK_WHOLE_PAYLOAD")

echo "$MARK_WHOLE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Session ID:', data.id);
console.log('Version:', data.version);
console.log('Editable Until:', data.editableUntil);
console.log('Records Marked:', data.records ? data.records.length : 0);
if (data.records) {
  data.records.forEach((r, idx) => {
    console.log(\`  - Student [\${idx + 1}]: Status=\${r.status}\`);
  });
}
"

echo ""
echo "========================================================================"
echo "Step 4: Marking Attendance for G1 Lab CS102"
echo "========================================================================"

MARK_LAB_PAYLOAD=$(echo "$ROSTER_LAB_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const records = data.roster.map((s, idx) => ({
  studentId: s.id,
  status: 'PRESENT'
}));
console.log(JSON.stringify({ records }));
")

MARK_LAB_RES=$(curl -s -X POST "$GATEWAY_URL/teacher/attendance/$G1_LAB_LEC_ID" \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$MARK_LAB_PAYLOAD")

echo "$MARK_LAB_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Session ID:', data.id);
console.log('SubGroup:', data.subGroupKey);
console.log('Version:', data.version);
console.log('Editable Until:', data.editableUntil);
console.log('G1 Records Marked:', data.records ? data.records.length : 0);
"

echo ""
echo "========================================================================"
echo "Step 5: Editing Attendance within Edit Window (Changing Student 1 to PRESENT)"
echo "========================================================================"

EDIT_PAYLOAD=$(echo "$ROSTER_WHOLE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const student1 = data.roster[0];
console.log(JSON.stringify({
  expectedVersion: 1,
  changes: [
    { studentId: student1.id, status: 'PRESENT', reason: 'Student arrived at 09:05 with bus delay pass' }
  ],
  reason: 'Correcting morning bus delay arrivals'
}));
")

EDIT_RES=$(curl -s -X PUT "$GATEWAY_URL/teacher/attendance/$WHOLE_BATCH_LEC_ID" \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$EDIT_PAYLOAD")

echo "$EDIT_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Session ID:', data.id);
console.log('New Version:', data.version);
console.log('Last Edited At:', data.lastEditedAt);
console.log('Editable Until:', data.editableUntil);
"

echo ""
echo "========================================================================"
echo "Step 6: Demonstrating Concurrency Conflict (VERSION_MISMATCH)"
echo "========================================================================"

STALE_EDIT_RES=$(curl -s -X PUT "$GATEWAY_URL/teacher/attendance/$WHOLE_BATCH_LEC_ID" \
  -H "Authorization: Bearer $TEACHER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$EDIT_PAYLOAD") # Sending expectedVersion: 1 when version is now 2

echo "$STALE_EDIT_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Error Code:', data.code);
console.log('Error Message:', data.message);
console.log('Details:', data.details);
"

echo ""
echo "========================================================================"
echo "Step 7: Admin Login via Admin Gateway (HTTP 3100)"
echo "========================================================================"

ADMIN_COOKIE_JAR=$(mktemp /tmp/admin_cookie.XXXXXX)

ADMIN_LOGIN_RES=$(curl -s -c "$ADMIN_COOKIE_JAR" -X POST "$ADMIN_GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -H "X-Requested-With: xconnect-admin" \
  -d '{
    "identifier": "superadmin@college.edu",
    "password": "AdminPassword123!"
  }')

ADMIN_TOKEN=$(echo "$ADMIN_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
if (!res.accessToken) {
  console.error('Admin login failed:', JSON.stringify(res));
  process.exit(1);
}
console.log(res.accessToken);
")
echo "✓ Admin authenticated successfully."

echo ""
echo "========================================================================"
echo "Step 8: Admin Attendance Edit Override"
echo "========================================================================"

ADMIN_EDIT_PAYLOAD=$(echo "$ROSTER_WHOLE_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
const student2 = data.roster[1];
console.log(JSON.stringify({
  expectedVersion: 2,
  changes: [
    { studentId: student2.id, status: 'EXEMPT' }
  ],
  reason: 'Approved for Inter-College Robotics Symposium'
}));
")

ADMIN_EDIT_RES=$(curl -s -X PUT "$ADMIN_GATEWAY_URL/admin/attendance/$WHOLE_BATCH_LEC_ID/edit" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Requested-With: xconnect-admin" \
  -H "Content-Type: application/json" \
  -d "$ADMIN_EDIT_PAYLOAD")

echo "$ADMIN_EDIT_RES" | node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Session ID:', data.id);
console.log('Admin Overridden Version:', data.version);
console.log('Last Edited At:', data.lastEditedAt);
"

echo ""
echo "========================================================================"
echo "Step 9: Reading Append-Only Attendance Edit History"
echo "========================================================================"

HISTORY_RES=$(curl -s -X GET "$ADMIN_GATEWAY_URL/admin/attendance/$WHOLE_BATCH_LEC_ID/history" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Requested-With: xconnect-admin")

echo "$HISTORY_RES" | node -e "
const fs = require('fs');
const entries = JSON.parse(fs.readFileSync(0, 'utf-8'));
console.log('Total Edit Log Entries:', entries.length);
entries.forEach((e, idx) => {
  console.log(\`  [\${idx + 1}] Student: \${e.studentId.slice(0, 8)}... | \${e.oldStatus} -> \${e.newStatus} | By: \${e.changedByRole} | Reason: \${e.reason} | ChangedAt: \${e.changedAt}\`);
});
"

rm -f "$ADMIN_COOKIE_JAR"

echo ""
echo "========================================================================"
echo "✓ Task A11 Live Walkthrough Completed Successfully!"
echo "========================================================================"
