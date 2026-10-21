import { IsNotEmpty, IsUUID } from 'class-validator';

export class AttendanceHistoryDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  @IsNotEmpty()
  lectureId!: string;
}
