import { IsNotEmpty, IsUUID } from 'class-validator';
import { RetrieveImportCredentialsInput } from '@xconnect/contracts';

export class RetrieveImportCredentialsDto
  implements Omit<RetrieveImportCredentialsInput, 'actor'>
{
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;
}
