import { IsEnum, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import { SubGroup } from '@xconnect/contracts';

export class GetCatalogRosterDto {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  @IsNotEmpty()
  batchId!: string;

  @IsOptional()
  @IsEnum(SubGroup, { message: 'subGroup must be G1 or G2' })
  subGroup?: SubGroup | null;
}
