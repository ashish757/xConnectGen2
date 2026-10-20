import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CancelQuizInput } from '@xconnect/contracts';

export class CancelQuizDto implements Omit<CancelQuizInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Cancel reason must not exceed 500 characters' })
  reason?: string;
}
