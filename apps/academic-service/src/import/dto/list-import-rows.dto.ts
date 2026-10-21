import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsUUID, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ImportRowStatus, ListImportRowsQuery } from '@xconnect/contracts';

export class ListImportRowsDto implements Omit<ListImportRowsQuery, 'actor'> {
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsOptional()
  @IsEnum(ImportRowStatus)
  status?: ImportRowStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number = 50;
}
