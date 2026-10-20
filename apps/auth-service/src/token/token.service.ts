import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as jose from 'jose';
import { AccessTokenClaims, Role, SessionProfile, TOKEN_AUDIENCE, TokenScope } from '@xconnect/contracts';

type PrivateKeyType = Awaited<ReturnType<typeof jose.importPKCS8>>;
type PublicKeyType = Awaited<ReturnType<typeof jose.importSPKI>>;

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);
  private privateKeyPromise: Promise<PrivateKeyType> | null = null;
  private publicKeyPromise: Promise<PublicKeyType> | null = null;

  private async getPrivateKey(): Promise<PrivateKeyType> {
    if (!this.privateKeyPromise) {
      const b64 = process.env.JWT_PRIVATE_KEY;
      if (!b64) {
        throw new Error('JWT_PRIVATE_KEY is not defined in environment variables');
      }
      const pem = Buffer.from(b64, 'base64').toString('utf8');
      this.privateKeyPromise = jose.importPKCS8(pem, 'EdDSA');
    }
    return this.privateKeyPromise;
  }

  async getPublicKey(): Promise<PublicKeyType> {
    if (!this.publicKeyPromise) {
      const b64 = process.env.JWT_PUBLIC_KEY;
      if (!b64) {
        throw new Error('JWT_PUBLIC_KEY is not defined in environment variables');
      }
      const pem = Buffer.from(b64, 'base64').toString('utf8');
      this.publicKeyPromise = jose.importSPKI(pem, 'EdDSA');
    }
    return this.publicKeyPromise;
  }

  async generateAccessToken(
    userId: string,
    role: Role,
    mustResetPassword: boolean,
    profile: SessionProfile = 'default',
  ): Promise<{ accessToken: string; accessExpiresAt: string }> {
    const privateKey = await this.getPrivateKey();
    const kid = process.env.JWT_KEY_ID || 'auth-key-1';
    const lifetime =
      profile === 'admin'
        ? process.env.ADMIN_ACCESS_TTL || '5m'
        : process.env.JWT_ACCESS_LIFETIME || '10m';
    const audience =
      profile === 'admin' ? TOKEN_AUDIENCE.ADMIN : TOKEN_AUDIENCE.DEFAULT;
    const scope: TokenScope = mustResetPassword
      ? TokenScope.PASSWORD_CHANGE
      : TokenScope.FULL;

    const jti = crypto.randomUUID();
    const token = await new jose.SignJWT({
      role,
      scope,
    })
      .setProtectedHeader({ alg: 'EdDSA', kid })
      .setIssuer('xconnect-auth')
      .setAudience(audience)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(lifetime)
      .setJti(jti)
      .sign(privateKey);

    const decoded = jose.decodeJwt(token);
    const accessExpiresAt = new Date((decoded.exp || 0) * 1000).toISOString();

    return {
      accessToken: token,
      accessExpiresAt,
    };
  }

  async verifyAccessToken(
    token: string,
    audience?: string,
  ): Promise<AccessTokenClaims> {
    const publicKey = await this.getPublicKey();
    const { payload } = await jose.jwtVerify(token, publicKey, {
      issuer: 'xconnect-auth',
      audience: audience || [TOKEN_AUDIENCE.DEFAULT, TOKEN_AUDIENCE.ADMIN],
    });
    return payload as unknown as AccessTokenClaims;
  }

  generateRefreshToken(): { rawToken: string; tokenHash: string } {
    // 256 bits = 32 bytes of cryptographically secure random entropy
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashRefreshToken(rawToken);
    return { rawToken, tokenHash };
  }

  hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }
}
