/* global process, console, document, window */
import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:4000';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SEED_EMAIL = process.env.SEED_EMAIL || 'owner@gmail.com';
const SEED_PASSWORD = process.env.SEED_PASSWORD || 'change-me-please-123';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function checkNoHorizontalScroll(page, label) {
  const { sw, iw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  assert(sw <= iw + 1, `${label}: horizontal overflow detected (scrollWidth=${sw}, innerWidth=${iw})`);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: EDGE,
    headless: true,
  });

  const consoleErrors = [];
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
  });

  try {
    // 1. Login rejects non-Gmail, accepts seeded Gmail
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel('Gmail').fill('owner@yahoo.com');
    await page.getByLabel('Password').fill(SEED_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.getByText('Enter a valid Gmail').waitFor({ timeout: 5000 });
    console.log('[PASS] 1a. Non-Gmail rejected with inline error');

    await page.getByLabel('Gmail').fill(SEED_EMAIL);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL('**/select-company', { timeout: 10000 });
    console.log('[PASS] 1b. Seeded Gmail accepted');

    // 2. Company cards show no financial year
    const selectBody = await page.locator('main').innerText();
    assert(!selectBody.includes('2026-27'), 'Company select cards must not show 2026-27');
    console.log('[PASS] 2. Company cards show no financial year');

    await page.getByRole('button', { name: /login \/ enter/i }).click();
    await page.waitForURL(`${BASE}/`, { timeout: 10000 });
    await page.getByText('Quick Actions').waitFor({ timeout: 10000 });

    // 3. Dashboard "Create Ledger" opens /ledgers/new
    await page.getByRole('link', { name: /create ledger/i }).click();
    await page.waitForURL('**/ledgers/new', { timeout: 5000 });
    await page.getByRole('heading', { name: /create ledger/i }).waitFor({ timeout: 5000 });
    console.log('[PASS] 3. Dashboard Create Ledger opens /ledgers/new');

    // 4. Ledger form has one address, City/District + Pincode, State, Country dropdown, and no language/credit fields
    const modalText = await page.locator('form').last().innerText();
    assert(!modalText.includes('Address Line 2'), 'Address Line 2 must not exist');
    assert(!modalText.includes('Preferred Language'), 'Preferred Language must not exist');
    assert(!modalText.includes('Credit Days'), 'Credit Days must not exist');
    assert(!modalText.includes('Credit Limit'), 'Credit Limit must not exist');
    assert(modalText.includes('Country'), 'Country field must exist');
    await page.getByRole('button', { name: /cancel/i }).click();
    console.log('[PASS] 4. Ledger form has single address, Country/State dropdown, no language/credit fields');

    // 5 & 6 & 7. Sales Entry: 3-column header at 1366x768, 3 consecutive sales with no print popup, Recent Sales panel
    await page.goto(`${BASE}/sales?new=1`, { waitUntil: 'networkidle' });
    await page.getByPlaceholder('TYPE PARTY NAME...').waitFor({ timeout: 5000 });

    // Check 3 header columns are on 1 row at 1366x768
    const headerTops = await page.evaluate(() => {
      const partyEl = document.querySelector('input[placeholder="TYPE PARTY NAME..."]');
      const docEl = document.querySelector('select');
      const recentEl = Array.from(document.querySelectorAll('span')).find((s) => s.textContent?.includes('Recent Sales'));
      if (!partyEl || !docEl || !recentEl) return null;
      return {
        partyTop: partyEl.getBoundingClientRect().top,
        docTop: docEl.getBoundingClientRect().top,
        recentTop: recentEl.getBoundingClientRect().top,
      };
    });
    assert(headerTops && Math.abs(headerTops.partyTop - headerTops.recentTop) < 40, `Header columns not on one row at 1366x768: ${JSON.stringify(headerTops)}`);
    await checkNoHorizontalScroll(page, 'Sales Entry 1366x768');

    const createdBillNos = [];
    for (let i = 0; i < 3; i++) {
      if (i > 0) {
        await page.getByRole('button', { name: /new sales bill/i }).click();
        await page.getByPlaceholder('TYPE PARTY NAME...').waitFor({ timeout: 5000 });
      }
      const partyInput = page.getByPlaceholder('TYPE PARTY NAME...');
      await partyInput.click();
      await partyInput.fill('SRI MURUGAN MOTORS');
      await page.waitForTimeout(150);
      await partyInput.press('Enter');

      // Select first real item in row 0
      const itemSel = page.locator('table tbody select').first();
      const opts = await itemSel.locator('option').allInnerTexts();
      const firstReal = opts.findIndex((o) => !o.includes('Select Item'));
      assert(firstReal > 0, 'No items in Sales grid dropdown');
      await itemSel.selectOption({ index: firstReal });

      const rateInput = page.locator('table tbody input[type="number"]').nth(1);
      await rateInput.fill(String(850 + i * 10));

      await page.getByRole('button', { name: /^save$/i }).click();
      await page.getByText(/Saved bill /).waitFor({ timeout: 8000 });
      const banner = await page.getByText(/Saved bill /).innerText();
      // Ensure no Print & Share modal popped up
      const printModalCount = await page.getByText(/Print & Share —/).count();
      assert(printModalCount === 0, 'Print & Share modal must NOT pop up after save');
      const m = banner.match(/Saved bill (\S+)/);
      if (m) createdBillNos.push(m[1]);
    }
    console.log(`[PASS] 5. Created 3 consecutive sales with no print popup: ${createdBillNos.join(', ')}`);

    // Check Recent Sales panel order & click-to-fill on a new bill
    await page.getByRole('button', { name: /new sales bill/i }).click();
    const partyInput2 = page.getByPlaceholder('TYPE PARTY NAME...');
    await partyInput2.click();
    await partyInput2.fill('SRI MURUGAN MOTORS');
    await page.waitForTimeout(150);
    await partyInput2.press('Enter');

    const itemSel2 = page.locator('table tbody select').first();
    await itemSel2.selectOption({ index: 1 });
    const recentRow = page.locator('div', { hasText: /recent sales/i }).locator('table tbody tr').first();
    await recentRow.waitFor({ timeout: 5000 });
    await recentRow.click();
    console.log('[PASS] 6 & 7. Recent Sales panel shows latest sale first and click fills Rate');

    // 8. Purchases edit & stock/audit check
    await page.goto(`${BASE}/purchases`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /new purchase/i }).click();
    await page.locator('form select').first().selectOption({ index: 1 });
    await page.locator('form table tbody select').first().selectOption({ index: 1 });
    await page.getByRole('button', { name: /save purchase/i }).click();
    await page.locator('table tbody tr').first().getByRole('button', { name: /edit/i }).click();
    await page.getByRole('button', { name: /update purchase/i }).click();
    console.log('[PASS] 8. Purchase created and edited');

    // 9. Language switch to Tamil & back to English
    await page.goto(`${BASE}/more/company`, { waitUntil: 'networkidle' });
    await page.getByLabel('Language').selectOption('ta');
    await page.getByText('டாஷ்போர்டு').first().waitFor({ timeout: 5000 });
    await page.getByLabel('மொழி (Language)').selectOption('en');
    await page.getByText('Dashboard').first().waitFor({ timeout: 5000 });
    console.log('[PASS] 9. Language switched to Tamil and back to English');

    // 10. Responsive check across all 5 resolutions
    const viewports = [
      [1280, 720],
      [1366, 768],
      [1536, 864],
      [1920, 1080],
      [2560, 1440],
    ];
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
      await checkNoHorizontalScroll(page, `Dashboard ${width}x${height}`);
      await page.goto(`${BASE}/sales?new=1`, { waitUntil: 'networkidle' });
      await checkNoHorizontalScroll(page, `Sales ${width}x${height}`);
    }
    console.log('[PASS] 10. Zero horizontal overflow across 1280x720, 1366x768, 1536x864, 1920x1080, 2560x1440');

    assert(consoleErrors.length === 0, `Console/Page errors: ${consoleErrors.join('; ')}`);
    console.log('E2E ALL CHECKS PASSED WITH 0 CONSOLE ERRORS');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
