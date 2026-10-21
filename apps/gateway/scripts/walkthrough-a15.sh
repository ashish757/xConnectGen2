#!/usr/bin/env bash
set -e

# ==============================================================================
# Quiz Attempt Gate & Attendance Reconciliation Live Walkthrough (Task A15)
#
# This script demonstrates:
# 1. Starting all required backend services (4001, 4002, 4003, 4004, 3000)
# 2. Authenticating teacher (Prof. Davis) and students (ZZIMP01, ZZIMP02, ZZIMP03)
# 3. Creating a linked quiz for a lecture, adding questions, and publishing it
# 4. Marking attendance for the lecture (Student 1 = ABSENT, Student 2 = PRESENT)
# 5. ATTEMPT GATE:
#    - Student 1 (ABSENT) tries to start quiz -> 403 ATTENDANCE_BLOCKED (Blocked)
#    - Student 2 (PRESENT) tries to start quiz -> 201 Created (attendanceCheck = CHECKED)
#    - Student 2 completes & submits quiz -> score = 2, countedScore = 2
# 6. FAIL-OPEN RESILIENCE:
#    - Academic Service stopped
#    - Student 3 tries to start quiz -> 201 Created (fail-open, attendanceCheck = SKIPPED)
#    - Student 3 completes & submits quiz -> score = 2, countedScore = 2
#    - Academic Service restarted
# 7. EVENT-DRIVEN & PULL-BASED RECONCILIATION:
#    - Teacher marks Student 3 as ABSENT
#    - Event 'quiz.attendance.changed' voids Student 3 countedScore to 0 (voidReason = ATTENDANCE)
#    - Student 3 scorecard displays polite void explanation & raw score preserved
#    - Teacher marks Student 3 as PRESENT
#    - Reconciliation restores Student 3 countedScore to 2 (voidReason = null)
# 8. TEACHER RESULTS & PROVISIONAL STATUS:
#    - Teacher results show attendanceState = MARKED, isProvisional = true
#    - All attempts show rawScore and countedScore
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
STARTED_PIDS=()
ACADEMIC_PID=""

cleanup() {
  echo ""
  echo "--- Cleaning up test fixtures & background processes ---"
  if [ -n "$CREATED_QUIZ_ID" ]; then
    psql -h localhost -U ashish -d xconnect -c "DELETE FROM quiz.\"Quiz\" WHERE id = '$CREATED_QUIZ_ID';" > /dev/null 2>&1 || true
  fi
  if [ -n "$LECTURE_ID" ]; then
    psql -h localhost -U ashish -d xconnect -c "DELETE FROM academic.attendance_sessions WHERE \"lectureId\" = '$LECTURE_ID';" > /dev/null 2>&1 || true
    psql -h localhost -U ashish -d xconnect -c "DELETE FROM academic.lectures WHERE id = '$LECTURE_ID';" > /dev/null 2>&1 || true
  fi
  for pid in "${STARTED_PIDS[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      echo "Stopping background process (PID $pid)..."
      kill "$pid" 2>/dev/null || true
    fi
  done
  if [ -n "$ACADEMIC_PID" ] && kill -0 "$ACADEMIC_PID" 2>/dev/null; then
    kill "$ACADEMIC_PID" 2>/dev/null || true
  fi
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
    (cd "$ROOT_DIR/$dir" && node dist/main.js > "/tmp/${port}.log" 2>&1) &
    local pid=$!
    STARTED_PIDS+=("$pid")
    if [ "$port" -eq 4004 ]; then
      ACADEMIC_PID=$pid
    fi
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
echo "Step 1: Authenticate Actors"
echo "========================================================================"

# Teacher Prof. Davis
TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"davis.prof@college.edu","password":"AdminPassword123!"}')
TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Teacher login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
TEACHER_AUTH="Authorization: Bearer $TEACHER_TOKEN"
echo "✓ Teacher authenticated (Prof. Davis)"

