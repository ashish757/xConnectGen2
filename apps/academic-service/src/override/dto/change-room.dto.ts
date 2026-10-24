import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ChangeRoomDto {
  @IsUUID('4', { message: 'lectureId must be a valid UUID' })
  lectureId!: string;

  @IsOptional()
  @IsString({ message: 'room must be a string' })
  @MaxLength(20, { message: 'room must not exceed 20 characters' })
  room?: string;

  @IsOptional()
  @IsString({ message: 'roomLabel must be a string' })
  @MaxLength(20, { message: 'roomLabel must not exceed 20 characters' })
  roomLabel?: string;

  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  reason?: string;
}
