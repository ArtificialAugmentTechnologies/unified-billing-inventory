/** Financial year runs 1 April - 31 March (BR-03). Dates are 'YYYY-MM-DD' strings. */
export interface FinancialYearInfo {
  startYear: number;
  /** e.g. "2026-27" */
  label: string;
  /** e.g. "2026" */
  shortLabel: string;
  start: string;
  end: string;
}

export function financialYearOf(date: string): FinancialYearInfo {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const startYear = month >= 4 ? year : year - 1;
  return financialYearFromStart(startYear);
}

export function financialYearFromStart(startYear: number): FinancialYearInfo {
  const endYear = startYear + 1;
  return {
    startYear,
    label: `${startYear}-${String(endYear % 100).padStart(2, '0')}`,
    shortLabel: String(startYear),
    start: `${startYear}-04-01`,
    end: `${endYear}-03-31`,
  };
}

export interface SeriesFormatInput {
  prefix: string;
  number: number;
  fy: FinancialYearInfo;
  padding?: number;
}

/**
 * Tokens: {prefix} {number} {fy} (2026-27) {fyStart} (2026).
 * 386/2026-27 -> "{number}/{fy}"; H-1843 -> "{prefix}{number}" with prefix "H-"; 264/2026 -> "{number}/{fyStart}".
 */
export function formatSeriesNumber(format: string, input: SeriesFormatInput): string {
  const num = String(input.number).padStart(input.padding ?? 0, '0');
  return format
    .replaceAll('{prefix}', input.prefix)
    .replaceAll('{number}', num)
    .replaceAll('{fyStart}', input.fy.shortLabel)
    .replaceAll('{fy}', input.fy.label);
}
