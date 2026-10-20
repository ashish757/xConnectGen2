import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { RefreshTokenInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class RefreshTokenDto implements RefreshTokenInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  refreshToken!: string;

  @IsOptional()
  @IsString()
  userAgent?: string;
}
