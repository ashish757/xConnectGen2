import { IsNotEmpty, IsUUID } from 'class-validator';
import { LogoutAllInput } from '@xconnect/contracts';

export class LogoutAllDto implements LogoutAllInput {
  @IsUUID()
  @IsNotEmpty()
  userId!: string;
}
