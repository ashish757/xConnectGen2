import { sanitizeCsvCell, buildCsvRow } from './csv-sanitizer';

describe('CSV Sanitizer (Formula Injection Protection)', () => {
  it('neutralizes cells starting with =', () => {
    expect(sanitizeCsvCell('=1+2')).toBe("'=1+2");
    expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe('"\'=cmd|""/C calc""!A0"');
  });

  it('neutralizes cells starting with @', () => {
    expect(sanitizeCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
  });

  it('neutralizes cells starting with +', () => {
    expect(sanitizeCsvCell('+12345')).toBe("'+12345");
  });

  it('neutralizes cells starting with -', () => {
    expect(sanitizeCsvCell('-5')).toBe("'-5");
  });

  it('neutralizes tab and carriage return characters at start', () => {
    expect(sanitizeCsvCell('\ttext')).toBe("'\ttext");
  });

  it('leaves standard text and numbers un-neutralized', () => {
    expect(sanitizeCsvCell('Computer Science')).toBe('Computer Science');
    expect(sanitizeCsvCell(75.5)).toBe('75.5');
    expect(sanitizeCsvCell('CS101')).toBe('CS101');
  });

  it('handles null and undefined gracefully', () => {
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
  });

  it('quotes cells containing commas or quotes and escapes internal quotes', () => {
    expect(sanitizeCsvCell('Hello, World')).toBe('"Hello, World"');
    expect(sanitizeCsvCell('Say "Hello"')).toBe('"Say ""Hello"""');
  });

  it('neutralizes formula injection inside a cell with quotes/commas', () => {
    const res = sanitizeCsvCell('=cmd|"/C calc,test"');
    expect(res).toBe('"\'=cmd|""/C calc,test"""');
  });

  it('buildCsvRow formats an entire row properly', () => {
    const row = buildCsvRow(['CS101', 'Intro to CS', '=SUM(A1)', 10, 'Dr. Smith']);
    expect(row).toBe("CS101,Intro to CS,'=SUM(A1),10,Dr. Smith");
  });
});
