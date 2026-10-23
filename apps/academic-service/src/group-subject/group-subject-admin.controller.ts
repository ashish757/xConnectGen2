import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  GroupSubjectItem,
  GroupSubjectsGroupView,
  InvalidSlotsReportResponse,
  Role,
} from '@xconnect/contracts';
import { Actor, AllowedRoles } from '../common/decorators';
import { GroupSubjectService } from './group-subject.service';
import {
  AddGroupSubjectDto,
  GetGroupSubjectsDto,
  SetGroupSubjectsDto,
  SwapGroupSubjectsDto,
} from './dto/group-subject.dto';

@AllowedRoles(Role.SUPER_ADMIN)
@Controller()
export class GroupSubjectAdminController {
  constructor(private readonly groupSubjectService: GroupSubjectService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.GET)
  async get(
    @Actor() actor: ActorContext,
    @Payload() dto: GetGroupSubjectsDto,
  ): Promise<GroupSubjectItem[]> {
    return this.groupSubjectService.get({ actor, batchGroupId: dto.batchGroupId });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.LIST_ALL)
  async listAll(): Promise<GroupSubjectsGroupView[]> {
    return this.groupSubjectService.listAll();
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SET)
  async set(
    @Actor() actor: ActorContext,
    @Payload() dto: SetGroupSubjectsDto,
  ): Promise<GroupSubjectItem[]> {
    return this.groupSubjectService.set({
      actor,
      batchGroupId: dto.batchGroupId,
      subjectIds: dto.subjectIds,
    });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.ADD)
  async add(
    @Actor() actor: ActorContext,
    @Payload() dto: AddGroupSubjectDto,
  ): Promise<GroupSubjectItem[]> {
    return this.groupSubjectService.add({
      actor,
      batchGroupId: dto.batchGroupId,
      subjectId: dto.subjectId,
    });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SWAP)
  async swap(
    @Actor() actor: ActorContext,
    @Payload() dto: SwapGroupSubjectsDto,
  ): Promise<{ success: boolean; message: string }> {
    return this.groupSubjectService.swap({
      actor,
      group1Id: dto.group1Id,
      group2Id: dto.group2Id,
    });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.REPORT_INVALID_SLOTS)
  async reportInvalidSlots(): Promise<InvalidSlotsReportResponse> {
    return this.groupSubjectService.reportInvalidSlots();
  }
}
