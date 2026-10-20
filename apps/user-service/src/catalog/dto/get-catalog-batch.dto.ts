import { IsUUID } from 'class-validator';
import { GetCatalogBatchQuery } from '@xconnect/contracts';

export class GetCatalogBatchDto implements Omit<GetCatalogBatchQuery, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  id!: string;
}
