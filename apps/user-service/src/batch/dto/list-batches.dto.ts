import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';
import { BatchStatus, ListBatchesQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListBatchesDto extends PaginationDto implements Omit<ListBatchesQuery, 'actor'> {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  year?: number;

  @IsOptional()
  @IsUUID('4', { message: 'clusterId must be a valid UUID' })
  clusterId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'branchId must be a valid UUID' })
  branchId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  batchGroupId?: string;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;

  @IsOptional()
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}
