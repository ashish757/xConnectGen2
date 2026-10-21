import { IsNotEmpty, IsObject, IsUUID } from 'class-validator';
import { UpdateImportRowInput } from '@xconnect/contracts';

export class UpdateImportRowDto implements Omit<UpdateImportRowInput, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsUUID('4', { message: 'rowId must be a valid UUID' })
  @IsNotEmpty()
  rowId!: string;

  @IsObject()
  @IsNotEmpty()
  fields!: Record<string, any>;
}
