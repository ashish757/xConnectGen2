import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { DepartmentModule } from './department/department.module';
import { BranchModule } from './branch/branch.module';
import { ClusterModule } from './cluster/cluster.module';
import { BatchModule } from './batch/batch.module';
import { BatchGroupModule } from './batch-group/batch-group.module';
import { StudentModule } from './student/student.module';
import { TeacherModule } from './teacher/teacher.module';
import { ImportModule } from './import/import.module';
import { AuditModule } from './audit/audit.module';
import { CatalogModule } from './catalog/catalog.module';
import { LookupModule } from './lookup/lookup.module';
import { SectionModule } from './section/section.module';
import { AdminOnlyGuard, AllowedRolesGuard } from './common/guards';

@Module({
  imports: [
    ClientsModule.register({
      isGlobal: true,
      clients: [
        {
          name: SERVICES.AUTH,
          transport: Transport.TCP,
          options: {
            host: process.env.AUTH_HOST || '127.0.0.1',
            port: process.env.AUTH_PORT
              ? parseInt(process.env.AUTH_PORT, 10)
              : 4001,
          },
        },
      ],
    }),
    PrismaModule,
    DepartmentModule,
    BranchModule,
    ClusterModule,
    BatchModule,
    BatchGroupModule,
    StudentModule,
    TeacherModule,
    ImportModule,
    AuditModule,
    CatalogModule,
    LookupModule,
    SectionModule,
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
