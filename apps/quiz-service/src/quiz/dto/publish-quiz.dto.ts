import { IsUUID } from 'class-validator';
import { PublishQuizInput } from '@xconnect/contracts';

export class PublishQuizDto implements Omit<PublishQuizInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
