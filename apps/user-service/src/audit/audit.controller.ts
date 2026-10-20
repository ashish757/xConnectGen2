import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  AuditEntryItem,
  ListAuditEntriesResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { AuditService } from './audit.service';
import { ListAuditEntriesDto } from './dto/list-audit-entries.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.AUDIT.LIST)
  async list(
    @Payload() dto: ListAuditEntriesDto,
    @Actor() actor: ActorContext,
  ): Promise<ListAuditEntriesResponse> {
    return this.auditService.list({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.AUDIT.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<AuditEntryItem> {
    return this.auditService.get(dto.id);
  }
}
