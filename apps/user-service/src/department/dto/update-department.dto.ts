import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { UpdateDepartmentInput } from '@xconnect/contracts';
import { Trim } from '../../common/transformers';

export class UpdateDepartmentDto implements Omit<UpdateDepartmentInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  code?: string;
}
