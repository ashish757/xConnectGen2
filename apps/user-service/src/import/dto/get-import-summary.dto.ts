import { IsNotEmpty, IsUUID } from 'class-validator';
import { GetImportSummaryQuery } from '@xconnect/contracts';

export class GetImportSummaryDto implements Omit<GetImportSummaryQuery, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;
}
