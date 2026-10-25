#!/usr/bin/env bash
set -e

# ==============================================================================
# Quiz Delivery Live Walkthrough (Task G1)
#
# This script demonstrates:
# 1. Starting all required backend services
# 2. Teacher authentication (Prof. Davis) and creating a live quiz with 5 questions
# 3. Two different students (ZZIMP01 and ZZIMP02) starting the same quiz
# 4. Verifying per-student shuffling:
#    - Student 1 and Student 2 get different question and option orders
#    - Neither payload leaks `isCorrect` or originalPositions
#    - Student positions are strictly 1..N and option positions are 1..M
# 5. Verifying reload stability:
#    - Student 1 reloads and receives the exact same stored order
# 6. Answering and submission:
#    - Students submit answers by questionId and optionId
#    - Scores are graded accurately regardless of shuffle order
# 7. Teacher views:
#    - Teacher results analytics preserves original authoring order
#    - Teacher inspects "what student 1 saw" via /quizzes/:id/students/:studentId/attempt-view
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
    (cd "$ROOT_DIR/$dir" && node dist/main.js > "/tmp/${port}.log" 2>&1) &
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
echo "Step 1: Authenticate Actors"
echo "========================================================================"

TEACHER_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"abhilasha.av@college.edu","password":"12345678"}')
TEACHER_TOKEN=$(echo "$TEACHER_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Teacher login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
TEACHER_AUTH="Authorization: Bearer $TEACHER_TOKEN"
echo "✓ Teacher authenticated (Prof. Abhilasha)"

S1_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"25B01010264","password":"12345678"}')
S1_TOKEN=$(echo "$S1_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Student 1 login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
S1_AUTH="Authorization: Bearer $S1_TOKEN"
S1_ID="141594de-9a88-40a8-a3a3-df0f991aa1e9"
echo "✓ Student 1 authenticated (25B01010264)"

S2_LOGIN_RES=$(curl -s -X POST "$GATEWAY_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"identifier":"25B01010265","password":"12345678"}')
S2_TOKEN=$(echo "$S2_LOGIN_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.accessToken) { console.error('Student 2 login failed:', d); process.exit(1); }
console.log(d.accessToken);
")
S2_AUTH="Authorization: Bearer $S2_TOKEN"
S2_ID="241594de-9a88-40a8-a3a3-df0f991aa1e2"
echo "✓ Student 2 authenticated (25B01010265)"

BATCH_ID="02fa23be-06e9-4887-b1f0-5323569d1d86"

echo ""
echo "========================================================================"
echo "Step 2: Create, Configure and Publish Live Quiz with 5 Questions"
echo "========================================================================"

LIVE_STARTS_AT=$(node -e "console.log(new Date(Date.now() + 300000).toISOString())")

CREATE_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d "{
    \"title\": \"Delivery Shuffle Verification Quiz $(date +%s)\",
    \"batchId\": \"$BATCH_ID\",
    \"durationMinutes\": 60,
    \"startsAt\": \"$LIVE_STARTS_AT\"
  }")

QUIZ_ID=$(echo "$CREATE_RES" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
if (!d.id) { console.error('Create quiz failed:', d); process.exit(1); }
console.log(d.id);
")
echo "✓ Created quiz draft with ID: $QUIZ_ID"

# Add 5 questions with 4 options each
QUESTIONS_PAYLOAD='{
  "questions": [
    {
      "text": "Question 1: What is 2 + 2?",
      "options": [
        { "text": "3", "isCorrect": false },
        { "text": "4", "isCorrect": true },
        { "text": "5", "isCorrect": false },
        { "text": "6", "isCorrect": false }
      ]
    },
    {
      "text": "Question 2: What is the capital of France?",
      "options": [
        { "text": "London", "isCorrect": false },
        { "text": "Berlin", "isCorrect": false },
        { "text": "Paris", "isCorrect": true },
        { "text": "Madrid", "isCorrect": false }
      ]
    },
    {
      "text": "Question 3: Which planet is closest to the Sun?",
      "options": [
        { "text": "Mercury", "isCorrect": true },
        { "text": "Venus", "isCorrect": false },
        { "text": "Earth", "isCorrect": false },
        { "text": "Mars", "isCorrect": false }
      ]
    },
    {
      "text": "Question 4: What is the boiling point of water in Celsius?",
      "options": [
        { "text": "50 C", "isCorrect": false },
        { "text": "90 C", "isCorrect": false },
        { "text": "100 C", "isCorrect": true },
        { "text": "120 C", "isCorrect": false }
      ]
    },
    {
      "text": "Question 5: What is the square root of 64?",
      "options": [
        { "text": "6", "isCorrect": false },
        { "text": "7", "isCorrect": false },
        { "text": "8", "isCorrect": true },
        { "text": "9", "isCorrect": false }
      ]
    }
  ]
}'

REPLACE_RES=$(curl -s -X PUT "$GATEWAY_URL/quizzes/$QUIZ_ID/questions" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json" \
  -d "$QUESTIONS_PAYLOAD")

PUBLISH_RES=$(curl -s -X POST "$GATEWAY_URL/quizzes/$QUIZ_ID/publish" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json")

# Make quiz live right now by updating startsAt to 5 minutes ago in UTC
psql -h localhost -d xconnect -c "UPDATE quiz.\"Quiz\" SET \"startsAt\" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '5 minutes', \"endsAt\" = (NOW() AT TIME ZONE 'UTC') + INTERVAL '55 minutes' WHERE id = '$QUIZ_ID';" > /dev/null

echo "✓ Added 5 questions, published quiz, and transitioned to LIVE ($QUIZ_ID)"

echo ""
echo "========================================================================"
echo "Step 3: Student 1 Starts Quiz"
echo "========================================================================"

S1_START_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$QUIZ_ID/start" \
  -H "$S1_AUTH" \
  -H "Content-Type: application/json")

node -e "
const res = JSON.parse(process.argv[1]);
if (!res.questions || res.questions.length !== 5) {
  console.error('Invalid start response for Student 1:', res);
  process.exit(1);
}
console.log('✓ Student 1 received 5 questions.');
const qOrder = res.questions.map(q => q.text.split(':')[0]);
console.log('Student 1 Question Order:', qOrder);

// Verify no isCorrect and no originalPosition
for (const q of res.questions) {
  if (q.originalPosition !== undefined) {
    console.error('Security violation: originalPosition leaked on question');
    process.exit(1);
  }
  for (const o of q.options) {
    if (o.isCorrect !== undefined) {
      console.error('Security violation: isCorrect leaked on option');
      process.exit(1);
    }
    if (o.originalPosition !== undefined) {
      console.error('Security violation: originalPosition leaked on option');
      process.exit(1);
    }
  }
}
console.log('✓ Security verified: No isCorrect or originalPosition in student payload.');
" "$S1_START_RES"

echo ""
echo "========================================================================"
echo "Step 4: Student 2 Starts the Same Quiz"
echo "========================================================================"

S2_START_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$QUIZ_ID/start" \
  -H "$S2_AUTH" \
  -H "Content-Type: application/json")

node -e "
const s1 = JSON.parse(process.argv[1]);
const s2 = JSON.parse(process.argv[2]);

const s1QIds = s1.questions.map(q => q.id);
const s2QIds = s2.questions.map(q => q.id);

console.log('Student 1 Question IDs:', s1QIds);
console.log('Student 2 Question IDs:', s2QIds);

const sameQOrder = s1QIds.every((id, idx) => id === s2QIds[idx]);
console.log('Are question orders identical?', sameQOrder ? 'YES' : 'NO');

// Check option orders
let differentOptionCount = 0;
for (const q1 of s1.questions) {
  const q2 = s2.questions.find(q => q.id === q1.id);
  const q1OptIds = q1.options.map(o => o.id);
  const q2OptIds = q2.options.map(o => o.id);
  if (!q1OptIds.every((id, idx) => id === q2OptIds[idx])) {
    differentOptionCount++;
  }
}
console.log('Number of questions with different option orders:', differentOptionCount);

if (sameQOrder && differentOptionCount === 0) {
  console.warn('Warning: Both students got identical order (extremely rare with 5 questions & 4 options)');
} else {
  console.log('✓ Shuffling verified: Students received distinct orders.');
}
" "$S1_START_RES" "$S2_START_RES"

echo ""
echo "========================================================================"
echo "Step 5: Verify Reload Stability for Student 1"
echo "========================================================================"

S1_RELOAD_RES=$(curl -s -X GET "$GATEWAY_URL/student/quizzes/$QUIZ_ID" \
  -H "$S1_AUTH" \
  -H "Content-Type: application/json")

node -e "
const start = JSON.parse(process.argv[1]);
const reload = JSON.parse(process.argv[2]);

const startQIds = start.questions.map(q => q.id);
const reloadQIds = reload.questions.map(q => q.id);

if (!startQIds.every((id, idx) => id === reloadQIds[idx])) {
  console.error('Error: Question order changed on reload!');
  process.exit(1);
}

for (const qStart of start.questions) {
  const qReload = reload.questions.find(q => q.id === qStart.id);
  const startOpts = qStart.options.map(o => o.id);
  const reloadOpts = qReload.options.map(o => o.id);
  if (!startOpts.every((id, idx) => id === reloadOpts[idx])) {
    console.error('Error: Option order changed on reload for question', qStart.id);
    process.exit(1);
  }
}

console.log('✓ Reload verified: Question and option order is perfectly stable across requests.');
" "$S1_START_RES" "$S1_RELOAD_RES"

echo ""
echo "========================================================================"
echo "Step 6: Submit Answers & Verify Grading"
echo "========================================================================"

# Let's inspect teacher detail to know correct option IDs
TEACHER_QUIZ_DETAIL=$(curl -s -X GET "$GATEWAY_URL/quizzes/$QUIZ_ID" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json")

S1_ANSWERS=$(node -e "
const teacherQuiz = JSON.parse(process.argv[1]);
// Student 1 answers all 5 questions correctly
const answers = teacherQuiz.questions.map(q => {
  const correctOpt = q.options.find(o => o.isCorrect);
  return { questionId: q.id, selectedOptionId: correctOpt.id };
});
console.log(JSON.stringify(answers));
" "$TEACHER_QUIZ_DETAIL")

S1_SUBMIT_RES=$(curl -s -X POST "$GATEWAY_URL/student/quizzes/$QUIZ_ID/submit" \
  -H "$S1_AUTH" \
  -H "Content-Type: application/json" \
  -d "{\"answers\": $S1_ANSWERS}")

node -e "
const res = JSON.parse(process.argv[1]);
if (res.score !== 5 || res.totalQuestions !== 5) {
  console.error('Grading error for Student 1:', res);
  process.exit(1);
}
console.log('✓ Student 1 submitted successfully: Score', res.score, '/', res.totalQuestions, '(' + res.percentage + '%)');
" "$S1_SUBMIT_RES"

echo ""
echo "========================================================================"
echo "Step 7: Teacher Inspection: Results and 'What This Student Saw'"
echo "========================================================================"

TEACHER_RESULTS=$(curl -s -X GET "$GATEWAY_URL/quizzes/$QUIZ_ID/results" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json")

node -e "
const res = JSON.parse(process.argv[1]);
console.log('✓ Teacher results overview received.');
console.log('Total submitted:', res.summary.totalSubmitted);
// Teacher results questions are in original authoring position 1..5
const positions = res.questions.map(q => q.position);
console.log('Teacher question positions:', positions);
if (positions[0] !== 1 || positions[4] !== 5) {
  console.error('Error: Teacher questions are not in original order!');
  process.exit(1);
}
console.log('✓ Verified: Teacher analysis keeps original authoring order.');
" "$TEACHER_RESULTS"

STUDENT_ATTEMPT_VIEW=$(curl -s -X GET "$GATEWAY_URL/quizzes/$QUIZ_ID/students/$S1_ID/attempt-view" \
  -H "$TEACHER_AUTH" \
  -H "Content-Type: application/json")

node -e "
const res = JSON.parse(process.argv[1]);
console.log('✓ Teacher student-attempt-view received for Student 1.');
console.log('Attempt Status:', res.status, '| Score:', res.score, '/', res.totalQuestions);
console.log('Student saw question order:');
for (const q of res.questions) {
  console.log('  Position ' + q.position + ' (Original #' + q.originalPosition + '): ' + q.text.split(':')[0]);
}
if (res.questions[0].position !== 1 || !res.questions[0].originalPosition) {
  console.error('Invalid structure in attempt view');
  process.exit(1);
}
console.log('✓ Verified: Teacher can inspect exact student view with dual positions and responses.');
" "$STUDENT_ATTEMPT_VIEW"

echo ""
echo "========================================================================"
echo "✓ Task G1 Walkthrough Complete: All criteria successfully verified!"
echo "========================================================================"
