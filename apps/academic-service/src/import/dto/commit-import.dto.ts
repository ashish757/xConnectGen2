import { IsNotEmpty, IsUUID } from 'class-validator';

export class CommitImportDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;
}
