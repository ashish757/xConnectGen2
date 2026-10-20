import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ImportJobStatus,
  ImportJobType,
  ImportRowStatus,
  StudentImportRowFields,
  SubGroup,
} from '@xconnect/contracts';

export class ListImportJobsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @IsOptional()
  @IsEnum(ImportJobType)
  type?: ImportJobType;

  @IsOptional()
  @IsEnum(ImportJobStatus)
  status?: ImportJobStatus;
}

export class ListImportRowsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @IsOptional()
  @IsEnum(ImportRowStatus)
  status?: ImportRowStatus;
}

export class UpdateStudentImportRowFieldsDto
  implements Partial<StudentImportRowFields>
{
  @IsOptional()
  @IsString()
  admissionNumber?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  collegeEmail?: string;

  @IsOptional()
  @IsString()
  batchCode?: string;

  @IsOptional()
  @IsEnum(SubGroup)
  subGroup?: SubGroup | null;
}

export class UpdateImportRowDto {
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateStudentImportRowFieldsDto)
  fields!: UpdateStudentImportRowFieldsDto;
}

export class CommitImportDto {
  @IsOptional()
  @IsBoolean()
  skipErrorRows?: boolean;
}
