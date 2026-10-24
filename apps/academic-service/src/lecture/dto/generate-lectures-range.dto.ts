import { Allow, IsOptional, IsUUID, Matches } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class GenerateLecturesRangeDto {
  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be in YYYY-MM-DD format' })
  fromDate!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be in YYYY-MM-DD format' })
  toDate!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

