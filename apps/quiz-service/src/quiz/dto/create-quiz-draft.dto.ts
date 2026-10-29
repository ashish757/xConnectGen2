import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CreateQuizDraftInput, SubGroup } from '@xconnect/contracts';

export class CreateQuizDraftDto implements Omit<CreateQuizDraftInput, 'actor'> {
  @IsString()
  @MinLength(1, { message: 'Title must not be empty' })
  @MaxLength(200, { message: 'Title must not exceed 200 characters' })
  title!: string;

  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId?: string | null;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsISO8601({}, { message: 'startsAt must be a valid ISO 8601 timestamp' })
  startsAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'durationMinutes must be an integer' })
  @Min(1, { message: 'durationMinutes must be at least 1' })
  @Max(300, { message: 'durationMinutes must not exceed 300' })
  durationMinutes?: number;

  @IsOptional()
  @IsBoolean()
  shuffleQuestions?: boolean;

  @IsOptional()
  @IsBoolean()
  shuffleOptions?: boolean;

  @IsOptional()
  @IsBoolean()
  showImmediateResult?: boolean;
}
