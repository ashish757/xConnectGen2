import { Type } from 'class-transformer';
import { IsArray, IsUUID, ValidateNested } from 'class-validator';
import { SlotInputDto } from './slot-input.dto';

export class ReplaceAllSlotsDto {
  @IsUUID('4', { message: 'timetableId must be a valid UUID' })
  timetableId!: string;

  @IsArray({ message: 'slots must be an array' })
  @ValidateNested({ each: true })
  @Type(() => SlotInputDto)
  slots!: SlotInputDto[];
}
