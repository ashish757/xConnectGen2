export interface RawRowData {
  rowNumber: number;
  raw: Record<string, string>;
  hasScientificPhone?: boolean;
}

export interface ParsedFileResult {
  headers: string[];
  rows: RawRowData[];
}
