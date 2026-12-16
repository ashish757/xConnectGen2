import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BankDifficulty } from '@xconnect/contracts';
import { BankOptionDto } from './bank-option.dto';

export class UpdateBankQuestionDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Question text must not be empty' })
  @MaxLength(10000, { message: 'Question text must not exceed 10000 characters' })
  text?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Subject code must not be empty' })
  @MaxLength(50, { message: 'Subject code must not exceed 50 characters' })
  subjectCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Unit must be an integer' })
  @Min(1, { message: 'Unit must be between 1 and 5' })
  @Max(5, { message: 'Unit must be between 1 and 5' })
  unit?: number;

  @IsOptional()
  @IsEnum(BankDifficulty, { message: 'difficulty must be EASY, MEDIUM, or HARD' })
  difficulty?: BankDifficulty;

  @IsOptional()
  @IsBoolean({ message: 'isPrivate must be a boolean' })
  isPrivate?: boolean;

  @IsOptional()
  @IsArray({ message: 'Options must be an array' })
  @ArrayMinSize(2, { message: 'A question must have at least 2 options' })
  @ArrayMaxSize(6, { message: 'A question cannot have more than 6 options' })
  @ValidateNested({ each: true })
  @Type(() => BankOptionDto)
  options?: BankOptionDto[];
}
