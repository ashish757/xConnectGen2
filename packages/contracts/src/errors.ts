export enum ErrorCode {
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT = 'CONFLICT',
  VALIDATION_FAILED = 'VALIDATION_FAILED',
  FORBIDDEN = 'FORBIDDEN',
  AUTHENTICATION_FAILED = 'AUTHENTICATION_FAILED',
  INTERNAL = 'INTERNAL',
}

export interface RpcErrorPayload {
  code: ErrorCode;
  message: string;
  details?: unknown;
}
