import { IpAllowlistMiddleware } from './ip-allowlist.middleware';

describe('IpAllowlistMiddleware', () => {
  let middleware: IpAllowlistMiddleware;
  let mockRes: any;
  let nextFn: jest.Mock;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.ADMIN_ALLOWED_IPS;
    middleware = new IpAllowlistMiddleware();
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFn = jest.fn();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('allows all requests when ADMIN_ALLOWED_IPS is not set', () => {
    const mockReq: any = { ip: '203.0.113.195' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });

  it('allows all requests when ADMIN_ALLOWED_IPS is empty', () => {
    process.env.ADMIN_ALLOWED_IPS = '   ';
    const mockReq: any = { ip: '203.0.113.195' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });

  it('allows request matching exact IP', () => {
    process.env.ADMIN_ALLOWED_IPS = '192.168.1.100, 10.0.0.1';
    const mockReq: any = { ip: '192.168.1.100' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });

  it('allows request matching CIDR range', () => {
    process.env.ADMIN_ALLOWED_IPS = '192.168.1.0/24, 10.0.0.0/8';
    const mockReq: any = { ip: '192.168.1.55' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });

  it('allows IPv4-mapped IPv6 address matching IPv4 range', () => {
    process.env.ADMIN_ALLOWED_IPS = '127.0.0.1';
    const mockReq: any = { ip: '::ffff:127.0.0.1' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });

  it('allows request matching IPv6 address or CIDR', () => {
    process.env.ADMIN_ALLOWED_IPS = '::1, 2001:db8::/32';
    const mockReq: any = { ip: '2001:db8:0:0:1::1' };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });

  it('rejects request not matching allowed IPs with 403 FORBIDDEN', () => {
    process.env.ADMIN_ALLOWED_IPS = '10.0.0.0/8, 192.168.1.1';
    const mockReq: any = { ip: '172.16.0.5' };
    middleware.use(mockReq, mockRes, nextFn);

    expect(nextFn).not.toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(403);
    expect(mockRes.json).toHaveBeenCalledWith({
      code: 'FORBIDDEN',
      message: 'Forbidden: IP not allowed',
    });
  });

  it('falls back to req.socket.remoteAddress when req.ip is not available', () => {
    process.env.ADMIN_ALLOWED_IPS = '10.0.0.1';
    const mockReq: any = { socket: { remoteAddress: '10.0.0.1' } };
    middleware.use(mockReq, mockRes, nextFn);
    expect(nextFn).toHaveBeenCalled();
  });
});
