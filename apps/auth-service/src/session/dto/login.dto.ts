import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { LoginInput, Role } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class LoginDto implements LoginInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  identifier!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;

  @IsOptional()
  @IsString()
  userAgent?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  allowedRoles?: Role[];
}
