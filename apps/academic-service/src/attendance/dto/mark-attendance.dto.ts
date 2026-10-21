import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AttendanceRecordStatus } from '@xconnect/contracts';

export class AttendanceRecordItemDto {
  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  @IsNotEmpty()
  studentId!: string;

  @IsEnum(AttendanceRecordStatus, {
    message: 'status must be PRESENT, ABSENT, EXEMPT, or LEAVE',
  })
  @IsNotEmpty()
  status!: AttendanceRecordStatus;
}

export class MarkAttendanceDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  @IsNotEmpty()
  lectureId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'records must contain at least one student' })
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordItemDto)
  records!: AttendanceRecordItemDto[];
}
