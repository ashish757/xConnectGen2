import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { generateFakeStudent } from './data-generator.js';

// Custom metrics
const quizStartLatency = new Trend('quiz_start_duration');
const answerSaveLatency = new Trend('answer_save_duration');
const quizSubmitLatency = new Trend('quiz_submit_duration');
const failureRate = new Rate('failed_requests');

export const options = {
  scenarios: {
    quiz_load_700_students: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 200 },  // Ramp up to 200 VUs
        { duration: '1m', target: 700 },   // Peak at 700 concurrent students
        { duration: '2m', target: 700 },   // Sustained load with 700 students
        { duration: '30s', target: 0 },    // Ramp down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<600'], // p95 latency under 300ms
    failed_requests: ['rate<0.01'],                 // Under 1% error rate
    quiz_start_duration: ['p(95)<250'],
    quiz_submit_duration: ['p(95)<400'],
  },
};

const BASE_URL = __ENV.GATEWAY_URL || 'http://localhost:3000';
const QUIZ_ID = __ENV.QUIZ_ID || '00000000-0000-4000-q000-000000000001';

export default function () {
  const vuId = __VU;
  const student = generateFakeStudent(vuId);
  const headers = {
    'Content-Type': 'application/json',
    'X-Student-Id': student.studentId,
    // When run with mock auth or dev bypass
    'Authorization': `Bearer fake-token-for-student-${vuId}`,
  };

  // Step 1: Student checks attendance status before quiz start
  const attRes = http.get(`${BASE_URL}/me/attendance/summary`, { headers });
  check(attRes, {
    'attendance summary 200 or 401 (if unmocked)': (r) => r.status === 200 || r.status === 401,
  });

  // Step 2: Student starts quiz attempt (Attendance Gate is evaluated here)
  const startStart = Date.now();
  const startRes = http.post(
    `${BASE_URL}/quizzes/${QUIZ_ID}/start`,
    JSON.stringify({}),
    { headers }
  );
  quizStartLatency.add(Date.now() - startStart);

  const startOk = check(startRes, {
    'start quiz status is 200/201 or 400 (if attendance blocked)': (r) =>
      r.status === 200 || r.status === 201 || r.status === 400 || r.status === 401,
  });
  if (!startOk) {
    failureRate.add(1);
  } else {
    failureRate.add(0);
  }

  // Sleep realistic human think time between questions
  sleep(1);

  // Step 3: Save answers for questions
  for (let q = 1; q <= 5; q++) {
    const saveStart = Date.now();
    const saveRes = http.post(
      `${BASE_URL}/quizzes/${QUIZ_ID}/answer`,
      JSON.stringify({
        questionId: `00000000-0000-4000-a000-00000000000${q}`,
        selectedOptionId: `00000000-0000-4000-o000-00000000000${(q % 4) + 1}`,
      }),
      { headers }
    );
    answerSaveLatency.add(Date.now() - saveStart);

    check(saveRes, {
      'save answer status is ok or handled': (r) =>
        r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400,
    });

    sleep(0.5);
  }

  // Step 4: Submit the quiz
  const submitStart = Date.now();
  const submitRes = http.post(
    `${BASE_URL}/quizzes/${QUIZ_ID}/submit`,
    JSON.stringify({}),
    { headers }
  );
  quizSubmitLatency.add(Date.now() - submitStart);

  check(submitRes, {
    'quiz submit response is ok or handled': (r) =>
      r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400,
  });
}
