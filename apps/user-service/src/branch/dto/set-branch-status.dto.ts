import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { BranchStatus, SetBranchStatusInput } from '@xconnect/contracts';

export class SetBranchStatusDto implements Omit<SetBranchStatusInput, 'actor'> {
  @IsUUID()
  @IsNotEmpty()
  id!: string;

  @IsEnum(BranchStatus)
  @IsNotEmpty()
  status!: BranchStatus;
}
