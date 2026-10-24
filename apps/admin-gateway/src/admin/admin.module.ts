import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { BatchController } from './batch.controller';
import { BatchGroupController } from './batch-group.controller';
import { BranchController } from './branch.controller';
import { ClusterController } from './cluster.controller';
import { DepartmentController } from './department.controller';
import { StudentController } from './student.controller';
import { TeacherController } from './teacher.controller';
import { ImportController } from './import.controller';
import { AuditController } from './audit.controller';
import { AdminQuizController } from './admin-quiz.controller';

import { SubjectController } from './subject.controller';
import { DaySettingsController } from './day-settings.controller';
import { GroupSubjectController } from './group-subject.controller';
import { TimetableController } from './timetable.controller';
import { LectureController } from './lecture.controller';
import { CalendarController } from './calendar.controller';
import { AcademicImportController } from './academic-import.controller';
import { AcademicAuditController } from './academic-audit.controller';
import { AttendanceController } from './attendance.controller';
import { ReportController } from './report.controller';
import { SecurityEventController } from './security-event.controller';
import { SectionController } from './section.controller';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: SERVICES.USER,
        transport: Transport.TCP,
        options: {
          host: process.env.USER_HOST || '127.0.0.1',
          port: process.env.USER_PORT
            ? parseInt(process.env.USER_PORT, 10)
            : 4002,
        },
      },
    ]),
  ],
  controllers: [
    DepartmentController,
    BranchController,
    ClusterController,
    BatchController,
    BatchGroupController,
    StudentController,
    TeacherController,
    ImportController,
    AuditController,
    AdminQuizController,
    SubjectController,
    DaySettingsController,
    GroupSubjectController,
    TimetableController,
    LectureController,
    CalendarController,
    AcademicImportController,
    AcademicAuditController,
    AttendanceController,
    ReportController,
    SecurityEventController,
    SectionController,
  ],
})
export class AdminModule {}
