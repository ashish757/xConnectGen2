import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { ReportType } from '@xconnect/contracts';

export class ExportReportDto {
  @IsNotEmpty()
  @IsEnum(ReportType)
  reportType!: ReportType;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate must be YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'endDate must be YYYY-MM-DD' })
  endDate?: string;

  @IsOptional()
  @IsString()
  batchId?: string;

  @IsOptional()
  @IsString()
  subjectCode?: string;

  @IsOptional()
  @IsString()
  teacherId?: string;
}
