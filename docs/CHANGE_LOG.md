# Unified Billing & Inventory — Engineering & Change Log

**Prepared by:** Artificial Augment Technologies (A² Technologies)  
**Client:** Sri Angalamman Fittings & Sri Bhagavathi Fittings, Salem  
**Document Standard:** A² Technologies Brand & Organisation Guide (Edition Dec 2026)  
**Rule:** Every future update to this repository must be appended to this log with **Date / Version**, **Files Changed**, **What Changed**, and **Purpose**, and regenerated via `node scripts/generate-changelog-pdf.mjs`.

---

## 01 · Previous Releases & Milestones

| Version / Commit | Date | Files Changed | What Changed | Purpose |
|---|---|---|---|---|
| `9e46643` | Phase 1A | `apps/api/src/*`, `apps/web/src/*`, `prisma/*`, `packages/shared/*` | Foundation API, Argon2id auth, strict dual-company DB isolation (`ANGALAMMAN` / `BHAGAVATHI`), Ledger/Item/Master CRUD, and React web shell. | Establish secure LAN-only dual-company architecture. |
| `0f3a896` | Build Fix | `apps/api/tsup.config.ts` | Enabled `tsup` shims and `createRequire` banner for Prisma ESM bundle. | Ensure clean production Node.js bundling. |
| `ba70914` | MySQL & UI | `prisma/*/schema.prisma`, `scripts/db-init.sql`, `apps/web/src/features/*`, `README.md` | Migrated to 3 MySQL databases (`ubi_system`, `ubi_angalamman`, `ubi_bhagavathi`), InnoDB `FOR UPDATE` gap-free numbering, Sales/Purchase grids, Recent Sales panel, English/Tamil i18n. | Full MySQL persistence and Partum-style keyboard-driven billing. |
| `40bd1bd` | Audit Fixes | `apps/api/src/services/billService.ts`, `apps/web/src/App.tsx`, `scripts/backup.ps1` | Server-side authoritative total/GST calculations, lazy-loaded routes, removed secrets/leftovers, updated backup scripts and README. | Eliminate client-tampering risks and improve load performance. |
| `0dca8a4` | Archive & Filters | `apps/api/src/modules/bills.ts`, `apps/web/src/features/PastBillsPage.tsx`, `apps/web/src/features/ReportsPage.tsx` | Added date-wise filters, Production raw-material cost breakdown, Ledger statement PDF, Past Bills & FY Archive, and dynamic Report summary. | Support multi-year bill lookup, production costing, and party statements. |
| `c051bb9` | Production & Rates | `apps/api/src/modules/stockProduction.ts`, `apps/web/src/features/InventoryProductionPage.tsx`, `apps/web/src/features/SalesPage.tsx` | Added production cost/sale price & edit support, frozen Reports summary footer, and automatic item rate population on Sales line selection. | Speed up billing entry and production margin tracking. |
| `173dcd1` | Reports Scroll | `apps/web/src/features/ReportsPage.tsx` | Locked outer layout height (`100dvh`) so only the report table scrolls internally. | Prevent page jumping and keep totals visible on Windows Chrome. |
| `a454dac` | Filters & Share | `apps/web/src/features/SalesPage.tsx`, `PurchasesPage.tsx`, `InventoryProductionPage.tsx` | Added Cash/Credit filter, 2s toast auto-dismiss, inline Gmail/WhatsApp share buttons, and whole-number stock adjustments. | Streamline daily counter billing and inventory corrections. |
| `a92797b` | UI & Payments | `apps/web/src/features/DashboardPage.tsx`, `SalesPage.tsx`, `PurchasesPage.tsx`, `ItemsPage.tsx` | Refined Dashboard charts/cards, purchase payment settlement flow, modal alignment, and global `Ctrl+K` search. | Improve usability and purchase outstanding tracking. |
| `d0d0c1c` | Theme V2 | `apps/web/src/index.css` | Added Plum & Champagne luxury colour palette (Version 2). | Provide a high-contrast luxury visual theme option. |
| `df51da1` | Cleanup & Docs | `docs/DATABASE_SCHEMA_AND_KEYS.pdf`, `apps/api/*` | Removed unused code and generated full MySQL database schema & key relationship PDF. | Keep codebase clean and document all database tables/FKs. |
| `8b147bb` | Theme V3 | `apps/web/src/index.css` | Added Royal Purple, Warm Cream & Gold colour palette (Version 3). | Offer a light-mode executive colour theme. |
| `f663400` | Home & Themes | `apps/web/src/features/HomePage.tsx`, `apps/web/src/components/Layout.tsx`, `apps/web/src/index.css` | Added company-specific Home landing page (Angalamman / Bhagavathi), V1/V2/V3 live theme switcher, collapsible sidebar with tooltips, and workspace animations. | Tailored brand landing experience and instant theme switching. |

