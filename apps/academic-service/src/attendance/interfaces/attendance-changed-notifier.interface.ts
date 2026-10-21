import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { QUIZ_PATTERNS, SERVICES } from '@xconnect/contracts';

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

@Injectable()
export class TcpAttendanceChangedNotifier implements IAttendanceChangedNotifier {
  private readonly logger = new Logger(TcpAttendanceChangedNotifier.name);

  constructor(
    @Inject(SERVICES.QUIZ) private readonly quizClient: ClientProxy,
  ) {}

  notifyAttendanceChanged(lectureId: string): void {
    try {
      this.quizClient.emit(QUIZ_PATTERNS.ATTENDANCE_CHANGED, { lectureId }).subscribe({
        error: (err) => {
          this.logger.warn(
            `Failed to emit quiz.attendance.changed for lecture ${lectureId}: ${err?.message}`,
          );
        },
      });
      this.logger.log(`Emitted quiz.attendance.changed for lecture ${lectureId}`);
    } catch (err: any) {
      this.logger.warn(
        `Failed to emit quiz.attendance.changed for lecture ${lectureId}: ${err?.message}`,
      );
    }
  }
}

