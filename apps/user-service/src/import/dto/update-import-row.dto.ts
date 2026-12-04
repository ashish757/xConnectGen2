import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  StudentImportRowFields,
  StudentSectionDto,
  SubGroup,
  TeacherImportRowFields,
  UpdateImportRowInput,
} from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class UpdateStudentSectionItemDto implements StudentSectionDto {
  @Trim()
  @IsString()
  partition!: string;

  @Trim()
  @IsString()
  code!: string;
}

export class UpdateImportRowFieldsDto
  implements Partial<StudentImportRowFields>, Partial<TeacherImportRowFields>
{
  // Student fields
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
  @Transform(({ value }) => (value === '' || value === undefined ? null : value))
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateStudentSectionItemDto)
  sections?: UpdateStudentSectionItemDto[];

  // Teacher fields
  @IsOptional()
  @LowercaseTrim()
  @IsString()
  email?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @Trim()
  @IsString()
  shortCode?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @Trim()
  @IsString()
  employeeId?: string | null;

  @IsOptional()
  @Trim()
  @IsString()
  departmentCode?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;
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
  @Type(() => UpdateImportRowFieldsDto)
  fields!: UpdateImportRowFieldsDto;
}
