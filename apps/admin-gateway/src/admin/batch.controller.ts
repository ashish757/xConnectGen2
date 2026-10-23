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
  BatchResponse,
  PaginatedResult,
  SERVICES,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateBatchDto,
  ListBatchesQueryDto,
  SetBatchStatusDto,
  UpdateBatchDto,
} from './dto/batch.dto';

@Controller('admin/batches')
export class BatchController {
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
    @Body() dto: CreateBatchDto,
  ): Promise<BatchResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<BatchResponse>(USER_ADMIN_PATTERNS.BATCH.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListBatchesQueryDto,
  ): Promise<PaginatedResult<BatchResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<PaginatedResult<BatchResponse>>(
          USER_ADMIN_PATTERNS.BATCH.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('structure-check')
  async structureCheck(): Promise<any> {
    return firstValueFrom(
      this.userClient
        .send<any>(USER_ADMIN_PATTERNS.BATCH.STRUCTURE_CHECK, {})
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BatchResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<BatchResponse>(USER_ADMIN_PATTERNS.BATCH.GET, {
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
    @Body() dto: UpdateBatchDto,
  ): Promise<BatchResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<BatchResponse>(USER_ADMIN_PATTERNS.BATCH.UPDATE, {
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
    @Body() dto: SetBatchStatusDto,
  ): Promise<BatchResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<BatchResponse>(USER_ADMIN_PATTERNS.BATCH.SET_STATUS, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
