import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class SampleBankQuestionsDto {
  @IsString()
  @IsNotEmpty({ message: 'subjectCode is required' })
  @MaxLength(50)
  subjectCode!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  easyCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  mediumCount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  hardCount!: number;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  excludeIds?: string[];
}
