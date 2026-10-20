import { Type } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  ListQuizzesQuery,
  QuizDerivedState,
  QuizDerivedStateEnum,
  QuizStatus,
} from '@xconnect/contracts';

export class ListQuizzesDto implements Omit<ListQuizzesQuery, 'actor'> {
  @IsOptional()
  @IsEnum(QuizStatus, { message: 'status must be DRAFT, PUBLISHED, or CANCELLED' })
  status?: QuizStatus;

  @IsOptional()
  @IsEnum(QuizDerivedStateEnum, {
    message: 'derivedState must be SCHEDULED, LIVE, or CLOSED',
  })
  derivedState?: QuizDerivedState;

  @IsOptional()
  @IsISO8601({}, { message: 'from must be a valid ISO 8601 timestamp' })
  from?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'to must be a valid ISO 8601 timestamp' })
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
