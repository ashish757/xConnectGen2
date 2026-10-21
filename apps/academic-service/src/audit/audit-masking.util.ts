import { AuditChange } from '@xconnect/contracts';

export function maskPhone(phone: string): string {
  if (!phone || typeof phone !== 'string') return phone;
  if (phone.length <= 4) return phone;
  const last4 = phone.slice(-4);
  const maskedPrefix = '*'.repeat(phone.length - 4);
  return `${maskedPrefix}${last4}`;
}

export function maskEmail(email: string): string {
  if (!email || typeof email !== 'string') return email;
  const atIndex = email.indexOf('@');
  if (atIndex <= 0) return email;
  const firstChar = email.charAt(0);
  const domain = email.slice(atIndex + 1);
  return `${firstChar}***@${domain}`;
}

const SENSITIVE_FIELD_REGEX = /(?:password|temporaryPassword|secret|token|otp|hash)/i;
const PHONE_FIELD_REGEX = /phone/i;
const EMAIL_FIELD_REGEX = /email/i;

export function maskChanges(changes?: AuditChange[] | null): AuditChange[] | null {
  if (!changes || !Array.isArray(changes)) return null;

  return changes.map((c) => {
    const field = c.field;
    let from = c.from;
    let to = c.to;

    if (SENSITIVE_FIELD_REGEX.test(field)) {
      if (from !== undefined && from !== null) from = '[redacted]';
      if (to !== undefined && to !== null) to = '[redacted]';
    } else if (PHONE_FIELD_REGEX.test(field)) {
      if (typeof from === 'string') from = maskPhone(from);
      if (typeof to === 'string') to = maskPhone(to);
    } else if (EMAIL_FIELD_REGEX.test(field)) {
      if (typeof from === 'string') from = maskEmail(from);
      if (typeof to === 'string') to = maskEmail(to);
    }

    return {
      field,
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
    };
  });
}

export function maskSummary(summary: string): string {
  if (!summary || typeof summary !== 'string') return summary;

  let masked = summary.replace(
    /\b([a-zA-Z0-9._%+-])([a-zA-Z0-9._%+-]*)(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g,
    '$1***$3',
  );

  masked = masked.replace(/\b(\d+)(\d{4})\b/g, (match, prefix, suffix) => {
    if (match.length >= 7) {
      return '*'.repeat(prefix.length) + suffix;
    }
    return match;
  });

  masked = masked.replace(
    /\b(password|temporaryPassword|temporary_password|secret|token|otp|hash)([:=\s]+)(\S+)/gi,
    '$1$2[redacted]',
  );

  return masked;
}
