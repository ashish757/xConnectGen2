import { RpcException } from '@nestjs/microservices';
import { ErrorCode } from '@xconnect/contracts';
import * as crypto from 'crypto';
import { ImportCryptoService } from './import-crypto.service';

describe('ImportCryptoService', () => {
  let service: ImportCryptoService;
  const originalEnv = process.env;
  const validKey = crypto.randomBytes(32).toString('base64');

  beforeEach(() => {
    process.env = { ...originalEnv, IMPORT_SECRET_KEY: validKey };
    service = new ImportCryptoService();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('encrypt and decrypt', () => {
    it('successfully encrypts and decrypts a plaintext password', () => {
      const password = 'SuperSecretTempPassword123!';
      const encrypted = service.encrypt(password);

      expect(typeof encrypted).toBe('string');
      expect(encrypted).not.toContain(password);

      const parts = encrypted.split(':');
      expect(parts).toHaveLength(3);
      // IV is 12 bytes = 24 hex characters
      expect(parts[0]).toHaveLength(24);
      // Auth tag is 16 bytes = 32 hex characters
      expect(parts[1]).toHaveLength(32);

      const decrypted = service.decrypt(encrypted);
      expect(decrypted).toBe(password);
    });

    it('generates a fresh IV on each encryption producing different ciphertexts', () => {
      const password = 'SamePassword123!';
      const enc1 = service.encrypt(password);
      const enc2 = service.encrypt(password);

      expect(enc1).not.toBe(enc2);
      expect(service.decrypt(enc1)).toBe(password);
      expect(service.decrypt(enc2)).toBe(password);
    });

    it('detects tampering with the ciphertext and throws INTERNAL error', () => {
      const password = 'SecretPassword456!';
      const encrypted = service.encrypt(password);
      const parts = encrypted.split(':');

      // Tamper ciphertext
      const tamperedCiphertext =
        parts[2].slice(0, -2) + (parts[2].slice(-2) === 'aa' ? 'bb' : 'aa');
      const tamperedPayload = `${parts[0]}:${parts[1]}:${tamperedCiphertext}`;

      expect(() => service.decrypt(tamperedPayload)).toThrow(RpcException);
      try {
        service.decrypt(tamperedPayload);
      } catch (err: any) {
        expect(err.error?.code || err.code).toBe(ErrorCode.INTERNAL);
      }
    });

    it('detects tampering with the auth tag and throws INTERNAL error', () => {
      const password = 'SecretPassword789!';
      const encrypted = service.encrypt(password);
      const parts = encrypted.split(':');

      // Tamper auth tag
      const tamperedTag =
        parts[1].slice(0, -2) + (parts[1].slice(-2) === '11' ? '22' : '11');
      const tamperedPayload = `${parts[0]}:${tamperedTag}:${parts[2]}`;

      expect(() => service.decrypt(tamperedPayload)).toThrow(RpcException);
      try {
        service.decrypt(tamperedPayload);
      } catch (err: any) {
        expect(err.error?.code || err.code).toBe(ErrorCode.INTERNAL);
      }
    });

    it('throws INTERNAL error if payload format is invalid', () => {
      expect(() => service.decrypt('invalid-format')).toThrow(RpcException);
      expect(() => service.decrypt('too:few')).toThrow(RpcException);
      expect(() => service.decrypt('shortiv:shorttag:ciphertext')).toThrow(RpcException);
    });
  });

  describe('key validation', () => {
    it('throws INTERNAL error when IMPORT_SECRET_KEY is missing', () => {
      delete process.env.IMPORT_SECRET_KEY;
      expect(() => service.encrypt('test')).toThrow(RpcException);
      try {
        service.encrypt('test');
      } catch (err: any) {
        expect(err.error?.code || err.code).toBe(ErrorCode.INTERNAL);
      }
    });

    it('throws INTERNAL error when IMPORT_SECRET_KEY is not 32 bytes', () => {
      // 16 bytes base64
      process.env.IMPORT_SECRET_KEY = crypto.randomBytes(16).toString('base64');
      expect(() => service.encrypt('test')).toThrow(RpcException);
      try {
        service.encrypt('test');
      } catch (err: any) {
        expect(err.error?.code || err.code).toBe(ErrorCode.INTERNAL);
      }
    });

    it('refuses to start in production if key is missing', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.IMPORT_SECRET_KEY;
      expect(() => service.onModuleInit()).toThrow(
        'IMPORT_SECRET_KEY is required in production',
      );
    });

    it('refuses to start in production if key is not 32 bytes', () => {
      process.env.NODE_ENV = 'production';
      process.env.IMPORT_SECRET_KEY = crypto.randomBytes(24).toString('base64');
      expect(() => service.onModuleInit()).toThrow(
        'IMPORT_SECRET_KEY must be exactly 32 bytes base64-encoded',
      );
    });

    it('passes production startup check if key is valid 32 bytes', () => {
      process.env.NODE_ENV = 'production';
      process.env.IMPORT_SECRET_KEY = validKey;
      expect(() => service.onModuleInit()).not.toThrow();
    });
  });
});
