import { IsUUID } from 'class-validator';
import { GetQuizQuery } from '@xconnect/contracts';

export class GetQuizDto implements Omit<GetQuizQuery, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
