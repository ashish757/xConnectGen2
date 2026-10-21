import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  BatchGroup,
  CalendarDayScopeKind,
  CalendarDayType,
} from '@xconnect/contracts';

export class CreateCalendarDayDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @IsEnum(CalendarDayType, {
    message: `type must be one of: ${Object.values(CalendarDayType).join(', ')}`,
  })
  type!: CalendarDayType;

  @IsEnum(CalendarDayScopeKind, {
    message: `scopeKind must be one of: ${Object.values(CalendarDayScopeKind).join(', ')}`,
  })
  scopeKind!: CalendarDayScopeKind;

  @IsOptional()
  @IsEnum(BatchGroup)
  batchGroup?: BatchGroup;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'Each batchId must be a valid UUID' })
  batchIds?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  shortenedAfterPeriod?: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ListCalendarDaysQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional()
  @IsEnum(CalendarDayScopeKind)
  scopeKind?: CalendarDayScopeKind;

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
