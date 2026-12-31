// # Pure TypeScript Code 128B Barcode SVG Generator (Zero DB load, zero external deps)
// Supports all printable ASCII characters (32..126), ideal for product codes like FG-HONDA-002.

const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_B = 104;
const STOP_CODE = 106;

/** Encodes a string into Code 128B symbol indices (Start B + data + checksum + Stop). */
function encodeCode128B(value: string): number[] {
  const clean = value.trim();
  const symbols: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const val = code >= 32 && code <= 126 ? code - 32 : 0; // map unsupported chars to space
    symbols.push(val);
    checksum += val * (i + 1);
  }

  symbols.push(checksum % 103);
  symbols.push(STOP_CODE);
  return symbols;
}

/** Generates a crisp, scanner-ready monochrome Code 128B SVG string. */
export function buildCode128Svg(value: string, barHeight = 46): { svg: string; width: number; height: number } {
  const safeVal = value.trim() || 'ITEM';
  const symbols = encodeCode128B(safeVal);
  const quietZone = 10; // modules of white margin on each side for reliable scanning

  let x = quietZone;
  const rects: string[] = [];

  for (const sym of symbols) {
    const pattern = CODE128_PATTERNS[sym] ?? CODE128_PATTERNS[0]!;
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="${barHeight}" />`);
      }
      x += w;
    }
  }

  const totalW = x + quietZone;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${barHeight}" ` +
    `preserveAspectRatio="none" shape-rendering="crispEdges" style="display:block;width:100%;height:${barHeight}px;background:#fff;fill:#000">` +
    rects.join('') +
    `</svg>`;
  return { svg, width: totalW, height: barHeight };
}

export function escHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
