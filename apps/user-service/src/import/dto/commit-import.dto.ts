import { IsBoolean, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import { CommitImportInput } from '@xconnect/contracts';

export class CommitImportDto implements Omit<CommitImportInput, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsOptional()
  @IsBoolean()
  skipErrorRows?: boolean;
}
