import { IsEnum } from 'class-validator';
import { BatchGroup } from '@xconnect/contracts';

export class GetBellScheduleDto {
  @IsEnum(BatchGroup, { message: 'batchGroup must be either GROUP_1 or GROUP_2' })
  batchGroup!: BatchGroup;
}
