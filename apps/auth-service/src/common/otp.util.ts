import * as crypto from 'crypto';

export function getOtpHmacSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('OTP_HMAC_SECRET must be defined in production');
    }
    return 'dev-otp-hmac-secret-default-key-32bytes!';
  }
  return secret;
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtp(otp: string): string {
  const secret = getOtpHmacSecret();
  return crypto.createHmac('sha256', secret).update(otp).digest('hex');
}

export function verifyOtpHmac(candidateOtp: string, storedHash: string): boolean {
  if (!candidateOtp || candidateOtp.length !== 6 || !storedHash) {
    return false;
  }
  const candidateHash = hashOtp(candidateOtp);
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (candidateBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

export function looksLikeEmail(val: string): boolean {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}
