import { IsNotEmpty, IsUUID } from 'class-validator';

export class GetAuditEntryDto {
  @IsNotEmpty({ message: 'id is required' })
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
