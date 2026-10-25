import { IsUUID } from 'class-validator';
import { GetTeacherStudentAttemptViewQuery } from '@xconnect/contracts';

export class GetTeacherStudentAttemptViewDto
  implements Omit<GetTeacherStudentAttemptViewQuery, 'actor'>
{
  @IsUUID('4', { message: 'quizId must be a valid UUID' })
  quizId!: string;

  @IsUUID('4', { message: 'studentId must be a valid UUID' })
  studentId!: string;
}
