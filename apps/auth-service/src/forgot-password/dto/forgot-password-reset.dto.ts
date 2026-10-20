import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ForgotPasswordResetInput, Role } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class ForgotPasswordResetDto implements ForgotPasswordResetInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  identifier!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;

  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  allowedRoles?: Role[];
}
