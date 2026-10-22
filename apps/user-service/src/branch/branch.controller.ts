import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  BranchResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { BranchService } from './branch.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { SetBranchStatusDto } from './dto/set-branch-status.dto';
import { ListBranchesDto } from './dto/list-branches.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@Controller()
export class BranchController {
  constructor(private readonly branchService: BranchService) {}

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BRANCH.CREATE)
  async create(
    @Payload() dto: CreateBranchDto,
    @Actor() actor: ActorContext,
  ): Promise<BranchResponse> {
    return this.branchService.create({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BRANCH.UPDATE)
  async update(
    @Payload() dto: UpdateBranchDto,
    @Actor() actor: ActorContext,
  ): Promise<BranchResponse> {
    return this.branchService.update({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BRANCH.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<BranchResponse> {
    return this.branchService.get(dto.id);
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BRANCH.LIST)
  async list(
    @Payload() dto: ListBranchesDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<BranchResponse>> {
    return this.branchService.list({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.BRANCH.SET_STATUS)
  async setStatus(
    @Payload() dto: SetBranchStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<BranchResponse> {
    return this.branchService.setStatus({ ...dto, actor });
  }

  // Catalog route accessible to teachers and clients
  @MessagePattern(USER_CATALOG_PATTERNS.BRANCHES.LIST)
  async listCatalogBranches(
    @Payload() dto: ListBranchesDto,
  ): Promise<PaginatedResult<BranchResponse>> {
    return this.branchService.list({ ...dto, includeInactive: false, actor: undefined as any });
  }
}
