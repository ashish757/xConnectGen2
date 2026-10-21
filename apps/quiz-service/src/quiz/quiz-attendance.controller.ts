import { Controller } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload } from '@nestjs/microservices';
import { QUIZ_PATTERNS } from '@xconnect/contracts';
import { ReconciliationService } from './reconciliation.service';

@Controller()
export class QuizAttendanceController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @EventPattern(QUIZ_PATTERNS.ATTENDANCE_CHANGED)
  @MessagePattern(QUIZ_PATTERNS.ATTENDANCE_CHANGED)
  async handleAttendanceChanged(
    @Payload() payload: { lectureId: string },
  ): Promise<void> {
    if (payload?.lectureId) {
      await this.reconciliationService.handleAttendanceChanged(payload.lectureId);
    }
  }
}
