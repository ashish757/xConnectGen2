import { Allow, IsNotEmpty, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class CreateTimetableDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty({ message: 'name must not be empty' })
  name!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveFrom must be in YYYY-MM-DD format' })
  effectiveFrom!: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveTo must be in YYYY-MM-DD format' })
  effectiveTo?: string | null;

  @IsOptional()
  lunchAfterPeriod?: number;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

