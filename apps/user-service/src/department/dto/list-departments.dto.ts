import { IsOptional, IsString } from 'class-validator';
import { ListDepartmentsQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListDepartmentsDto extends PaginationDto implements ListDepartmentsQuery {
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}
