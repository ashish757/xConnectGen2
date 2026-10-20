import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { BatchStatus, SetBatchStatusInput } from '@xconnect/contracts';

export class SetBatchStatusDto implements SetBatchStatusInput {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  @IsNotEmpty()
  status!: BatchStatus;
}
