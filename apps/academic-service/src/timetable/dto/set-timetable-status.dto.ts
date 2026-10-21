import { IsEnum, IsUUID } from 'class-validator';
import { TimetableStatus } from '@xconnect/contracts';

export class SetTimetableStatusDto {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;

  @IsEnum(TimetableStatus, { message: 'status must be DRAFT, ACTIVE, or ARCHIVED' })
  status!: TimetableStatus;
}
