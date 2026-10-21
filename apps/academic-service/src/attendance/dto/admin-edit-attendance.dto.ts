import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EditAttendanceChangeItemDto } from './edit-attendance.dto';

export class AdminEditAttendanceDto {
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

  @IsString({ message: 'reason must be a string' })
  @IsNotEmpty({ message: 'reason is required for admin edit override' })
  reason!: string;
}
