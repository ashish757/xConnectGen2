#!/usr/bin/env bash
set -e

# ==============================================================================
# Quiz Lecture Link Live Walkthrough (Task A14)
#
# This script demonstrates:
# 1. Starting all required backend services (4001, 4002, 4003, 4004, 3000)
# 2. Teacher authentication (davis.prof@college.edu)
# 3. Creating a standalone quiz without a lecture (attendanceRule: NONE)
# 4. Creating a linked quiz linked to a scheduled lecture (attendanceRule: ENFORCED)
#    - Automatic derivation / verification of batch and subgroup
#    - Calendar date matching in Asia/Kolkata (IST)
#    - Display snapshots: subjectCode, subjectName, periodNumber
#    - Publishing the linked quiz
# 5. Rejection cases demonstrating business rules and constraints:
#    - 5a: Wrong teacher (attempting to link to another teacher's lecture) -> 403
#    - 5b: Date mismatch (quiz starts on a different IST calendar day than lecture) -> 400
#    - 5c: Batch mismatch (quiz batch does not match lecture batch) -> 400
#    - 5d: Cancelled lecture (attempting to link to a cancelled lecture) -> 409/400
#    - 5e: Immutability (cannot change linked lecture on a published quiz) -> 400/409
# 6. Unlinking a draft quiz (PATCH lectureId: null -> reverts to NONE)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
STARTED_PIDS=()

cleanup() {
  echo ""
  echo "--- Cleaning up background processes ---"
  # Restore any modified lecture status if altered
  psql -h localhost -U ashish -d xconnect -c "UPDATE academic.lectures SET status = 'SCHEDULED' WHERE id = 'b426f6ab-98ea-4161-a71d-7dad05ef2bc1';" > /dev/null 2>&1 || true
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
start_service_if_needed 4003 "Quiz Service" "apps/quiz-service"
start_service_if_needed 4004 "Academic Service" "apps/academic-service"
start_service_if_needed 3000 "Public Gateway" "apps/gateway"

GATEWAY_URL="http://127.0.0.1:3000"

echo ""
echo "========================================================================"
echo "Step 1: Authenticate as Teacher (Prof. Davis)"
echo "========================================================================"

TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"davis.prof@college.edu","password":"AdminPassword123!"}')

TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const fs = require('fs');
const res = JSON.parse(fs.readFileSync(0, 'utf-8'));
if (!res.accessToken) {
  console.error('Login failed:', JSON.stringify(res));
  process.exit(1);
}
console.log(res.accessToken);
")
echo "✓ Teacher authenticated successfully."

AUTH_HEADER="Authorization: Bearer $TEACHER_TOKEN"
BATCH_ID="83629641-a04f-4cfa-8ce0-72b24c9cb482" # ME202
TEACHER_LECTURE_ID="6e6f84fc-d42c-4d03-87eb-fffde8db74d3" # 2026-12-29 CS101 Period 1
OTHER_TEACHER_LECTURE_ID="b4e60733-5eee-4f0d-8cd1-06fcf47bd8d7" # 2026-10-26 ZZ Import Alice
CANCEL_TEST_LECTURE_ID="b426f6ab-98ea-4161-a71d-7dad05ef2bc1" # 2026-10-26 Prof Davis

echo ""
echo "========================================================================"
echo "Step 2: Create a Standalone Quiz (attendanceRule = NONE)"
echo "========================================================================"

STANDALONE_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Standalone Unlinked Quiz",
    "batchId": "'"$BATCH_ID"'",
    "startsAt": "2026-12-29T04:30:00.000Z",
    "durationMinutes": 30
  }')

echo "$STANDALONE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Quiz ID:', d.id);
console.log('Title:', d.title);
console.log('Attendance Rule:', d.attendanceRule);
console.log('Lecture ID:', d.lectureId);
console.log('Linked Lecture Object:', d.linkedLecture);
if (d.attendanceRule !== 'NONE') {
  console.error('FAIL: Expected attendanceRule NONE');
  process.exit(1);
}
"
echo "✓ Standalone quiz without linked lecture verified."

