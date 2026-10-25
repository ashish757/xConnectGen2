import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { BankController } from './bank.controller';
import { BankService } from './bank.service';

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
  controllers: [BankController],
  providers: [BankService],
  exports: [BankService],
})
export class BankModule {}
