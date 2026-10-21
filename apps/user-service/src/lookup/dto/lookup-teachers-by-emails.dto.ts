import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail } from 'class-validator';

export class LookupTeachersByEmailsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'emails must not be empty' })
  @ArrayMaxSize(500, { message: 'emails must not exceed 500 items' })
  @IsEmail({}, { each: true, message: 'each email must be a valid email address' })
  emails!: string[];
}
