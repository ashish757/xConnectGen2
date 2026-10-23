import { IsOptional, IsString, IsUUID } from 'class-validator';
import { UpdateBranchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class UpdateBranchDto implements Omit<UpdateBranchInput, 'actor'> {
  @IsUUID()
  id!: string;

  @IsOptional()
  @Trim()
  @IsString()
  name?: string;

  @IsOptional()
  @Trim()
  @IsString()
  code?: string;

  @IsOptional()
  @IsUUID()
  homeDepartmentId?: string | null;
}
