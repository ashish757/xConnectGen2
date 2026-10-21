import { SetMetadata } from '@nestjs/common';
import { Role } from '@xconnect/contracts';

export const ALLOWED_ROLES_KEY = 'ALLOWED_ROLES';
export const AllowedRoles = (...roles: (Role | string)[]) =>
  SetMetadata(ALLOWED_ROLES_KEY, roles);
