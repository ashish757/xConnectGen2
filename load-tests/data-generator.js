/**
 * Synthetic Test Data Generator for Load Tests
 * PRIVACY RULE: Never uses real student or teacher PII.
 */

export function generateFakeStudent(index) {
  const padded = String(index).padStart(4, '0');
  return {
    studentId: `00000000-0000-4000-a000-${padded.padEnd(12, '0')}`,
    rollNumber: `TEST-ROLL-${padded}`,
    fullName: `Test Student ${padded}`,
    subGroup: index % 2 === 0 ? 'G1' : 'G2',
  };
}

export function generateFakeTeacher(index) {
  const padded = String(index).padStart(4, '0');
  return {
    teacherId: `00000000-0000-4000-b000-${padded.padEnd(12, '0')}`,
    name: `Test Teacher ${padded}`,
    email: `teacher.${padded}@fake-test-domain.internal`,
  };
}

export function generateRoster(count = 70) {
  const students = [];
  for (let i = 1; i <= count; i++) {
    students.push(generateFakeStudent(i));
  }
  return students;
}

export function generateAttendanceRecords(students) {
  const statuses = ['PRESENT', 'PRESENT', 'PRESENT', 'ABSENT', 'LEAVE'];
  return students.map((s, idx) => ({
    studentId: s.studentId,
    status: statuses[idx % statuses.length],
  }));
}
