import {
  maskEmail,
  maskPhone,
  maskChanges,
  maskSummary,
} from './audit-masking.util';

describe('Audit Masking Rules', () => {
  describe('maskPhone', () => {
    it('keeps only the last 4 digits for a 10-digit phone', () => {
      expect(maskPhone('9876543210')).toBe('******3210');
    });

    it('keeps only the last 4 digits for phone with country code', () => {
      expect(maskPhone('+919876543210')).toBe('*********3210');
    });

    it('returns phone as-is if 4 digits or fewer', () => {
      expect(maskPhone('1234')).toBe('1234');
      expect(maskPhone('99')).toBe('99');
    });

    it('handles empty or non-string gracefully', () => {
      expect(maskPhone('')).toBe('');
      expect(maskPhone(null as any)).toBe(null);
    });
  });

  describe('maskEmail', () => {
    it('keeps first character and domain', () => {
      expect(maskEmail('student@example.org')).toBe('s***@example.org');
      expect(maskEmail('a@college.edu')).toBe('a***@college.edu');
      expect(maskEmail('zzimp-teacher1@example.org')).toBe('z***@example.org');
    });

    it('handles emails without @ or empty gracefully', () => {
      expect(maskEmail('notanemail')).toBe('notanemail');
      expect(maskEmail('')).toBe('');
      expect(maskEmail(null as any)).toBe(null);
    });
  });

  describe('maskChanges', () => {
    it('redacts sensitive fields like password, temporaryPassword, secret, token, otp, hash', () => {
      const changes = [
        { field: 'password', from: 'OldPass123!', to: 'NewPass456!' },
        { field: 'temporaryPassword', to: 'TempSecret123' },
        { field: 'secret', from: 'iv:tag:cipher' },
        { field: 'otp', to: '123456' },
        { field: 'token', to: 'jwt.token.string' },
        { field: 'otpHash', to: 'a1b2c3d4' },
      ];

      const masked = maskChanges(changes);
      expect(masked).toEqual([
        { field: 'password', from: '[redacted]', to: '[redacted]' },
        { field: 'temporaryPassword', to: '[redacted]' },
        { field: 'secret', from: '[redacted]' },
        { field: 'otp', to: '[redacted]' },
        { field: 'token', to: '[redacted]' },
        { field: 'otpHash', to: '[redacted]' },
      ]);
    });

    it('masks phone and email fields in changes', () => {
      const changes = [
        { field: 'phone', from: '9876543210', to: '9123456789' },
        { field: 'email', from: 'old@example.org', to: 'new@example.org' },
        { field: 'collegeEmail', from: 'oldstudent@college.edu', to: 'newstudent@college.edu' },
      ];

      const masked = maskChanges(changes);
      expect(masked).toEqual([
        { field: 'phone', from: '******3210', to: '******6789' },
        { field: 'email', from: 'o***@example.org', to: 'n***@example.org' },
        { field: 'collegeEmail', from: 'o***@college.edu', to: 'n***@college.edu' },
      ]);
    });

    it('keeps names, ids, codes, statuses, years and batch references unchanged', () => {
      const changes = [
        { field: 'name', from: 'Old Name', to: 'New Name' },
        { field: 'code', from: 'CS101', to: 'CS102' },
        { field: 'status', from: 'ACTIVE', to: 'INACTIVE' },
        { field: 'year', from: 2024, to: 2025 },
        { field: 'batchId', from: 'uuid-1', to: 'uuid-2' },
        { field: 'admissionNumber', from: 'ADM001', to: 'ADM002' },
      ];

      const masked = maskChanges(changes);
      expect(masked).toEqual(changes);
    });

    it('returns null if input is null or undefined', () => {
      expect(maskChanges(null)).toBeNull();
      expect(maskChanges(undefined)).toBeNull();
    });
  });

  describe('maskSummary', () => {
    it('masks emails occurring in summary text', () => {
      const summary = 'Updated student record for student@example.org';
      expect(maskSummary(summary)).toBe('Updated student record for s***@example.org');
    });

    it('masks phone numbers occurring in summary text', () => {
      const summary = 'Changed phone number to 9876543210';
      expect(maskSummary(summary)).toBe('Changed phone number to ******3210');
    });

    it('masks passwords and secrets occurring in summary text', () => {
      const summary = 'Created user with password SuperSecret123! and token abc123def';
      expect(maskSummary(summary)).toBe('Created user with password [redacted] and token [redacted]');
    });

    it('leaves standard summaries untouched', () => {
      const summary = 'Created department Computer Science (CSE)';
      expect(maskSummary(summary)).toBe(summary);
    });
  });
});
