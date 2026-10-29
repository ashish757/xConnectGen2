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
import { DirectOptionDto } from './add-direct-question.dto';

export class UpdateDirectQuestionDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Question text must not be empty' })
  text?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(2, { message: 'Question must have at least 2 options' })
  @ArrayMaxSize(4, { message: 'Question must not exceed 4 options' })
  @ValidateNested({ each: true })
  @Type(() => DirectOptionDto)
  options?: DirectOptionDto[];
}
