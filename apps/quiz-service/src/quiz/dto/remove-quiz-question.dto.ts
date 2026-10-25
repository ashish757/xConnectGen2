import { IsUUID } from 'class-validator';

export class RemoveQuizQuestionDto {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsUUID('4', { message: 'questionId must be a valid UUID' })
  questionId!: string;
}
