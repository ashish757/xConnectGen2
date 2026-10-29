import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ReplaceOptionInput,
  ReplaceQuestionInput,
  ReplaceQuizQuestionsInput,
} from '@xconnect/contracts';

export class ReplaceOptionDto implements ReplaceOptionInput {
  @IsString()
  @MinLength(1, { message: 'Option text must not be empty' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsBoolean()
  isCorrect!: boolean;
}

export class ReplaceQuestionDto implements ReplaceQuestionInput {
  @IsString()
  @MinLength(1, { message: 'Question text must not be empty' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsArray()
  @ArrayMinSize(2, { message: 'Question must have at least 2 options' })
  @ArrayMaxSize(4, { message: 'Question must not exceed 4 options' })
  @ValidateNested({ each: true })
  @Type(() => ReplaceOptionDto)
  options!: ReplaceOptionDto[];
}

export class ReplaceQuizQuestionsDto
  implements Omit<ReplaceQuizQuestionsInput, 'actor'>
{
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Quiz must have at least 1 question' })
  @ArrayMaxSize(100, { message: 'Quiz must not exceed 100 questions' })
  @ValidateNested({ each: true })
  @Type(() => ReplaceQuestionDto)
  questions!: ReplaceQuestionDto[];
}
