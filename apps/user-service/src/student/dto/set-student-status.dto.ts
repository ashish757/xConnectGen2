import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { SetStudentStatusInput, UserStatus } from '@xconnect/contracts';

export class SetStudentStatusDto implements Omit<SetStudentStatusInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  @IsNotEmpty()
  status!: UserStatus;
}
