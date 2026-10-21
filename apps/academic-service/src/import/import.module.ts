import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { ClockModule } from '../clock/clock.module';
import { BellScheduleModule } from '../bell-schedule/bell-schedule.module';
import { LectureModule } from '../lecture/lecture.module';
import { ImportParserService } from './import-parser.service';
import { ImportValidatorService } from './import-validator.service';
import { ImportCleanupService } from './import-cleanup.service';
import { ImportService } from './import.service';
import { ImportAdminController } from './import-admin.controller';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    ClockModule,
    BellScheduleModule,
    forwardRef(() => LectureModule),
  ],
  controllers: [ImportAdminController],
  providers: [
    ImportParserService,
    ImportValidatorService,
    ImportCleanupService,
    ImportService,
  ],
  exports: [ImportService],
})
export class ImportModule {}
