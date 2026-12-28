# SERVIXA — Electronics ERP
**Extreme Edition · Version 1.1.0 · Theme: Warm Titanium · Deployment: Vercel only**

A complete electronics & mobile retail ERP + POS: products, inventory, IMEI/serial,
purchases, POS billing, customers, suppliers, repairs, warranty, installments,
exchange/trade-in, double-entry accounting, reports, employees, branches and settings.

> ## Architecture & storage status (v1.1.0 online-only upgrade)
> - **Online-only shell:** PWA manifest, Add to Home Screen metadata, service worker,
>   and offline caching have been removed. Existing users' old service workers and
>   `servixa-*` Cache Storage entries are automatically unregistered/cleared on load.
>   An active internet and backend connection is required; if unreachable, a connection
>   error screen is shown without falling back to offline mode.
> - **Automatic deployment updates:** Each production build emits `/version.json`
>   (with `no-store` cache headers via `vercel.json`). Open tabs check for new releases
>   automatically and reload cleanly when idle — active POS sales and unsaved edits are
>   protected from interruption.
> - **Centralized remote Pause / Resume:** `/api/status` and `/api/admin/status`
>   provide authoritative server-side `ACTIVE` / `PAUSED` control backed by Vercel KV
>   or Upstash Redis (`KV_REST_API_*` / `UPSTASH_REDIS_REST_*`) and protected by
>   `ADMIN_CONTROL_SECRET` (Bearer token, constant-time verification).
> - **Legacy business-data persistence (ADR-002 → ADR-001 migration pending):** No
>   centralized business database (`DATABASE_URL`) is provisioned in this repository yet.
>   To avoid deleting existing customer/business records, `src/lib/store.tsx` retains
>   its legacy `localStorage` adapter temporarily. It is **never** used for pause/resume
>   or version checks. Export a JSON backup from **Settings → Backup & Restore** before
>   migrating to a centralized Postgres database (see `docs/ARCHITECTURE_DECISION.md`, ADR-001).

## First run — empty workspace
A fresh installation starts **empty**: no demo products, customers, sales, IMEIs,
repairs, installments or accounting entries. Only the owner login, business-profile
defaults and one Main Branch definition are present. Dashboard metrics show genuine
zero values and empty states until you add records.

Default local owner:

| Email | Password |
|---|---|
| `owner@servixa.pk` | `Servixa@123` |

Change/create users in **Settings → Local Users** after signing in.

### Demo data (optional, owner-controlled)
In **Settings → Data Management**:
- **Load Demo Data** — confirmation dialog, then loads 357 interconnected sample
  records (15 products, 5 customers, 4 suppliers, 3 employees, 14 purchases, 18 sales,
  81 IMEIs, 3 repairs, 2 installments, 1 exchange, balanced journal and stock ledger).
  Loading is blocked while a demo dataset is already present.
- **Remove Demo Data** — confirmation dialog showing the affected count; removes only
  records tagged internally as demo (`demo: true`) and preserves genuine records.
- **Clear All Data** — separate destructive action. Requires Owner sign-in, a
  backup-first step, typing `CLEAR ALL DATA`, re-entering the owner password and an
  acknowledgement checkbox. It deletes all business records but preserves the owner
  account, business profile, branch definitions and configuration. The operation is
  verified (all business tables empty) before the new state is saved.

## Brand identity
The Servixa symbol is an original, text-free geometric mark: four focus brackets
around a hollow diamond (electronics + service focus). One geometry is used for every
variation in `public/branding/`:

- `logo-primary.svg` / `logo-primary.png` (transparent), `logo-dark.svg`,
  `logo-light.svg`, `logo-monochrome.svg`, `watermark.svg`, `favicon.svg`,
  `icon-192.png`, `icon-512.png`
- Inline `BrandMark` component (`src/components/Brand.tsx`) mirrors the same geometry
  for the sidebar, login, legal pages, loading splash and a subtle dashboard watermark.
- PWA manifest and service worker have been removed; Servixa runs as an online-only
  web application with automatic cleanup of any previously installed service worker.

## Legal pages
The application shows only three short links — **Privacy Policy**,
**Terms & Conditions**, **Copyright** — each opening a dedicated full page:
`/privacy-policy`, `/terms-and-conditions`, `/copyright` (with back navigation).

## Quick start
```bash
npm install
npm run dev        # http://localhost:5173 (includes /api/status & /version.json middleware)
npm test           # Node built-in test suite (status API, auth, build & vercel.json checks)
npm run build      # strict TypeScript check + production build + dist/version.json
npm run preview    # serve the production build locally with runtime API middleware
```

### Deploy to Vercel (GitHub → Vercel)
1. Push this repository to GitHub (excluding `node_modules/`, `dist/`, and `.env*`).
2. Vercel → Add New Project → import the repo (`vercel.json` configures build command,
   output directory `dist`, SPA rewrites excluding `/api/*` & `/version.json`, security
   headers, immutable `/assets/*` caching, and `no-store` headers on HTML/version/API).
3. Connect **Vercel KV** or **Upstash Redis** in the Vercel dashboard (sets
   `KV_REST_API_URL` / `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_*` automatically).
4. Add `ADMIN_CONTROL_SECRET` (minimum 16 random characters, e.g. `openssl rand -hex 24`)
   as a **server-side** Vercel Environment Variable (do **not** prefix with `VITE_`).
