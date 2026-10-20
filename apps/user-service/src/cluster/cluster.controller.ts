import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ClusterResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { ClusterService } from './cluster.service';
import { CreateClusterDto } from './dto/create-cluster.dto';
import { UpdateClusterDto } from './dto/update-cluster.dto';
import { ListClustersDto } from './dto/list-clusters.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';

@Controller()
export class ClusterController {
  constructor(private readonly clusterService: ClusterService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.CREATE)
  async create(@Payload() dto: CreateClusterDto): Promise<ClusterResponse> {
    return this.clusterService.create(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.UPDATE)
  async update(@Payload() dto: UpdateClusterDto): Promise<ClusterResponse> {
    return this.clusterService.update(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.GET)
  async get(@Payload() dto: GetByIdDto): Promise<ClusterResponse> {
    return this.clusterService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.CLUSTER.LIST)
  async list(
    @Payload() dto: ListClustersDto,
  ): Promise<PaginatedResult<ClusterResponse>> {
    return this.clusterService.list(dto);
  }
}
