import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  AuditEntryItem,
  ListAuditEntriesResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { ListAuditQueryDto } from './dto/audit.dto';

@Controller('admin/academic-audit')
export class AcademicAuditController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAuditQueryDto,
  ): Promise<ListAuditEntriesResponse> {
    if (query.from && query.to) {
      const fromDate = new Date(query.from);
      const toDate = new Date(query.to);
      if (fromDate.getTime() > toDate.getTime()) {
        throw new BadRequestException('from date cannot be after to date');
      }
      const diffMs = toDate.getTime() - fromDate.getTime();
      const maxMs = 90 * 24 * 60 * 60 * 1000;
      if (diffMs > maxMs) {
        throw new BadRequestException(
          'Date range between from and to cannot exceed 90 days',
        );
      }
    }

    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ListAuditEntriesResponse>(ACADEMIC_ADMIN_PATTERNS.AUDIT.LIST, {
          ...query,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AuditEntryItem> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AuditEntryItem>(ACADEMIC_ADMIN_PATTERNS.AUDIT.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
