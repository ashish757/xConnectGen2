import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { CreateBatchGroupInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBatchGroupDto implements Omit<CreateBatchGroupInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsUUID('4', { message: 'branchId must be a valid UUID' })
  branchId?: string;
}
