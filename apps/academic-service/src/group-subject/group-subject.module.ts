import { Module } from '@nestjs/common';
import { GroupSubjectService } from './group-subject.service';
import { GroupSubjectAdminController } from './group-subject-admin.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [GroupSubjectAdminController],
  providers: [GroupSubjectService],
  exports: [GroupSubjectService],
})
export class GroupSubjectModule {}
