import { Allow, IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class SetSubjectActiveDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsBoolean()
  active!: boolean;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

