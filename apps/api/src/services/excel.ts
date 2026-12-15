import ExcelJS from 'exceljs';

export type SheetRow = Record<string, string>;

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined) return String(v.result);
    if ('text' in v) return String(v.text);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
};

/** Reads the first sheet; header names are normalised (case/space/punctuation-insensitive). */
export async function readSheet(buffer: Buffer): Promise<SheetRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const headers: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => {
    headers[i] = norm(cellText(c.value));
  });
  const out: SheetRow[] = [];
  ws.eachRow((row, rowNo) => {
    if (rowNo === 1) return;
    const rec: SheetRow = {};
    let any = false;
    headers.forEach((h, i) => {
      if (!h) return;
      const t = cellText(row.getCell(i).value);
      if (t !== '') any = true;
      rec[h] = t;
    });
    if (any) out.push(rec);
  });
  return out;
}

export const pick = (row: SheetRow, ...names: string[]): string => {
  for (const n of names) {
    const v = row[norm(n)];
    if (v !== undefined && v !== '') return v;
  }
  return '';
};

export async function buildWorkbook(
  sheetName: string,
  columns: { header: string; key: string; width?: number }[],
  rows: Record<string, string | number | boolean | null>[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 16 }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
