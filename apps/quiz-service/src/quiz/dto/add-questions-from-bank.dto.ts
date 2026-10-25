import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class AddQuestionsFromBankDto {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsArray({ message: 'bankQuestionIds must be an array' })
  @ArrayNotEmpty({ message: 'bankQuestionIds must not be empty' })
  @IsUUID('4', { each: true, message: 'Each bankQuestionId must be a valid UUID' })
  bankQuestionIds!: string[];
}
