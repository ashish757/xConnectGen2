import { IsNotEmpty, IsUUID } from 'class-validator';
import { GetImportJobQuery } from '@xconnect/contracts';

export class GetImportJobDto implements Omit<GetImportJobQuery, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;
}
