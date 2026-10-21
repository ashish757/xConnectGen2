import {
  BatchGroup,
  CalendarDayScopeKind,
  CalendarDayType,
} from '@xconnect/contracts';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateCalendarDayDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be in YYYY-MM-DD format',
  })
  date!: string;

  @IsEnum(CalendarDayType, {
    message: 'type must be HOLIDAY, NO_CLASSES, or SHORTENED',
  })
  type!: CalendarDayType;

  @IsEnum(CalendarDayScopeKind, {
    message: 'scopeKind must be ALL, BATCH_GROUP, or BATCHES',
  })
  scopeKind!: CalendarDayScopeKind;

  @IsOptional()
  @IsEnum(BatchGroup, {
    message: 'batchGroup must be GROUP_1 or GROUP_2',
  })
  batchGroup?: BatchGroup;

  @IsOptional()
  @IsArray({ message: 'batchIds must be an array' })
  @IsUUID('4', { each: true, message: 'Each batchId must be a valid UUID' })
  batchIds?: string[];

  @IsOptional()
  @IsInt({ message: 'shortenedAfterPeriod must be an integer' })
  @Min(1, { message: 'shortenedAfterPeriod must be at least 1' })
  @Max(8, { message: 'shortenedAfterPeriod cannot exceed 8' })
  shortenedAfterPeriod?: number;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
