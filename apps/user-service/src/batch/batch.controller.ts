import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  BatchResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { BatchService } from './batch.service';
import { CreateBatchDto } from './dto/create-batch.dto';
import { UpdateBatchDto } from './dto/update-batch.dto';
import { SetBatchStatusDto } from './dto/set-batch-status.dto';
import { ListBatchesDto } from './dto/list-batches.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class BatchController {
  constructor(private readonly batchService: BatchService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.CREATE)
  async create(
    @Payload() dto: CreateBatchDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchResponse> {
    return this.batchService.create({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.UPDATE)
  async update(
    @Payload() dto: UpdateBatchDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchResponse> {
    return this.batchService.update({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchResponse> {
    return this.batchService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.LIST)
  async list(
    @Payload() dto: ListBatchesDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<BatchResponse>> {
    return this.batchService.list({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.SET_STATUS)
  async setStatus(
    @Payload() dto: SetBatchStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<BatchResponse> {
    return this.batchService.setStatus(dto.id, dto.status, actor);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.STRUCTURE_CHECK)
  async structureCheck(): Promise<any> {
    return this.batchService.structureCheck();
  }
}
