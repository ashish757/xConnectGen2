import { IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { UpdateQuizNormalizationInput } from '@xconnect/contracts';

export class UpdateQuizNormalizationDto
  implements Omit<UpdateQuizNormalizationInput, 'actor'>
{
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsOptional()
  @IsNumber({}, { message: 'normalizedMaxMarks must be a number' })
  @Min(0.5, { message: 'normalizedMaxMarks must be at least 0.5' })
  normalizedMaxMarks!: number | null;
}
