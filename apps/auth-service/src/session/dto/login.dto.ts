import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { LoginInput } from '@xconnect/contracts';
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
}
