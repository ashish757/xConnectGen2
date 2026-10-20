import { ArgumentsHost, BadRequestException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@xconnect/contracts';
import { GlobalHttpExceptionFilter } from './http-exception.filter';

describe('GlobalHttpExceptionFilter', () => {
  let filter: GlobalHttpExceptionFilter;
  let mockResponse: any;
  let mockRequest: any;
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new GlobalHttpExceptionFilter();
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockRequest = {
      method: 'GET',
      url: '/test',
    };
    mockHost = {
      switchToHttp: () => ({
        getResponse: <T = any>() => mockResponse as T,
        getRequest: <T = any>() => mockRequest as T,
        getNext: jest.fn(),
      }),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
    } as unknown as ArgumentsHost;
  });

  it('maps RxJS TimeoutError to 503 SERVICE_UNAVAILABLE', () => {
    const error = new Error('Timeout has occurred');
    error.name = 'TimeoutError';

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    });
  });

  it('maps ECONNREFUSED error to 503 SERVICE_UNAVAILABLE', () => {
    const error: any = new Error('connect ECONNREFUSED 127.0.0.1:4001');
    error.code = 'ECONNREFUSED';

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    });
  });

  it('maps RPC AUTHENTICATION_FAILED to 401', () => {
    const error = { code: ErrorCode.AUTHENTICATION_FAILED, message: 'Invalid credentials' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.AUTHENTICATION_FAILED,
      message: 'Authentication failed',
    });
  });

  it('maps RPC INVALID_OR_EXPIRED_CODE to 400', () => {
    const error = { code: ErrorCode.INVALID_OR_EXPIRED_CODE, message: 'Invalid code' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.INVALID_OR_EXPIRED_CODE,
      message: 'Invalid or expired code',
    });
  });

  it('maps RPC VALIDATION_FAILED to 400', () => {
    const error = { code: ErrorCode.VALIDATION_FAILED, message: 'Validation failed' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Validation failed',
    });
  });

  it('maps RPC FORBIDDEN to 403', () => {
    const error = { code: ErrorCode.FORBIDDEN, message: 'Action not permitted' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.FORBIDDEN,
      message: 'Action not permitted',
    });
  });

  it('maps RPC NOT_FOUND to 404', () => {
    const error = { code: ErrorCode.NOT_FOUND, message: 'Entity not found' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.NOT_FOUND,
      message: 'Entity not found',
    });
  });

  it('maps RPC CONFLICT to 409', () => {
    const error = { code: ErrorCode.CONFLICT, message: 'Duplicate record' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.CONFLICT,
      message: 'Duplicate record',
    });
  });

  it('maps RPC PROVISIONING_FAILED to 502', () => {
    const error = { code: ErrorCode.PROVISIONING_FAILED, message: 'Downstream provision failed' };

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_GATEWAY);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.PROVISIONING_FAILED,
      message: 'Downstream provision failed',
    });
  });

  it('maps Nest BadRequestException with validation messages', () => {
    const error = new BadRequestException({
      statusCode: 400,
      message: ['name must be a string', 'code must be defined'],
      error: 'Bad Request',
    });

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.VALIDATION_FAILED,
      message: 'name must be a string',
    });
  });

  it('maps unknown exceptions to 500 INTERNAL', () => {
    const error = new Error('Unexpected database explosion');

    filter.catch(error, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(mockResponse.json).toHaveBeenCalledWith({
      code: ErrorCode.INTERNAL,
      message: 'Internal server error',
    });
  });
});
