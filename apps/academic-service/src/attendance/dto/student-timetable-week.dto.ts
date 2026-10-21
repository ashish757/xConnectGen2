import { IsOptional, IsString, Matches } from 'class-validator';

export class StudentTimetableWeekDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'weekStart must be YYYY-MM-DD' })
  weekStart?: string;
}
