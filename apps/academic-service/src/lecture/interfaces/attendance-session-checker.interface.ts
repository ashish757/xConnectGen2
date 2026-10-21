export const ATTENDANCE_SESSION_CHECKER = 'ATTENDANCE_SESSION_CHECKER';

/**
 * Interface for checking if a lecture has an active attendance session.
 * As required by Task A5 / Part C: pattern changes and overrides cannot touch lectures
 * that already have an attendance session.
 * In Phase 3, this defaults to returning false. In Phase 4 (Task A9), the Attendance
 * service will implement this interface.
 */
export interface IAttendanceSessionChecker {
  hasAttendanceSession(lectureId: string): Promise<boolean>;
  hasAnyAttendanceSession(lectureIds: string[]): Promise<Set<string>>;
}

export class DefaultAttendanceSessionChecker implements IAttendanceSessionChecker {
  async hasAttendanceSession(_lectureId: string): Promise<boolean> {
    return false;
  }

  async hasAnyAttendanceSession(_lectureIds: string[]): Promise<Set<string>> {
    return new Set<string>();
  }
}
