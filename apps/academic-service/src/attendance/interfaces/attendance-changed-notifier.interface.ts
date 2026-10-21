import { Injectable, Logger } from '@nestjs/common';

export const ATTENDANCE_CHANGED_NOTIFIER = 'ATTENDANCE_CHANGED_NOTIFIER';

export interface IAttendanceChangedNotifier {
  notifyAttendanceChanged(lectureId: string): Promise<void> | void;
}

@Injectable()
export class NoopAttendanceChangedNotifier implements IAttendanceChangedNotifier {
  private readonly logger = new Logger(NoopAttendanceChangedNotifier.name);

  notifyAttendanceChanged(lectureId: string): void {
    this.logger.log(
      `Attendance changed notification triggered for lecture ${lectureId} (noop until A15 quiz link)`,
    );
  }
}
