import { IsOptional, IsString, IsUUID } from 'class-validator';

export class ChangeTeacherDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId!: string;

  @IsUUID('4', { message: 'teacherId must be a valid UUID' })
  teacherId!: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
