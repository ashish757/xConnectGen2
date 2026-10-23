import { IsNotEmpty, IsString, IsUUID } from 'class-validator';
import { UpdateBatchGroupInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class UpdateBatchGroupDto implements Omit<UpdateBatchGroupInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;
}
