import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class BellPeriodItemDto {
  @IsInt()
  @Min(1)
  @Max(12)
  periodNumber!: number;

  @IsString()
  @IsNotEmpty()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'startTime must be in HH:mm format',
  })
  startTime!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, {
    message: 'endTime must be in HH:mm format',
  })
  endTime!: string;

  @IsOptional()
  @IsBoolean()
  lunchAfter?: boolean;
}

export class ReplaceBellScheduleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BellPeriodItemDto)
  periods!: BellPeriodItemDto[];
}

export class CopyBellScheduleDto {
  @IsString()
  @IsNotEmpty()
  sourceGroupId!: string;

  @IsString()
  @IsNotEmpty()
  targetGroupId!: string;
}
