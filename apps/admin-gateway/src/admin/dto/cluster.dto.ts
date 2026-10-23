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
import { ClusterStatus } from '@xconnect/contracts';

export class CreateClusterDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  year!: number;

  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class UpdateClusterDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  year?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;
}

export class SetClusterStatusDto {
  @IsEnum(ClusterStatus)
  @IsNotEmpty()
  status!: ClusterStatus;
}

export class ListClustersQueryDto {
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  year?: number;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(ClusterStatus)
  status?: ClusterStatus;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeInactive?: boolean;
}
