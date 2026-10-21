import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  AuditEntryItem,
  ListAuditEntriesResponse,
} from '@xconnect/contracts';
import { AuditService } from './audit.service';
import { ListAuditEntriesDto } from './dto/list-audit-entries.dto';
import { GetAuditEntryDto } from './dto/get-audit-entry.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class AuditAdminController {
  constructor(private readonly auditService: AuditService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.AUDIT.LIST)
  async list(
    @Payload() dto: ListAuditEntriesDto,
    @Actor() actor: ActorContext,
  ): Promise<ListAuditEntriesResponse> {
    return this.auditService.list({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.AUDIT.GET)
  async get(
    @Payload() dto: GetAuditEntryDto,
    @Actor() actor: ActorContext,
  ): Promise<AuditEntryItem> {
    return this.auditService.get(dto.id);
  }
}
