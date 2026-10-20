import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { SetTeacherStatusInput, UserStatus } from '@xconnect/contracts';

export class SetTeacherStatusDto implements Omit<SetTeacherStatusInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  @IsNotEmpty()
  status!: UserStatus;
}
