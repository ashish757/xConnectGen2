import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AttendanceRecordStatus } from '@xconnect/contracts';

export class AdminAttendanceRecordItemDto {
  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  @IsNotEmpty()
  studentId!: string;

  @IsEnum(AttendanceRecordStatus, {
    message: 'status must be PRESENT, ABSENT, EXEMPT, or LEAVE',
  })
  @IsNotEmpty()
  status!: AttendanceRecordStatus;
}

export class AdminMarkAttendanceBodyDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'records must contain at least one student' })
  @ValidateNested({ each: true })
  @Type(() => AdminAttendanceRecordItemDto)
  records!: AdminAttendanceRecordItemDto[];

  @IsString({ message: 'reason must be a string' })
  @IsNotEmpty({ message: 'reason is mandatory for admin mark override' })
  reason!: string;
}

export class AdminEditAttendanceChangeItemDto {
  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  @IsNotEmpty()
  studentId!: string;

  @IsEnum(AttendanceRecordStatus, {
    message: 'status must be PRESENT, ABSENT, EXEMPT, or LEAVE',
  })
  @IsNotEmpty()
  status!: AttendanceRecordStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class AdminEditAttendanceBodyDto {
  @IsInt({ message: 'expectedVersion must be an integer' })
  @Min(1, { message: 'expectedVersion must be at least 1' })
  expectedVersion!: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'changes must contain at least one change' })
  @ValidateNested({ each: true })
  @Type(() => AdminEditAttendanceChangeItemDto)
  changes!: AdminEditAttendanceChangeItemDto[];

  @IsString({ message: 'reason must be a string' })
  @IsNotEmpty({ message: 'reason is mandatory for admin edit override' })
  reason!: string;
}

export class UpdateAttendancePolicyBodyDto {
  @IsOptional()
  @IsBoolean()
  exemptExcludedFromTotal?: boolean;

  @IsOptional()
  @IsBoolean()
  leaveCountsAsPresent?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'minimumPercentage must be at least 0' })
  @Max(100, { message: 'minimumPercentage cannot exceed 100' })
  minimumPercentage?: number;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'maxBackdateDays must be at least 1' })
  @Max(365, { message: 'maxBackdateDays cannot exceed 365' })
  maxBackdateDays?: number;
}
