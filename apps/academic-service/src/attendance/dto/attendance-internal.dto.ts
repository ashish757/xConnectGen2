import { IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import { ActorContext } from '@xconnect/contracts';

export class StudentLectureAttendanceStatusDto {
  @IsNotEmpty()
  @IsUUID()
  lectureId!: string;

  @IsNotEmpty()
  @IsUUID()
  studentId!: string;

  @IsOptional()
  actor?: ActorContext;
}

export class LectureAttendanceStatusesDto {
  @IsNotEmpty()
  @IsUUID()
  lectureId!: string;

  @IsOptional()
  actor?: ActorContext;
}
