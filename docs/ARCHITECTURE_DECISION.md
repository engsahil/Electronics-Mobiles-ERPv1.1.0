# SERVIXA ERP — Architecture Decision Record (ADR-001)
**Version:** 1.1.0 | **Status:** SUPERSEDED by ADR-002 (owner: no backend, no db) — see bottom of file | **Date:** 2026-12-27

> **No database has been selected, provisioned, or connected.** This document exists because the Master Prompt explicitly forbids silently introducing a database or pretending localStorage / JSON files / in-memory objects are reliable ERP storage. Production persistence will not be implemented until you approve an option below.

---

## 1. Is durable shared storage necessary?

**Yes — non-negotiable for this product.**

Servixa is multi-user, multi-branch, and financial. It must guarantee:
- Permanent, auditable financial records (double-entry ledger, invoices, payments)
- Inventory consistency (two cashiers cannot sell the same IMEI)
- Multi-branch synchronization without manual refresh
- Recovery after server crash / redeploy
- Backup, restore, and legal retention

localStorage, in-memory objects, and JSON files on Vercel's ephemeral filesystem provide **none** of these. They lose data on redeploy, cannot enforce transactions, and cannot be shared safely across users. They are acceptable only as a clearly-labelled local dev adapter for UI work — never as production storage.

## 2. Is Vercel Blob appropriate for transactional records?

**No. Vercel Blob is for files, not for business records.**

| Concern | Vercel Blob reality |
|---|---|
| Queries | No query language. You must download entire blobs and filter in code. Unusable at scale for ledger/IMEI search. |
| Transactions | No atomic multi-record transactions. A sale that must update stock + invoice + ledger + customer balance cannot be made atomic. |
| Concurrent writes | Last-write-wins overwrites. Two simultaneous sales can silently lose one record. |
| Consistency | No unique constraints — duplicate IMEI registration cannot be prevented at the storage layer. |
| Relationships | No foreign keys. Orphaned IMEIs, invoices without ledger entries, and broken references are inevitable. |
| Security | Blob URLs are public-by-default unless signed; access control must be rebuilt in app code. |

**Correct use of Vercel Blob in Servixa:** product images, repair before/after photos, invoice PDFs, warranty certificates, import files. Nothing else.

The same applies to Vercel KV / Upstash Redis: excellent for cache, sessions, rate-limits, and realtime pub/sub — **not** a source of truth for money or stock.

## 3. Recommended architecture (pending your approval)

```
Browser (React SPA, Warm Titanium design system)
        │  HTTPS / SSE (realtime) / WebSocket where needed
        ▼
Vercel Functions (/api/*) — auth, RBAC, validation, business logic
        │  Repository interfaces only (no direct DB calls in UI)
        ▼
Serverless Postgres (RECOMMENDED — see §4)  ← source of truth
        ├── Blob storage → images, PDFs, repair photos
        └── KV/Redis     → cache, rate-limit, realtime fan-out
```

- **Repository pattern:** every module (Products, Inventory, Sales, Accounting…) talks to a `Repository` interface. Swapping the storage backend later does not rewrite the UI or business logic.
- **Transactions:** each sale/purchase/return runs in a single DB transaction. If any step fails, all steps roll back.
- **Concurrency:** unique constraints on IMEI/serial, optimistic-locking `version` columns, idempotency keys on POS submissions, serializable isolation for stock decrements.
- **Realtime:** Postgres change notifications → Vercel Function → Server-Sent Events to browsers, with automatic reconnection and duplicate-event IDs. No forced refreshes.
- **Security:** passwords hashed with bcrypt/argon2 server-side, sessions in DB with revocation, RBAC enforced in API handlers (never frontend-only), branch isolation via `branch_id` on every query.

## 4. Options compared

| Option | Transactions | Concurrent writes | Vercel fit | Cost (typical) | Auth/Realtime bundled | Verdict |
|---|---|---|---|---|---|---|
| **Neon Postgres (Vercel Marketplace)** | Full ACID, constraints, FKs | Excellent | Native Vercel integration, serverless scaling, branching | Free tier → ~$19/mo scale | No (build in app) | **RECOMMENDED** — cleanest fit for accounting + inventory |
| **Supabase (Postgres + Auth + Storage + Realtime)** | Full ACID | Excellent | Good via integration | Free tier → $25/mo Pro | Yes — auth, storage, realtime included | Strong alternative if you want auth/realtime out of the box |
| **Turso (SQLite, edge)** | ACID, but weaker for complex joins/reporting | Good for single-writer; edge replication caveats | Good | Free → low | No | Viable lightweight alt; reporting/accounting queries harder at scale |
| **MongoDB Atlas** | Multi-doc transactions exist but awkward | Good | Good | Free → $57+/mo | No | Not recommended — relational ledger/IMEI data fits Postgres better |
| **Firebase Firestore** | Limited transactions | Good | OK | Usage-based | Yes | Not recommended — query limits hurt ERP reporting |
| **Vercel Blob / KV alone** | None | Unsafe (overwrite) | Native | Low | No | **Rejected for records** — files/cache only |

