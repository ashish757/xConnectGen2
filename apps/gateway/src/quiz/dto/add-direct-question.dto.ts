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
import { DirectOptionInput } from '@xconnect/contracts';

export class DirectOptionDto implements DirectOptionInput {
  @IsString()
  @MinLength(1, { message: 'Option text must not be empty' })
  text!: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsBoolean()
  isCorrect!: boolean;
}

export class AddDirectQuestionDto {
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
  @Type(() => DirectOptionDto)
  options!: DirectOptionDto[];
}
