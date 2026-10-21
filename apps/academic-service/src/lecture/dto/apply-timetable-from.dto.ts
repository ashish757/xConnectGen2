import { IsUUID, Matches } from 'class-validator';

export class ApplyTimetableFromDto {
  @IsUUID('4', { message: 'timetableId must be a valid UUID' })
  timetableId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be in YYYY-MM-DD format' })
  fromDate!: string;
}
