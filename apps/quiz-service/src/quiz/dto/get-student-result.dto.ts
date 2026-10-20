import { IsUUID } from 'class-validator';
import { GetStudentQuizResultQuery } from '@xconnect/contracts';

export class GetStudentResultDto implements Omit<GetStudentQuizResultQuery, 'actor'> {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;
}
