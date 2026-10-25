import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { BankGatewayController } from './bank.controller';
import { BankGatewayService } from './bank.service';

@Module({
  imports: [
    ClientsModule.register([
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
  controllers: [BankGatewayController],
  providers: [BankGatewayService],
  exports: [BankGatewayService],
})
export class BankGatewayModule {}
