import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ListSubjectsResponse,
  SubjectResponse,
} from '@xconnect/contracts';
import { SubjectService } from './subject.service';
import { CreateSubjectDto } from './dto/create-subject.dto';
import { ListSubjectsDto } from './dto/list-subjects.dto';
import { GetSubjectDto } from './dto/get-subject.dto';
import { UpdateSubjectDto } from './dto/update-subject.dto';
import { SetSubjectActiveDto } from './dto/set-subject-active.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class SubjectAdminController {
  constructor(private readonly subjectService: SubjectService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SUBJECT.CREATE)
  async create(
    @Payload() dto: CreateSubjectDto,
    @Actor() actor: ActorContext,
  ): Promise<SubjectResponse> {
    return this.subjectService.create({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SUBJECT.LIST)
  async list(
    @Payload() dto: ListSubjectsDto,
    @Actor() actor: ActorContext,
  ): Promise<ListSubjectsResponse> {
    return this.subjectService.list({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SUBJECT.GET)
  async get(
    @Payload() dto: GetSubjectDto,
    @Actor() actor: ActorContext,
  ): Promise<SubjectResponse> {
    return this.subjectService.get({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SUBJECT.UPDATE)
  async update(
    @Payload() dto: UpdateSubjectDto,
    @Actor() actor: ActorContext,
  ): Promise<SubjectResponse> {
    return this.subjectService.update({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SUBJECT.SET_ACTIVE)
  async setActive(
    @Payload() dto: SetSubjectActiveDto,
    @Actor() actor: ActorContext,
  ): Promise<SubjectResponse> {
    return this.subjectService.setActive({ ...dto, actor });
  }
}
