import {
  Controller,
  Get,
  Post,
  Inject,
  Query,
  Body,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Roles } from '@xconnect/common';
import {
  AUTH_PATTERNS,
  Role,
  SERVICES,
  type ListSecurityEventsInput,
  type ListSecurityEventsResponse,
  type SecurityEventsSummaryResponse,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';

@Controller('admin/security')
@Roles(Role.SUPER_ADMIN)
export class SecurityEventController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get('events')
  async list(
    @Query() query: ListSecurityEventsInput,
  ): Promise<ListSecurityEventsResponse> {
    return firstValueFrom(
      this.authClient
        .send<ListSecurityEventsResponse>(AUTH_PATTERNS.SECURITY_EVENT.LIST, query)
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('summary')
  async getSummary(): Promise<SecurityEventsSummaryResponse> {
    return firstValueFrom(
      this.authClient
        .send<SecurityEventsSummaryResponse>(AUTH_PATTERNS.SECURITY_EVENT.GET_SUMMARY, {})
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('purge')
  async purge(
    @Body() body: { retentionDays?: number },
  ): Promise<{ purgedCount: number }> {
    return firstValueFrom(
      this.authClient
        .send<{ purgedCount: number }>(AUTH_PATTERNS.SECURITY_EVENT.PURGE, body)
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
