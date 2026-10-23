import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { DepartmentStatus } from '@xconnect/contracts';

export class SetDepartmentStatusDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(DepartmentStatus, { message: 'status must be ACTIVE or INACTIVE' })
  @IsNotEmpty()
  status!: DepartmentStatus;
}
