import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { SlotKind, SubGroup } from '@xconnect/contracts';

export class AddSlotDto {
  @IsInt()
  @Min(1)
  @Max(6)
  dayOfWeek!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  periodNumber!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  durationPeriods?: number = 1;

  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId!: string;

  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId!: string;

  @IsOptional()
  @IsString()
  room?: string | null;

  @IsEnum(SlotKind, {
    message: `kind must be one of: ${Object.values(SlotKind).join(', ')}`,
  })
  kind!: SlotKind;

  @IsOptional()
  @IsEnum(SubGroup)
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsString()
  sectionPartition?: string | null;

  @IsOptional()
  @IsString()
  sectionCode?: string | null;

  @IsOptional()
  @IsString()
  roomLabel?: string | null;
}

export class UpdateSlotDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  dayOfWeek?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  periodNumber?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  durationPeriods?: number;

  @IsOptional()
  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId?: string;

  @IsOptional()
  @IsString()
  room?: string | null;

  @IsOptional()
  @IsEnum(SlotKind)
  kind?: SlotKind;

  @IsOptional()
  @IsEnum(SubGroup)
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsString()
  sectionPartition?: string | null;

  @IsOptional()
  @IsString()
  sectionCode?: string | null;

  @IsOptional()
  @IsString()
  roomLabel?: string | null;
}

export class ReplaceAllSlotsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddSlotDto)
  slots!: AddSlotDto[];
}
