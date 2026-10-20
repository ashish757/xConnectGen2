import { Injectable, OnModuleInit } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode } from '@xconnect/contracts';
import * as crypto from 'crypto';

@Injectable()
export class ImportCryptoService implements OnModuleInit {
  onModuleInit(): void {
    if (process.env.NODE_ENV === 'production') {
      this.validateKeyForProduction();
    }
  }

  private validateKeyForProduction(): void {
    const raw = process.env.IMPORT_SECRET_KEY;
    if (!raw) {
      throw new Error('IMPORT_SECRET_KEY is required in production');
    }
    const buf = Buffer.from(raw, 'base64');
    if (buf.length !== 32) {
      throw new Error('IMPORT_SECRET_KEY must be exactly 32 bytes base64-encoded');
    }
  }

  validateKey(): void {
    this.getKey();
  }

  private getKey(): Buffer {
    const raw = process.env.IMPORT_SECRET_KEY;
    if (!raw) {
      throw new RpcException({
        code: ErrorCode.INTERNAL,
        message: 'Encryption key is missing or not configured',
      });
    }
    try {
      const buf = Buffer.from(raw, 'base64');
      if (buf.length !== 32) {
        throw new RpcException({
          code: ErrorCode.INTERNAL,
          message: 'Encryption key must be exactly 32 bytes',
        });
      }
      return buf;
    } catch {
      throw new RpcException({
        code: ErrorCode.INTERNAL,
        message: 'Invalid encryption key format',
      });
    }
  }

  encrypt(plaintext: string): string {
    const key = this.getKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(payload: string): string {
    const key = this.getKey();
    const parts = payload.split(':');
    if (parts.length !== 3) {
      throw new RpcException({
        code: ErrorCode.INTERNAL,
        message: 'Invalid encrypted secret format',
      });
    }

    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const ciphertext = Buffer.from(parts[2], 'hex');

    if (iv.length !== 12 || authTag.length !== 16) {
      throw new RpcException({
        code: ErrorCode.INTERNAL,
        message: 'Invalid encrypted secret component length',
      });
    }

    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      throw new RpcException({
        code: ErrorCode.INTERNAL,
        message: 'Failed to decrypt secret: tampered or corrupted payload',
      });
    }
  }
}
