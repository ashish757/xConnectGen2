import { IsNotEmpty, IsUUID } from 'class-validator';
import { RemoveImportRowInput } from '@xconnect/contracts';

export class RemoveImportRowDto implements Omit<RemoveImportRowInput, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsUUID('4', { message: 'rowId must be a valid UUID' })
  @IsNotEmpty()
  rowId!: string;
}
