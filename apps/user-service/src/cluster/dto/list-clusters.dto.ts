import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ClusterStatus, ListClustersQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListClustersDto extends PaginationDto implements Omit<ListClustersQuery, 'actor'> {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  year?: number;

  @IsOptional()
  @Trim()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(ClusterStatus)
  status?: ClusterStatus;

  @IsOptional()
  @IsBoolean()
  includeInactive?: boolean;
}
