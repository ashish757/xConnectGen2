import { Injectable, Logger } from '@nestjs/common';
import { MailProvider } from './mail.interface';

@Injectable()
export class ConsoleMailProvider implements MailProvider {
  private readonly logger = new Logger(ConsoleMailProvider.name);

  async send(to: string, subject: string, body: string): Promise<void> {
    if (process.env.NODE_ENV !== 'development') {
      this.logger.error('ConsoleMailProvider is only allowed when NODE_ENV is development');
      throw new Error('ConsoleMailProvider is only allowed when NODE_ENV is development');
    }

    // Print the email to the terminal including the OTP, only in development
    console.log('\n======================== [MAIL: CONSOLE] ========================');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Body:\n${body}`);
    console.log('=================================================================\n');
  }
}
