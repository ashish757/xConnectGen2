import { extractLast10Digits, generateTemporaryPassword } from './auth.util';

describe('auth.util', () => {
  describe('extractLast10Digits', () => {
    it('should extract last 10 digits from standard 10-digit number', () => {
      expect(extractLast10Digits('9876543210')).toBe('9876543210');
    });

    it('should extract last 10 digits from international format', () => {
      expect(extractLast10Digits('+919876543210')).toBe('9876543210');
      expect(extractLast10Digits('+1-555-123-4567')).toBe('5551234567');
      expect(extractLast10Digits('+91 98765 43210')).toBe('9876543210');
    });

    it('should return all digits if fewer than 10', () => {
      expect(extractLast10Digits('12345')).toBe('12345');
    });
  });

  describe('generateTemporaryPassword', () => {
    it('should generate a 14-character password', () => {
      const pwd = generateTemporaryPassword();
      expect(pwd).toHaveLength(14);
    });

    it('should contain only allowed characters without ambiguous ones (0, O, o, 1, l, I)', () => {
      const ambiguous = ['0', 'O', 'o', '1', 'l', 'I'];
      for (let i = 0; i < 50; i++) {
        const pwd = generateTemporaryPassword();
        expect(pwd).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz]{14}$/);
        for (const char of ambiguous) {
          expect(pwd).not.toContain(char);
        }
      }
    });

    it('should generate distinct passwords across invocations', () => {
      const p1 = generateTemporaryPassword();
      const p2 = generateTemporaryPassword();
      expect(p1).not.toBe(p2);
    });
  });
});
