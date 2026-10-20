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
import { BatchStatus, UpdateBatchInput } from '@xconnect/contracts';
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
  @Max(3)
  year?: number;

  @IsOptional()
  @IsUUID('4', { message: 'clusterId must be a valid UUID' })
  clusterId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  batchGroup?: string | null;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;
}
