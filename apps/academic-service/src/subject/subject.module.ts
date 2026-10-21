import { Module } from '@nestjs/common';
import { SubjectService } from './subject.service';
import { SubjectAdminController } from './subject-admin.controller';

@Module({
  controllers: [SubjectAdminController],
  providers: [SubjectService],
  exports: [SubjectService],
})
export class SubjectModule {}
