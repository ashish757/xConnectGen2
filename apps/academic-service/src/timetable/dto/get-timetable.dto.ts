import { Allow, IsOptional, IsUUID } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class GetTimetableDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

