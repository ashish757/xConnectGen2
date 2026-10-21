import { AttendanceInternalController } from './attendance-internal.controller';
import { TeacherLectureService } from './teacher-lecture.service';
import {
  AttendanceRecordStatus,
  LectureAttendanceSessionState,
  Role,
} from '@xconnect/contracts';

describe('AttendanceInternalController', () => {
  let controller: AttendanceInternalController;
  let service: {
    getStatusForStudent: jest.Mock;
    getStatusesForLecture: jest.Mock;
  };

  beforeEach(() => {
    service = {
      getStatusForStudent: jest.fn(),
      getStatusesForLecture: jest.fn(),
    };

    controller = new AttendanceInternalController(service as unknown as TeacherLectureService);
  });

  it('delegates getStatusForStudent', async () => {
    service.getStatusForStudent.mockResolvedValue({
      lectureId: 'lec-1',
      studentId: 'student-1',
      status: AttendanceRecordStatus.PRESENT,
      sessionState: LectureAttendanceSessionState.MARKED,
    });

    const res = await controller.getStatusForStudent({
      lectureId: 'lec-1',
      studentId: 'student-1',
      actor: { userId: 'student-1', role: Role.STUDENT },
    });

    expect(service.getStatusForStudent).toHaveBeenCalledWith('lec-1', 'student-1');
    expect(res.status).toBe(AttendanceRecordStatus.PRESENT);
    expect(res.sessionState).toBe(LectureAttendanceSessionState.MARKED);
  });

  it('delegates getStatusesForLecture', async () => {
    service.getStatusesForLecture.mockResolvedValue({
      lectureId: 'lec-1',
      sessionState: LectureAttendanceSessionState.FINAL,
      statuses: { 'student-1': AttendanceRecordStatus.ABSENT },
    });

    const res = await controller.getStatusesForLecture({
      lectureId: 'lec-1',
      actor: { userId: 'teacher-1', role: Role.TEACHER },
    });

    expect(service.getStatusesForLecture).toHaveBeenCalledWith('lec-1');
    expect(res.sessionState).toBe(LectureAttendanceSessionState.FINAL);
    expect(res.statuses['student-1']).toBe(AttendanceRecordStatus.ABSENT);
  });
});
