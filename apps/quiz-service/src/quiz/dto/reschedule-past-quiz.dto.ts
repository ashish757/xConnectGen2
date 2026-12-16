import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ReschedulePastQuizInput } from '@xconnect/contracts';

export class ReschedulePastQuizDto
  implements Omit<ReschedulePastQuizInput, 'actor'>
{
  @IsUUID('4', { message: 'sourceQuizId must be a valid UUID' })
  sourceQuizId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsDateString({}, { message: 'startsAt must be a valid ISO date string' })
  startsAt!: string;

  @IsInt()
  @Min(1)
  @Max(180)
  durationMinutes!: number;

  @IsOptional()
  @IsUUID('4')
  lectureId?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one eligible student' })
  @IsUUID('4', { each: true })
  eligibleStudentIds!: string[];
}
