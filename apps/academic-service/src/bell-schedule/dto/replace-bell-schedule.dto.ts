import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { BatchGroup } from '@xconnect/contracts';
import { PeriodInputDto } from './period-input.dto';

export class ReplaceBellScheduleDto {
  @IsEnum(BatchGroup, { message: 'batchGroup must be either GROUP_1 or GROUP_2' })
  batchGroup!: BatchGroup;

  @IsArray()
  @ArrayMinSize(1, { message: 'At least one period must be specified' })
  @ArrayMaxSize(10, { message: 'At most 10 periods can be specified' })
  @ValidateNested({ each: true })
  @Type(() => PeriodInputDto)
  periods!: PeriodInputDto[];
}
