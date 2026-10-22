import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID } from 'class-validator';
import { BatchStatus, ListBatchesQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListBatchesDto extends PaginationDto implements Omit<ListBatchesQuery, 'actor'> {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  year?: number;

  @IsOptional()
  @IsUUID('4', { message: 'clusterId must be a valid UUID' })
  clusterId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'branchId must be a valid UUID' })
  branchId?: string;

  @IsOptional()
  @IsEnum(BatchStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: BatchStatus;
}
