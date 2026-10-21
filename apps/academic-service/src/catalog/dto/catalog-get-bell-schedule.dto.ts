import { IsEnum, IsOptional } from 'class-validator';
import { BatchGroup } from '@xconnect/contracts';

export class CatalogGetBellScheduleDto {
  @IsOptional()
  @IsEnum(BatchGroup, { message: 'batchGroup must be either GROUP_1 or GROUP_2' })
  batchGroup?: BatchGroup;
}
