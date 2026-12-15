import { D, round2 } from './money';
import type { MoneyInput } from './money';

/** Indian digit grouping with 2 decimals: 5276735 -> "52,76,735.00". */
export function formatINR(value: MoneyInput, decimals = 2): string {
  const d = D(value);
  const negative = d.isNegative() && !d.isZero();
  const fixed = d.abs().toFixed(decimals);
  const [intPart = '0', frac] = fixed.split('.');
  let grouped: string;
  if (intPart.length <= 3) {
    grouped = intPart;
  } else {
    const last3 = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${last3}`;
  }
  const out = frac !== undefined ? `${grouped}.${frac}` : grouped;
  return negative ? `-${out}` : out;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (r > 0) {
    if (h > 0) parts.push('and');
    parts.push(r < 20 ? (ONES[r] ?? '') : `${TENS[Math.floor(r / 10)]}${r % 10 ? ' ' + ONES[r % 10] : ''}`);
  }
  return parts.join(' ');
}

/** Whole number to Indian-system words (Crore, Lakh, Thousand). */
export function integerToWords(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError('integerToWords expects a non-negative integer');
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (crore > 0) parts.push(`${integerToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${below1000(thousand)} Thousand`);
  if (rest > 0) parts.push(below1000(rest));
  return parts.join(' ');
}

/** "Rupees Fifty Two Lakh ... and Fifty Paise Only". */
export function amountInWords(value: MoneyInput): string {
  const d = round2(D(value).abs());
  const rupees = d.floor();
  const paise = d.minus(rupees).times(100).toDecimalPlaces(0).toNumber();
  const rupeesNum = rupees.toNumber();
  if (!Number.isSafeInteger(rupeesNum)) throw new RangeError('Amount too large');
  let out = `Rupees ${integerToWords(rupeesNum)}`;
  if (paise > 0) out += ` and ${integerToWords(paise)} Paise`;
  out += ' Only';
  return D(value).isNegative() && !D(value).isZero() ? `Minus ${out}` : out;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** dd/mm/yyyy. Accepts 'YYYY-MM-DD' (no timezone shift) or a Date (formatted in IST). */
export function formatDate(input: string | Date): string {
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
    if (!m) throw new RangeError(`Invalid date: ${input}`);
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  if (Number.isNaN(input.getTime())) throw new RangeError('Invalid date');
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(input);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')}`;
}

/** Parse dd/mm/yyyy into 'YYYY-MM-DD' (validated). Returns null if invalid. */
export function parseDate(input: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}
