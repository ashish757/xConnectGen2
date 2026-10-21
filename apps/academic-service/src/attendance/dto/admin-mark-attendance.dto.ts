import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AttendanceRecordItemDto } from './mark-attendance.dto';

export class AdminMarkAttendanceDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  @IsNotEmpty()
  lectureId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'records must contain at least one student' })
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordItemDto)
  records!: AttendanceRecordItemDto[];

  @IsString({ message: 'reason must be a string' })
  @IsNotEmpty({ message: 'reason is required for admin mark override' })
  reason!: string;
}
