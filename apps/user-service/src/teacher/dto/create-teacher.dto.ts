import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { CreateTeacherInput, UserStatus } from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class CreateTeacherDto implements Omit<CreateTeacherInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @LowercaseTrim()
  @IsEmail({}, { message: 'email must be a valid email address' })
  @IsNotEmpty()
  email!: string;

  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  @IsNotEmpty({ message: 'departmentId is required' })
  departmentId!: string;

  @IsOptional()
  @Trim()
  @IsString()
  employeeId?: string | null;

  @IsOptional()
  @CleanPhone()
  @Matches(/^(\+91)?[0-9]{10}$/, {
    message: 'Phone must be a valid 10-digit number or +91 followed by 10 digits',
  })
  phone?: string | null;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;

  @IsOptional()
  @Trim()
  @IsString()
  shortCode?: string | null;

  @IsOptional()
  @IsString()
  temporaryPassword?: string;
}
