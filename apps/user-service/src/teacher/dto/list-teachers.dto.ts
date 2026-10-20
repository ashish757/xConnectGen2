import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ListTeachersQuery, UserStatus } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListTeachersDto extends PaginationDto implements ListTeachersQuery {
  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;

  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}
