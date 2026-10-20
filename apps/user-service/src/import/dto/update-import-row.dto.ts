import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  StudentImportRowFields,
  SubGroup,
  UpdateImportRowInput,
} from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class UpdateStudentImportRowFieldsDto
  implements Partial<StudentImportRowFields>
{
  @IsOptional()
  @Trim()
  @IsString()
  admissionNumber?: string;

  @IsOptional()
  @Trim()
  @IsString()
  name?: string;

  @IsOptional()
  @CleanPhone()
  @IsString()
  phone?: string;

  @IsOptional()
  @LowercaseTrim()
  @IsString()
  collegeEmail?: string;

  @IsOptional()
  @Trim()
  @IsString()
  batchCode?: string;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;
}

export class UpdateImportRowDto
  implements Omit<UpdateImportRowInput, 'actor'>
{
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsUUID('4', { message: 'rowId must be a valid UUID' })
  @IsNotEmpty()
  rowId!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => UpdateStudentImportRowFieldsDto)
  fields!: UpdateStudentImportRowFieldsDto;
}
