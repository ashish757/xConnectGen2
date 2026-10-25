import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class ReorderQuizQuestionsDto {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsArray({ message: 'questionIds must be an array' })
  @ArrayNotEmpty({ message: 'questionIds must not be empty' })
  @IsUUID('4', { each: true, message: 'Each questionId must be a valid UUID' })
  questionIds!: string[];
}
