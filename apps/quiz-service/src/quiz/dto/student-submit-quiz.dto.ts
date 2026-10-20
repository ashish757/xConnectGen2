import { Type } from 'class-transformer';
import {
  IsArray,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { StudentQuizAnswerInput } from '@xconnect/contracts';

export class StudentAnswerDto implements StudentQuizAnswerInput {
  @IsUUID('4', { message: 'questionId must be a valid UUID' })
  questionId!: string;

  @IsUUID('4', { message: 'selectedOptionId must be a valid UUID' })
  selectedOptionId!: string;
}

export class StudentSubmitQuizDto {
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StudentAnswerDto)
  answers!: StudentAnswerDto[];
}
