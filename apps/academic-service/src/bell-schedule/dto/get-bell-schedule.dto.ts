import { IsOptional, IsString } from 'class-validator';
import { BatchGroup } from '@xconnect/contracts';

export class GetBellScheduleDto {
  @IsOptional()
  @IsString()
  batchGroupId?: string;

  @IsOptional()
  batchGroup?: BatchGroup;
}
