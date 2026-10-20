import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { DepartmentModule } from './department/department.module';
import { ClusterModule } from './cluster/cluster.module';
import { BatchModule } from './batch/batch.module';
import { StudentModule } from './student/student.module';
import { TeacherModule } from './teacher/teacher.module';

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
    ClusterModule,
    BatchModule,
    StudentModule,
    TeacherModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
