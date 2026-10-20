import { IsNotEmpty, IsUUID } from 'class-validator';
import { CancelImportInput } from '@xconnect/contracts';

export class CancelImportDto implements Omit<CancelImportInput, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;
}