# Student 1: ZZIMP01
S1_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"ZZIMP01","password":"AdminPassword123!"}')
S1_TOKEN=$(echo "$S1_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Student 1 login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
S1_AUTH="Authorization: Bearer $S1_TOKEN"
S1_ID="2b13d31c-33de-45b3-ad0a-9f824c2afdc9"
echo "✓ Student 1 authenticated (ZZIMP01)"

# Student 2: ZZIMP02
S2_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"ZZIMP02","password":"AdminPassword123!"}')
S2_TOKEN=$(echo "$S2_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Student 2 login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
S2_AUTH="Authorization: Bearer $S2_TOKEN"
S2_ID="de5090fa-63c7-4ca4-8fdf-28fa7f93dff0"
echo "✓ Student 2 authenticated (ZZIMP02)"

# Student 3: ZZIMP03
S3_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"ZZIMP03","password":"AdminPassword123!"}')
S3_TOKEN=$(echo "$S3_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Student 3 login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
S3_AUTH="Authorization: Bearer $S3_TOKEN"
S3_ID="261a7643-fac4-4bb6-a9b1-00f63684d354"
echo "✓ Student 3 authenticated (ZZIMP03)"

LECTURE_ID="b4511111-1111-4111-a111-111111111111"
BATCH_ID="83629641-a04f-4cfa-8ce0-72b24c9cb482"

# Clean up and seed fresh test lecture
psql -h localhost -U ashish -d xconnect -c "
DELETE FROM quiz.\"Quiz\" WHERE \"lectureId\" = '$LECTURE_ID';
DELETE FROM academic.attendance_sessions WHERE \"lectureId\" = '$LECTURE_ID';
DELETE FROM academic.lectures WHERE id = '$LECTURE_ID';
INSERT INTO academic.lectures (
  id, \"batchId\", \"batchCode\", \"batchGroup\", \"subGroupKey\", \"lectureDate\", \"periodNumber\",
  \"startsAt\", \"endsAt\", \"subjectId\", \"subjectCode\", \"subjectName\",
  \"teacherId\", \"teacherName\", status, \"durationPeriods\", kind, source, version, \"updatedAt\"
) VALUES (
  '$LECTURE_ID',
  '$BATCH_ID',
  'ME202',
  'GROUP_1',
  'ALL',
  '2026-10-21',
  7,
  '2026-10-21 09:20:00.000Z',
  '2026-10-21 10:10:00.000Z',
  '327c2ca5-b4eb-4179-bba3-6e2bba14033b',
  'CS101',
  'Introduction to Computer Science',
  '47f63e18-858e-4275-8d06-29cadbda0f7f',
  'Prof. Davis',
  'SCHEDULED',
  1,
  'LECTURE',
  'TEMPLATE',
  1,
  NOW()
);" > /dev/null

echo "✓ Fresh scheduled test lecture seeded for today (Period 7)"

echo ""
echo "========================================================================"
echo "Step 2: Create Linked Quiz & Publish"
echo "========================================================================"

CREATE_QUIZ_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "A15 Attendance Enforced Live Quiz",
    "lectureId": "'"$LECTURE_ID"'",
    "startsAt": "2026-10-21T18:00:00.000Z",
    "durationMinutes": 60
  }')

