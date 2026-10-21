import { IsOptional, IsUUID } from 'class-validator';

export class GetCatalogCurrentTimetableDto {
  @IsOptional()
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId?: string;
}
