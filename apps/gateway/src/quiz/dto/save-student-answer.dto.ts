import { IsUUID } from 'class-validator';

export class SaveStudentAnswerDto {
  @IsUUID('4', { message: 'questionId must be a valid UUID' })
  questionId!: string;

  @IsUUID('4', { message: 'selectedOptionId must be a valid UUID' })
  selectedOptionId!: string;
}
