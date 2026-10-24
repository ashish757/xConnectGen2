import { Allow, IsOptional, IsUUID, Matches } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class ApplyTimetableFromDto {
  @IsUUID('4', { message: 'timetableId must be a valid UUID' })
  timetableId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be in YYYY-MM-DD format' })
  fromDate!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

