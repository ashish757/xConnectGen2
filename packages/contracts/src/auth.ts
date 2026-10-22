// Message Patterns
export const AUTH_PATTERNS = {
  LOGIN: 'auth.login',
  TOKEN: {
    REFRESH: 'auth.token.refresh',
  },
  LOGOUT: 'auth.logout',
  LOGOUT_ALL: 'auth.logout-all',
  CREDENTIAL: {
    CREATE: 'auth.credential.create',
    SET_STATUS: 'auth.credential.set-status',
    RESET_PASSWORD: 'auth.credential.reset-password',
    VERIFY: 'auth.credentials.verify',
    UPDATE_RECOVERY_EMAIL: 'auth.credential.update-recovery-email',
    UPDATE_IDENTIFIER: 'auth.credential.update-identifier',
  },
  CREDENTIALS: {
    VERIFY: 'auth.credentials.verify',
  },
  PASSWORD: {
    CHANGE: 'auth.password.change',
    FORGOT: {
      REQUEST: 'auth.password.forgot.request',
      RESET: 'auth.password.forgot.reset',
    },
  },
  SECURITY_EVENT: {
    RECORD: 'auth.security-event.record',
    LIST: 'auth.security-event.list',
    GET_SUMMARY: 'auth.security-event.summary',
    PURGE: 'auth.security-event.purge',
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

export enum RevokeReason {
  LOGOUT = 'LOGOUT',
  ROTATED_REUSE_DETECTED = 'ROTATED_REUSE_DETECTED',
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  ADMIN = 'ADMIN',
  EXPIRED = 'EXPIRED',
}

export enum TokenScope {
  FULL = 'full',
  PASSWORD_CHANGE = 'password-change',
}

export type SessionProfile = 'default' | 'admin';

export enum SessionProfileEnum {
  DEFAULT = 'default',
  ADMIN = 'admin',
}

export const TOKEN_AUDIENCE = {
  DEFAULT: 'xconnect',
  ADMIN: 'xconnect-admin',
} as const;

/**
 * Access token audience claims:
 * - 'xconnect' (TOKEN_AUDIENCE.DEFAULT): used for the 'default' session profile (public gateway, students, teachers).
 * - 'xconnect-admin' (TOKEN_AUDIENCE.ADMIN): used for the 'admin' session profile (admin gateway, super admins).
 */
export interface AccessTokenClaims {
  iss: string;
  aud: string;
  sub: string;
  role: Role;
  scope: 'full' | 'password-change' | TokenScope;
  iat: number;
  exp: number;
  jti: string;
}

// User object inside token responses
export interface AuthUser {
  userId: string;
  role: Role;
  mustResetPassword: boolean;
}

// Token Response shape
export interface AuthTokensResponse {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: AuthUser;
}

export interface ActorContext {
  userId: string;
  role: Role;
}

// Payload & Response Interfaces
export interface LoginInput {
  identifier: string;
  password: string;
  userAgent?: string;
  allowedRoles?: Role[];
  sessionProfile?: SessionProfile;
}

export interface RefreshTokenInput {
  refreshToken: string;
  userAgent?: string;
}

export interface LogoutInput {
  refreshToken: string;
}

export interface LogoutAllInput {
  userId: string;
}

export interface CreateCredentialInput {
  userId: string;
  loginIdentifier: string;
  role: Role;
  initialPassword: string;
  mustResetPassword?: boolean;
  recoveryEmail?: string;
}

export interface UpdateRecoveryEmailInput {
  userId: string;
  recoveryEmail?: string;
}

export interface UpdateIdentifierInput {
  userId: string;
  loginIdentifier: string;
}

export interface ForgotPasswordRequestInput {
  identifier: string;
  allowedRoles?: Role[];
}

export interface ForgotPasswordResetInput {
  identifier: string;
  otp: string;
  newPassword: string;
  allowedRoles?: Role[];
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

export enum SecurityEventType {
  LOGIN_SUCCESS = 'LOGIN_SUCCESS',
  LOGIN_FAILURE = 'LOGIN_FAILURE',
  ACCOUNT_LOCKOUT = 'ACCOUNT_LOCKOUT',
  REFRESH_REUSE_DETECTED = 'REFRESH_REUSE_DETECTED',
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  PASSWORD_RESET_REQUESTED = 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_COMPLETED = 'PASSWORD_RESET_COMPLETED',
  SESSION_REVOKED = 'SESSION_REVOKED',
  SESSIONS_REVOKED_ALL = 'SESSIONS_REVOKED_ALL',
}

export interface SecurityEventItem {
  id: string;
  eventType: SecurityEventType;
  userId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, any> | null;
  createdAt: string;
}

export interface RecordSecurityEventInput {
  eventType: SecurityEventType;
  userId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, any> | null;
}

export interface ListSecurityEventsInput {
  eventType?: SecurityEventType;
  userId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

export interface ListSecurityEventsResponse {
  total: number;
  page: number;
  pageSize: number;
  items: SecurityEventItem[];
}

export interface SecurityEventsSummaryResponse {
  loginSuccessCount: number;
  loginFailureCount: number;
  lockoutCount: number;
  refreshReuseCount: number;
  passwordChangedCount: number;
  recentEvents: SecurityEventItem[];
}
