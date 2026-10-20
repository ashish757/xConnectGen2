import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { DepartmentModule } from './department/department.module';
import { ClusterModule } from './cluster/cluster.module';
import { BatchModule } from './batch/batch.module';
import { StudentModule } from './student/student.module';
import { TeacherModule } from './teacher/teacher.module';

@Module({
  imports: [
    PrismaModule,
    DepartmentModule,
    ClusterModule,
    BatchModule,
    StudentModule,
    TeacherModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
