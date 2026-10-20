import { IsUUID } from 'class-validator';
import { CorrectKeyInput } from '@xconnect/contracts';

export class CorrectKeyDto implements Omit<CorrectKeyInput, 'actor'> {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsUUID('4', { message: 'questionId must be a valid UUID' })
  questionId!: string;

  @IsUUID('4', { message: 'newOptionId must be a valid UUID' })
  newOptionId!: string;
}
