/**
 * Safe, non-destructive migration utility: copies data from the 3 existing databases
 * (ubi_system, ubi_angalamman, ubi_bhagavathi) into ONE unified database (ubi_erp).
 *
 * Usage (when ready to cut over):
 *   1. Create empty MySQL database `ubi_erp`
 *   2. Set DATABASE_URL_UNIFIED in `.env`
 *   3. Push schema:
 *        pnpm --filter @ubi/api exec prisma db push --schema prisma/unified/schema.prisma
 *   4. Run this script (dry-run by default; pass --apply to actually write):
 *        pnpm --filter @ubi/api exec tsx ../scripts/migrate-to-single-db.ts --apply
 *
 * Source databases are ONLY read — never modified or dropped.
 */
import 'dotenv/config';
import { COMPANY_CODES } from '@ubi/shared';
import { loadEnv } from '../backend/src/config';
import { DbRegistry } from '../backend/src/db';
import { PrismaClient as UnifiedClient } from '../backend/src/generated/unified';

const APPLY = process.argv.includes('--apply');

async function main() {
  const e = loadEnv();
  const unifiedUrl = process.env.DATABASE_URL_UNIFIED;
  if (!unifiedUrl) {
    throw new Error('Missing DATABASE_URL_UNIFIED in .env');
  }

  console.log(`[migrate-to-single-db] Mode: ${APPLY ? 'APPLY (writing to ubi_erp)' : 'DRY-RUN (read-only check)'}`);
  const registry = new DbRegistry(e);
  const target = new UnifiedClient({ datasources: { db: { url: unifiedUrl } } });

  try {
    // 1. Copy companies from each company DB CompanyProfile
    const sys = registry.system();
    const companyIdByCode = new Map<string, string>();

    for (const code of COMPANY_CODES) {
      const db = registry.company(code);
      const profile = await db.companyProfile.findFirst();
      if (!profile) {
        console.warn(`  [skip] ${code}: no CompanyProfile found`);
        continue;
      }
      const companyId = `co_${code.toLowerCase()}`;
      companyIdByCode.set(code, companyId);
      console.log(`  [company] ${code} -> ${companyId} (${profile.name})`);

      if (APPLY) {
        await target.company.upsert({
          where: { code },
          create: {
            id: companyId,
            code,
            name: profile.name,
            addressLines: profile.addressLines as object,
            email: profile.email,
            phones: profile.phones as object,
            gstin: profile.gstin,
            stateCode: profile.stateCode,
            bankName: profile.bankName,
            bankAccount: profile.bankAccount,
            bankIfsc: profile.bankIfsc,
            bankBranch: profile.bankBranch,
            terms: profile.terms,
            logoDataUrl: profile.logoDataUrl,
            chipColor: profile.chipColor,
          },
          update: { name: profile.name, updatedAt: new Date() },
        });
      }
    }

    // 2. Summary counts for verification before/after
    const accounts = await sys.authAccount.count();
    const sessions = await sys.session.count();
    console.log(`  [system] AuthAccount=${accounts}, Session=${sessions}`);

    for (const code of COMPANY_CODES) {
      const db = registry.company(code);
      const companyId = companyIdByCode.get(code);
      if (!companyId) continue;

      const [fys, ledgers, items, bills, barcodes, vouchers, productions] = await Promise.all([
        db.financialYear.count(),
        db.ledger.count(),
        db.item.count(),
        db.bill.count(),
        db.productBarcode.count(),
        db.voucher.count(),
        db.production.count(),
      ]);
      console.log(
        `  [${code}] FY=${fys}, Ledgers=${ledgers}, Items=${items}, Bills=${bills}, Barcodes=${barcodes}, Vouchers=${vouchers}, Productions=${productions}`,
      );

      if (!APPLY) continue;

      // Copy independent masters & transactions in FK-safe order using createMany(skipDuplicates: true)
      const sysSettings = await sys.systemSetting.findMany();
      if (sysSettings.length) {
        await target.systemSetting.createMany({
          data: sysSettings.map((r) => ({ key: r.key, value: r.value as object })),
          skipDuplicates: true,
        });
      }

      const states = await db.state.findMany();
      if (states.length) {
        await target.state.createMany({ data: states, skipDuplicates: true });
      }

      const fyRows = await db.financialYear.findMany();
      if (fyRows.length) {
        await target.financialYear.createMany({
          data: fyRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const taxRates = await db.taxRate.findMany();
      if (taxRates.length) {
        await target.taxRate.createMany({
          data: taxRates.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const units = await db.unit.findMany();
      if (units.length) {
        await target.unit.createMany({
          data: units.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const groups = await db.itemGroup.findMany();
      if (groups.length) {
        await target.itemGroup.createMany({
          data: groups.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const areas = await db.area.findMany();
      if (areas.length) {
        await target.area.createMany({
          data: areas.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const priceLists = await db.priceList.findMany();
      if (priceLists.length) {
        await target.priceList.createMany({
          data: priceLists.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const settings = await db.setting.findMany();
      if (settings.length) {
        await target.setting.createMany({
          data: settings.map((r) => ({ companyId, key: r.key, value: r.value as object })),
          skipDuplicates: true,
        });
      }

      const numberSeries = await db.numberSeries.findMany();
      if (numberSeries.length) {
        await target.numberSeries.createMany({
          data: numberSeries.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const regionTaxRules = await db.regionTaxRule.findMany();
      if (regionTaxRules.length) {
        await target.regionTaxRule.createMany({
          data: regionTaxRules.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const ledgerRows = await db.ledger.findMany();
      if (ledgerRows.length) {
        await target.ledger.createMany({
          data: ledgerRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const openingBalances = await db.ledgerOpeningBalance.findMany();
      if (openingBalances.length) {
        await target.ledgerOpeningBalance.createMany({
          data: openingBalances.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const itemRows = await db.item.findMany();
      if (itemRows.length) {
        await target.item.createMany({
          data: itemRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const boms = await db.itemBom.findMany();
      if (boms.length) {
        await target.itemBom.createMany({ data: boms, skipDuplicates: true });
      }

      const billRows = await db.bill.findMany();
      if (billRows.length) {
        await target.bill.createMany({
          data: billRows.map((r) => ({ ...r, companyId, transport: (r.transport ?? undefined) as object | undefined })),
          skipDuplicates: true,
        });
      }

      const billLines = await db.billLine.findMany();
      if (billLines.length) {
        await target.billLine.createMany({ data: billLines, skipDuplicates: true });
      }

      const taxSummary = await db.billTaxSummary.findMany();
      if (taxSummary.length) {
        await target.billTaxSummary.createMany({ data: taxSummary, skipDuplicates: true });
      }

      const stockRows = await db.stockMovement.findMany();
      if (stockRows.length) {
        await target.stockMovement.createMany({
          data: stockRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const barcodeRows = await db.productBarcode.findMany();
      if (barcodeRows.length) {
        await target.productBarcode.createMany({
          data: barcodeRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const historyRows = await db.productBarcodeHistory.findMany();
      if (historyRows.length) {
        await target.productBarcodeHistory.createMany({
          data: historyRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const prodRows = await db.production.findMany();
      if (prodRows.length) {
        await target.production.createMany({
          data: prodRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const prodInputs = await db.productionInput.findMany();
      if (prodInputs.length) {
        await target.productionInput.createMany({ data: prodInputs, skipDuplicates: true });
      }

      const voucherRows = await db.voucher.findMany();
      if (voucherRows.length) {
        await target.voucher.createMany({
          data: voucherRows.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }

      const voucherLines = await db.voucherLine.findMany();
      if (voucherLines.length) {
        await target.voucherLine.createMany({ data: voucherLines, skipDuplicates: true });
      }

      const allocations = await db.voucherAllocation.findMany();
      if (allocations.length) {
        await target.voucherAllocation.createMany({ data: allocations, skipDuplicates: true });
      }

      const auditRows = await db.auditLog.findMany();
      if (auditRows.length) {
        await target.auditLog.createMany({
          data: auditRows.map((r) => ({
            ...r,
            companyId,
            before: (r.before ?? undefined) as object | undefined,
            after: (r.after ?? undefined) as object | undefined,
          })),
          skipDuplicates: true,
        });
      }

      const printTemplates = await db.printTemplate.findMany();
      if (printTemplates.length) {
        await target.printTemplate.createMany({
          data: printTemplates.map((r) => ({ ...r, companyId })),
          skipDuplicates: true,
        });
      }
    }

    if (APPLY) {
      const authRows = await sys.authAccount.findMany();
      if (authRows.length) {
        await target.authAccount.createMany({
          data: authRows.map((r) => ({
            id: r.id,
            email: r.email,
            passwordHash: r.passwordHash,
            failedAttempts: r.failedAttempts,
            lockedUntil: r.lockedUntil,
            lastCompanyId: r.lastCompany ? companyIdByCode.get(r.lastCompany) ?? null : null,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          })),
          skipDuplicates: true,
        });
      }
    }

    console.log(APPLY ? '[DONE] Data copied safely to ubi_erp.' : '[DONE] Dry-run complete. No writes performed.');
  } finally {
    await target.$disconnect();
    await registry.disconnectAll();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
