import { IsUUID } from 'class-validator';
import { UnscheduleQuizInput } from '@xconnect/contracts';

export class UnscheduleQuizDto implements Omit<UnscheduleQuizInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
