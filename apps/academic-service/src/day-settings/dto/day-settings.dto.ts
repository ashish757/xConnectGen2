import {
  IsDateString,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class UpdateDaySettingsDto {
  actor!: ActorContext;

  @IsOptional()
  @Matches(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'firstLectureStart must be in HH:mm format',
  })
  firstLectureStart?: string;

  @IsOptional()
  @IsInt()
  @Min(20)
  @Max(120)
  lectureMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(11)
  breakAfterPeriod?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  breakMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(120)
  lunchMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  lecturesPerDay?: number;

  @IsOptional()
  @IsDateString()
  applyFrom?: string;
}
