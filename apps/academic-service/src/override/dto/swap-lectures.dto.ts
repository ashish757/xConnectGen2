import { IsOptional, IsString, IsUUID } from 'class-validator';

export class SwapLecturesDto {
  @IsUUID('4', { message: 'lecture1Id must be a valid UUID' })
  lecture1Id!: string;

  @IsUUID('4', { message: 'lecture2Id must be a valid UUID' })
  lecture2Id!: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
