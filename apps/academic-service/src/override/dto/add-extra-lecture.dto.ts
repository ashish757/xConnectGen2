import { SlotKind, SubGroup } from '@xconnect/contracts';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class AddExtraLectureDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'lectureDate must be in YYYY-MM-DD format',
  })
  lectureDate!: string;

  @IsInt({ message: 'periodNumber must be an integer' })
  @Min(1, { message: 'periodNumber must be between 1 and 8' })
  @Max(8, { message: 'periodNumber must be between 1 and 8' })
  periodNumber!: number;

  @IsOptional()
  @IsInt({ message: 'durationPeriods must be an integer' })
  @Min(1, { message: 'durationPeriods must be between 1 and 4' })
  @Max(4, { message: 'durationPeriods must be between 1 and 4' })
  durationPeriods?: number;

  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId!: string;

  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId!: string;

  @IsEnum(SlotKind, { message: 'kind must be LECTURE or LAB' })
  kind!: SlotKind;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup;

  @IsOptional()
  @IsString({ message: 'sectionPartition must be a string' })
  sectionPartition?: string;

  @IsOptional()
  @IsString({ message: 'sectionCode must be a string' })
  sectionCode?: string;

  @IsOptional()
  @IsString({ message: 'room must be a string' })
  room?: string;

  @IsOptional()
  @IsString({ message: 'roomLabel must be a string' })
  roomLabel?: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
