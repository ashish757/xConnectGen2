#!/usr/bin/env bash
set -e

# ==============================================================================
# Admin Gateway & Academic Service Live Walkthrough (Task A8)
#
# This script demonstrates the full end-to-end integration between:
# - Admin Gateway (HTTP 3100)
# - Auth Service (TCP 4001)
# - User Service (TCP 4002)
# - Academic Service (TCP 4004)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
COOKIE_JAR="$(mktemp /tmp/admin_cookies.XXXXXX)"
STARTED_PIDS=()

cleanup() {
  echo ""
  echo "--- Cleaning up background processes and temporary files ---"
  rm -f "$COOKIE_JAR"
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

echo "======================================================================"
echo " Starting required microservices and Admin Gateway"
echo "======================================================================"
start_service_if_needed 4001 "Auth Service" "apps/auth-service"
start_service_if_needed 4002 "User Service" "apps/user-service"
start_service_if_needed 4004 "Academic Service" "apps/academic-service"
start_service_if_needed 3100 "Admin Gateway" "apps/admin-gateway"

BASE_URL="http://127.0.0.1:3100"

echo ""
echo "======================================================================"
echo " 1. Authenticate as Super Admin with cookie jar"
echo "======================================================================"
LOGIN_RESPONSE=$(curl -s -c "$COOKIE_JAR" \
  -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"superadmin@college.edu","password":"AdminPassword123!"}')

ACCESS_TOKEN=$(echo "$LOGIN_RESPONSE" | node -e "
  const data = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log(data.accessToken || '');
")

if [ -z "$ACCESS_TOKEN" ]; then
  echo "ERROR: Failed to authenticate as super admin:"
  echo "$LOGIN_RESPONSE"
  exit 1
fi
echo "✓ Successfully logged in as Super Admin. Cookie stored in jar."

AUTH_HEADER="Authorization: Bearer $ACCESS_TOKEN"

echo ""
echo "======================================================================"
echo " 2. Replace & Verify Bell Schedule for GROUP_1"
echo "======================================================================"
BELL_PAYLOAD='{
  "periods": [
    {"periodNumber": 1, "startTime": "09:00", "endTime": "09:55"},
    {"periodNumber": 2, "startTime": "09:55", "endTime": "10:50"},
    {"periodNumber": 3, "startTime": "11:05", "endTime": "12:00"},
    {"periodNumber": 4, "startTime": "12:00", "endTime": "12:55", "lunchAfter": true},
    {"periodNumber": 5, "startTime": "13:45", "endTime": "14:40"},
    {"periodNumber": 6, "startTime": "14:40", "endTime": "15:35"}
  ]
}'

REPLACE_BELL=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X PUT "$BASE_URL/admin/bell-schedules/GROUP_1" \
  -H "Content-Type: application/json" \
  -d "$BELL_PAYLOAD")
echo "PUT /admin/bell-schedules/GROUP_1 ->"
echo "$REPLACE_BELL" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

GET_BELL=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X GET "$BASE_URL/admin/bell-schedules/GROUP_1")
echo "GET /admin/bell-schedules/GROUP_1 periods count:"
echo "$GET_BELL" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log('Periods:', d.periods ? d.periods.length : 0);
"

echo ""
echo "======================================================================"
echo " 3. Create Test Subjects (CS101, CS102) and list them"
echo "======================================================================"
SUB1=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST "$BASE_URL/admin/subjects" \
  -H "Content-Type: application/json" \
  -d '{"code":"CS101","name":"Introduction to Computer Science"}')
echo "POST /admin/subjects (CS101) ->"
echo "$SUB1" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

SUB2=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST "$BASE_URL/admin/subjects" \
  -H "Content-Type: application/json" \
  -d '{"code":"CS102","name":"Data Structures Lab"}')
echo "POST /admin/subjects (CS102) ->"
echo "$SUB2" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

LIST_SUBS=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X GET "$BASE_URL/admin/subjects")
echo "GET /admin/subjects ->"
echo "$LIST_SUBS" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log('Total subjects in catalog:', d.total, '| Items returned:', d.items ? d.items.length : 0);
"

echo ""
echo "======================================================================"
echo " 4. Upload & Commit Sample Timetable"
echo "======================================================================"
SAMPLE_FILE="$ROOT_DIR/docs/samples/timetable-sample.csv"
if [ ! -f "$SAMPLE_FILE" ]; then
  echo "ERROR: Sample file not found at $SAMPLE_FILE"
  exit 1
fi

STAGE_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST "$BASE_URL/admin/academic-imports" \
  -F "file=@$SAMPLE_FILE;type=text/csv")
echo "POST /admin/academic-imports ->"
echo "$STAGE_RES" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

