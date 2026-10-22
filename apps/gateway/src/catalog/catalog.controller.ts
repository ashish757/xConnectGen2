import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  CatalogBatchDetail,
  CatalogBatchItem,
  CatalogFiltersResponse,
  PaginatedResult,
  Role,
} from '@xconnect/contracts';
import { CatalogService } from './catalog.service';
import { ListCatalogBatchesQueryDto } from './dto/list-catalog-batches-query.dto';

@Roles(Role.TEACHER)
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('batches')
  async listBatches(
    @Query() query: ListCatalogBatchesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedResult<CatalogBatchItem>> {
    return this.catalogService.listBatches(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('batches/:id')
  async getBatch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CatalogBatchDetail> {
    return this.catalogService.getBatch(id, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('filters')
  async getFilters(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CatalogFiltersResponse> {
    return this.catalogService.getFilters({
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('branches')
  async listBranches(
    @Query('year') year?: number,
  ): Promise<any> {
    return this.catalogService.listBranches(year ? { year: Number(year) } : {});
  }
}
