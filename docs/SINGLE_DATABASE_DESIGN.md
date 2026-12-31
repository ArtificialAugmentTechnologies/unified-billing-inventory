# Single Database Design (`ubi_erp`)

This document describes the consolidated single-database schema staged at [schema.prisma](file:///e:/unified-billing-inventory/backend/prisma/unified/schema.prisma) and the non-destructive copy script at [migrate-to-single-db.ts](file:///e:/unified-billing-inventory/scripts/migrate-to-single-db.ts).

## Why Single Database?
- Works on any standard cloud MySQL host that provides **1 database**.
- **1 Prisma Client** and **1 migration pipeline** instead of 3 separate databases.
- Multi-company isolation is preserved via `companyId` foreign keys and composite unique constraints.

## Table Groups (36 Tables)

| Domain | Tables |
|---|---|
| **Auth & System (Global)** | `AuthAccount`, `Session`, `SystemSetting`, `State` |
| **Company & Config** | `Company`, `FinancialYear`, `Setting`, `NumberSeries`, `RegionTaxRule` |
| **Masters** | `TaxRate`, `Unit`, `ItemGroup`, `Area`, `PriceList`, `Ledger`, `LedgerOpeningBalance` |
| **Products & Barcodes** | `Item`, `StockMovement`, `ProductBarcode`, `ProductBarcodeHistory` |
| **Billing & Quotations** | `Bill`, `BillLine`, `BillTaxSummary` |
| **Production & BOM** | `ItemBom`, `Production`, `ProductionInput` |
| **Accounting & Audit** | `Voucher`, `VoucherLine`, `VoucherAllocation`, `AuditLog` |
| **Print & Messaging** | `PrintTemplate`, `OutboxMessage`, `WhatsappTemplate`, `ReminderBatch`, `ReminderMessage`, `WhatsappStatusEvent` |

## Key Multi-Tenant Unique Constraints
- `Item`: `@@unique([companyId, code])`
- `Ledger`: `@@unique([companyId, name])`
- `FinancialYear`: `@@unique([companyId, label])`
- `NumberSeries`: `@@unique([companyId, docType, financialYearId])`
- `Bill`: `@@unique([companyId, docType, financialYearId, billNumber])`
- `ProductBarcode`: `@@unique([companyId, barcode])`, `@@unique([companyId, itemId, serialNumber])`
- `PrintTemplate`: `@@unique([companyId, formatKey])`

## Safe Cutover Steps (When Ready)
1. Create an empty MySQL database named `ubi_erp`.
2. Add `DATABASE_URL_UNIFIED="mysql://user:pass@host:3306/ubi_erp"` to `.env`.
3. Validate & generate client:
   ```powershell
   pnpm --filter @ubi/api exec prisma validate --schema prisma/unified/schema.prisma
   pnpm --filter @ubi/api exec prisma generate --schema prisma/unified/schema.prisma
   pnpm --filter @ubi/api exec prisma db push --schema prisma/unified/schema.prisma
   ```
4. Dry-run and then apply the copy (source DBs are never modified):
   ```powershell
   pnpm --filter @ubi/api exec tsx ../scripts/migrate-to-single-db.ts
   pnpm --filter @ubi/api exec tsx ../scripts/migrate-to-single-db.ts --apply
   ```
5. Switch `backend/src/db.ts` to use the unified client with mandatory `companyId` scoping middleware, verify counts match, and retire the 3 legacy DBs only after full backup.
