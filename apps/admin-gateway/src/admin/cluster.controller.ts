import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ActorContext,
  ClusterResponse,
  PaginatedResult,
  SERVICES,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateClusterDto,
  ListClustersQueryDto,
  SetClusterStatusDto,
  UpdateClusterDto,
} from './dto/cluster.dto';

@Controller('admin/clusters')
export class ClusterController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateClusterDto,
  ): Promise<ClusterResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ClusterResponse>(USER_ADMIN_PATTERNS.CLUSTER.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListClustersQueryDto,
  ): Promise<PaginatedResult<ClusterResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<PaginatedResult<ClusterResponse>>(
          USER_ADMIN_PATTERNS.CLUSTER.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClusterResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ClusterResponse>(USER_ADMIN_PATTERNS.CLUSTER.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClusterDto,
  ): Promise<ClusterResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ClusterResponse>(USER_ADMIN_PATTERNS.CLUSTER.UPDATE, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/status')
  async setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetClusterStatusDto,
  ): Promise<ClusterResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ClusterResponse>(USER_ADMIN_PATTERNS.CLUSTER.SET_STATUS, {
          id,
          status: dto.status,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
