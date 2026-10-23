import { IsEnum, IsNotEmpty, IsUUID } from 'class-validator';
import { ClusterStatus, SetClusterStatusInput } from '@xconnect/contracts';

export class SetClusterStatusDto implements Omit<SetClusterStatusInput, 'actor'> {
  @IsUUID('4', { message: 'id must be a valid UUID' })
  @IsNotEmpty()
  id!: string;

  @IsEnum(ClusterStatus)
  @IsNotEmpty()
  status!: ClusterStatus;
}
