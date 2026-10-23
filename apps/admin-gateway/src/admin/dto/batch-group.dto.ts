import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { BatchGroupStatus } from '@xconnect/contracts';

export class CreateBatchGroupDto {
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateBatchGroupDto {
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class SetBatchGroupStatusDto {
  @IsEnum(BatchGroupStatus)
  @IsNotEmpty()
  status!: BatchGroupStatus;
}

export class ListBatchGroupsQueryDto {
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

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(BatchGroupStatus)
  status?: BatchGroupStatus;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeInactive?: boolean;
}
