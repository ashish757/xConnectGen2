import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class MoveLectureDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId!: string;

  @IsInt({ message: 'targetPeriodNumber must be an integer' })
  @Min(1, { message: 'targetPeriodNumber must be between 1 and 8' })
  @Max(8, { message: 'targetPeriodNumber must be between 1 and 8' })
  targetPeriodNumber!: number;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
