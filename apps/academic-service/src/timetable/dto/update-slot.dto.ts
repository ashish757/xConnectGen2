import { Transform, Type } from 'class-transformer';
import { Allow, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { ActorContext, SlotKind, SubGroup } from '@xconnect/contracts';

export class UpdateSlotDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @IsUUID('4', { message: 'timetableId must be a valid UUID' })
  timetableId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'dayOfWeek must be an integer' })
  @Min(1, { message: 'dayOfWeek must be between 1 and 6' })
  @Max(6, { message: 'dayOfWeek must be between 1 and 6' })
  dayOfWeek?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'periodNumber must be an integer' })
  @Min(1, { message: 'periodNumber must be at least 1' })
  @Max(10, { message: 'periodNumber cannot exceed 10' })
  periodNumber?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'durationPeriods must be an integer' })
  @Min(1, { message: 'durationPeriods must be at least 1' })
  @Max(4, { message: 'durationPeriods cannot exceed 4' })
  durationPeriods?: number;

  @IsOptional()
  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId?: string;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (value === null ? undefined : value))
  room?: string;

  @IsOptional()
  @IsString()
  roomLabel?: string | null;


  @IsOptional()
  @IsEnum(SlotKind, { message: 'kind must be LECTURE or LAB' })
  kind?: SlotKind;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2 if specified' })
  subGroup?: SubGroup | null;

  @IsOptional()
  @IsString()
  sectionPartition?: string | null;

  @IsOptional()
  @IsString()
  sectionCode?: string | null;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