CREATED_QUIZ_ID=$(echo "$CREATE_QUIZ_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.id) { console.error('Failed to create quiz:', d); process.exit(1); }
console.log(d.id);
")
echo "✓ Created linked quiz ID: $CREATED_QUIZ_ID"

# Add questions
REPLACE_Q_RES=$(curl -s -X PUT "$GATEWAY_URL/quizzes/$CREATED_QUIZ_ID/questions" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d '{
    "questions": [
      {
        "text": "What is the speed of light in vacuum (approx)?",
        "options": [
          {"text": "300,000 km/s", "isCorrect": true},
          {"text": "150,000 km/s", "isCorrect": false}
        ]
      },
      {
        "text": "What is the unit of electrical resistance?",
        "options": [
          {"text": "Volt", "isCorrect": false},
          {"text": "Ohm", "isCorrect": true}
        ]
      }
    ]
  }')

# Publish quiz
PUBLISH_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes/$CREATED_QUIZ_ID/publish" \
  -H "$TEACHER_AUTH")
echo "✓ Published linked quiz"

# Make quiz live right now by updating startsAt to 5 minutes ago (in UTC)
UPDATE_PSQL_OUT=$(psql -h localhost -U ashish -d xconnect -c "UPDATE quiz.\"Quiz\" SET \"startsAt\" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '5 minutes' WHERE id = '$CREATED_QUIZ_ID';")
echo "✓ DB Update startsAt output: $UPDATE_PSQL_OUT"

QUIZ_STATE_RES=$(curl -s -X GET "$GATEWAY_URL/quizzes/$CREATED_QUIZ_ID" -H "$TEACHER_AUTH")
echo "$QUIZ_STATE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Quiz Verification: Title=' + d.title + ', Status=' + d.status + ', DerivedState=' + d.derivedState + ', StartsAt=' + d.startsAt);
if (d.derivedState !== 'LIVE') {
  console.error('FAIL: Expected derivedState LIVE');
  process.exit(1);
}
"

echo ""
echo "========================================================================"
echo "Step 3: Mark Attendance for Lecture (Student 1 = ABSENT, Student 2 = PRESENT)"
echo "========================================================================"

# Fetch roster to get full list of batch students and prevent ROSTER_MISMATCH
ROSTER_RES=$(curl -s -X GET "$GATEWAY_URL/teacher/lectures/$LECTURE_ID/roster" \
  -H "$TEACHER_AUTH")

MARK_ATTENDANCE_PAYLOAD=$(echo "$ROSTER_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.roster || d.roster.length === 0) {
  console.error('Failed to fetch roster:', d);
  process.exit(1);
}
const records = d.roster.map(s => ({
  studentId: s.id,
  status: s.id === '$S1_ID' ? 'ABSENT' : 'PRESENT'
}));
console.log(JSON.stringify({ records }));
")

MARK_RES=$(curl -s -X POST "$GATEWAY_URL/teacher/attendance/$LECTURE_ID" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d "$MARK_ATTENDANCE_PAYLOAD")

echo "$MARK_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Attendance Session ID:', d.id);
console.log('Records Marked Count:', d.records ? d.records.length : 0);
d.records && d.records.forEach(r => {
  if (r.studentId === '$S1_ID' || r.studentId === '$S2_ID') {
    console.log('  - Student', r.studentId, ':', r.status);
  }
});
"
echo "✓ Lecture attendance successfully recorded"

echo ""
echo "========================================================================"
echo "Step 4: Attempt Gate Verification (Student 1 ABSENT vs Student 2 PRESENT)"
echo "========================================================================"

echo "4a. Student 1 (ABSENT) attempts to start the quiz:"
S1_START_RAW=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/start" \
  -H "$S1_AUTH")

S1_START_BODY=$(echo "$S1_START_RAW" | sed -e '$d')
S1_HTTP_STATUS=$(echo "$S1_START_RAW" | tail -n 1 | cut -d':' -f2)

echo "$S1_START_BODY" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('HTTP Status: $S1_HTTP_STATUS');
console.log('Error Code:', d.code);
console.log('Message:', d.message);
if ('$S1_HTTP_STATUS' !== '403' || d.code !== 'ATTENDANCE_BLOCKED') {
  console.error('FAIL: Expected HTTP 403 and ATTENDANCE_BLOCKED');
  process.exit(1);
}
"
echo "✓ PASS: Absent student was blocked with ATTENDANCE_BLOCKED."

echo ""
echo "4b. Student 2 (PRESENT) attempts to start the quiz:"
S2_START_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/start" \
  -H "$S2_AUTH")

S2_ATTEMPT_ID=$(echo "$S2_START_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.attempt || !d.attempt.id) {
  console.error('FAIL: Expected active attempt in response:', d);
  process.exit(1);
}
console.log('Attempt ID:', d.attempt.id);
console.log('Status:', d.attempt.status);
console.log(d.attempt.id);
" | tail -n 1)

S2_CHECK=$(psql -h localhost -U ashish -d xconnect -t -c "SELECT \"attendanceCheck\" FROM quiz.\"Attempt\" WHERE id = '$S2_ATTEMPT_ID';" | tr -d '[:space:]')
echo "Database attendanceCheck for Student 2: $S2_CHECK"
if [ "$S2_CHECK" != "CHECKED" ]; then
  echo "FAIL: Expected attendanceCheck CHECKED"
  exit 1
fi
echo "✓ PASS: Present student was allowed to start attempt ($S2_ATTEMPT_ID) with attendanceCheck = CHECKED."

# Get questions to answer
QUESTIONS_JSON=$(echo "$S2_START_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log(JSON.stringify(d.questions));
")

# Student 2 submits answers
S2_SUBMIT_PAYLOAD=$(node -e "
const qs = $QUESTIONS_JSON;
const answers = [
  { questionId: qs[0].id, selectedOptionId: qs[0].options[0].id }, // Correct
  { questionId: qs[1].id, selectedOptionId: qs[1].options[1].id }  // Correct
];
console.log(JSON.stringify({ answers }));
")

S2_SUBMIT_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/submit" \
  -H "$S2_AUTH" \
  -H "Content-Type: application/json" \
  -d "$S2_SUBMIT_PAYLOAD")

echo "$S2_SUBMIT_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Attempt Status:', d.status);
console.log('Raw Score:', d.score);
if (d.score !== 2) {
  console.error('FAIL: Expected score to be 2');
  process.exit(1);
}
"
echo "✓ PASS: Student 2 submitted quiz with score 2/2."

echo ""
echo "========================================================================"
echo "Step 5: Fail-Open Resilience (Academic Service Down)"
echo "========================================================================"

echo "Stopping Academic Service on port 4004..."
PID_4004=$(lsof -ti:4004 -sTCP:LISTEN 2>/dev/null || true)
if [ -n "$PID_4004" ]; then
  kill -9 $PID_4004 2>/dev/null || true
elif [ -n "$ACADEMIC_PID" ]; then
  kill -9 "$ACADEMIC_PID" 2>/dev/null || true
fi
while nc -z 127.0.0.1 4004 2>/dev/null; do
  sleep 0.2
done
echo "✓ Academic Service confirmed stopped."

echo "Student 3 attempts to start the quiz while Academic Service is DOWN:"
S3_START_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/start" \
  -H "$S3_AUTH")

S3_ATTEMPT_ID=$(echo "$S3_START_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.attempt || !d.attempt.id) {
  console.error('FAIL: Expected attempt allowed under fail-open:', d);
  process.exit(1);
}
console.log('Attempt ID:', d.attempt.id);
console.log('Status:', d.attempt.status);
console.log(d.attempt.id);
" | tail -n 1)

S3_CHECK=$(psql -h localhost -U ashish -d xconnect -t -c "SELECT \"attendanceCheck\" FROM quiz.\"Attempt\" WHERE id = '$S3_ATTEMPT_ID';" | tr -d '[:space:]')
echo "Database attendanceCheck for Student 3: $S3_CHECK"
if [ "$S3_CHECK" != "SKIPPED" ]; then
  echo "FAIL: Expected attendanceCheck SKIPPED"
  exit 1
fi
echo "✓ PASS: Fail-open allowed Student 3 to take exam; attendanceCheck recorded as SKIPPED."

# Student 3 submits answers
S3_SUBMIT_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/submit" \
  -H "$S3_AUTH" \
  -H "Content-Type: application/json" \
  -d "$S2_SUBMIT_PAYLOAD")

echo "$S3_SUBMIT_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Student 3 Submitted Score:', d.score);
"

echo "Restarting Academic Service on port 4004..."
(cd "$ROOT_DIR/apps/academic-service" && node dist/main.js > "/tmp/4004.log" 2>&1) &
ACADEMIC_PID=$!
STARTED_PIDS+=("$ACADEMIC_PID")
wait_for_port 4004 "Academic Service"
echo "✓ Academic Service restored."

echo ""
echo "========================================================================"
echo "Step 6: Reconciliation on Attendance Change"
echo "========================================================================"

echo "6a. Teacher marks Student 3 as ABSENT:"
EDIT_ATTENDANCE_PAYLOAD=$(node -e "
const changes = [
  { studentId: '$S3_ID', status: 'ABSENT', reason: 'Student 3 confirmed absent' }
];
console.log(JSON.stringify({ expectedVersion: 1, changes, reason: 'Adjustment' }));
")

EDIT_RES=$(curl -s -X PUT "$GATEWAY_URL/teacher/attendance/$LECTURE_ID" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d "$EDIT_ATTENDANCE_PAYLOAD")

echo "Waiting 2 seconds for event-driven reconciliation (quiz.attendance.changed)..."
sleep 2

# Check Student 3 scorecard
S3_RESULT_RES=$(curl -s -X GET "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/result" \
  -H "$S3_AUTH")

echo "$S3_RESULT_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Student 3 Scorecard:');
console.log('  - Raw Score:', d.rawScore);
console.log('  - Counted Score:', d.countedScore);
console.log('  - Void Reason:', d.voidReason);
console.log('  - Void Message:', d.voidMessage);
console.log('  - Is Provisional:', d.isProvisional);
if (d.rawScore !== 2 || d.countedScore !== 0 || d.voidReason !== 'ATTENDANCE') {
  console.error('FAIL: Expected rawScore 2, countedScore 0, voidReason ATTENDANCE');
  process.exit(1);
}
"
echo "✓ PASS: Student 3 score voided to 0 while preserving raw score 2 with polite message."

echo ""
echo "6b. Teacher corrects Student 3 attendance to PRESENT:"
EDIT_PRESENT_PAYLOAD=$(node -e "
const changes = [
  { studentId: '$S3_ID', status: 'PRESENT', reason: 'Attendance corrected: Student 3 was present' }
];
console.log(JSON.stringify({ expectedVersion: 2, changes, reason: 'Correction' }));
")

EDIT_PRESENT_RES=$(curl -s -X PUT "$GATEWAY_URL/teacher/attendance/$LECTURE_ID" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d "$EDIT_PRESENT_PAYLOAD")

echo "Waiting 1.5 seconds for event-driven reconciliation..."
sleep 2

# Check Student 3 scorecard again
S3_RESTORED_RES=$(curl -s -X GET "$GATEWAY_URL/student/quizzes/$CREATED_QUIZ_ID/result" \
  -H "$S3_AUTH")

echo "$S3_RESTORED_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Student 3 Scorecard (Restored):');
console.log('  - Raw Score:', d.rawScore);
console.log('  - Counted Score:', d.countedScore);
console.log('  - Void Reason:', d.voidReason);
console.log('  - Is Provisional:', d.isProvisional);
if (d.countedScore !== 2 || d.voidReason !== null) {
  console.error('FAIL: Expected countedScore restored to 2 and voidReason null');
  process.exit(1);
}
"
echo "✓ PASS: Student 3 counted score successfully restored to 2."

echo ""
echo "========================================================================"
echo "Step 7: Teacher Results View"
echo "========================================================================"

TEACHER_RESULTS_RES=$(curl -s -X GET "$GATEWAY_URL/quizzes/$CREATED_QUIZ_ID/results" \
  -H "$TEACHER_AUTH")

echo "$TEACHER_RESULTS_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
console.log('Teacher Quiz Results Overview:');
console.log('  - Attendance State:', d.attendanceState);
console.log('  - Is Provisional:', d.isProvisional);
console.log('  - Attempts Summary:');
d.attempts.forEach(a => {
  if (a.status !== 'NOT_ATTEMPTED') {
    console.log(\`    * Student: \${a.admissionNumber} (\${a.studentName}) | Status: \${a.status} | RawScore: \${a.rawScore} | CountedScore: \${a.countedScore} | VoidReason: \${a.voidReason}\`);
  }
});
if (d.attendanceState !== 'MARKED' || !d.isProvisional) {
  console.error('FAIL: Expected attendanceState MARKED and isProvisional true');
  process.exit(1);
}
"
echo "✓ PASS: Teacher results view reflects accurate attendance states and provisional flags."

echo ""
echo "========================================================================"
echo "✓ Task A15 Live Walkthrough Completed Successfully!"
echo "========================================================================"
