import { IsNotEmpty, IsString, IsUUID } from 'class-validator';
import { UpdateIdentifierInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class UpdateIdentifierDto implements UpdateIdentifierInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @Trim()
  @IsNotEmpty()
  loginIdentifier!: string;
}
