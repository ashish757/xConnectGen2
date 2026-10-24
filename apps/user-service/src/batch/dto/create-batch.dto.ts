import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { BatchGroup, BatchStatus, CreateBatchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBatchDto implements Omit<CreateBatchInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsUUID('4', { message: 'clusterId must be a valid UUID' })
  @IsNotEmpty()
  clusterId!: string;

  @IsUUID('4', { message: 'branchId must be a valid UUID' })
  @IsNotEmpty()
  branchId!: string;

  @IsOptional()
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  batchGroupId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @IsEnum(BatchGroup, { message: 'batchGroup must be GROUP_1 or GROUP_2' })
  batchGroup?: BatchGroup | null;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;

  @IsOptional()
  actor?: any;
}
