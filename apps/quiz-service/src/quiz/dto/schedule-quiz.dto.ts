import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsInt,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ScheduleQuizInput } from '@xconnect/contracts';

export class ScheduleQuizDto implements Omit<ScheduleQuizInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsISO8601({}, { message: 'startsAt must be a valid ISO 8601 timestamp' })
  startsAt!: string;

  @Type(() => Number)
  @IsInt({ message: 'durationMinutes must be an integer' })
  @Min(1, { message: 'durationMinutes must be at least 1' })
  @Max(300, { message: 'durationMinutes must not exceed 300' })
  durationMinutes!: number;
}
