import { IsNotEmpty, IsUUID } from 'class-validator';

export class RevalidateImportDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;
}
