# Unified Billing & Inventory Web App

Web application for **Sri Angalamman Fittings** and **Sri Bhagavathi Fittings** (Salem), replacing Partum Inventory 11.3.

## Stack

- **Monorepo**: pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Backend**: Node.js LTS, TypeScript (strict), Express, Zod + `zod-to-openapi` (`/api/docs`), Prisma ORM, Argon2, Pino, Helmet, ExcelJS
- **Databases**: PostgreSQL on Neon — two separate company databases (`NEON_URL_ANGALAMMAN`, `NEON_URL_BHAGAVATHI`) with identical Prisma schema, plus `NEON_URL_SYSTEM` for the single login account & sessions.
- **Frontend**: React, TypeScript, Vite, Tailwind CSS, TanStack Query, TanStack Table, React Hook Form + Zod, IndexedDB (`idb-keyval`)

## Quick Start (Local Development)

1. **Install dependencies**:
   ```powershell
   pnpm install
   pnpm --filter @ubi/api prisma:generate
   ```

2. **Environment**:
   ```powershell
   Copy-Item .env.example .env
   ```

3. **Start local PostgreSQL** (uses `embedded-postgres` on port `54329` with `ubi_system`, `ubi_angalamman`, `ubi_bhagavathi`):
   ```powershell
   pnpm --filter @ubi/api db:dev
   ```

4. **Run migrations & seed** (in a second terminal):
   ```powershell
   pnpm --filter @ubi/api migrate:deploy
   pnpm --filter @ubi/api seed -- --sample
   ```

5. **Run API & Web**:
   ```powershell
   pnpm --filter @ubi/api dev
   pnpm --filter @ubi/web dev
   ```
   - Web UI: `http://localhost:5173`
   - OpenAPI Docs: `http://localhost:4000/api/docs`

## Scripts

- `pnpm typecheck` — TypeScript strict check across all packages
- `pnpm lint` — ESLint across the repo
- `pnpm build` — Build `apps/web` and `apps/api`
- `pnpm test` — Run Vitest suites in `@ubi/shared` and `@ubi/api`
- `pnpm --filter @ubi/api create-admin` — Create/reset the single login account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`

## Production Deployment (Shop LAN)

- Build both apps (`pnpm build`), set `HOST` in `.env` to the shop server's LAN IP (never expose to the public internet), and run `node apps/api/dist/server.js`.
- `apps/api` serves the built `apps/web/dist` static bundle on the same port.
- Windows NSSM service script and Cloudflare Tunnel docs (for `/api/v1/whatsapp/webhook` only) will be added in Phases 1D and 2.
