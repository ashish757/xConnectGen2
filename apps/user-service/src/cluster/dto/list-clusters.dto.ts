import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { ListClustersQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListClustersDto extends PaginationDto implements Omit<ListClustersQuery, 'actor'> {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  year?: number;
}
