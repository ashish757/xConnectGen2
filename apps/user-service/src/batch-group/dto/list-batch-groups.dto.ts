import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { BatchGroupStatus, ListBatchGroupsQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListBatchGroupsDto extends PaginationDto implements Omit<ListBatchGroupsQuery, 'actor'> {
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(BatchGroupStatus)
  status?: BatchGroupStatus;

  @IsOptional()
  @IsBoolean()
  includeInactive?: boolean;
}
