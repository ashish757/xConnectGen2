import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ClockModule } from './clock/clock.module';
import { AuditModule } from './audit/audit.module';
import { SubjectModule } from './subject/subject.module';
import { DaySettingsModule } from './day-settings/day-settings.module';
import { GroupSubjectModule } from './group-subject/group-subject.module';
import { TimetableModule } from './timetable/timetable.module';
import { LectureModule } from './lecture/lecture.module';
import { CalendarDayModule } from './calendar-day/calendar-day.module';
import { OverrideModule } from './override/override.module';
import { ImportModule } from './import/import.module';
import { CatalogModule } from './catalog/catalog.module';
import { AttendanceModule } from './attendance/attendance.module';
import { AdminOnlyGuard, AllowedRolesGuard } from './common/guards';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ClientsModule.register({
      isGlobal: true,
      clients: [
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
        {
          name: SERVICES.QUIZ,
          transport: Transport.TCP,
          options: {
            host: process.env.QUIZ_HOST || '127.0.0.1',
            port: process.env.QUIZ_PORT
              ? parseInt(process.env.QUIZ_PORT, 10)
              : 4003,
          },
        },
      ],
    }),
    PrismaModule,
    ClockModule,
    AuditModule,
    SubjectModule,
    DaySettingsModule,
    GroupSubjectModule,
    TimetableModule,
    CalendarDayModule,
    LectureModule,
    OverrideModule,
    ImportModule,
    CatalogModule,
    AttendanceModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AdminOnlyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AllowedRolesGuard,
    },
  ],
})
export class AppModule {}
