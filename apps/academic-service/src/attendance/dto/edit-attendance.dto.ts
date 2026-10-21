import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AttendanceRecordStatus } from '@xconnect/contracts';

export class EditAttendanceChangeItemDto {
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

export class EditAttendanceDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  @IsNotEmpty()
  lectureId!: string;

  @IsInt({ message: 'expectedVersion must be an integer' })
  @Min(1, { message: 'expectedVersion must be at least 1' })
  expectedVersion!: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'changes must contain at least one change' })
  @ValidateNested({ each: true })
  @Type(() => EditAttendanceChangeItemDto)
  changes!: EditAttendanceChangeItemDto[];

  @IsOptional()
  @IsString()
  reason?: string;
}
