import { IsEnum, IsOptional, IsString } from 'class-validator';
import { ListTeachersQuery, ProvisioningStatus, UserStatus } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListTeachersDto extends PaginationDto implements Omit<ListTeachersQuery, 'actor'> {
  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;

  @IsOptional()
  @IsEnum(ProvisioningStatus, { message: 'provisioningStatus must be PENDING or PROVISIONED' })
  provisioningStatus?: ProvisioningStatus;

  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}
