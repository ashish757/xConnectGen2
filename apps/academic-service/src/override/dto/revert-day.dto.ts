import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class RevertDayDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'lectureDate must be in YYYY-MM-DD format',
  })
  lectureDate!: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
