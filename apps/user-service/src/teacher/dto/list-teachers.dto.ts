import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';
import { ListTeachersQuery, ProvisioningStatus, UserStatus } from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Trim } from '../../common/transformers';

export class ListTeachersDto extends PaginationDto implements Omit<ListTeachersQuery, 'actor'> {
  @IsOptional()
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  missingDepartment?: boolean;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @IsEnum(ProvisioningStatus, { message: 'provisioningStatus must be PENDING or PROVISIONED' })
  provisioningStatus?: ProvisioningStatus;

  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}

