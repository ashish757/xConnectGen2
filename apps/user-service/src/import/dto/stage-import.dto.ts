import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { ImportJobType, StageImportInput } from '@xconnect/contracts';

export class StageImportDto implements Omit<StageImportInput, 'actor'> {
  @IsEnum(ImportJobType, { message: 'type must be STUDENTS or TEACHERS' })
  @IsNotEmpty()
  type!: ImportJobType;

  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  fileContentBase64!: string;
}
