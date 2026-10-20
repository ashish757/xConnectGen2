import { IsNotEmpty, IsString } from 'class-validator';
import { LogoutInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class LogoutDto implements LogoutInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  refreshToken!: string;
}
