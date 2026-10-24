import { Allow, ArrayNotEmpty, IsArray, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import {
  ActorContext,
  AddGroupSubjectPayload,
  GetGroupSubjectsPayload,
  SetGroupSubjectsPayload,
  SwapGroupSubjectsPayload,
} from '@xconnect/contracts';

export class GetGroupSubjectsDto implements Omit<GetGroupSubjectsPayload, 'actor'> {
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  @IsNotEmpty()
  batchGroupId!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

export class SetGroupSubjectsDto implements Omit<SetGroupSubjectsPayload, 'actor'> {
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  @IsNotEmpty()
  batchGroupId!: string;

  @IsArray()
  @IsUUID('4', { each: true, message: 'Each subjectId must be a valid UUID' })
  subjectIds!: string[];

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

export class AddGroupSubjectDto implements Omit<AddGroupSubjectPayload, 'actor'> {
  @IsUUID('4', { message: 'batchGroupId must be a valid UUID' })
  @IsNotEmpty()
  batchGroupId!: string;

  @IsUUID('4', { message: 'subjectId must be a valid UUID' })
  @IsNotEmpty()
  subjectId!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

export class SwapGroupSubjectsDto implements Omit<SwapGroupSubjectsPayload, 'actor'> {
  @IsUUID('4', { message: 'group1Id must be a valid UUID' })
  @IsNotEmpty()
  group1Id!: string;

  @IsUUID('4', { message: 'group2Id must be a valid UUID' })
  @IsNotEmpty()
  group2Id!: string;

  @IsOptional()
  @Allow()
  actor?: ActorContext;
}

