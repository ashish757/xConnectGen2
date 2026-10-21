import { IsBoolean, IsUUID } from 'class-validator';

export class SetSubjectActiveDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsBoolean()
  active!: boolean;
}
