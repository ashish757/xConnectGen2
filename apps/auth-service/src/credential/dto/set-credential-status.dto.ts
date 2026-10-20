import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { CredentialStatus, SetCredentialStatusInput } from '@xconnect/contracts';

export class SetCredentialStatusDto implements SetCredentialStatusInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;

  @IsEnum(CredentialStatus)
  status!: CredentialStatus;
}
