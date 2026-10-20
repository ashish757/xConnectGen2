import { IsUUID } from 'class-validator';

export class GetStudentProfileDto {
  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  studentId!: string;
}
