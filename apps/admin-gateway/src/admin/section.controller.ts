import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ActorContext,
  GetBatchPartitionsResponse,
  ListBatchSectionsResponse,
  SERVICES,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  GetBatchPartitionsQueryDto,
  ListBatchSectionsQueryDto,
  SetBatchSectionsDto,
} from './dto/section.dto';

@Controller('admin')
export class SectionController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post('sections')
  async setSections(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetBatchSectionsDto,
  ): Promise<{ success: boolean; assignedCount: number; unassignedCount: number }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send(USER_CATALOG_PATTERNS.SECTIONS.SET_BATCH, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('batches/:batchId/sections')
  async setBatchSections(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() body: Omit<SetBatchSectionsDto, 'batchId'>,
  ): Promise<{ success: boolean; assignedCount: number; unassignedCount: number }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send(USER_CATALOG_PATTERNS.SECTIONS.SET_BATCH, {
          ...body,
          batchId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('sections')
  async listSections(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListBatchSectionsQueryDto,
  ): Promise<ListBatchSectionsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ListBatchSectionsResponse>(
          USER_CATALOG_PATTERNS.SECTIONS.LIST_BATCH,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('batches/:batchId/sections')
  async listSectionsForBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Query('partition') partition: string,
  ): Promise<ListBatchSectionsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ListBatchSectionsResponse>(
          USER_CATALOG_PATTERNS.SECTIONS.LIST_BATCH,
          {
            batchId,
            partition,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('sections/partitions')
  async getPartitions(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetBatchPartitionsQueryDto,
  ): Promise<GetBatchPartitionsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<GetBatchPartitionsResponse>(
          USER_CATALOG_PATTERNS.SECTIONS.GET_PARTITIONS,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('batches/:batchId/partitions')
  async getPartitionsForBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchId', ParseUUIDPipe) batchId: string,
  ): Promise<GetBatchPartitionsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<GetBatchPartitionsResponse>(
          USER_CATALOG_PATTERNS.SECTIONS.GET_PARTITIONS,
          {
            batchId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
