import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  GetBatchPartitionsQuery,
  GetBatchPartitionsResponse,
  ListBatchSectionsQuery,
  ListBatchSectionsResponse,
  SetBatchSectionsPayload,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { SectionService } from './section.service';

@Controller()
export class SectionController {
  constructor(private readonly sectionService: SectionService) {}

  @MessagePattern(USER_CATALOG_PATTERNS.SECTIONS.SET_BATCH)
  async setBatchSections(
    @Payload() payload: SetBatchSectionsPayload,
  ): Promise<{
    success: boolean;
    assignedCount: number;
    unassignedCount: number;
  }> {
    return this.sectionService.setBatchSections(payload);
  }

  @MessagePattern(USER_CATALOG_PATTERNS.SECTIONS.LIST_BATCH)
  async listBatchSections(
    @Payload() query: ListBatchSectionsQuery,
  ): Promise<ListBatchSectionsResponse> {
    return this.sectionService.listBatchSections(query);
  }

  @MessagePattern(USER_CATALOG_PATTERNS.SECTIONS.GET_PARTITIONS)
  async getBatchPartitions(
    @Payload() query: GetBatchPartitionsQuery,
  ): Promise<GetBatchPartitionsResponse> {
    return this.sectionService.getBatchPartitions(query);
  }
}
