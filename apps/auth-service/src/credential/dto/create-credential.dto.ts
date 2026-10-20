import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CreateCredentialInput,
  Role,
} from '@xconnect/contracts';
import { LowercaseTrim, Trim } from '../../common/transformers';

export class CreateCredentialDto implements CreateCredentialInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @Trim()
  @IsNotEmpty()
  loginIdentifier!: string;

  @IsEnum(Role)
  role!: Role;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  initialPassword!: string;

  @IsOptional()
  @IsBoolean()
  mustResetPassword?: boolean;

  @IsOptional()
  @IsString()
  @LowercaseTrim()
  recoveryEmail?: string;
}
