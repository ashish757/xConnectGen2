import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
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
  @IsInt()
  @Min(1)
  @Max(4)
  year?: number;
}
