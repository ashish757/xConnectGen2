import { SetMetadata } from '@nestjs/common';

export const ALLOW_PASSWORD_CHANGE_SCOPE_KEY = 'allowPasswordChangeScope';
export const AllowPasswordChangeScope = () =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_SCOPE_KEY, true);
