import { IsArray, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { LoginInput, Role, SessionProfile } from '@xconnect/contracts';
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

  @IsOptional()
  @IsIn(['default', 'admin'])
  sessionProfile?: SessionProfile;
}
