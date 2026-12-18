# Unified Billing & Inventory Web App

A full-stack, keyboard-first **Billing, Inventory, GST & Accounting** web application built for **Sri Angalamman Fittings** and **Sri Bhagavathi Fittings** (Salem, Tamil Nadu), replacing legacy desktop billing (Partum Inventory 11.3).

Designed for shop-floor speed on Windows Chrome (1280×720 up to 2560×1440 at 80%–150% zoom) with **strict database-level isolation** between both companies, **gap-free MySQL InnoDB transaction numbering**, **exact `Decimal` arithmetic** (no floating-point rounding drift), **Puppeteer A4 / Half-A4 PDF printing**, and **English / தமிழ் (Tamil)** UI support.

---

## Table of Contents

1. [Architecture & Tech Stack](#1-architecture--tech-stack)
2. [Database Isolation (3 MySQL Databases)](#2-database-isolation-3-mysql-databases)
3. [Repository Structure](#3-repository-structure)
4. [Prerequisites & Setup](#4-prerequisites--setup)
5. [Running the Project](#5-running-the-project)
6. [Segment-by-Segment Feature Guide](#6-segment-by-segment-feature-guide)
   - [Sign-In Page & Security](#61-sign-in-page--security)
   - [Company Selection (Angalamman & Bhagavathi)](#62-company-selection-angalamman--bhagavathi)
   - [Dashboard & Quick Actions](#63-dashboard--quick-actions)
   - [Billing & Sales](#64-billing--sales)
   - [Purchases](#65-purchases)
   - [Ledgers & Party Shop Activity](#66-ledgers--party-shop-activity)
   - [Items, Inventory & Production](#67-items-inventory--production)
   - [Vouchers, Reports & GST Summaries](#68-vouchers-reports--gst-summaries)
   - [Reminders, Settings & Multi-Language (English / தமிழ்)](#69-reminders-settings--multi-language-english--தமிழ்)
7. [Testing & Verification](#7-testing--verification)
8. [Backup, Restore & LAN Deployment](#8-backup-restore--lan-deployment)

---

## 1. Architecture & Tech Stack

| Layer | Technology |
| --- | --- |
| **Monorepo** | `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`) |
| **Backend API** | Node.js LTS, Express, TypeScript (strict), Zod validation, `zod-to-openapi` (`/api/docs`), `pino`, `helmet`, `express-rate-limit` |
| **Database & ORM** | MySQL 8+ (`utf8mb4` / `utf8mb4_unicode_ci`), Prisma ORM (two generated clients: `system` & `company`) |
| **Auth & Security** | `@gmail.com` account, Argon2id password hashing, `httpOnly` session cookie, brute-force lockout, configurable Idle Session Timeout, LAN CIDR allow-list |
| **Money & Tax** | `decimal.js` & MySQL `DECIMAL(14,2)` / `DECIMAL(14,3)` everywhere, HSN-wise GST summaries, round-off to nearest rupee |
| **PDF & Excel** | Puppeteer (`puppeteer-core` + local Inter / Noto Sans Tamil fonts) for A4 & Half-A4 bills; ExcelJS for `.xlsx` imports & exports |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, TanStack Query, TanStack Table, React Hook Form + Zod, `react-i18next` (EN / TA) |
| **Testing** | Vitest (unit), Supertest (API integration), Playwright (`playwright-core`) |

---

## 2. Database Isolation (3 MySQL Databases)

Cross-company data mixing is impossible by construction using three separate MySQL databases managed by `DbRegistry`:

- `ubi_system` — `AuthAccount`, `Session` (stores `selectedCompany`), `CompanyProfile` metadata, system-level audit & configuration.
- `ubi_angalamman` — All Ledgers, Items, Bills, Stock Movements, Vouchers, Number Series, Financial Years, Settings, and Audit Logs for **Sri Angalamman Fittings**.
- `ubi_bhagavathi` — Identical schema, completely isolated data for **Sri Bhagavathi Fittings**.

Every authenticated API request resolves `req.db` strictly from `Session.selectedCompany`.

---

## 3. Repository Structure

```text
unified-billing-inventory/
├── apps/
│   ├── api/                 # Express REST API (/api/v1), Prisma schemas & migrations, PDF & Excel services
│   │   ├── prisma/
│   │   │   ├── system/      # System DB schema & migrations
│   │   │   └── company/     # Company DB schema & migrations
│   │   ├── src/
│   │   │   ├── modules/     # auth, bills, items, ledgers, masters, printShare, remindersAdmin, reports, stockProduction, vouchers
│   │   │   ├── services/    # billService, ledgerBalance, numbering (SELECT ... FOR UPDATE), pdf, audit, financialYear
│   │   │   └── seed/        # Idempotent company, masters, tax rules & sample data seeders
│   │   └── tests/           # Vitest + Supertest suites (auth, numbering, billing, purchase edit, recent rates, masters)
│   └── web/                 # React + Vite + Tailwind frontend
│       ├── public/          # Company logos, welcome banners & login assets
│       └── src/
│           ├── components/  # AppShell (sidebar, company chip, offline indicator, key modal), UI primitives
│           ├── features/    # LoginPage, CompanySelectPage, DashboardPage, SalesPage, PurchasesPage,
│           │                # LedgersPage (+ LedgerActivityPage), ItemsPage, InventoryProductionPage,
│           │                # VouchersPage, ReportsPage, RemindersPage, MorePages
│           └── locales/     # en.json & ta.json (English / Tamil translations)
├── packages/
│   └── shared/              # Shared Zod schemas, Decimal helpers, tax engine, Indian formatting (INR, words, dd/mm/yyyy)
├── scripts/
│   ├── db-init.sql          # Creates ubi_system, ubi_angalamman, ubi_bhagavathi (utf8mb4)
│   ├── db-setup.ts          # Runs init SQL, Prisma migrate deploy on all 3 DBs, and seeds
│   ├── seed-rich-data.ts    # Seeds realistic full-detail ledgers, items, purchases & sales (~80% Paid / ~20% Pending)
│   ├── verify-db.ts         # Verifies all 3 MySQL DBs, tables, row counts, and transactional rollback
│   └── backup.ps1           # Encrypted mysqldump backup script for Windows
├── docs/
│   ├── SYSTEM_ARCHITECTURE_AND_GUIDE.md
│   ├── SYSTEM_ARCHITECTURE_AND_GUIDE.pdf
│   └── CLOUDFLARE_TUNNEL.md
└── package.json
```

---

## 4. Prerequisites & Setup

### Prerequisites
- **Node.js** `>= 20` LTS
- **pnpm** `9.x` (`npm install -g pnpm`)
- **MySQL Server 8.0+** running locally (e.g. `127.0.0.1:3306`)
- **Google Chrome / Edge** (used by `puppeteer-core` for PDF generation)

### Step 1: Install Dependencies
```bash
pnpm install
```

### Step 2: Configure `.env`
Copy `.env.example` to `.env` in the repository root and set your MySQL credentials and seed login:

```env
DB_PROVIDER=mysql
DATABASE_URL_SYSTEM="mysql://root:YOUR_PASSWORD@127.0.0.1:3306/ubi_system"
DATABASE_URL_ANGALAMMAN="mysql://root:YOUR_PASSWORD@127.0.0.1:3306/ubi_angalamman"
DATABASE_URL_BHAGAVATHI="mysql://root:YOUR_PASSWORD@127.0.0.1:3306/ubi_bhagavathi"

SEED_EMAIL="owner@gmail.com"
SEED_PASSWORD="YourStrongPassword123"
TEST_MYSQL_PASSWORD="YOUR_PASSWORD"
COOKIE_SECURE=false
PORT=4000

# Optional: SMTP Email & Encrypted Backups
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_USER=your-email@gmail.com
# SMTP_PASS=your-app-password
# BACKUP_PASSPHRASE=strong-backup-passphrase
```

> **Note:** `.env` is excluded via `.gitignore` and never committed to source control.

### Step 3: Initialize Databases, Migrate & Seed
```bash
# Creates ubi_system, ubi_angalamman, ubi_bhagavathi, runs Prisma migrations, and seeds initial data
pnpm db:setup

# (Demo-only, do NOT run in production) Seed rich sample Ledgers, Items, Purchases & Sales (~80% Paid / ~20% Pending)
pnpm --filter @ubi/api exec tsx ../../scripts/seed-rich-data.ts

# Verify all 3 MySQL connections, table counts, and transactional numbering
pnpm verify-db
```

---

## 5. Running the Project

### Development Mode (API + Web with Hot Reload)
Run API and Web in separate terminals (or run `pnpm build` then `pnpm --filter @ubi/api start`):

```bash
# Terminal 1: Backend API on http://127.0.0.1:4000
pnpm --filter @ubi/api dev

# Terminal 2: Frontend Vite Dev Server (proxies /api to 4000)
pnpm --filter @ubi/web dev
```

### Production Mode (Single Node Server Serving Built Web App)
```bash
# Build shared, web (Vite dist), and api (tsup dist/server.js)
pnpm build

# Start unified production server on http://127.0.0.1:4000
pnpm --filter @ubi/api start
```

Open **http://127.0.0.1:4000** in Chrome. OpenAPI documentation is available at **http://127.0.0.1:4000/api/docs**.

---

## 6. Segment-by-Segment Feature Guide

### 6.1 Sign-In Page & Security
- **Gmail Validation:** Accepts `@gmail.com` addresses only (validated on both client and server with inline feedback `"Enter a valid Gmail"`).
- **Security:** Passwords hashed with **Argon2id**, stored in `ubi_system`, `httpOnly` session cookie, automatic account lockout after repeated failed attempts.
- **Visual Animations (GPU-composited & production-safe):**
  - Ambient drifting radial orbs (`transform` / `opacity` only), subtle golden blueprint grid, and an interactive LAN particle network canvas (`devicePixelRatio` capped at `2`, automatically pauses when `document.hidden` is true, and respects `prefers-reduced-motion`).
  - Centered company crest with dual counter-rotating gold halos.

### 6.2 Company Selection (Angalamman & Bhagavathi)
After signing in, the user chooses which business workspace to enter:
- **Sri Angalamman Fittings** (Blue theme `#3B5BDB` — Automotive two-wheeler crash guards, bumpers, lady handles, and fittings; `NOS` / `SET` units).
- **Sri Bhagavathi Fittings** (Teal theme `#0F8B8D` — Industrial hardware, brass/SS fittings, weight-based & export billing; `KG` / `NOS` units).
- Features curtain-reveal & spotlight hover transitions.
- **Switch Company** is always accessible in the top header bar so the owner can switch between companies without logging out.

### 6.3 Dashboard & Quick Actions
- **Company-Themed Welcome Banner:** Displays the company's custom banner imagery, current date, and instant action shortcuts (**View Reports**, **Quick Billing**).
- **Live KPI Tiles:** Total Sales, Total Purchases, Inventory Value, Outstanding, and Today's Transactions.
- **Quick Actions:**
  - **New Bill** (`/sales?new=1`)
  - **Create Ledger** (`/ledgers/new`)
  - **Add Item** (`/items?new=1`)
  - **Add Purchase** (`/purchases?new=1`)
  - **View Reports** (`/reports`)
  - **Low Stock** (`/inventory?low=1`)
- **Offline Outage Protection:** Live Online/Offline indicator in the header; items and ledgers are cached locally in IndexedDB for instant search, and unsaved bills are preserved as local drafts.

### 6.4 Billing & Sales
- **Sales Entry (Keyboard-First 3-Column Header):**
  - **Left (4/12):** Party Name (type-to-search, auto-UPPERCASE) with auto-filled Address, GSTIN, Mobile, State, and live Dr/Cr Balance.
  - **Middle (3/12):** Document Type (`TAX INVOICE`, `ESTIMATE`, `QUOTATION`, `SALES ORDER`, `DELIVERY CHALLAN`, `SALE RETURN`, `EXPORT`, `HARDWARE`), Bill Type (`Credit` / `Cash`), Sales Type (`Wholesale` / `Retail` / `Export`), auto-allocated gap-free Bill No (`SELECT ... FOR UPDATE`), and Bill Date.
  - **Right (5/12):** **Recent Sales** panel (`F4` focus) showing previous sales of the focused item in strict descending order (`date DESC, seriesNumber DESC`) with `All parties` toggle and **Last purchase cost**. Clicking any row copies Rate & Discount % into the active line.
- **Item Grid & Totals:** Sticky header, whole-number Quantity, Rate, Amount, Discount Amount, GST %, Product Stock Inspector (`Package` icon), yellow summary row (`Items (N)`, `+ Add Line`), big red **NET TOTAL** with Round-off, Received, Balance, and action buttons (`Dc`, `Quotation`, `Order`, `Addons`, `Option`, `Discount`, `Save`, `Exit`).
- **Sales List:**
  - Search by Bill No/Party, filter by Party, Document Type, and Payment Status (`All`, `Outstanding`, `Paid`).
  - Displays **Bill No**, **Date**, **Type**, **Mode** (`CASH` / `CREDIT`), **Party**, **Total**, **Payment** (`Paid` / `Pending ₹...`), and **Print / Edit / Cancel** actions.
  - Clicking any row opens the full-page editor.
  - **Connected Bottom Summary Strip:** Internally scrollable table with a flush 4-metric footer showing **Total Net Sales**, **Total Outstanding**, **Total Credit**, and **Total Cash**.

### 6.5 Purchases
- **Purchase Entry & Edit:** Matches the Sales Entry 3-column layout:
  - **Left:** Supplier (Seller) with auto-filled Address, GSTIN, Mobile, State, and `+ New Seller`.
  - **Middle:** Document Type (`PURCHASE`, `PURCHASE_RETURN`, `PURCHASE_ORDER`, `INWARD`, `RCM`), auto gap-free Bill No (`P-{n}/{fy}`), Bill Date, Supplier Bill No, and Supplier Bill Date.
  - **Right:** **Recent Purchases** panel with `All suppliers` toggle showing previous purchase rates, total cost, and tax-inclusive rates.
- **Purchase Edit & Cancel:** Full-page edit atomically reverses old stock movements, writes new ones, increments `Bill.version`, and logs before/after snapshots in the Audit Log.
- **Purchases List:** Includes **Mode** (`CASH` / `CREDIT`), Party & Payment Status filters, internally scrollable table, and connected footer showing **Total Net Purchases**, **Total Outstanding**, **Total Credit**, and **Total Cash**.

### 6.6 Ledgers & Party Shop Activity
- **Categories:** `Customer (Buyer)` and `Seller (Supplier)` with auto-UPPERCASE names.
- **Simplified Address:** Single Address field, City/District, 6-digit Pincode (when India), Country dropdown (default India), and 36 Indian States/UTs with GST state codes (or free-text State for export).
- **Party Shop Activity (`/ledgers/:id`):** Clicking any ledger opens its complete activity view with:
  - **All / Purchased-Sold / Bill Transactions** filter tabs and **From Date / To Date** filters.
  - **Items Purchased / Sold in Our Shop** table showing total quantity, last rate, total amount, and bill count per item.
  - **Bills & Transactions** table; clicking any item or bill row opens the corresponding Sales or Purchase bill directly.

### 6.7 Items, Inventory & Production
- **Items Master:** Auto-generated item codes (`ITM-XXXX`), HSN/SAC validation, GST rate (`0%`, `5%`, `12%`, `18%`, `28%`), Purchase Rate, Sale Rate, Min Stock, Opening Stock, and `.xlsx` import/export.
- **Inventory & Stock Ledger:** Movement-based stock summary; clicking any item opens its detailed **Product Stock Details & Movement History** modal (opening stock, purchases, sales, production, adjustments, and current balance).
- **Production & BOM:** Define Bills of Materials for manufactured fittings and record production batches that deduct raw materials and credit finished goods atomically.

### 6.8 Vouchers, Reports & GST Summaries
- **Vouchers:** Receipt & Payment vouchers allocated against outstanding bills, updating `pendingAmount` and party balances.
- **Reports & GST Summaries:**
  - Defaults to **All Reports (Overall Series)** — a unified chronological series of all transactions with Taxable, CGST, SGST, IGST, Round-Off, Total, and Paid/Pending status.
  - Filterable by **Report Type** (`TaxWise Sales`, `HSN Summary`, `Sales Register`, `Purchase Register`, `Day Book`), **Party**, and **From / To** dates, with **Print** and **Export Excel (`.xlsx`)**.

### 6.9 Reminders, Settings & Multi-Language (English / தமிழ்)
- **Payment Reminders:** Configurable overdue thresholds and reminder preview/batch tracking (automated Gmail/WhatsApp retry dispatch and staff-name audit prompts are planned for the next release).
- **Account & Session Settings (Top-Right Key Icon):** Change password and configure **Idle Session Timeout** (5–1440 minutes).
- **Company Settings:** Edit company name, address, phones, GSTIN, bank details, invoice terms & conditions, Estimate visibility, default paper size (`A4` / `HALF_A4`), and **Language** (`English` / `தமிழ்`) with instant switching.

---

## 7. Testing & Verification

```bash
# TypeScript strict check across all packages
pnpm typecheck

# ESLint check
pnpm lint

# Production build (shared + web + api)
pnpm build

# Unit & API integration tests (Vitest + Supertest)
pnpm test
```

---

## 8. Backup, Restore & LAN Deployment

- **Encrypted Database Backup:** Run `scripts/backup.ps1` (uses `mysqldump` across `ubi_system`, `ubi_angalamman`, and `ubi_bhagavathi` to a configurable backup path).
- **LAN-Only Binding:** The Node server binds to the shop LAN (`127.0.0.1` / shop subnet) and enforces a configurable LAN CIDR allow-list.
- **WhatsApp Webhook (Optional Public Ingress, Next Release):** See [docs/CLOUDFLARE_TUNNEL.md](docs/CLOUDFLARE_TUNNEL.md) for path-only Cloudflare Tunnel setup exposing only `/api/v1/whatsapp/webhook`.
