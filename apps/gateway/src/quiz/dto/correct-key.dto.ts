import { IsUUID } from 'class-validator';

export class CorrectKeyDto {
  @IsUUID('4', { message: 'newOptionId must be a valid UUID' })
  newOptionId!: string;
}
