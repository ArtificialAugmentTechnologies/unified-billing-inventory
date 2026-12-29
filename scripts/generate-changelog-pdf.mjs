/* global process, console */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require('../apps/api/node_modules/puppeteer-core');

const ROOT = process.cwd();
const MD_PATH = resolve(ROOT, 'docs/CHANGE_LOG.md');
const PDF_PATH = resolve(ROOT, 'docs/UBI_CHANGE_LOG_A2_GUIDE.pdf');

function findBrowserExecutable() {
  const envPath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envPath && existsSync(envPath)) return envPath;
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error('Chrome/Edge executable not found');
  return found;
}

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function formatInline(text) {
  return esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function parseMarkdownTables(md) {
  const sections = [];
  let current = null;
  for (const line of md.split(/\r?\n/)) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      current = { title: h2[1].trim(), rows: [], notes: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    if (line.trim().startsWith('|')) {
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^-+$/.test(c))) continue;
      current.rows.push(cells);
    } else if (line.trim() && !line.trim().startsWith('```')) {
      current.notes.push(line.trim());
    }
  }
  return sections;
}

const a2MarkSvg = (darkBg = false) => `
<svg width="46" height="46" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M40 10H16C12.6863 10 10 12.6863 10 16V48C10 51.3137 12.6863 54 16 54H48C51.3137 54 54 51.3137 54 48V31"
    stroke="${darkBg ? '#F6F3EC' : '#1B1934'}" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M22 44L32 20L42 44M25.5 36.5H38.5"
    stroke="${darkBg ? '#F6F3EC' : '#1B1934'}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M43 22L50 11L57 22M50 11V28"
    stroke="#FF5F2E" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const md = readFileSync(MD_PATH, 'utf8');
const sections = parseMarkdownTables(md);

const renderTable = (rows) => {
  if (!rows.length) return '';
  const [head, ...body] = rows;
  return `
    <table>
      <thead>
        <tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>
      </thead>
      <tbody>
        ${body
          .map(
            (r) => `<tr>${r
              .map((c, idx) => {
                if (idx === 0) return `<td class="mono-col">${formatInline(c)}</td>`;
                if (idx === 1 || (head.length === 4 && idx === 1)) return `<td class="files-col">${formatInline(c)}</td>`;
                return `<td>${formatInline(c)}</td>`;
              })
              .join('')}</tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
};

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap');
  @page { size: A4 portrait; margin: 10mm 0 16mm 0; }
  @page :first { margin: 0; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Bricolage Grotesque', Arial, sans-serif;
    color: #1B1934;
    background: #F6F3EC;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .cover {
    width: 210mm;
    height: 297mm;
    background: #1B1934;
    color: #F6F3EC;
    padding: 22mm 20mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
  }
  .brand-lockup { display: flex; align-items: center; gap: 14px; }
  .wordmark { font-size: 24px; font-weight: 400; letter-spacing: -0.02em; }
  .wordmark b { font-weight: 800; }
  .wordmark sup { color: #FF5F2E; font-weight: 800; font-size: 14px; }
  .tagline {
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-size: 9px;
    letter-spacing: 0.32em;
    color: #C9C6D8;
    margin-top: 4px;
    text-transform: uppercase;
  }
  .eyebrow {
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-size: 10px;
    letter-spacing: 0.24em;
    color: #FF5F2E;
    text-transform: uppercase;
    margin-bottom: 12px;
  }
  .cover-title {
    font-size: 40px;
    font-weight: 800;
    line-height: 1.08;
    letter-spacing: -0.02em;
    margin: 0 0 18px 0;
  }
  .cover-title span { color: #FF5F2E; }
  .cover-sub {
    font-size: 14px;
    line-height: 1.5;
    color: #C9C6D8;
    max-width: 145mm;
  }
  .cover-footer {
    border-top: 1px solid rgba(201, 198, 216, 0.28);
    padding-top: 12px;
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-size: 9.5px;
    letter-spacing: 0.16em;
    color: #C9C6D8;
  }
  .cover-footer-row {
    display: flex;
    justify-content: space-between;
    margin-top: 6px;
  }
  .page-wrap {
    padding: 16mm 16mm 18mm 16mm;
    background: #F6F3EC;
  }
  .sec { margin-bottom: 18px; }
  .sec-title {
    font-size: 20px;
    font-weight: 800;
    color: #1B1934;
    margin: 0 0 10px 0;
  }
  .card {
    background: #FFFFFF;
    border: 1px solid #E5DFD3;
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 12px;
  }
  .info-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
  .info-box {
    background: #1B1934;
    color: #F6F3EC;
    border-radius: 8px;
    padding: 10px 12px;
  }
  .info-box .lbl {
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-size: 8.5px;
    letter-spacing: 0.16em;
    color: #FF5F2E;
    text-transform: uppercase;
  }
  .info-box .val { font-size: 12.5px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 8.8px; line-height: 1.4; }
  thead th {
    background: #1B1934;
    color: #F6F3EC;
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-size: 8px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-align: left;
    padding: 6px 7px;
  }
  tbody td {
    border-bottom: 1px solid #ECE7DC;
    padding: 6px 7px;
    vertical-align: top;
  }
  tbody tr:nth-child(even) { background: #FAF8F4; }
  .mono-col {
    font-family: 'IBM Plex Mono', Consolas, monospace;
    font-weight: 600;
    color: #1B1934;
    white-space: nowrap;
  }
  .files-col { font-family: 'IBM Plex Mono', Consolas, monospace; font-size: 8px; color: #5F5C72; }
  code {
    font-family: 'IBM Plex Mono', Consolas, monospace;
    background: #F6F3EC;
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 8px;
    color: #1B1934;
  }
  .notes { font-size: 10px; color: #5F5C72; line-height: 1.55; margin: 4px 0; }
</style>
</head>
<body>
  <section class="cover">
    <div class="brand-lockup">
      ${a2MarkSvg(true)}
      <div>
        <div class="wordmark"><b>A<sup>2</sup></b> Technologies</div>
        <div class="tagline">Artificial Augment</div>
      </div>
    </div>

    <div>
      <div class="eyebrow">Engineering &amp; Change Log</div>
      <h1 class="cover-title">Every update,<br/>file &amp; purpose<br/><span>— in one place.</span></h1>
      <p class="cover-sub">
        Unified Billing &amp; Inventory for Sri Angalamman Fittings &amp; Sri Bhagavathi Fittings, Salem.
        Complete chronological record of all architecture milestones, UI themes, security hardening, and feature updates.
      </p>
    </div>

    <div class="cover-footer">
      <div>ARTIFICIAL AUGMENT TECHNOLOGIES · EDITION DEC 2026</div>
      <div class="cover-footer-row">
        <span>WWW.ARTIFICIALAUGMENTTECHNOLOGIES.COM</span>
        <span>01</span>
      </div>
    </div>
  </section>

  <main class="page-wrap">
    <div class="sec">
      <div class="eyebrow">00 · Project &amp; Organisation</div>
      <h2 class="sec-title">Unified Billing &amp; Inventory</h2>
      <div class="info-grid">
        <div class="info-box">
          <div class="lbl">Engineering Partner</div>
          <div class="val">Artificial Augment Technologies (A² Technologies)</div>
        </div>
        <div class="info-box">
          <div class="lbl">Client Workspaces</div>
          <div class="val">Sri Angalamman Fittings &amp; Sri Bhagavathi Fittings</div>
        </div>
        <div class="info-box">
          <div class="lbl">Repository</div>
          <div class="val">ArtificialAugmentTechnologies/unified-billing-inventory</div>
        </div>
        <div class="info-box">
          <div class="lbl">Source Log</div>
          <div class="val">docs/CHANGE_LOG.md (Living Document)</div>
        </div>
      </div>
    </div>

    ${sections
      .map((s) => {
        const [numPart, ...rest] = s.title.split('·');
        const hasEyebrow = rest.length > 0;
        const eyebrow = hasEyebrow ? `${numPart.trim()} · CHANGE LOG` : 'SECTION';
        const heading = hasEyebrow ? rest.join('·').trim() : s.title;
        return `
        <div class="sec">
          <div class="eyebrow">${esc(eyebrow)}</div>
          <h2 class="sec-title">${esc(heading)}</h2>
          <div class="card">
            ${s.rows.length ? renderTable(s.rows) : ''}
            ${s.notes.map((n) => `<p class="notes">${formatInline(n)}</p>`).join('')}
          </div>
        </div>`;
      })
      .join('')}
  </main>
</body>
</html>`;

const browser = await puppeteer.launch({
  executablePath: findBrowserExecutable(),
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
});
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({
    path: PDF_PATH,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate:
      '<div style="width:100%;font-family:Consolas,monospace;font-size:8px;color:#5F5C72;display:flex;justify-content:space-between;padding:0 16mm 6mm 16mm;"><span>A² TECHNOLOGIES · UNIFIED BILLING &amp; INVENTORY</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    margin: { top: '0mm', right: '0mm', bottom: '12mm', left: '0mm' },
  });
  console.log('Generated:', PDF_PATH);
} finally {
  await browser.close();
}
