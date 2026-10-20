import { IsUUID } from 'class-validator';

export class StudentStartQuizDto {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;
}
