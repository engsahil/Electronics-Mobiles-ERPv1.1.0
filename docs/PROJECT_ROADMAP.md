# SERVIXA ERP — Phased Delivery Roadmap
**Version 1.1.0 | Warm Titanium | Vercel-only | Online-only**

This project will be built in verified phases. No module will be marked complete until its workflows are tested. Nothing mock-backed will be labelled production-ready.

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture review + storage decision (ADR-001 → ADR-002 owner: no backend/no db) | **DONE** |
| 2 | Design system (Warm Titanium tokens), branding, login, local auth shell | **DONE (frontend-only)** |
| 3 | Core app shell: sidebar (15 modules), top bar, dashboard layout per reference | **DONE** |
| 4 | Products + Inventory (ledger, costing, low-stock) | **DONE (local)** |
| 5 | IMEI/Serial + Purchasing (suppliers, receiving, PTA status) | **DONE (local)** |
| 6 | POS + Sales (barcode/IMEI scan, split payments, printing, returns) | **DONE (local)** |
| 7 | Customers + Suppliers (ledgers, balances, statements via exports) | **DONE (local)** |
| 8 | Repairs, Warranty, Exchange/Trade-in | **DONE (local)** |
| 9 | Installments (schedules, guarantors, overdue tracking) | **DONE (local)** |
| 10 | Accounting (double-entry, CoA, GL, trial balance, P&L summary) | **DONE (local)** |
| 11 | Employees, Branches (local records; server RBAC requires ADR-001 backend) | **DONE (local, partial RBAC)** |
| 12 | Reporting + analytics (all charts from real records) | **DONE (local)** |
| 13 | Import/Export + Backup/Restore (CSV/JSON in this edition; XLSX/PDF via print) | **DONE (local, partial formats)** |
| 14 | Security + realtime | **PARTIAL — local availability only; realtime requires ADR-001 backend** |
| 15 | Performance (production bundle measured; no FPS claim made) | **DONE (build-measured)** |
| 16 | Testing, docs, Vercel deployment, final ZIP + completion report | **DONE (see final report)** |

## Final cleanup (v1.1.0)
Empty first-run workspace; owner-controlled Load Demo Data / Remove Demo Data /
Clear All Data; text-free Servixa brand symbol with PWA assets; dedicated legal
pages; redundant subtitles/footers and decorative UI removed. See ADR-003.
