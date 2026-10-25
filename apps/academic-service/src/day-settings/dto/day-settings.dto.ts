import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ActorContext, ShortBreakConfig } from '@xconnect/contracts';

export class ShortBreakDto implements ShortBreakConfig {
  @IsInt()
  @Min(1)
  @Max(12)
  afterPeriod!: number;

  @IsInt()
  @Min(1)
  @Max(120)
  durationMinutes!: number;         
        

  @IsOptional()
  @IsString()
  label?: string;
}

export class UpdateDaySettingsDto {
  @IsOptional()
  @Allow()
  actor?: ActorContext;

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
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShortBreakDto)
  shortBreaks?: ShortBreakDto[];

  @IsOptional()
  @IsDateString()
  applyFrom?: string;
}
