import { Allow, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import { ActorContext, GetByIdQuery } from '@xconnect/contracts';

export class GetByIdDto implements Omit<GetByIdQuery, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

