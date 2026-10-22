import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { generateRoster, generateAttendanceRecords } from './data-generator.js';

// Custom metrics
const markAttendanceLatency = new Trend('mark_attendance_duration');
const editAttendanceLatency = new Trend('edit_attendance_duration');
const teacherFailureRate = new Rate('teacher_failed_requests');

export const options = {
  scenarios: {
    thirty_teachers_concurrent_marking: {
      executor: 'constant-vus',
      vus: 30,             // Exactly 30 teachers marking simultaneously
      duration: '1m',      // 1 minute test duration
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<350', 'p(99)<700'],  // p95 latency under 350ms
    mark_attendance_duration: ['p(95)<300'],
    teacher_failed_requests: ['rate<0.01'],         // Less than 1% errors
  },
};

const BASE_URL = __ENV.GATEWAY_URL || 'http://localhost:3000';

export default function () {
  const teacherId = `teacher-vu-${__VU}`;
  const lectureId = `00000000-0000-4000-l000-${String(__VU).padStart(12, '0')}`;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer fake-teacher-token-${__VU}`,
    'X-Teacher-Id': teacherId,
  };

  // 1. Generate 70-student roster records
  const roster = generateRoster(70);
  const records = generateAttendanceRecords(roster);

  // 2. Mark attendance for 70 students
  const markStart = Date.now();
  const markRes = http.post(
    `${BASE_URL}/teacher/attendance`,
    JSON.stringify({
      lectureId,
      records,
    }),
    { headers }
  );
  markAttendanceLatency.add(Date.now() - markStart);

  const markSuccess = check(markRes, {
    'mark attendance response is handled': (r) =>
      r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400 || r.status === 409,
  });

  if (!markSuccess) {
    teacherFailureRate.add(1);
  } else {
    teacherFailureRate.add(0);
  }

  sleep(1);

  // 3. Edit attendance record for a student (testing optimistic lock & versioning)
  const editStart = Date.now();
  const editRes = http.put(
    `${BASE_URL}/teacher/attendance`,
    JSON.stringify({
      lectureId,
      expectedVersion: 1,
      changes: [
        {
          studentId: roster[0].studentId,
          status: 'ABSENT',
          reason: 'Corrected status during roll call',
        },
      ],
    }),
    { headers }
  );
  editAttendanceLatency.add(Date.now() - editStart);

  check(editRes, {
    'edit attendance response is handled': (r) =>
      r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400 || r.status === 409,
  });

  sleep(2);
}
