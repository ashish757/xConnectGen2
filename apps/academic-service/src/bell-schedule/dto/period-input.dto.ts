import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class PeriodInputDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  periodNumber!: number;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'startTime must be in HH:MM 24-hour format (e.g. 08:50)',
  })
  startTime!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'endTime must be in HH:MM 24-hour format (e.g. 09:40)',
  })
  endTime!: string;

  @IsOptional()
  @IsBoolean()
  lunchAfter?: boolean;
}
