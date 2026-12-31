# Unified Billing & Inventory Web App

A full-stack, keyboard-first **Billing, Inventory, Barcode, GST & Accounting** web application built for **Sri Angalamman Fittings** and **Sri Bhagavathi Fittings** (Salem, Tamil Nadu).

Includes **desktop ERP + auto-responsive mobile view (`/mobile` + PWA)** served from **one single URL**, **gap-free MySQL InnoDB transaction numbering**, **exact `Decimal` arithmetic**, **unique serialized Code 128 unit barcodes**, **Puppeteer A4 / Half-A4 PDF printing**, **Excel exports**, and **English / தமிழ் (Tamil)** UI support (with all database records stored in English).

---

## Table of Contents

1. [Project Structure](#1-project-structure)
2. [Tech Stack](#2-tech-stack)
3. [Database Architecture](#3-database-architecture)
4. [Quick Start (Local)](#4-quick-start-local)
5. [Single-Link Desktop & Mobile (PWA)](#5-single-link-desktop--mobile-pwa)
6. [Key Features](#6-key-features)
7. [Testing & Verification](#7-testing--verification)
8. [Deployment & Backups](#8-deployment--backups)

---

## 1. Project Structure

```text
unified-billing-inventory/
├── frontend/                  # React + Vite + Tailwind UI (@ubi/web)
│   ├── public/                # Logos, banners, PWA manifest (manifest.webmanifest)
│   ├── src/
│   │   ├── components/        # AppShell (sidebar, topbar, Ctrl+K), A2Brand, ui.tsx
│   │   ├── features/          # Pages (HomePage, SalesPage, PurchasesPage, BarcodesPage,
│   │   │                      # ScanSalesPage, PastBillsPage, LedgersPage, ItemsPage,
│   │   │                      # InventoryProductionPage, VouchersPage, ReportsPage,
│   │   │                      # RemindersPage, MorePages, LoginPage, CompanySelectPage)
│   │   │   └── mobile/        # MobileSheets, MobileScanSaleSheet, MobileSalesChart
│   │   ├── lib/               # API client, IndexedDB cache, barcode SVG, sync, types
│   │   ├── locales/           # en.json & ta.json (English / Tamil UI)
│   │   └── App.tsx            # Router + ResponsiveRouteBridge (auto desktop/mobile)
│   └── tests/                 # i18n key parity tests
│
├── backend/                   # Node.js + Express + Prisma API (@ubi/api)
│   ├── prisma/
│   │   ├── system/            # Active System DB schema (ubi_system)
│   │   ├── company/           # Active Company DB schema (ubi_angalamman, ubi_bhagavathi)
│   │   └── unified/           # Staged single-DB schema (ubi_erp — 36 tables)
│   ├── src/
│   │   ├── modules/           # auth, bills, barcodes, items, ledgers, masters,
│   │   │                      # reports, vouchers, stockProduction, printShare, remindersAdmin
│   │   ├── services/          # billService, numbering, ledgerBalance, financialYear,
│   │   │                      # pdf, excel, audit, auth, session
│   │   └── seed/              # Idempotent company, masters, tax & state seeders
│   └── tests/                 # Vitest + Supertest integration tests
│
├── shared/                    # Shared Zod schemas, tax engine & formatters (@ubi/shared)
│   ├── src/                   # money, tax, financialYear, region, format, schemas
│   └── tests/                 # Unit tests for tax & money helpers
│
├── scripts/
│   ├── db-init.sql            # Creates ubi_system, ubi_angalamman, ubi_bhagavathi
│   ├── db-setup.ts            # Runs init SQL, Prisma migrate deploy & seed
│   ├── migrate-to-single-db.ts# Non-destructive copy tool: 3 DBs -> 1 DB (ubi_erp)
│   ├── verify-db.ts           # Verifies MySQL connections, counts & numbering
│   ├── seed-rich-data.ts      # Demo data seeder (do NOT run in production)
│   ├── backup.ps1             # Encrypted mysqldump backup script
│   └── nssm-install.ps1       # Windows service installer
│
├── docs/
│   ├── SINGLE_DATABASE_DESIGN.md
│   ├── SYSTEM_ARCHITECTURE_AND_GUIDE.md
│   ├── CHANGE_LOG.md
│   └── CLOUDFLARE_TUNNEL.md
├── vercel.json                # Static frontend build config (output: frontend/dist)
├── pnpm-workspace.yaml        # Workspaces: frontend, backend, shared
└── package.json
```

---

## 2. Tech Stack

| Layer | Technology |
| --- | --- |
| **Monorepo** | `pnpm` workspaces (`frontend`, `backend`, `shared`) |
| **Frontend** | React 18, TypeScript (strict), Vite 6, Tailwind CSS 4, TanStack Query & Table, `react-i18next` (EN / TA) |
| **Backend API** | Node.js >= 20 LTS, Express 5, TypeScript (strict), Zod, OpenAPI (`/api/docs`), Helmet, Pino, Rate Limiter |
| **Database & ORM** | MySQL 8+ (`utf8mb4`), Prisma ORM (active 3-DB setup + staged single-DB `ubi_erp` schema) |
| **Auth & Security** | Argon2id password hashing, `HttpOnly` session cookies, brute-force lockout, LAN CIDR allow-list, `Permissions-Policy: camera=(self)` |
| **Money & Tax** | `decimal.js` + MySQL `DECIMAL(14,2)` / `(14,3)` everywhere — zero floating-point drift |
| **Barcodes & Printing** | Code 128B unique serialized unit barcodes (`ITM-0014-000001`), Puppeteer A4 / Half-A4 PDF, ExcelJS `.xlsx` |

---

## 3. Database Architecture

### Active Setup (3 MySQL Databases)
- `ubi_system` — `AuthAccount`, `Session`, `SystemSetting`
- `ubi_angalamman` — All business data for **Sri Angalamman Fittings**
- `ubi_bhagavathi` — All business data for **Sri Bhagavathi Fittings**

### Staged Single-Database Setup (`ubi_erp`)
For cloud hosting plans limited to 1 database, a complete **36-table single-database schema** is ready at `backend/prisma/unified/schema.prisma` along with a safe read-only-source copy script at `scripts/migrate-to-single-db.ts`. See [docs/SINGLE_DATABASE_DESIGN.md](docs/SINGLE_DATABASE_DESIGN.md) for the full table list and cutover steps.

---

## 4. Quick Start (Local)

### Prerequisites
- **Node.js >= 20**, **pnpm 9.x**, **MySQL 8+**, and **Chrome / Edge** (for PDF export).

### 1. Install & Configure
```powershell
pnpm install
# Copy .env.example to .env and fill in MySQL URLs + SEED_EMAIL + SEED_PASSWORD
```

### 2. Initialize Databases
```powershell
pnpm db:setup
pnpm verify-db
```

### 3. Build & Run
```powershell
# Production mode (single server serving API + built frontend)
pnpm build
pnpm --filter @ubi/api start
```

Open **http://127.0.0.1:4000** in your browser.
- Health check: **http://127.0.0.1:4000/api/v1/health**
- API Docs (dev mode): **http://127.0.0.1:4000/api/docs**

### Development Mode (Hot Reload)
```powershell
# Terminal 1: Backend API (port 4000)
pnpm --filter @ubi/api dev

# Terminal 2: Frontend Vite (port 5173, proxies /api to 4000)
pnpm --filter @ubi/web dev
```

---

## 5. Single-Link Desktop & Mobile (PWA)

One single URL automatically serves **both** devices via `ResponsiveRouteBridge` in `frontend/src/App.tsx`:
- **Laptop / Desktop (`>= 768px`):** Opens the full desktop ERP interface.
- **Mobile Phone OR DevTools Inspect Mobile Mode (`< 768px`):** Automatically switches to the full-screen Mobile View (`/mobile`, without the desktop phone bezel).
- **Manual Preview:** Desktop top bar **`Mobile`** button opens the phone-frame preview anytime.
- **Force Desktop:** Add `?view=desktop` to stay in desktop view for the session.
- **Install on Phone:** Linked `frontend/public/manifest.webmanifest` lets staff tap **Add to Home Screen** and launch directly into `/mobile`.

---

## 6. Key Features

- **Sales & GST Billing:** Keyboard-first 3-column entry, searchable Party & Product dropdowns, Cash / Credit / Split (`Cash + Bank/UPI`) payments, line + bill discounts, auto gap-free numbering (`SELECT ... FOR UPDATE`), recent rates panel.
- **Quotations & Estimates:** Saved as `Pending` with `Valid Until` date (no stock deduction, excluded from GST/sales reports), one-click **Convert to Sale** or **Mark as Lost**.
- **Purchases & Stock:** Supplier bills with freight/other charges, atomic edit & cancellation reversals, movement-based stock ledger, BOM production runs.
- **Unique Serialized Barcodes:** Generates one unique Code 128B barcode per unit (`<ProductCode>-000001`, expanding past `999999`), supports `A4 3×8`, `A4 4×10`, and `Thermal 50×25 mm` layouts, blocks double-selling, automatically resets barcodes to `AVAILABLE` on bill cancel/edit/return with full status history, and keeps legacy product codes scannable.
- **Ledgers (`Customer`, `Seller`, `Both`):** Party statements, CR/DR balances, bill allocations, and opening balances.
- **Reports & Past Bills:** TaxWise, HSN Summary, Sales/Purchase Registers, Day Book, financial-year archive with custom year filter, B&W print PDFs, and `.xlsx` Excel exports.
- **Multi-Language (`English` / `தமிழ்`):** Full UI translation on both desktop and mobile while storing database records in English.
- **Shortcuts:** `Ctrl + K` global search, `Alt + 1..9` module shortcuts, and clickable quick-action cards without browser URL hover previews.

---

## 7. Testing & Verification

```powershell
pnpm typecheck   # TypeScript check across shared, backend, frontend
pnpm lint        # ESLint across entire repo
pnpm build       # Production build for all 3 packages
pnpm test        # Vitest unit + Supertest API integration tests
```

---

## 8. Deployment & Backups

- **Recommended Hosting:** Single server (Railway, Render, or DigitalOcean VPS) running `backend/dist/server.js` serving both `/api/v1` and `frontend/dist` over HTTPS (required for mobile camera barcode scanning on all networks).
- **Backup:** Run `scripts/backup.ps1` to create timestamped MySQL dumps.
- **Windows Service:** Run `scripts/nssm-install.ps1` as Administrator (defaults to `backend/`).
