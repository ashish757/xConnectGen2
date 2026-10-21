import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ImportJobType, StageImportInput } from '@xconnect/contracts';

export class StageImportDto implements Omit<StageImportInput, 'actor'> {
  @IsOptional()
  @IsEnum(ImportJobType, { message: 'type must be TIMETABLES' })
  type: ImportJobType = ImportJobType.TIMETABLES;

  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  fileContentBase64!: string;
}
