import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';
import { SweeperService } from './sweeper.service';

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
      {
        name: SERVICES.ACADEMIC,
        transport: Transport.TCP,
        options: {
          host: process.env.ACADEMIC_HOST || '127.0.0.1',
          port: process.env.ACADEMIC_PORT
            ? parseInt(process.env.ACADEMIC_PORT, 10)
            : 4004,
        },
      },
    ]),
  ],
  controllers: [QuizController],
  providers: [QuizService, SweeperService],
  exports: [QuizService],
})
export class QuizModule {}
