import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';
import { SlotInputDto } from './slot-input.dto';

export class ReplaceAllSlotsDto {
  @IsUUID('4', { message: 'timetableId must be a valid UUID' })
  timetableId!: string;

  @IsArray({ message: 'slots must be an array' })
  @ValidateNested({ each: true })
  @Type(() => SlotInputDto)
  slots!: SlotInputDto[];

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