---

## 02 · Latest Updates (Dec 2026)

| Date | Files Changed | What Changed | Purpose |
|---|---|---|---|
| 2026-12-24 | `apps/web/src/features/LoginPage.tsx`, `apps/web/src/index.css` | Removed Blueprint Grid & Light Beams; upgraded background canvas to warm depth-of-field floating gold dust & rising embers; styled Sign In card as dark frosted glass with Royal Purple button; added visible champagne-gold (`#E1C07B`) password show/hide toggle and hid Edge's dark native reveal icon; softened Company Select vignette and Bhagavathi spark-yellow glow. | Match the modern dark Sign In reference UI, make the password toggle clearly visible, and reduce glare on Company Select. |
| 2026-12-25 | `apps/api/src/modules/remindersAdmin.ts`, `apps/api/src/app.ts`, `apps/api/src/middleware.ts`, `apps/api/src/modules/auth.ts`, `apps/api/tests/auth-company.test.ts`, `apps/api/tests/billing-flow.test.ts` | **Security Hardening:** Anchored `/api/v1/backup/run` strictly inside `BACKUP_DIR` (blocks `../` and absolute path traversal); made `GET`/`POST /api/v1/whatsapp/webhook` fail closed when `WHATSAPP_VERIFY_TOKEN` or `WHATSAPP_APP_SECRET` is unset and verified HMAC-SHA256 against raw request bytes; added `Referer` host check in `sameOriginGuard`; added rate limiting to `/auth/change-password`; pruned expired sessions on login; added automated security regression tests. | Protect against arbitrary file writes, unauthenticated webhook spoofing, CSRF/cross-origin requests, password brute-force, and session table bloat. |
| 2026-12-25 | `apps/api/src/modules/bills.ts`, `apps/api/src/services/pdf.ts`, `apps/web/src/features/PastBillsPage.tsx` | Added temporary previous-year querying (`year=2024`, etc., back to `FY 2020-21`) and `All Financial Years` option in Past Bills without creating permanent empty FY cards; added **Print Year Records** (`POST /api/v1/past-bills/pdf`) to export all matching bills and totals of the selected year as an A4 PDF. | Let users inspect any historical year (such as 2024) on demand without cluttering the archive cards, and print complete yearly records. |
| 2026-12-25 | `docs/CHANGE_LOG.md`, `scripts/generate-changelog-pdf.mjs`, `docs/UBI_CHANGE_LOG_A2_GUIDE.pdf` | Created the living A² Technologies-formatted Change Log and automated PDF generator. | Maintain an auditable, brand-consistent record of every file change and its purpose. |

---

## 03 · How to Append Future Changes

1. Add a new row to **Section 02 · Latest Updates** in `docs/CHANGE_LOG.md` with:
   - **Date** (`YYYY-MM-DD`)
   - **Files Changed** (exact relative paths)
   - **What Changed** (concise technical summary)
   - **Purpose** (business or security reason)
2. Regenerate the PDF:
   ```powershell
   node scripts/generate-changelog-pdf.mjs
   ```
3. Commit and push `docs/CHANGE_LOG.md` and `docs/UBI_CHANGE_LOG_A2_GUIDE.pdf` along with your code changes.
