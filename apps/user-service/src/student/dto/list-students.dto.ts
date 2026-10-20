import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { ListStudentsQuery, ProvisioningStatus, SubGroup, UserStatus } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListStudentsDto extends PaginationDto implements Omit<ListStudentsQuery, 'actor'> {
  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup;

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
