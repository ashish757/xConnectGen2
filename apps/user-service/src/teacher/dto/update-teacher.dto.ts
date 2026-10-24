import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { UpdateTeacherInput, UserStatus } from '@xconnect/contracts';
import { CleanPhone, LowercaseTrim, Trim } from '../../common/transformers';

export class UpdateTeacherDto implements Omit<UpdateTeacherInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @LowercaseTrim()
  @IsEmail({}, { message: 'email must be a valid email address' })
  email?: string;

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
  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  departmentId?: string;

  @IsOptional()
  @Trim()
  @IsString()
  shortCode?: string | null;

  @IsOptional()
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UserStatus;
}
