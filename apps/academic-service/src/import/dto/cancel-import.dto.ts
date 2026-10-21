import { IsNotEmpty, IsUUID } from 'class-validator';

export class CancelImportDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;
}
