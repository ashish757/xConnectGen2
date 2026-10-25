export const SERVICES = {
  GATEWAY: 'gateway',
  AUTH: 'auth-service',
  USER: 'user-service',
  QUIZ: 'quiz-service',
  ACADEMIC: 'academic-service',
} as const;

export const SERVICE_NAMES = SERVICES;

export type ServiceName = (typeof SERVICES)[keyof typeof SERVICES];

export const HEALTH_PATTERNS = {
  PING: 'health.ping',
} as const;

export const HEALTH_PING = HEALTH_PATTERNS.PING;
export const HEALTH_MESSAGE = HEALTH_PATTERNS.PING;
export const HEALTH_MESSAGE_PATTERN = HEALTH_PATTERNS.PING;

export const HEALTH_STATUS = {
  OK: 'ok',
} as const;

export const HEALTH_STATUS_OK = HEALTH_STATUS.OK;

export type HealthStatus = (typeof HEALTH_STATUS)[keyof typeof HEALTH_STATUS];

export interface HealthResponse {
  service: string;
  status: HealthStatus | string;
  timestamp: string;
}

export * from './admin';
export * from './auth';
export * from './catalog';
export * from './errors';
export * from './quiz';
export * from './academic';
export * from './attendance';
export * from './timing';
export * from './bank';