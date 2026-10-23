import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  ClusterResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { ClusterService } from './cluster.service';
import { CreateClusterDto } from './dto/create-cluster.dto';
import { UpdateClusterDto } from './dto/update-cluster.dto';
import { ListClustersDto } from './dto/list-clusters.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

import { SetClusterStatusDto } from './dto/set-cluster-status.dto';

@AdminOnly()
@Controller()
export class ClusterController {
  constructor(private readonly clusterService: ClusterService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.CREATE)
  async create(
    @Payload() dto: CreateClusterDto,
    @Actor() actor: ActorContext,
  ): Promise<ClusterResponse> {
    return this.clusterService.create({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.UPDATE)
  async update(
    @Payload() dto: UpdateClusterDto,
    @Actor() actor: ActorContext,
  ): Promise<ClusterResponse> {
    return this.clusterService.update({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<ClusterResponse> {
    return this.clusterService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.LIST)
  async list(
    @Payload() dto: ListClustersDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<ClusterResponse>> {
    return this.clusterService.list({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.SET_STATUS)
  async setStatus(
    @Payload() dto: SetClusterStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<ClusterResponse> {
    return this.clusterService.setStatus({ ...dto, actor });
  }
}