## 5. Security & reliability limitations (any option)

- The DB connection string must live only in Vercel environment variables — never in browser code, never in the ZIP.
- Backups, point-in-time recovery, and branch isolation must be configured per provider.
- Realtime via SSE/WebSockets on Vercel Functions has connection limits; design must handle reconnection and version-conflict detection.
- No provider removes the need for server-side RBAC, audit logs, and input validation.

## 6. What happens next

1. **You approve one option** (or ask for a different one).
2. Only then will connection code, migrations, and seed scripts be written.
3. Until then, the codebase will contain a clearly-labelled `InMemoryDevAdapter` for UI development — **it will never be described as production storage.**

---
*© 2026 Servixa. All rights reserved.*

---

## ADR-002 — Owner decision (2026-12-27): NO backend, NO database

The owner explicitly selected **"no backend no db"** instead of any option above.
Consequences accepted and documented in README/Settings:

- Deployment = Vercel static frontend only (`vercel.json`). No Vercel Functions/DB provisioned.
- Persistence = browser `localStorage` via the repository adapter in `src/lib/store.tsx`.
- Data is per-browser/device: no sharing, sync, multi-branch operation, or server backup.
- Auth is a local demo gate (client-side hash), **not** production security.
- This edition must not be represented as a production multi-user ERP. The ADR-001
  Postgres recommendation remains the documented path if the owner later approves a backend;
  the repository-shaped data layer allows that swap without UI rewrites.

**Status:** ADR-001 options NOT selected. ADR-002 implemented in v1.1.0 frontend edition.

---

## ADR-003 — Empty installation, demo lifecycle, brand & legal pages (2026-12-27)

Supersedes the earlier auto-seeding behaviour. No business logic was removed.

- **Empty first run:** `emptyDB()` creates only the owner login (essential auth config),
  business-profile defaults and one Main Branch definition. The storage key moved to
  `servixa_db_v2_empty`; legacy seeded storage is ignored rather than migrated, because
  pre-marker records cannot be distinguished from genuine records. All business arrays
  start empty; dashboard/charts show genuine zero/empty states.
- **Load Demo Data:** `buildDemoData()` adds interconnected, internally tagged records
  (`demo: true` on products, parties, employees, purchases, sales, IMEIs, repairs,
  installments, exchanges, journal, stock moves, activities). Every generated journal
  entry balances; sales reference the demo products/customers they were generated from.
  A second load is refused while `demoLoaded` or any demo marker is present.
- **Remove Demo Data:** `removeDemoData()` deletes only `demo: true` records, recomputes
  remaining supplier balances from remaining purchases and resets `demoLoaded`. Genuine
  records are preserved (sale lines keep their name/price snapshots).
- **Clear All Data:** owner-only, two-step dialog with backup-first action, exact-phrase
  confirmation (`CLEAR ALL DATA`), owner-password re-entry and acknowledgement checkbox.
  `clearBusinessData()` empties every business table in one draft commit and the provider
  verifies all tables are empty (and users remain) before saving the new state. Owner
  account, business profile and branch definitions are preserved.
- **Brand:** one text-free geometric symbol (focus brackets + hollow diamond) in
  `public/branding/` (primary/dark/light/monochrome/watermark/favicon/PNG/PWA icons),
  mirrored by `src/components/Brand.tsx`. No letters or taglines inside the symbol.
  A single low-opacity watermark is used on the Dashboard only.
- **Legal:** only short links appear in the app (footer/Settings/login). Full documents
  live on dedicated routes `/privacy-policy`, `/terms-and-conditions`, `/copyright`.
- **PWA:** manifest + static-shell service worker (`public/sw.js`). Business data is
  never cached in the service worker; it remains in localStorage per ADR-002.

**Status:** Implemented in v1.1.0 final cleanup release. Verified by automated
store-logic tests (empty → load → duplicate-blocked → remove-preserves-real → clear),
strict TypeScript build, HTTP checks of legal/brand/manifest/service-worker routes,
and a clean-directory ZIP install + production build.
