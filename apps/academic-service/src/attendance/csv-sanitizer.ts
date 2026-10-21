/**
 * Neutralizes spreadsheet formula injection vulnerabilities (CSV Injection / CWE-1236).
 * Any cell beginning with '=', '+', '-', '@', '\t', or '\r' is prefixed with a single quote "'".
 * Quotes within cells are escaped by doubling them, and cells with delimiters or newlines are quoted.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let str = String(value);

  // Neutralize formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // Quote if contains commas, double quotes, or newlines
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Builds a valid RFC-4180 compliant CSV row with neutralized cells.
 */
export function buildCsvRow(cells: unknown[]): string {
  return cells.map(sanitizeCsvCell).join(',');
}
