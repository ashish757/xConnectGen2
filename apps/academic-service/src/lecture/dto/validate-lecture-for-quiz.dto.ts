import { IsNotEmpty, IsUUID } from 'class-validator';

export class ValidateLectureForQuizDto {
  @IsNotEmpty()
  @IsUUID()
  lectureId!: string;
}
