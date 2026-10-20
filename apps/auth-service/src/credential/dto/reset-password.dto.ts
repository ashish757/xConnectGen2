import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ResetPasswordInput } from '@xconnect/contracts';

export class ResetPasswordDto implements ResetPasswordInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  temporaryPassword!: string;
}
