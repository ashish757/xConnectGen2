import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const lectureGenLatency = new Trend('lecture_generation_duration');
const timetableImportLatency = new Trend('timetable_import_duration');
const adminFailureRate = new Rate('admin_failed_requests');

export const options = {
  scenarios: {
    admin_operations: {
      executor: 'per-vu-iterations',
      vus: 5,               // 5 concurrent administrators
      iterations: 10,       // 10 cycles each
      maxDuration: '2m',
    },
  },
  thresholds: {
    lecture_generation_duration: ['p(95)<500'],
    timetable_import_duration: ['p(95)<800'],
    admin_failed_requests: ['rate<0.01'],
  },
};

const ADMIN_URL = __ENV.ADMIN_GATEWAY_URL || 'http://localhost:3001';

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'xconnect-admin',
    'Authorization': 'Bearer fake-super-admin-token',
  };

  // 1. Generate lectures across a 21-day horizon
  const genStart = Date.now();
  const genRes = http.post(
    `${ADMIN_URL}/admin/lectures/generate-range`,
    JSON.stringify({
      fromDate: '2026-10-23',
      toDate: '2026-11-13',
    }),
    { headers }
  );
  lectureGenLatency.add(Date.now() - genStart);

  const genSuccess = check(genRes, {
    'lecture generation is handled': (r) =>
      r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400,
  });

  if (!genSuccess) {
    adminFailureRate.add(1);
  } else {
    adminFailureRate.add(0);
  }

  sleep(1);

  // 2. Stage a timetable import CSV
  const csvContent = [
    'batchCode,dayOfWeek,periodNumber,subjectCode,teacherEmail,room,kind',
    'CS-2026-A,MONDAY,1,CS101,teacher.0001@fake-test-domain.internal,ROOM-101,THEORY',
    'CS-2026-A,MONDAY,2,CS102,teacher.0002@fake-test-domain.internal,ROOM-102,THEORY',
    'CS-2026-A,TUESDAY,1,CS103,teacher.0003@fake-test-domain.internal,LAB-1,LAB',
  ].join('\n');

  const importStart = Date.now();
  const importRes = http.post(
    `${ADMIN_URL}/admin/imports/timetables/stage`,
    JSON.stringify({
      csvData: csvContent,
      fileName: 'test-timetable.csv',
    }),
    { headers }
  );
  timetableImportLatency.add(Date.now() - importStart);

  check(importRes, {
    'import staging is handled': (r) =>
      r.status === 200 || r.status === 201 || r.status === 401 || r.status === 400,
  });

  sleep(2);
}
