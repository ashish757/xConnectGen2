import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { BatchGroupStatus, SetBatchGroupStatusInput } from '@xconnect/contracts';

export class SetBatchGroupStatusDto implements Omit<SetBatchGroupStatusInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(BatchGroupStatus)
  @IsNotEmpty()
  status!: BatchGroupStatus;
}
