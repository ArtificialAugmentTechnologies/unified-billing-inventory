# Assumptions & Open Items (BRD v1.1)

Where the BRD has open questions (`Q-xx`) or details awaiting client/CA sign-off, the application implements configurable defaults documented here.

| Ref | Topic | Default Implemented | How to Change |
|---|---|---|---|
| **Auth Store** | Single login & sessions | Stored in a dedicated `system` database (`NEON_URL_SYSTEM`) containing only `AuthAccount`, `Session`, and `SystemSetting`. Zero company business data lives here; company DBs remain strictly isolated. | Configure `NEON_URL_SYSTEM` in `.env` (can be a separate Neon project/database). |
| **Q-01** | Agriculture hardware | Handled via Item Groups / Categories; no separate module needed unless requested. | Add Item Groups under **More → Units / Groups / Areas**. |
| **Q-02** | 4 print copy types | Default list: `Original for Recipient`, `Duplicate for Transporter`, `Triplicate for Supplier`, `Office Copy`. | Per-company `copyTypes` setting (`PUT /api/v1/settings/copyTypes`). |
| **Q-03** | Party both Buyer & Seller | Each `Ledger` has a single `category` (`BUYER` or `SELLER`). | If needed later, extend `PartyCategory` enum to include `BOTH`. |
| **Q-04** | Production depth | Planned for Phase 1C as simple consumption entry + optional BOM suggestion. Labour (FR-G3) deferred. | — |
| **Q-06** | Exact GST / TaxWise report layouts | To be matched to CA sample prints in Phase 1C. | — |
| **Q-07** | Region → Tax Mode mapping | Stored in `RegionTaxRule` table per company: `PRIMARY` → `CGST_SGST`, `SECONDARY` → `IGST`, `THIRD` → `EXEMPT` (marked **Pending CA Confirmation**). | **More → Tax Rates & Region Rules** or `PUT /api/v1/tax-config/region-rules`. |
| **Q-08** | E-way bill | Phase 1B will support capturing vehicle/transporter/e-way bill no. and JSON/Excel export for the GST portal. | — |
| **Q-09** | Estimate bills visibility | Enabled (`estimateEnabled: true`) for both companies by default; uses its own `H-xxxx` series. | **More → Company Details & Settings** (`PUT /api/v1/settings/estimateEnabled`). |
| **Q-10** | Single Gmail login | Configured via `ADMIN_EMAIL` / `ADMIN_PASSWORD` when running `pnpm --filter @ubi/api create-admin`. | Re-run `create-admin` or use Change Password in the UI. |
| **Q-13** | Reminder schedule | Default: first reminder after `1` day, repeat every `7` days, max `4` per party per month. | `PUT /api/v1/settings/reminderSchedule`. |
| **BR-03** | Bill number formats | Configurable per company, per docType, per FY using `{prefix}`, `{number}`, `{fy}`, `{fyStart}` tokens (e.g. `386/2026-27`, `H-1843`, `264/2026`). | **More → Number Series**. |
| **BR-13** | Staff accountability | Optional "Staff Name" prompt in header (`X-Staff-Name` header) stored on every `AuditLog` entry. | Click "Staff name" in the header. |
| **Sec 9** | Bill print layouts | Built from BRD Section 9 descriptions in Phase 1B and marked **Pending Sign-off** until sample prints are approved. | — |
