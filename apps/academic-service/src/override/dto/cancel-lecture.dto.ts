import { IsOptional, IsString, IsUUID } from 'class-validator';

export class CancelLectureDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId!: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