5. Deploy. Toggle `ACTIVE` / `PAUSED` anytime from **Settings → Remote Application Status**
   or via:
   ```bash
   curl -X POST https://<your-domain>/api/admin/status \
     -H "Authorization: Bearer $ADMIN_CONTROL_SECRET" \
     -H "Content-Type: application/json" \
     -d '{"status":"PAUSED","message":"Scheduled maintenance"}'
   ```

## Implemented modules
| Module | Implementation |
|---|---|
| **Dashboard** | Artwork banner, 6 computed KPIs, 7/14/30-day sales chart with genuine empty state, category donut, top sellers, recent sales, low-stock/warranty/overdue alerts, recent activity, subtle brand watermark |
| **Products** | Catalogue CRUD: brand/category, SKU, barcode, cost/retail/wholesale, reorder level, warranty, conditions (New/Used/Refurbished/Open-box/Display/Damaged), variants, IMEI flag, stock adjustment with reasons |
| **Inventory** | Stock ledger with references, valuation at cost, reorder suggestions |
| **Sales / POS** | Barcode/SKU/IMEI scan, IMEI 15-digit + Luhn validation with duplicate-sold blocking, credit-limit enforcement, split payments (Cash/Bank/Card/JazzCash/Easypaisa), partial/credit sales, held/resumed bills, returns with reversal journals, printable receipts; checkout updates stock, IMEI, points and balanced journal together |
| **Purchases** | Receiving with exact-count IMEI capture and duplicate rejection, partial payments, supplier payables/CRUD |
| **Customers** | Retail/wholesale/dealer groups, credit limits, loyalty points, balances, purchase history, installments |
| **Repairs** | Job cards: Received → Inspection → Estimate → Approval → In Progress → QC → Ready → Delivered (+ Cancelled), technician, estimate/charges/parts profit, income on delivery |
| **IMEI & Warranty** | Registry, statuses, manual PTA field (no official verification claimed), warranty dates, bulk import with whole-batch rejection, CSV export |
| **Installments** | Down payment, markup %, generated schedules, guarantors, payments, overdue tracking |
| **Exchange** | Trade-in valuation (battery, condition, PTA), automatic difference/store-credit, used device into IMEI/stock |
| **Accounting** | Chart of accounts, general ledger, expenses, balanced manual journals, trial-balance check, revenue/gross/net profit; posted entries are corrected by reversal only |
| **Reports** | Date-range sales, inventory valuation, receivables summary, warranty expiries; CSV exports; print |
| **Employees / Branches** | Staff directory; branch & central-warehouse records (reference data in this edition) |
| **Settings** | Business profile (PKR/tax/prefix), local users, this-browser availability, **Load/Remove Demo Data**, **Clear All Data**, JSON backup/restore with preview, short legal links |

## Architecture
```
Browser (React + strict TypeScript SPA, Warm Titanium)
  ├─ src/lib/store.tsx          Repository-style data layer (localStorage adapter)
  │                               emptyDB() · buildDemoData() · removeDemoData() · clearBusinessData()
  ├─ src/components/Brand.tsx   Text-free Servixa symbol (matches public/branding/)
  ├─ src/components/ui.tsx      Icons, badges, modal, fields, page head
  ├─ src/pages/Dashboard.tsx    KPIs + charts + alerts (all computed from records)
  ├─ src/pages/Catalog.tsx      Products + Inventory
  ├─ src/pages/Sales.tsx        POS, history, returns, receipts
  ├─ src/pages/Purchases.tsx    Receiving + Suppliers
  ├─ src/pages/Customers.tsx    CRM
  ├─ src/pages/Operations.tsx   Repairs, IMEI, Installments, Exchange
  ├─ src/pages/Admin.tsx        Accounting, Reports, Employees, Branches, Settings
  └─ src/App.tsx                Login, shell/navigation, legal pages & routing
Vercel: static hosting of dist/ only. No functions, no backend.
```
Each sale/purchase/return mutates stock, IMEI registry, party balances and balanced
journal lines in a single state commit — mirroring the transactions a future Postgres
backend must perform (ADR-001).

## Documentation
- `docs/ARCHITECTURE_DECISION.md` — ADR-001 storage comparison, ADR-002 no-backend
  decision, ADR-003 empty-installation/demo-lifecycle/brand/legal decisions
- `docs/PROJECT_ROADMAP.md` — phased delivery status
- `.env.example` — configuration template (no secrets needed for this edition)

## Limitations (stated plainly)
1. **Single-browser data.** No cross-device sync, real multi-branch operation or server backups.
2. **Local auth only.** Not secure against anyone with device/browser access; no MFA or server sessions.
3. **localStorage limits** (~5 MB): archive old history via CSV/JSON exports.
4. **Availability toggle** affects only the current browser.
5. **PTA status** is manual; no official PTA verification integration exists.
6. **WhatsApp sharing** is not integrated (requires an authorised API).
7. **Thermal printing** uses the browser print dialog (A4/receipt layout), no ESC/POS driver.
8. No FPS claim is made; the UI uses lightweight CSS transitions only.
9. PWA/symbol rendering was verified for assets, manifest and routes in-browser
   tooling; “install” behaviour still depends on the user’s browser/OS.

© 2026 Servixa. All rights reserved. See `/copyright`.
