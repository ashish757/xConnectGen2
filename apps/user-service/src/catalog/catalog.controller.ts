import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CatalogBatchDetail,
  CatalogBatchItem,
  CatalogFiltersResponse,
  PaginatedResult,
  Role,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { CatalogService } from './catalog.service';
import { ListCatalogBatchesDto } from './dto/list-catalog-batches.dto';
import { GetCatalogBatchDto } from './dto/get-catalog-batch.dto';
import { AllowedRoles } from '../common/decorators';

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

  @MessagePattern(USER_CATALOG_PATTERNS.FILTERS.GET)
  async getFilters(): Promise<CatalogFiltersResponse> {
    return this.catalogService.getFilters();
  }
}
