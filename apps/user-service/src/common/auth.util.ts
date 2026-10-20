import * as crypto from 'crypto';

/**
 * Extracts the last 10 digits from a phone number string.
 */
export function extractLast10Digits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.slice(-10);
}

/**
 * Generates a random 14-character temporary password using crypto.randomInt.
 * Contains only letters and digits without ambiguous characters (no 0, O, o, 1, l, I).
 */
export function generateTemporaryPassword(): string {
  const charset = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  let password = '';
  for (let i = 0; i < 14; i++) {
    const idx = crypto.randomInt(0, charset.length);
    password += charset[idx];
  }
  return password;
}
