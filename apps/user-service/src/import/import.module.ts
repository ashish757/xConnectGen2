import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '../prisma/prisma.module';
import { StudentModule } from '../student/student.module';
import { ImportCleanupService } from './import-cleanup.service';
import { ImportParserService } from './import-parser.service';
import { ImportValidatorService } from './import-validator.service';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';

@Module({
  imports: [PrismaModule, StudentModule, ScheduleModule.forRoot()],
  controllers: [ImportController],
  providers: [
    ImportService,
    ImportParserService,
    ImportValidatorService,
    ImportCleanupService,
  ],
  exports: [ImportService],
})
export class ImportModule {}
