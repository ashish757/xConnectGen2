import { IsNumber, IsOptional, Min } from 'class-validator';

export class UpdateQuizNormalizationDto {
  @IsOptional()
  @IsNumber({}, { message: 'normalizedMaxMarks must be a number' })
  @Min(0.5, { message: 'normalizedMaxMarks must be at least 0.5' })
  normalizedMaxMarks!: number | null;
}