JOB_ID=$(echo "$STAGE_RES" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log(d.id || '');
")

if [ -z "$JOB_ID" ]; then
  echo "ERROR: Failed to stage timetable import"
  exit 1
fi

COMMIT_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST "$BASE_URL/admin/academic-imports/$JOB_ID/commit")
echo "POST /admin/academic-imports/$JOB_ID/commit ->"
echo "$COMMIT_RES" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

echo ""
echo "======================================================================"
echo " 5. Declare Holiday (2026-08-03) and verify lectures cancelled"
echo "======================================================================"
HOLIDAY_PAYLOAD='{
  "date": "2026-08-03",
  "type": "HOLIDAY",
  "reason": "College Founders Day",
  "scopeKind": "ALL"
}'

CAL_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X POST "$BASE_URL/admin/calendar" \
  -H "Content-Type: application/json" \
  -d "$HOLIDAY_PAYLOAD")
echo "POST /admin/calendar ->"
echo "$CAL_RES" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

CAL_ID=$(echo "$CAL_RES" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log(d.id || '');
")

# Query lectures on the holiday date
LECTURES_ON_HOLIDAY=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X GET "$BASE_URL/admin/lectures?fromDate=2026-08-03&toDate=2026-08-03")
echo "GET /admin/lectures?fromDate=2026-08-03&toDate=2026-08-03 ->"
echo "$LECTURES_ON_HOLIDAY" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  const list = Array.isArray(d) ? d : (d.data || d.items || []);
  console.log('Lectures count:', list.length);
  list.forEach(l => console.log('  Lecture ' + l.id.slice(0, 8) + '... status:', l.status, '| cancelReason:', l.cancelReason));
"

echo ""
echo "======================================================================"
echo " 6. Perform Teacher Override on Scheduled Lecture"
echo "======================================================================"
# Query lectures on Tuesday 2026-08-04
TUESDAY_LECTURES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X GET "$BASE_URL/admin/lectures?fromDate=2026-08-04&toDate=2026-08-04")

TARGET_LECTURE_ID=$(echo "$TUESDAY_LECTURES" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  const list = Array.isArray(d) ? d : (d.data || d.items || []);
  const scheduled = list.find(l => l.status === 'SCHEDULED');
  console.log(scheduled ? scheduled.id : '');
")

if [ -n "$TARGET_LECTURE_ID" ]; then
  # Substitute teacher
  SUBSTITUTE_TEACHER_ID="47f63e18-858e-4275-8d06-29cadbda0f7f"
  OVERRIDE_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
    -X POST "$BASE_URL/admin/lectures/$TARGET_LECTURE_ID/override/change-teacher" \
    -H "Content-Type: application/json" \
    -d "{\"teacherId\":\"$SUBSTITUTE_TEACHER_ID\",\"reason\":\"Faculty emergency substitute\"}")
  echo "POST /admin/lectures/$TARGET_LECTURE_ID/override/change-teacher ->"
  echo "$OVERRIDE_RES" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"

  # Verify lecture details
  GET_OVERRIDDEN=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
    -X GET "$BASE_URL/admin/lectures/$TARGET_LECTURE_ID")
  echo "GET /admin/lectures/$TARGET_LECTURE_ID ->"
  echo "$GET_OVERRIDDEN" | node -e "
    const l = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
    console.log('Lecture teacherId:', l.teacherId, '| isOverridden:', l.isOverridden, '| overrideReason:', l.overrideReason);
  "
else
  echo "No scheduled lecture found on 2026-08-04 for teacher override demonstration."
fi

echo ""
echo "======================================================================"
echo " 7. Read Academic Audit Log Entries"
echo "======================================================================"
AUDIT_LOGS=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
  -X GET "$BASE_URL/admin/academic-audit?pageSize=20")
echo "GET /admin/academic-audit?pageSize=20 ->"
echo "$AUDIT_LOGS" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  const list = Array.isArray(d) ? d : (d.items || d.data || []);
  console.log('Total audit entries retrieved:', list.length);
  list.slice(0, 10).forEach(entry => {
    console.log('  [' + entry.occurredAt + '] ' + entry.action + ' on ' + entry.entityType + ' (' + (entry.entityId ? entry.entityId.slice(0, 8) : 'null') + '...) by ' + entry.actorId);
  });
"

echo ""
echo "======================================================================"
echo " 8. Cleanup Walkthrough Calendar Holiday"
echo "======================================================================"
if [ -n "$CAL_ID" ]; then
  DEL_RES=$(curl -s -b "$COOKIE_JAR" -H "$AUTH_HEADER" \
    -X DELETE "$BASE_URL/admin/calendar/$CAL_ID")
  echo "DELETE /admin/calendar/$CAL_ID ->"
  echo "$DEL_RES" | node -e "console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0, 'utf-8')), null, 2))"
fi

echo ""
echo "======================================================================"
echo " ✓ TASK A8 LIVE WALKTHROUGH COMPLETED SUCCESSFULLY"
echo "======================================================================"
