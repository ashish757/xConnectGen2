import { Allow, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { ActorContext, SubjectType } from '@xconnect/contracts';

export class CreateSubjectDto {
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9_-]+$/, {
    message: 'code must only contain uppercase letters, numbers, underscores, and hyphens',
  })
  code!: string;

  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  shortName?: string;

  @IsOptional()
  @IsEnum(SubjectType)
  type?: SubjectType;

  @IsUUID('4', { message: 'departmentId must be a valid UUID' })
  @IsNotEmpty({ message: 'departmentId is required' })
  departmentId!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

