import { IsUUID } from 'class-validator';
import { SaveAnswerInput } from '@xconnect/contracts';

export class SaveAnswerDto implements Omit<SaveAnswerInput, 'actor'> {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsUUID('4', { message: 'questionId must be a valid UUID' })
  questionId!: string;

  @IsUUID('4', { message: 'selectedOptionId must be a valid UUID' })
  selectedOptionId!: string;
}
