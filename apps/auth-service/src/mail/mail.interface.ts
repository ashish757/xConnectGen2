export interface MailProvider {
  send(to: string, subject: string, body: string): Promise<void>;
}

export const MAIL_PROVIDER = 'MAIL_PROVIDER';
