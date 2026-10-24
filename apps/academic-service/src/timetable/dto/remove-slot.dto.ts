import { Allow, IsOptional, IsUUID } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class RemoveSlotDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @IsUUID('4')
  timetableId?: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