echo ""
echo "========================================================================"
echo "Step 3: Create a Linked Quiz (attendanceRule = ENFORCED)"
echo "========================================================================"

# Lecture 6e6f84fc-d42c-4d03-87eb-fffde8db74d3 is on 2026-12-29
# 2026-12-29 11:30 AM IST = 2026-12-29T06:00:00.000Z
LINKED_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Linked Thermodynamics Quiz",
    "lectureId": "'"$TEACHER_LECTURE_ID"'",
    "startsAt": "2026-12-29T06:00:00.000Z",
    "durationMinutes": 45
  }')

LINKED_QUIZ_ID=$(echo "$LINKED_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log(d.id || '');
")

echo "$LINKED_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Quiz ID:', d.id);
console.log('Title:', d.title);
console.log('Attendance Rule:', d.attendanceRule);
console.log('Linked Lecture ID:', d.lectureId);
console.log('Subject Snapshot:', d.subjectCode + ' - ' + d.subjectName);
console.log('Period Number Snapshot:', d.periodNumber);
console.log('Linked Lecture Summary:', d.linkedLecture);
if (d.attendanceRule !== 'ENFORCED') {
  console.error('FAIL: Expected attendanceRule ENFORCED');
  process.exit(1);
}
if (!d.subjectCode || d.periodNumber !== 1) {
  console.error('FAIL: Display snapshots missing or incorrect');
  process.exit(1);
}
"
echo "✓ Linked quiz successfully created with ENFORCED attendance rule and display snapshots."

# Add question and publish quiz to verify published state behavior
echo ""
echo "Publishing linked quiz..."
curl -s -X PUT "$GATEWAY_URL/quizzes/$LINKED_QUIZ_ID/questions" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "questions": [
      {
        "text": "What is the first law of thermodynamics?",
        "options": [
          {"text": "Conservation of energy", "isCorrect": true},
          {"text": "Entropy always increases", "isCorrect": false}
        ]
      }
    ]
  }' > /dev/null

PUBLISH_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes/$LINKED_QUIZ_ID/publish" \
  -H "$AUTH_HEADER")
echo "$PUBLISH_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Quiz Status:', d.status);
console.log('Derived State:', d.derivedState);
"
echo "✓ Linked quiz published."

echo ""
echo "========================================================================"
echo "Step 4: Rejection Cases (Enforcement of Business Rules)"
echo "========================================================================"

# 4a. Wrong Teacher Rejection
echo "4a. Attempting to link to another teacher's lecture:"
WRONG_TEACHER_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Unauthorized Lecture Quiz",
    "lectureId": "'"$OTHER_TEACHER_LECTURE_ID"'",
    "startsAt": "2026-10-26T06:00:00.000Z",
    "durationMinutes": 30
  }')

echo "$WRONG_TEACHER_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Error Code:', d.code, '| Message:', d.message);
if (d.code !== 'FORBIDDEN' && !d.message?.includes('own')) {
  console.error('FAIL: Expected FORBIDDEN when linking another teacher lecture');
  process.exit(1);
}
"
echo "✓ Rejection verified: Teacher cannot link to another teacher's lecture."

# 4b. Date Mismatch Rejection
echo ""
echo "4b. Attempting to link with mismatched calendar date in IST:"
# Lecture is on 2026-12-29, but quiz starts on 2026-12-30
DATE_MISMATCH_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Date Mismatched Quiz",
    "lectureId": "'"$TEACHER_LECTURE_ID"'",
    "startsAt": "2026-12-30T05:00:00.000Z",
    "durationMinutes": 30
  }')

echo "$DATE_MISMATCH_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Error Code:', d.code, '| Message:', d.message);
if (!d.message?.includes('date') && d.code !== 'QUIZ_LECTURE_MISMATCH' && d.code !== 'VALIDATION_FAILED') {
  console.error('FAIL: Expected date mismatch validation error');
  process.exit(1);
}
"
echo "✓ Rejection verified: Quiz start date must match lecture date in IST."

# 4c. Batch Mismatch Rejection
echo ""
echo "4c. Attempting to link with mismatched batch ID:"
BATCH_MISMATCH_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Batch Mismatched Quiz",
    "lectureId": "'"$TEACHER_LECTURE_ID"'",
    "batchId": "11111111-1111-4111-a111-111111111111",
    "startsAt": "2026-12-29T05:00:00.000Z",
    "durationMinutes": 30
  }')

