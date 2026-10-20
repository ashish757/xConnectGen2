import { IsUUID } from 'class-validator';
import { DeleteQuizInput } from '@xconnect/contracts';

export class DeleteQuizDto implements Omit<DeleteQuizInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
