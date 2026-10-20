import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import { CreateClusterInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class CreateClusterDto implements Omit<CreateClusterInput, 'actor'> {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  year!: number;

  @Trim()
  @IsString()
  @IsNotEmpty()
  name!: string;
}
