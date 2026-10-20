import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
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

@Controller()
export class BatchController {
  constructor(private readonly batchService: BatchService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.CREATE)
  async create(@Payload() dto: CreateBatchDto): Promise<BatchResponse> {
    return this.batchService.create(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.UPDATE)
  async update(@Payload() dto: UpdateBatchDto): Promise<BatchResponse> {
    return this.batchService.update(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.GET)
  async get(@Payload() dto: GetByIdDto): Promise<BatchResponse> {
    return this.batchService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.LIST)
  async list(
    @Payload() dto: ListBatchesDto,
  ): Promise<PaginatedResult<BatchResponse>> {
    return this.batchService.list(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.BATCH.SET_STATUS)
  async setStatus(@Payload() dto: SetBatchStatusDto): Promise<BatchResponse> {
    return this.batchService.setStatus(dto.id, dto.status);
  }
}
