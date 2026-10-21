import {
  IsBoolean,
  IsNumber,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class UpdateAttendancePolicyDto {
  @IsOptional()
  @IsBoolean()
  exemptExcludedFromTotal?: boolean;

  @IsOptional()
  @IsBoolean()
  leaveCountsAsPresent?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'minimumPercentage cannot be less than 0' })
  @Max(100, { message: 'minimumPercentage cannot exceed 100' })
  minimumPercentage?: number;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'maxBackdateDays must be at least 1' })
  @Max(365, { message: 'maxBackdateDays cannot exceed 365' })
  maxBackdateDays?: number;
}
