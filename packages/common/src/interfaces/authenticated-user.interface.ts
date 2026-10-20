import { Role, TokenScope } from '@xconnect/contracts';

export interface AuthenticatedUser {
  userId: string;
  role: Role;
  scope: TokenScope | string;
}
