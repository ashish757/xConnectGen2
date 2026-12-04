import { IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import {
  ImportPlannedAction,
  ImportRowStatus,
  ListImportRowsQuery,
} from '@xconnect/contracts';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListImportRowsDto
  extends PaginationDto
  implements Omit<ListImportRowsQuery, 'actor'>
{
  @IsUUID('4', { message: 'jobId must be a valid UUID' })
  @IsNotEmpty()
  jobId!: string;

  @IsOptional()
  @IsEnum(ImportRowStatus, { message: 'status must be VALID, ERROR, or REMOVED' })
  status?: ImportRowStatus;

  @IsOptional()
  @IsEnum(ImportPlannedAction, { message: 'plannedAction must be INSERT or UPDATE' })
  plannedAction?: ImportPlannedAction;

  @IsOptional()
  @IsString()
  errorCode?: string;

  @IsOptional()
  @IsString()
  errorField?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['rowNumber', 'status', 'plannedAction'])
  sortBy?: 'rowNumber' | 'status' | 'plannedAction';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}
