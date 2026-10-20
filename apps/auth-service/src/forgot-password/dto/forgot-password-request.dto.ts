import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ForgotPasswordRequestInput, Role } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class ForgotPasswordRequestDto implements ForgotPasswordRequestInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  identifier!: string;

  @IsOptional()
  @IsArray()
  @IsEnum(Role, { each: true })
  allowedRoles?: Role[];
}
