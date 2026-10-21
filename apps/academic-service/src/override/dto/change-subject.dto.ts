import { IsOptional, IsString, IsUUID } from 'class-validator';

export class ChangeSubjectDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId!: string;

  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  subjectId!: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
