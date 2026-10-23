import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { CreateBranchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBranchDto implements Omit<CreateBranchInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsUUID()
  homeDepartmentId?: string;
}
