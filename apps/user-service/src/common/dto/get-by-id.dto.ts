import { IsNotEmpty, IsUUID } from 'class-validator';
import { GetByIdQuery } from '@xconnect/contracts';

export class GetByIdDto implements GetByIdQuery {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;
}
