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

export class EditAttendanceChangeItemRequestDto {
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

export class EditAttendanceRequestDto {
  @IsInt({ message: 'expectedVersion must be an integer' })
  @Min(1, { message: 'expectedVersion must be at least 1' })
  expectedVersion!: number;

  @IsArray()
  @ArrayMinSize(1, { message: 'changes must contain at least one change' })
  @ValidateNested({ each: true })
  @Type(() => EditAttendanceChangeItemRequestDto)
  changes!: EditAttendanceChangeItemRequestDto[];

  @IsOptional()
  @IsString()
  reason?: string;
}
