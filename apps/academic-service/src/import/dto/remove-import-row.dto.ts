import { IsNotEmpty, IsUUID } from 'class-validator';

export class RemoveImportRowDto {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsUUID('4', { message: 'rowId must be a valid UUID' })
  @IsNotEmpty()
  rowId!: string;
}
