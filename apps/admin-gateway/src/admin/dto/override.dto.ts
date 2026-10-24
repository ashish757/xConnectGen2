import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { SlotKind, SubGroup } from '@xconnect/contracts';

export class ChangeTeacherDto {
  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ChangeSubjectDto {
  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class ChangeRoomDto {
  @IsOptional()
  @IsString()
  room?: string;

  @IsOptional()
  @IsString()
  roomLabel?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class SwapLecturesDto {
  @IsOptional()
  @IsUUID('4', { message: 'targetLectureId must be a valid UUID' })
  targetLectureId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'lecture2Id must be a valid UUID' })
  lecture2Id?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class MoveLectureDto {
  @IsInt()
  @Min(1)
  @Max(12)
  targetPeriodNumber!: number;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class CancelLectureDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AddExtraLectureDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'lectureDate must be YYYY-MM-DD' })
  lectureDate!: string;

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
  room?: string | null;

  @IsOptional()
  @IsString()
  roomLabel?: string | null;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class RevertDayDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'lectureDate must be YYYY-MM-DD' })
  lectureDate!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
