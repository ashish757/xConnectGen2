import { IsUUID } from 'class-validator';
import { GetCatalogBatchStudentsQuery } from '@xconnect/contracts';

export class GetBatchStudentsDto implements Omit<GetCatalogBatchStudentsQuery, 'actor'> {
  @IsUUID('4', { message: 'batchId must be a valid UUID' })
  batchId!: string;
}
