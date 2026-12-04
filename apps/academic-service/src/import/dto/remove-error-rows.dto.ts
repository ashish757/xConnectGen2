import { IsNotEmpty, IsUUID } from 'class-validator';
import { RemoveErrorRowsInput } from '@xconnect/contracts';

export class RemoveErrorRowsDto implements Omit<RemoveErrorRowsInput, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;
}
