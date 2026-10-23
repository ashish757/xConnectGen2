import { ArrayNotEmpty, IsArray, IsNotEmpty, IsUUID } from 'class-validator';

export class SetGroupSubjectsDto {
  @IsArray()
  @IsUUID('4', { each: true, message: 'Each subjectId must be a valid UUID' })
  subjectIds!: string[];
}

export class AddGroupSubjectDto {
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  @IsNotEmpty()
  batchGroupId!: string;

  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  @IsNotEmpty()
  subjectId!: string;
}

export class SwapGroupSubjectsDto {
  @IsUUID('4', { message: 'group1Id must be a valid UUID' })
  @IsNotEmpty()
  group1Id!: string;

  @IsUUID('4', { message: 'group2Id must be a valid UUID' })
  @IsNotEmpty()
  group2Id!: string;
}
