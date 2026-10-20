import { IsOptional, IsString } from 'class-validator';
import { ListDepartmentsQuery } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListDepartmentsDto extends PaginationDto implements Omit<ListDepartmentsQuery, 'actor'> {
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}
