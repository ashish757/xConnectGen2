import { IsNotEmpty, IsString } from 'class-validator';
import { CreateDepartmentInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateDepartmentDto implements Omit<CreateDepartmentInput, 'actor'> {
  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  code!: string;
}
