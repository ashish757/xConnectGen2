import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';

export class StudentSectionAssignmentDto {
  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  studentId!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9-]{1,20}$/, {
    message: 'Section code must be 1-20 uppercase alphanumeric or hyphen characters',
  })
  code?: string | null;
}

export class SetBatchSectionsDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9-]{1,20}$/, {
    message: 'Partition must be 1-20 uppercase alphanumeric or hyphen characters',
  })
  partition!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StudentSectionAssignmentDto)
  assignments!: StudentSectionAssignmentDto[];
}

export class ListBatchSectionsQueryDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty()
  partition!: string;
}

export class GetBatchPartitionsQueryDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;
}
