import { Module } from '@nestjs/common';
import { BatchGroupService } from './batch-group.service';
import { BatchGroupController } from './batch-group.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [BatchGroupService],
  controllers: [BatchGroupController],
  exports: [BatchGroupService],
})
export class BatchGroupModule {}
