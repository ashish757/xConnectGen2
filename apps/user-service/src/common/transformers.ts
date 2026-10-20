import { Transform } from 'class-transformer';

export function Trim() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}

export function LowercaseTrim() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));
}

export function CleanPhone() {
  return Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/[\s-]/g, '').trim() : value,
  );
}
