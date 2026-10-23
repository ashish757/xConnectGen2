import { IsNotEmpty, IsString } from 'class-validator';

export class CopyBellScheduleDto {
  @IsNotEmpty({ message: 'sourceGroupId is required' })
  @IsString()
  sourceGroupId!: string;

  @IsNotEmpty({ message: 'targetGroupId is required' })
  @IsString()
  targetGroupId!: string;
}
