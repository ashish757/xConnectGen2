import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ReplaceOptionInput,
  ReplaceQuestionInput,
} from '@xconnect/contracts';

export class ReplaceOptionDto implements ReplaceOptionInput {
  @IsString()
  @MinLength(1, { message: 'Option text must not be empty' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsBoolean()
  isCorrect!: boolean;
}

export class ReplaceQuestionDto implements ReplaceQuestionInput {
  @IsString()
  @MinLength(1, { message: 'Question text must not be empty' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsArray()
  @ArrayMinSize(2, { message: 'Question must have at least 2 options' })
  @ArrayMaxSize(4, { message: 'Question must not exceed 4 options' })
  @ValidateNested({ each: true })
  @Type(() => ReplaceOptionDto)
  options!: ReplaceOptionDto[];
}

export class ReplaceQuestionsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Quiz must have at least 1 question' })
  @ArrayMaxSize(100, { message: 'Quiz must not exceed 100 questions' })
  @ValidateNested({ each: true })
  @Type(() => ReplaceQuestionDto)
  questions!: ReplaceQuestionDto[];
}
