import { IsUUID } from 'class-validator';
import { GetQuizResultsQuery } from '@xconnect/contracts';

export class GetQuizResultsDto implements Omit<GetQuizResultsQuery, 'actor'> {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;
}
