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
import { BatchStatus, CreateBatchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBatchDto implements Omit<CreateBatchInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  year!: number;

  @IsUUID('4', { message: 'clusterId must be a valid UUID' })
  @IsNotEmpty()
  clusterId!: string;

  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  @IsNotEmpty()
  departmentId!: string;

  @IsOptional()
  @Trim()
  @IsString()
  batchGroup?: string | null;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;
}
