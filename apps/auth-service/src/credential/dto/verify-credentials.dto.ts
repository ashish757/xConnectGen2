import { IsNotEmpty, IsString } from 'class-validator';
import { VerifyCredentialsInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class VerifyCredentialsDto implements VerifyCredentialsInput {
  @IsString()
  @Trim()
  @IsNotEmpty()
  identifier!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}
