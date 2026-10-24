import { Allow, IsNotEmpty, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class UpdateTimetableDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'name cannot be empty if provided' })
  name?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveFrom must be in YYYY-MM-DD format' })
  effectiveFrom?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveTo must be in YYYY-MM-DD format' })
  effectiveTo?: string | null;

  @IsOptional()
  lunchAfterPeriod?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'applyFrom must be in YYYY-MM-DD format' })
  applyFrom?: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

