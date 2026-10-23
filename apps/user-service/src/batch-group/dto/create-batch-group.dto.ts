import { IsNotEmpty, IsString } from 'class-validator';
import { CreateBatchGroupInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBatchGroupDto implements Omit<CreateBatchGroupInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;
}
