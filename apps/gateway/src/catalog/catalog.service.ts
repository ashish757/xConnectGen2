import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ActorContext,
  CatalogBatchDetail,
  CatalogBatchItem,
  CatalogFiltersResponse,
  PaginatedResult,
  SERVICES,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { ListCatalogBatchesQueryDto } from './dto/list-catalog-batches-query.dto';

@Injectable()
export class CatalogService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async listBatches(
    query: ListCatalogBatchesQueryDto,
    actor: ActorContext,
  ): Promise<PaginatedResult<CatalogBatchItem>> {
    return firstValueFrom(
      this.userClient
        .send<PaginatedResult<CatalogBatchItem>>(
          USER_CATALOG_PATTERNS.BATCHES.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getBatch(id: string, actor: ActorContext): Promise<CatalogBatchDetail> {
    return firstValueFrom(
      this.userClient
        .send<CatalogBatchDetail>(USER_CATALOG_PATTERNS.BATCHES.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getFilters(actor: ActorContext): Promise<CatalogFiltersResponse> {
    return firstValueFrom(
      this.userClient
        .send<CatalogFiltersResponse>(USER_CATALOG_PATTERNS.FILTERS.GET, {
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async listBranches(query: { year?: number }): Promise<any> {
    return firstValueFrom(
      this.userClient
        .send(USER_CATALOG_PATTERNS.BRANCHES.LIST, query)
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
