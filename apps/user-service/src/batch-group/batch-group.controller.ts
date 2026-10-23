import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  BatchGroupResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { BatchGroupService } from './batch-group.service';
import { CreateBatchGroupDto } from './dto/create-batch-group.dto';
import { UpdateBatchGroupDto } from './dto/update-batch-group.dto';
import { SetBatchGroupStatusDto } from './dto/set-batch-group-status.dto';
import { ListBatchGroupsDto } from './dto/list-batch-groups.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@Controller()
export class BatchGroupController {
  constructor(private readonly batchGroupService: BatchGroupService) {}

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BATCH_GROUP.CREATE)
  async create(
    @Payload() dto: CreateBatchGroupDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchGroupResponse> {
    return this.batchGroupService.create({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BATCH_GROUP.UPDATE)
  async update(
    @Payload() dto: UpdateBatchGroupDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchGroupResponse> {
    return this.batchGroupService.update({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BATCH_GROUP.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchGroupResponse> {
    return this.batchGroupService.get(dto.id);
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BATCH_GROUP.LIST)
  async list(
    @Payload() dto: ListBatchGroupsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<BatchGroupResponse>> {
    return this.batchGroupService.list({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BATCH_GROUP.SET_STATUS)
  async setStatus(
    @Payload() dto: SetBatchGroupStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchGroupResponse> {
    return this.batchGroupService.setStatus({ ...dto, actor });
  }

  @MessagePattern(USER_CATALOG_PATTERNS.BATCH_GROUPS.LIST)
  async listCatalogBatchGroups(
    @Payload() dto: ListBatchGroupsDto,
  ): Promise<PaginatedResult<BatchGroupResponse>> {
    return this.batchGroupService.list({ ...dto, includeInactive: false, actor: undefined as any });
  }
}
