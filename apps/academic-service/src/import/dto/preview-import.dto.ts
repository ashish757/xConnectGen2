import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ImportJobType, ImportPreviewInput } from '@xconnect/contracts';

export class PreviewImportDto implements Omit<ImportPreviewInput, 'actor'> {
  @IsOptional()
  @IsEnum(ImportJobType, { message: 'type must be TIMETABLES' })
  type: ImportJobType = ImportJobType.TIMETABLES;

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
