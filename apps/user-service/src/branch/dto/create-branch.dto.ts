import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import { CreateBranchInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateBranchDto implements Omit<CreateBranchInput, 'actor'> {
  @IsInt()
  @Min(1)
  @Max(4)
  year!: number;

  @Trim()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;
}
