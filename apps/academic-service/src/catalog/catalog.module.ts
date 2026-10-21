import { Module } from '@nestjs/common';
import { SubjectModule } from '../subject/subject.module';
import { BellScheduleModule } from '../bell-schedule/bell-schedule.module';
import { TimetableModule } from '../timetable/timetable.module';
import { LectureModule } from '../lecture/lecture.module';
import { AcademicCatalogController } from './academic-catalog.controller';

@Module({
  imports: [SubjectModule, BellScheduleModule, TimetableModule, LectureModule],
  controllers: [AcademicCatalogController],
})
export class CatalogModule {}

