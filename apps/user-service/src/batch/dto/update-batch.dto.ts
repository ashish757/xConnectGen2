import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { BatchGroup, BatchStatus, UpdateBatchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class UpdateBatchDto implements Omit<UpdateBatchInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  code?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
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
  @IsEnum(BatchGroup, { message: 'batchGroup must be GROUP_1 or GROUP_2' })
  batchGroup?: BatchGroup | null;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;
}
