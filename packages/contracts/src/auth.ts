// Message Patterns
export const AUTH_PATTERNS = {
  CREDENTIAL: {
    CREATE: 'auth.credential.create',
    SET_STATUS: 'auth.credential.set-status',
    RESET_PASSWORD: 'auth.credential.reset-password',
    VERIFY: 'auth.credentials.verify',
  },
  CREDENTIALS: {
    VERIFY: 'auth.credentials.verify',
  },
  PASSWORD: {
    CHANGE: 'auth.password.change',
  },
} as const;

export const AUTH_MESSAGES = AUTH_PATTERNS;

// Shared Enums
export enum Role {
  STUDENT = 'STUDENT',
  TEACHER = 'TEACHER',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum CredentialStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

// Payload & Response Interfaces
export interface CreateCredentialInput {
  userId: string;
  loginIdentifier: string;
  role: Role;
  initialPassword: string;
  mustResetPassword?: boolean;
}

export interface CredentialResponse {
  id: string;
  userId: string;
  loginIdentifier: string;
  role: Role;
  mustResetPassword: boolean;
  status: CredentialStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SetCredentialStatusInput {
  userId: string;
  status: CredentialStatus;
}

export interface ResetPasswordInput {
  userId: string;
  temporaryPassword: string;
}

export interface VerifyCredentialsInput {
  identifier: string;
  password: string;
}

export interface VerifyCredentialsResponse {
  userId: string;
  role: Role;
  mustResetPassword: boolean;
}

export interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResponse {
  userId: string;
  mustResetPassword: boolean;
}
