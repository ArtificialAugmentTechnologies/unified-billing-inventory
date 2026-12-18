# Unified Billing & Inventory — System Architecture & Guide

## 1. Overview
Web application for **Sri Angalamman Fittings** and **Sri Bhagavathi Fittings** (Salem), replacing Partum Inventory 11.3.

- **Monorepo**: `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Backend**: Node.js LTS, TypeScript (strict), Express, Zod + `zod-to-openapi` (`/api/docs`), Prisma 6 (MySQL), Argon2id, Pino, Helmet, ExcelJS, Puppeteer
- **Frontend**: React 19, Vite 6, Tailwind CSS, TanStack Query, TanStack Table, React Hook Form + Zod, `react-i18next` (`en` / `ta`), IndexedDB (`idb-keyval`)
- **Reference Docs**: `docs/BRD_v1.1.pdf`, `docs/ASSUMPTIONS.md`, `docs/CLOUDFLARE_TUNNEL.md`

## 2. Three-Database MySQL Architecture
All data is stored in **MySQL 8+** (`utf8mb4_unicode_ci`) across three isolated databases:
- `ubi_system` (`DATABASE_URL_SYSTEM`): `AuthAccount`, `Session`, `SystemSetting`
- `ubi_angalamman` (`DATABASE_URL_ANGALAMMAN`): Sri Angalamman Fittings business data
- `ubi_bhagavathi` (`DATABASE_URL_BHAGAVATHI`): Sri Bhagavathi Fittings business data

`DbRegistry` (`apps/api/src/db.ts`) selects the company `PrismaClient` strictly from `Session.selectedCompany`, making cross-company access impossible by construction.
- Initialization & seeding: `scripts/db-init.sql`, `scripts/db-setup.ts` (`pnpm db:setup`), `scripts/verify-db.ts` (`pnpm verify-db`)
- Backups: `scripts/backup.ps1` (`mysqldump`)

## 3. Authentication & Company Select
- **Login (`LoginPage.tsx` & `loginSchema`)**: Field label & placeholder `"Gmail"`, validated on client and server to end with `@gmail.com` (`"Enter a valid Gmail"`). Seeded via `SEED_EMAIL` and `SEED_PASSWORD` in `.env`.
- **Company Select (`CompanySelectPage.tsx`)**: Displays both companies without financial-year labels on cards; internal `FinancialYear` logic remains active for billing and numbering.

## 4. Gap-Free Numbering (`NumberSeries`)
- Per `(docType, financialYearId)` in `NumberSeries`, allocated inside `prisma.$transaction` using InnoDB row locking (`SELECT ... FROM NumberSeries ... FOR UPDATE` in `apps/api/src/services/numbering.ts`).
- Applies to Sales (`{number}/{fy}`, `H-{number}`, `{number}/{fyStart}`) and Purchases (`P-{number}/{fy}`). Cancelled bills retain their numbers.

## 5. Sales Entry & Recent Rates
- **3-Column 12-Col Header (`SalesPage.tsx`)**:
  - **Left (4/12)**: Type-to-search Party Name (auto UPPERCASE), read-only Address, and GST/Cell/State + Balance.
  - **Middle (3/12)**: Document Type, Bill Type (Credit/Cash) + Sales Type (Wholesale/Retail/Export), read-only Bill No + Bill Date.
  - **Right (5/12)**: **Recent Sales** panel (`GET /api/v1/sales/recent-rates?partyId=&itemId=&limit=20&allParties=false`), ordered strictly `date DESC, seriesNumber DESC` with `Latest` highlight, `F4` + Up/Down/Enter keyboard selection, `"All parties"` toggle, and `"Last purchase cost"`.
- **Item Grid & Footer**: `Sno | Code | Item Name | Qty | Rate | Amount | Dis Amt | Tax`, yellow totals footer (`Items (N)`), big red `NET TOTAL` + `Round Off` + `Received` + blue `Balance`, and buttons `Dc`, `Quotation`, `Order`, `Addons`, `Option`, `Discount`, `Save`, `Exit`. Saving returns cleanly to the list with no print popup.

## 6. Purchases
- Supports create, **Edit** (`PUT /api/v1/purchases/:id`, reversing & rewriting lines, tax summary, and stock movements atomically, bumping `Bill.version`, and writing `AuditLog`), and **Cancel** with reason (`POST /api/v1/purchases/:id/cancel`).
- Edits are blocked (`409 Conflict`) if the bill is cancelled or fully settled by `VoucherAllocation` + `received`.
- Auto-allocates `P-{n}/{fy}` bill number while keeping `supplierBillNo` and `supplierBillDate` separate.

## 7. Ledger (Party) Schema & Form
- Single `addressLine1` field (`addressLine2..4` merged into `addressLine1` and dropped via migration `20261216130000_simplify_ledger_address_and_fields`).
- Removed fields: `preferredLanguage`, `creditDays`, `creditLimit`. Receivables ageing uses bill-date-based ageing.
- Layout: Address -> City / District | Pincode (6 digits for India) -> State (36 Indian states/UTs dropdown when Country = India, free text otherwise) | Country dropdown (default India).
- Dashboard Quick Actions includes `"Create Ledger"` linking to `/ledgers/new`.

## 8. English / தமிழ் (Tamil) i18n & Layout Stability
- `react-i18next` with `apps/web/src/locales/en.json` and `apps/web/src/locales/ta.json` (verified by `apps/web/tests/i18n.test.ts`).
- Settings page includes `"Language"` (`English` / `தமிழ்`), persisted in `Setting` (`uiLanguage`) and `localStorage`, applying immediately without reload.
- Layout stability: `html { scrollbar-gutter: stable; }`, `100dvh` shell with internal scroll, `table-layout: fixed`, `prefers-reduced-motion` support, verified with zero horizontal overflow at `1280x720`, `1366x768`, `1536x864`, `1920x1080`, and `2560x1440`.
