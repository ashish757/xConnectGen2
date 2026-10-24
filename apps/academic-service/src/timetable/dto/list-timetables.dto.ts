import { Type } from 'class-transformer';
import { Allow, IsEnum, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { ActorContext, TimetableStatus } from '@xconnect/contracts';

export class ListTimetablesDto {
  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @IsOptional()
  @IsEnum(TimetableStatus, { message: 'status must be DRAFT, ACTIVE, or ARCHIVED' })
  status?: TimetableStatus;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  pageSize?: number = 20;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

