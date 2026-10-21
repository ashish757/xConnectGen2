import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export class GetTeachersByIdsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'teacherIds must not be empty' })
  @ArrayMaxSize(200, { message: 'teacherIds must not exceed 200 items' })
  @IsUUID('4', { each: true, message: 'each teacherId must be a valid UUID' })
  teacherIds!: string[];
}
