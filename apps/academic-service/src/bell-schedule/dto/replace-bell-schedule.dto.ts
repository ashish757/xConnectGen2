import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { BatchGroup } from '@xconnect/contracts';
import { PeriodInputDto } from './period-input.dto';

export class ReplaceBellScheduleDto {
  @IsOptional()
  @IsString()
  batchGroupId?: string;

  @IsOptional()
  batchGroup?: BatchGroup;

  @IsArray()
  @ArrayMinSize(1, { message: 'At least one period must be specified' })
  @ArrayMaxSize(10, { message: 'At most 10 periods can be specified' })
  @ValidateNested({ each: true })
  @Type(() => PeriodInputDto)
  periods!: PeriodInputDto[];
}
