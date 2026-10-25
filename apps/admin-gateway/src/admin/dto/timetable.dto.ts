import { Transform, Type } from 'class-transformer';
import {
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
import { TimetableStatus } from '@xconnect/contracts';

export class CreateTimetableDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveFrom must be YYYY-MM-DD' })
  effectiveFrom!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveTo must be YYYY-MM-DD' })
  effectiveTo?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(11)
  lunchAfterPeriod?: number;
}

export class UpdateTimetableDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveTo must be YYYY-MM-DD' })
  effectiveTo?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(11)
  lunchAfterPeriod?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'applyFrom must be YYYY-MM-DD' })
  applyFrom?: string;
}

export class SetTimetableStatusDto {
  @IsEnum(TimetableStatus, {
    message: `status must be one of: ${Object.values(TimetableStatus).join(', ')}`,
  })
  status!: TimetableStatus;
}

export class ApplyTimetableFromDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.slice(0, 10) : value))
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate!: string;
}

export class ListTimetablesQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @IsOptional()
  @IsEnum(TimetableStatus)
  status?: TimetableStatus;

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
}
