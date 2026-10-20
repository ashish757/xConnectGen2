import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SessionService } from './session.service';

@Injectable()
export class SessionCleanupService {
  private readonly logger = new Logger(SessionCleanupService.name);

  constructor(private readonly sessionService: SessionService) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleCleanup() {
    this.logger.log('Starting daily expired refresh session cleanup');
    try {
      const count = await this.sessionService.cleanupExpiredSessions();
      this.logger.log(`Daily expired session cleanup finished. Removed ${count} sessions.`);
    } catch (err: any) {
      this.logger.error('Failed to cleanup expired sessions:', err?.message || err);
    }
  }
}
