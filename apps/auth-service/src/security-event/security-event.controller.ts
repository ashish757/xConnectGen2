import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  AUTH_PATTERNS,
  type RecordSecurityEventInput,
  type ListSecurityEventsInput,
  type ListSecurityEventsResponse,
  type SecurityEventsSummaryResponse,
} from '@xconnect/contracts';
import { SecurityEventService } from './security-event.service';

@Controller()
export class SecurityEventController {
  constructor(private readonly securityEventService: SecurityEventService) {}

  @MessagePattern(AUTH_PATTERNS.SECURITY_EVENT.RECORD)
  async record(@Payload() input: RecordSecurityEventInput): Promise<{ success: boolean }> {
    await this.securityEventService.record(input);
    return { success: true };
  }

  @MessagePattern(AUTH_PATTERNS.SECURITY_EVENT.LIST)
  async list(@Payload() input: ListSecurityEventsInput): Promise<ListSecurityEventsResponse> {
    return this.securityEventService.list(input);
  }

  @MessagePattern(AUTH_PATTERNS.SECURITY_EVENT.GET_SUMMARY)
  async getSummary(): Promise<SecurityEventsSummaryResponse> {
    return this.securityEventService.getSummary();
  }

  @MessagePattern(AUTH_PATTERNS.SECURITY_EVENT.PURGE)
  async purge(@Payload() payload: { retentionDays?: number }): Promise<{ purgedCount: number }> {
    const purgedCount = await this.securityEventService.purgePastRetention(payload?.retentionDays ?? 90);
    return { purgedCount };
  }
}
