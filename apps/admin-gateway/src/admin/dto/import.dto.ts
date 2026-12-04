import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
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
  ImportPlannedAction,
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
  @Max(200)
  pageSize?: number = 20;

  @IsOptional()
  @IsEnum(ImportRowStatus)
  status?: ImportRowStatus;

  @IsOptional()
  @IsEnum(ImportPlannedAction)
  plannedAction?: ImportPlannedAction;

  @IsOptional()
  @IsString()
  errorCode?: string;

  @IsOptional()
  @IsString()
  errorField?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['rowNumber', 'status', 'plannedAction'])
  sortBy?: 'rowNumber' | 'status' | 'plannedAction';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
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
  fields!: Record<string, any>;
}

export class CommitImportDto {
  @IsOptional()
  @IsBoolean()
  skipErrorRows?: boolean;
}
