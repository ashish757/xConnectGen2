import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ImportJobType, ImportPreviewInput } from '@xconnect/contracts';

export class PreviewImportDto implements Omit<ImportPreviewInput, 'actor'> {
  @IsEnum(ImportJobType, { message: 'type must be STUDENTS or TEACHERS' })
  type!: ImportJobType;

  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  fileContentBase64!: string;

  @IsOptional()
  @IsString()
  sheetName?: string;
}
