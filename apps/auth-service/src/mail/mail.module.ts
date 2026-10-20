import { Module } from '@nestjs/common';
import { ConsoleMailProvider } from './console-mail.provider';
import { MAIL_PROVIDER } from './mail.interface';
import { SmtpMailProvider } from './smtp-mail.provider';

@Module({
  providers: [
    ConsoleMailProvider,
    SmtpMailProvider,
    {
      provide: MAIL_PROVIDER,
      useFactory: (consoleProvider: ConsoleMailProvider, smtpProvider: SmtpMailProvider) => {
        const providerName = (process.env.MAIL_PROVIDER || 'console').toLowerCase();
        if (providerName === 'smtp') {
          return smtpProvider;
        }
        return consoleProvider;
      },
      inject: [ConsoleMailProvider, SmtpMailProvider],
    },
  ],
  exports: [MAIL_PROVIDER],
})
export class MailModule {}
