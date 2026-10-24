import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  CatalogBatchDetail,
  CatalogBatchItem,
  CatalogBatchGroupsByIdsResponse,
  CatalogFiltersResponse,
  CatalogRosterResponse,
  CatalogTeachersByIdsResponse,
  CatalogTeachersByShortCodesResponse,
  PaginatedResult,
  Role,
  StudentMeResponse,
  StudentProfileDetail,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { CatalogService } from './catalog.service';
import { ListCatalogBatchesDto } from './dto/list-catalog-batches.dto';
import { GetCatalogBatchDto } from './dto/get-catalog-batch.dto';
import { GetStudentProfileDto } from './dto/get-student-profile.dto';
import { GetBatchStudentsDto } from './dto/get-batch-students.dto';
import { GetCatalogRosterDto } from './dto/get-catalog-roster.dto';
import { GetTeachersByIdsDto } from './dto/get-teachers-by-ids.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @MessagePattern(USER_CATALOG_PATTERNS.BATCHES.LIST)
  async listBatches(
    @Payload() dto: ListCatalogBatchesDto,
  ): Promise<PaginatedResult<CatalogBatchItem>> {
    return this.catalogService.listBatches(dto);
  }

  @MessagePattern(USER_CATALOG_PATTERNS.BATCHES.GET)
  async getBatch(
    @Payload() dto: GetCatalogBatchDto,
  ): Promise<CatalogBatchDetail> {
    return this.catalogService.getBatch(dto.id);
  }

  @MessagePattern(USER_CATALOG_PATTERNS.BATCHES.GET_STUDENTS)
  async getBatchStudents(
    @Payload() dto: GetBatchStudentsDto,
  ) {
    return this.catalogService.getBatchStudents(dto.batchId);
  }

  @MessagePattern(USER_CATALOG_PATTERNS.FILTERS.GET)
  async getFilters(): Promise<CatalogFiltersResponse> {
    return this.catalogService.getFilters();
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.BRANCHES.LIST)
  async listBranches() {
    return this.catalogService.listBranches();
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.DEPARTMENTS.LIST)
  async listDepartments() {
    return this.catalogService.listDepartments();
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.DEPARTMENTS.BY_IDS)
  async getDepartmentsByIds(@Payload() payload: { departmentIds: string[] }) {
    return this.catalogService.getDepartmentsByIds(payload.departmentIds);
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.BATCH_GROUPS.LIST)
  async listBatchGroups(@Payload() payload?: { branchId?: string }) {
    return this.catalogService.listBatchGroups(payload?.branchId);
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.BATCH_GROUPS.BY_IDS)
  async getBatchGroupsByIds(
    @Payload() payload: { ids: string[] },
  ): Promise<CatalogBatchGroupsByIdsResponse> {
    return this.catalogService.getBatchGroupsByIds(payload.ids || []);
  }

  @AllowedRoles(Role.STUDENT, Role.TEACHER, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.STUDENTS.GET_PROFILE)
  async getStudentProfile(
    @Payload() dto: GetStudentProfileDto,
  ): Promise<StudentProfileDetail> {
    return this.catalogService.getStudentProfile(dto.studentId);
  }

  @AllowedRoles(Role.TEACHER, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.ROSTER.GET)
  async getRoster(
    @Payload() dto: GetCatalogRosterDto,
  ): Promise<CatalogRosterResponse> {
    return this.catalogService.getRoster(dto);
  }

  @AllowedRoles(Role.STUDENT)
  @MessagePattern(USER_CATALOG_PATTERNS.STUDENT.ME)
  async getStudentMe(
    @Actor() actor: ActorContext,
  ): Promise<StudentMeResponse> {
    return this.catalogService.getStudentMe(actor.userId);
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.TEACHERS.BY_IDS)
  async getTeachersByIds(
    @Payload() dto: GetTeachersByIdsDto,
  ): Promise<CatalogTeachersByIdsResponse> {
    return this.catalogService.getTeachersByIds(dto.teacherIds);
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(USER_CATALOG_PATTERNS.TEACHERS.BY_SHORT_CODES)
  async getTeachersByShortCodes(
    @Payload() dto: { shortCodes: string[] },
  ): Promise<CatalogTeachersByShortCodesResponse> {
    return this.catalogService.getTeachersByShortCodes(dto.shortCodes);
  }
}