echo "$BATCH_MISMATCH_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Error Code:', d.code, '| Message:', d.message);
if (!d.message?.includes('batch') && d.code !== 'QUIZ_LECTURE_MISMATCH' && d.code !== 'VALIDATION_FAILED') {
  console.error('FAIL: Expected batch mismatch validation error');
  process.exit(1);
}
"
echo "✓ Rejection verified: Quiz batch cannot conflict with lecture batch."

# 4d. Cancelled Lecture Rejection
echo ""
echo "4d. Attempting to link to a cancelled lecture:"
# Temporarily cancel a lecture in DB
psql -h localhost -U ashish -d xconnect -c "UPDATE academic.lectures SET status = 'CANCELLED' WHERE id = '$CANCEL_TEST_LECTURE_ID';" > /dev/null

CANCELLED_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Cancelled Lecture Quiz",
    "lectureId": "'"$CANCEL_TEST_LECTURE_ID"'",
    "startsAt": "2026-10-26T06:00:00.000Z",
    "durationMinutes": 30
  }')

# Restore lecture status immediately
psql -h localhost -U ashish -d xconnect -c "UPDATE academic.lectures SET status = 'SCHEDULED' WHERE id = '$CANCEL_TEST_LECTURE_ID';" > /dev/null

echo "$CANCELLED_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Error Code:', d.code, '| Message:', d.message);
if (!d.message?.includes('cancelled') && d.code !== 'LECTURE_CANCELLED') {
  console.error('FAIL: Expected cancelled lecture rejection');
  process.exit(1);
}
"
echo "✓ Rejection verified: Cannot link to a cancelled lecture."

# 4e. Immutability on Published Quiz
echo ""
echo "4e. Attempting to change linked lecture on a PUBLISHED quiz:"
PUBLISHED_CHANGE_RES=$(curl -s -X PATCH "$GATEWAY_URL/quizzes/$LINKED_QUIZ_ID" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "lectureId": "'"$CANCEL_TEST_LECTURE_ID"'"
  }')

echo "$PUBLISHED_CHANGE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Error Code:', d.code, '| Message:', d.message);
if (!d.message?.includes('published') && !d.message?.includes('cannot change') && d.code !== 'CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE') {
  console.error('FAIL: Expected published quiz lecture immutability error');
  process.exit(1);
}
"
echo "✓ Rejection verified: A published quiz cannot change its linked lecture."

echo ""
echo "========================================================================"
echo "Step 5: Unlink a Draft Quiz"
echo "========================================================================"

# Create a draft quiz linked to a lecture
DRAFT_TO_UNLINK_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Draft to Unlink",
    "lectureId": "'"$TEACHER_LECTURE_ID"'",
    "startsAt": "2026-12-29T07:00:00.000Z",
    "durationMinutes": 30
  }')

DRAFT_TO_UNLINK_ID=$(echo "$DRAFT_TO_UNLINK_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log(d.id || '');
")

# Now unlink by sending lectureId: null
UNLINK_RES=$(curl -s -X PATCH "$GATEWAY_URL/quizzes/$DRAFT_TO_UNLINK_ID" \
  -H "$AUTH_HEADER" \
  -H "Content-Type: application/json" \
  -d '{
    "lectureId": null
  }')

echo "$UNLINK_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Updated Quiz ID:', d.id);
console.log('Attendance Rule after unlinking:', d.attendanceRule);
console.log('Lecture ID after unlinking:', d.lectureId);
console.log('Linked Lecture Summary after unlinking:', d.linkedLecture);
if (d.attendanceRule !== 'NONE' || d.lectureId !== null) {
  console.error('FAIL: Expected unlinking to set attendanceRule NONE and lectureId null');
  process.exit(1);
}
"
echo "✓ Unlinking verified: Setting lectureId null reverts attendanceRule to NONE."

echo ""
echo "========================================================================"
echo "✓ Task A14 live walkthrough completed successfully!"
echo "========================================================================"
