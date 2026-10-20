import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { UpdateRecoveryEmailInput } from '@xconnect/contracts';
import { LowercaseTrim } from '../../common/transformers';

export class UpdateRecoveryEmailDto implements UpdateRecoveryEmailInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;

  @IsOptional()
  @IsString()
  @LowercaseTrim()
  recoveryEmail?: string;
}
