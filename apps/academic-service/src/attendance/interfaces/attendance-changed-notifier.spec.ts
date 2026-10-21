import { of, throwError } from 'rxjs';
import { QUIZ_PATTERNS } from '@xconnect/contracts';
import {
  NoopAttendanceChangedNotifier,
  TcpAttendanceChangedNotifier,
} from './attendance-changed-notifier.interface';

describe('AttendanceChangedNotifier', () => {
  it('NoopAttendanceChangedNotifier logs without throwing', () => {
    const notifier = new NoopAttendanceChangedNotifier();
    expect(() => notifier.notifyAttendanceChanged('lec-1')).not.toThrow();
  });

  describe('TcpAttendanceChangedNotifier', () => {
    let quizClient: { emit: jest.Mock };
    let notifier: TcpAttendanceChangedNotifier;

    beforeEach(() => {
      quizClient = {
        emit: jest.fn(),
      };
      notifier = new TcpAttendanceChangedNotifier(quizClient as any);
    });

    it('emits quiz.attendance.changed on quizClient', () => {
      quizClient.emit.mockReturnValue(of(true));

      notifier.notifyAttendanceChanged('lec-123');

      expect(quizClient.emit).toHaveBeenCalledWith(QUIZ_PATTERNS.ATTENDANCE_CHANGED, {
        lectureId: 'lec-123',
      });
    });

    it('catches and logs errors without throwing if client fails', () => {
      quizClient.emit.mockReturnValue(throwError(() => new Error('Connection refused')));

      expect(() => notifier.notifyAttendanceChanged('lec-123')).not.toThrow();
    });
  });
});
