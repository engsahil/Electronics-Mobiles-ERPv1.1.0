import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

/* ============================================================================
   SERVIXA DATA LAYER
   Owner decision (ADR-002, 2026-12-27): NO backend, NO database provisioned yet.
   Legacy persistence: browser localStorage is retained temporarily so existing
   business records are NEVER lost before a centralized database (ADR-001) is
   provisioned and backups are migrated.
   NOTE: Remote pause/resume, online connectivity, and deployment version checks
   do NOT use localStorage or IndexedDB — they are served authoritatively from
   the backend (/api/status, /api/admin/status, /version.json).
   Consequences (documented honestly in README/ADR):
   - Data lives only in this browser/build. It is NOT shared across devices,
     users, or branches, and cannot sync in real time.
   - New installations start empty. Optional demo records are loaded only from Settings and are tagged internally (demo:true) for safe removal.
   - Backup/Export (Settings) is the way to move data between browsers.
   The DB shape + repository functions are deliberately backend-shaped so a
   real API can replace the localStorage adapter later without UI rewrites.
   ========================================================================== */

export const DB_KEY = 'servixa_db_v2_empty';
export const SESSION_KEY = 'servixa_session_v1';

export interface Business { name: string; tagline: string; phone: string; email: string; address: string; taxRate: number; invoicePrefix: string; currency: string; }
export interface User { id: string; name: string; email: string; passwordHash: string; role: string; branchId: string; active: boolean; }
export interface Branch { id: string; name: string; city: string; address: string; phone: string; isWarehouse?: boolean; demo?: boolean }
export interface Product { id: string; name: string; brand: string; category: string; sku: string; barcode: string; price: number; cost: number; wholesalePrice: number; stock: number; reorderLevel: number; warrantyMonths: number; condition: string; trackImei: boolean; active: boolean; color?: string; storage?: string; demo?: boolean; }
export interface Customer { id: string; name: string; phone: string; email: string; address: string; creditLimit: number; points: number; group: string; demo?: boolean; }
export interface Supplier { id: string; name: string; phone: string; email: string; address: string; balance: number; demo?: boolean; }
export interface IMEI { id: string; imei: string; imei2?: string; serial?: string; productId: string; productName: string; status: string; pta: string; branchId: string; cost: number; purchaseRef?: string; saleRef?: string; customerId?: string; soldAt?: string; warrantyUntil?: string; condition: string; demo?: boolean; }
export interface SaleLine { productId: string; name: string; qty: number; price: number; cost: number; discount: number; imei?: string; }
export interface Payment { method: string; amount: number; }
export interface Sale { id: string; number: string; date: string; customerId?: string; customerName: string; branchId: string; lines: SaleLine[]; subtotal: number; discount: number; tax: number; total: number; payments: Payment[]; paid: number; balanceDue: number; status: string; cashier: string; costTotal: number; margin: number; demo?: boolean; }
export interface Purchase { id: string; number: string; date: string; supplierId: string; supplierName: string; lines: { productId: string; name: string; qty: number; cost: number }[]; total: number; paid: number; balance: number; status: string; demo?: boolean; }
export interface Repair { id: string; number: string; date: string; customerName: string; phone: string; device: string; imei: string; complaint: string; status: string; technician: string; estimate: number; charges: number; partsCost: number; receivedAt: string; deliveredAt?: string; notes: string; demo?: boolean; }
export interface ScheduleRow { dueDate: string; amount: number; paidAmount: number; status: string; }
export interface Installment { id: string; number: string; date: string; customerId: string; customerName: string; productName: string; total: number; downPayment: number; principal: number; months: number; markupRate: number; monthly: number; paid: number; status: string; guarantor: string; schedule: ScheduleRow[]; demo?: boolean; }
export interface Exchange { id: string; date: string; customerName: string; oldDevice: string; imei: string; pta: string; batteryHealth: number; condition: string; valuation: number; newProduct: string; cashDifference: number; status: string; demo?: boolean; }
export interface Journal { id: string; date: string; ref: string; account: string; debit: number; credit: number; narration: string; branchId: string; demo?: boolean; }
export interface StockMove { id: string; date: string; productId: string; productName: string; qty: number; type: string; ref: string; balanceAfter: number; demo?: boolean; }
export interface Employee { id: string; name: string; role: string; phone: string; email: string; branchId: string; salary: number; status: string; demo?: boolean; }
export interface Activity { id: string; date: string; actor: string; action: string; detail: string; demo?: boolean; }

export interface DB {
  business: Business;
  users: User[]; branches: Branch[]; products: Product[]; customers: Customer[];
  suppliers: Supplier[]; purchases: Purchase[]; sales: Sale[]; imeis: IMEI[];
  repairs: Repair[]; installments: Installment[]; exchanges: Exchange[];
  journal: Journal[]; stockMoves: StockMove[]; employees: Employee[]; activities: Activity[];
  appStatus: string; seq: Record<string, number>; schemaVersion?: number; demoLoaded?: boolean;
}

/* ---------------- helpers ---------------- */
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const todayISO = () => { const d = new Date(); return d.toISOString().slice(0, 10); };
export const offsetDate = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
export const fmtPKR = (n: number) => 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
export const num = (v: any) => { const n = parseFloat(String(v)); return isNaN(n) ? 0 : n; };
export function hashLocal(s: string): string { // demo-grade local hash (NOT secure auth — no server exists)
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}
export const isValidIMEI = (s: string) => /^\d{15}$/.test(s.trim());
export function luhnImei(s: string): boolean { // IMEI Luhn check digit (informational)
  const v = s.trim(); if (!/^\d{15}$/.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) { let n = parseInt(v[i], 10); if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return sum % 10 === 0;
}
export function nextNumber(db: DB, prefix: string): string {
  db.seq[prefix] = (db.seq[prefix] || 0) + 1;
  return prefix + '-' + String(db.seq[prefix]).padStart(4, '0');
}
export function logActivity(db: DB, action: string, detail: string, actor = 'Owner', demo = false) {
  db.activities.unshift({ id: uid(), date: new Date().toISOString(), actor, action, detail, demo: demo || undefined });
  if (db.activities.length > 200) db.activities = db.activities.slice(0, 200);
}
export function postJournal(db: DB, date: string, ref: string, narration: string, branchId: string, lines: { account: string; debit?: number; credit?: number }[], demo = false) {
  lines.forEach(l => {
    if ((l.debit || 0) <= 0 && (l.credit || 0) <= 0) return;
    db.journal.push({ id: uid(), date, ref, account: l.account, debit: l.debit || 0, credit: l.credit || 0, narration, branchId, demo: demo || undefined });
  });
}
export function addStockMove(db: DB, productId: string, productName: string, qty: number, type: string, ref: string, balanceAfter: number, opts?: { date?: string; demo?: boolean }) {
  db.stockMoves.unshift({ id: uid(), date: opts?.date || todayISO(), productId, productName, qty, type, ref, balanceAfter, demo: opts?.demo || undefined });
}
export const cashAccountFor = (m: string) => m === 'Cash' ? 'Cash in Hand' : m === 'Bank' ? 'Bank Account' : m === 'Card' ? 'Bank Account' : m === 'JazzCash' ? 'JazzCash' : m === 'Easypaisa' ? 'Easypaisa' : 'Accounts Receivable';

/* ---------------- empty workspace + demo dataset lifecycle ---------------- */
export interface DemoSummary {
  total: number;
  products: number;
  customers: number;
  suppliers: number;
  employees: number;
  purchases: number;
  sales: number;
  imeis: number;
  repairs: number;
  installments: number;
  exchanges: number;
  journal: number;
  stockMoves: number;
  activities: number;
}

export function emptyDB(preserve?: Pick<DB, 'business' | 'users' | 'branches' | 'appStatus'>): DB {
  const branchId = preserve?.branches?.[0]?.id || 'b1';
  return {
    schemaVersion: 2,
    demoLoaded: false,
    business: preserve?.business ? { ...preserve.business } : {
      name: 'Servixa Electronics', tagline: 'Electronics, Mobile & Laptop Retail', phone: '', email: '', address: '',
      taxRate: 5, invoicePrefix: 'INV', currency: 'PKR',
    },
    users: preserve?.users?.length ? preserve.users.map(u => ({ ...u })) : [
      { id: 'u1', name: 'Servixa Owner', email: 'owner@servixa.pk', passwordHash: hashLocal('Servixa@123'), role: 'Owner', branchId, active: true },
    ],
    branches: preserve?.branches?.length ? preserve.branches.map(b => ({ ...b })) : [
      { id: 'b1', name: 'Main Branch', city: '', address: '', phone: '' },
    ],
    products: [], customers: [], suppliers: [], purchases: [], sales: [], imeis: [], repairs: [], installments: [],
    exchanges: [], journal: [], stockMoves: [], employees: [], activities: [],
    appStatus: preserve?.appStatus || 'Published',
    seq: { INV: 0, PUR: 0, REP: 0, INS: 0, EXP: 0, HLD: 0, RET: 0 },
  };
}

export function countDemoData(db: DB): DemoSummary {
  const c = (arr: { demo?: boolean }[] | undefined) => (arr || []).filter(x => x.demo).length;
  const summary: DemoSummary = {
    total: 0,
    products: c(db.products), customers: c(db.customers), suppliers: c(db.suppliers), employees: c(db.employees),
    purchases: c(db.purchases), sales: c(db.sales), imeis: c(db.imeis), repairs: c(db.repairs),
    installments: c(db.installments), exchanges: c(db.exchanges), journal: c(db.journal),
    stockMoves: c(db.stockMoves), activities: c(db.activities),
  };
  summary.total = summary.products + summary.customers + summary.suppliers + summary.employees + summary.purchases +
    summary.sales + summary.imeis + summary.repairs + summary.installments + summary.exchanges +
    summary.journal + summary.stockMoves + summary.activities;
  return summary;
}

function demoImei(n: number): string {
  const first14 = '35' + String(301000000000 + n * 137).padStart(12, '0');
  let sum = 0;
  for (let i = 0; i < 14; i++) { let d = parseInt(first14[i], 10); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return first14 + String((10 - (sum % 10)) % 10);
}

export function buildDemoData(d: DB): DemoSummary | null {
  if (d.demoLoaded || countDemoData(d).total > 0) return null;
  const branchId = d.branches[0]?.id || 'b1';
  const taxRate = num(d.business.taxRate || 0);

  const customerSpecs = [
    { name: 'Ahmed Raza', phone: '0300-1234567', email: 'ahmed.raza@example.com', address: 'Gulberg III, Lahore', creditLimit: 200000, group: 'Retail' },
    { name: 'Fatima Noor', phone: '0321-7654321', email: 'fatima.noor@example.com', address: 'DHA Phase 5, Lahore', creditLimit: 300000, group: 'Retail' },
    { name: 'Mobile Hub — Model Town', phone: '042-35770001', email: 'orders@mobilehub.example.com', address: 'Model Town Link Road, Lahore', creditLimit: 1500000, group: 'Wholesale' },
    { name: 'Usman Tariq', phone: '0333-5550192', email: 'usman.t@example.com', address: 'Johar Town, Lahore', creditLimit: 150000, group: 'Dealer' },
    { name: 'Ayesha Khan', phone: '0345-9876543', email: 'ayesha.k@example.com', address: 'Wapda Town, Lahore', creditLimit: 100000, group: 'Retail' },
  ];
  const customers = customerSpecs.map((c, i) => ({ id: 'demo-customer-' + (i + 1), ...c, points: 0, demo: true }));
  d.customers.push(...customers);
  const customerByName = new Map(customers.map(c => [c.name, c]));

  const suppliers = [
    { id: 'demo-supplier-1', name: 'United Mobile (Pvt) Ltd', phone: '042-37111111', email: 'sales@unitedmobile.example.com', address: 'Hall Road, Lahore', balance: 0, demo: true },
    { id: 'demo-supplier-2', name: 'Airlink Communication', phone: '042-35771111', email: 'orders@airlink.example.com', address: 'Blue Area dist., Lahore', balance: 0, demo: true },
    { id: 'demo-supplier-3', name: 'Techno City Wholesale', phone: '021-32445566', email: 'info@technocity.example.com', address: 'Karachi', balance: 0, demo: true },
    { id: 'demo-supplier-4', name: 'Local Used Phone Market', phone: '0301-5550147', email: '', address: 'Urfi Road, Lahore', balance: 0, demo: true },
  ];
  d.suppliers.push(...suppliers);
  const supplierById = new Map(suppliers.map(s => [s.id, s]));

  const employees = [
    { id: 'demo-employee-1', name: 'Ali Hassan', role: 'Cashier', phone: '0300-1112233', email: 'ali@servixa.pk', branchId, salary: 55000, status: 'Active', demo: true },
    { id: 'demo-employee-2', name: 'Bilal Ahmed', role: 'Technician', phone: '0301-2223344', email: 'bilal@servixa.pk', branchId, salary: 70000, status: 'Active', demo: true },
    { id: 'demo-employee-3', name: 'Sara Malik', role: 'Manager', phone: '0302-3334455', email: 'sara@servixa.pk', branchId, salary: 95000, status: 'Active', demo: true },
  ];
  d.employees.push(...employees);

  const productSpecs: Omit<Product, 'id' | 'stock' | 'demo'>[] = [
    { name: 'Samsung Galaxy A55 5G', brand: 'Samsung', category: 'Mobiles', sku: 'SM-A556', barcode: '8806095A55', price: 104999, cost: 92000, wholesalePrice: 96500, reorderLevel: 5, warrantyMonths: 12, condition: 'New', trackImei: true, active: true, color: 'Awesome Navy', storage: '8/256GB' },
    { name: 'Apple iPhone 15 (128GB)', brand: 'Apple', category: 'Mobiles', sku: 'APL-IP15', barcode: '195958610', price: 359999, cost: 318000, wholesalePrice: 330000, reorderLevel: 3, warrantyMonths: 12, condition: 'New', trackImei: true, active: true, color: 'Black', storage: '128GB' },
    { name: 'Infinix Hot 40', brand: 'Infinix', category: 'Mobiles', sku: 'INF-H40', barcode: '693572013', price: 38999, cost: 32500, wholesalePrice: 34200, reorderLevel: 8, warrantyMonths: 12, condition: 'New', trackImei: true, active: true, color: 'Starlit Black', storage: '8/256GB' },
    { name: 'Xiaomi Redmi Note 13', brand: 'Xiaomi', category: 'Mobiles', sku: 'XI-RN13', barcode: '694194397', price: 54999, cost: 47000, wholesalePrice: 49500, reorderLevel: 6, warrantyMonths: 12, condition: 'New', trackImei: true, active: true, color: 'Ocean Sunset', storage: '8/256GB' },
    { name: 'Tecno Camon 30', brand: 'Tecno', category: 'Mobiles', sku: 'TEC-C30', barcode: '693494909', price: 46999, cost: 39500, wholesalePrice: 41200, reorderLevel: 5, warrantyMonths: 12, condition: 'New', trackImei: true, active: true, color: 'Uyuni Salt White', storage: '8/256GB' },
    { name: 'HP Laptop 15s (Core i5)', brand: 'HP', category: 'Laptops', sku: 'HP-15S-I5', barcode: '886111520', price: 139999, cost: 121000, wholesalePrice: 126000, reorderLevel: 2, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: 'Silver', storage: '16GB/512GB' },
    { name: 'Dell Inspiron 3530', brand: 'Dell', category: 'Laptops', sku: 'DL-3530', barcode: '884116353', price: 149999, cost: 130500, wholesalePrice: 135000, reorderLevel: 2, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: 'Carbon Black', storage: '16GB/512GB' },
    { name: 'Lenovo IdeaPad Slim 3', brand: 'Lenovo', category: 'Laptops', sku: 'LN-IP3', barcode: '195713991', price: 96999, cost: 83500, wholesalePrice: 87500, reorderLevel: 3, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: 'Arctic Grey', storage: '8GB/256GB' },
    { name: 'Sony WH-1000XM5 Headphones', brand: 'Sony', category: 'Audio', sku: 'SN-XM5', barcode: '454873613', price: 84999, cost: 71000, wholesalePrice: 74500, reorderLevel: 3, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: 'Black' },
    { name: 'Amazfit GTR 4 Smartwatch', brand: 'Amazfit', category: 'Wearables', sku: 'AM-GTR4', barcode: '697259908', price: 34999, cost: 27500, wholesalePrice: 29200, reorderLevel: 4, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: 'Superspeed Black' },
    { name: 'Samsung 55" Crystal UHD TV', brand: 'Samsung', category: 'TVs & Home', sku: 'SM-TV55', barcode: '8806095TV', price: 189999, cost: 163000, wholesalePrice: 170000, reorderLevel: 2, warrantyMonths: 24, condition: 'New', trackImei: false, active: true },
    { name: 'Dawlance Refrigerator 9197', brand: 'Dawlance', category: 'TVs & Home', sku: 'DW-9197', barcode: '896400919', price: 129999, cost: 109000, wholesalePrice: 114500, reorderLevel: 2, warrantyMonths: 36, condition: 'New', trackImei: false, active: true },
    { name: 'Used iPhone 12 (Refurbished)', brand: 'Apple', category: 'Mobiles', sku: 'USED-IP12', barcode: 'USEDIP12', price: 118999, cost: 93000, wholesalePrice: 0, reorderLevel: 2, warrantyMonths: 3, condition: 'Refurbished', trackImei: true, active: true, color: 'Blue', storage: '128GB' },
    { name: 'Anker PowerBank 20000mAh', brand: 'Anker', category: 'Accessories', sku: 'ANK-PB20', barcode: '8480610PB', price: 6499, cost: 4600, wholesalePrice: 5100, reorderLevel: 10, warrantyMonths: 12, condition: 'New', trackImei: false, active: true },
    { name: 'Used iPhone 11 (Trade-in)', brand: 'Apple', category: 'Mobiles', sku: 'USED-IP11', barcode: 'USEDIP11', price: 84999, cost: 62000, wholesalePrice: 0, reorderLevel: 1, warrantyMonths: 3, condition: 'Used', trackImei: true, active: true, color: 'White', storage: '128GB' },
  ];
  const products = productSpecs.map((p, i) => ({ ...p, id: 'demo-product-' + (i + 1), stock: 0, demo: true }));
  d.products.push(...products);
  const productBySku = new Map(products.map(p => [p.sku, p]));

  postJournal(d, offsetDate(-13), 'OPEN-DEMO', 'Opening cash and bank balances', branchId, [
    { account: 'Cash in Hand', debit: 450000 }, { account: 'Bank Account', debit: 1800000 }, { account: 'Owner Capital', credit: 2250000 },
  ], true);

  const purchaseSpecs = [
    { supplier: 'demo-supplier-1', sku: 'SM-A556', qty: 20, daysAgo: 12, paidRatio: 1 },
    { supplier: 'demo-supplier-2', sku: 'XI-RN13', qty: 18, daysAgo: 11, paidRatio: 1 },
    { supplier: 'demo-supplier-1', sku: 'HP-15S-I5', qty: 5, daysAgo: 10, paidRatio: 0.5 },
    { supplier: 'demo-supplier-3', sku: 'SN-XM5', qty: 6, daysAgo: 9, paidRatio: 1 },
    { supplier: 'demo-supplier-2', sku: 'INF-H40', qty: 20, daysAgo: 8, paidRatio: 1 },
    { supplier: 'demo-supplier-4', sku: 'USED-IP12', qty: 4, daysAgo: 7, paidRatio: 1 },
    { supplier: 'demo-supplier-2', sku: 'APL-IP15', qty: 8, daysAgo: 6, paidRatio: 0.7 },
    { supplier: 'demo-supplier-3', sku: 'ANK-PB20', qty: 30, daysAgo: 5, paidRatio: 1 },
    { supplier: 'demo-supplier-3', sku: 'AM-GTR4', qty: 12, daysAgo: 4, paidRatio: 1 },
    { supplier: 'demo-supplier-1', sku: 'TEC-C30', qty: 10, daysAgo: 3, paidRatio: 0.6 },
    { supplier: 'demo-supplier-1', sku: 'SM-TV55', qty: 3, daysAgo: 2, paidRatio: 1 },
    { supplier: 'demo-supplier-2', sku: 'DL-3530', qty: 4, daysAgo: 2, paidRatio: 1 },
    { supplier: 'demo-supplier-2', sku: 'LN-IP3', qty: 4, daysAgo: 1, paidRatio: 1 },
    { supplier: 'demo-supplier-3', sku: 'DW-9197', qty: 3, daysAgo: 1, paidRatio: 0.5 },
  ];
  let imeiCounter = 100;
  purchaseSpecs.forEach(spec => {
    const product = productBySku.get(spec.sku)!;
    const supplier = supplierById.get(spec.supplier)!;
    const date = offsetDate(-spec.daysAgo);
    const total = product.cost * spec.qty;
    const paid = Math.round(total * spec.paidRatio);
    const number = nextNumber(d, 'PUR');
    product.stock += spec.qty;
    addStockMove(d, product.id, product.name, spec.qty, 'Purchase', number, product.stock, { date, demo: true });
    if (product.trackImei) {
      for (let i = 0; i < spec.qty; i++) {
        imeiCounter++;
        d.imeis.unshift({ id: 'demo-imei-' + imeiCounter, imei: demoImei(imeiCounter), productId: product.id, productName: product.name, status: 'Available', pta: imeiCounter % 11 === 0 ? 'Pending' : 'Approved', branchId, cost: product.cost, purchaseRef: number, condition: product.condition, demo: true });
      }
    }
    d.purchases.push({ id: uid(), number, date, supplierId: supplier.id, supplierName: supplier.name, lines: [{ productId: product.id, name: product.name, qty: spec.qty, cost: product.cost }], total, paid, balance: total - paid, status: paid >= total ? 'Received' : 'Partial', demo: true });
    supplier.balance += total - paid;
    postJournal(d, date, number, 'Purchase ' + number + ' — ' + supplier.name, branchId, [
      { account: 'Inventory', debit: total }, { account: 'Accounts Payable', credit: total },
      ...(paid ? [{ account: 'Accounts Payable', debit: paid }, { account: 'Cash in Hand', credit: paid }] : []),
    ], true);
  });

  const saleSpecs: { daysAgo: number; sku: string; qty: number; customer?: string; method: string; paidRatio: number; discountPct?: number }[] = [
    { daysAgo: 13, sku: 'XI-RN13', qty: 2, customer: 'Ahmed Raza', method: 'Cash', paidRatio: 1 },
    { daysAgo: 12, sku: 'SM-A556', qty: 1, customer: 'Fatima Noor', method: 'Bank', paidRatio: 1 },
    { daysAgo: 11, sku: 'SN-XM5', qty: 1, method: 'Card', paidRatio: 1 },
    { daysAgo: 10, sku: 'INF-H40', qty: 2, customer: 'Ayesha Khan', method: 'JazzCash', paidRatio: 1 },
    { daysAgo: 9, sku: 'DL-3530', qty: 1, customer: 'Mobile Hub — Model Town', method: 'Bank', paidRatio: 1 },
    { daysAgo: 8, sku: 'AM-GTR4', qty: 2, method: 'Easypaisa', paidRatio: 1, discountPct: 3 },
    { daysAgo: 7, sku: 'APL-IP15', qty: 1, customer: 'Ahmed Raza', method: 'Bank', paidRatio: 1 },
    { daysAgo: 6, sku: 'ANK-PB20', qty: 4, method: 'Cash', paidRatio: 1 },
    { daysAgo: 5, sku: 'TEC-C30', qty: 1, customer: 'Usman Tariq', method: 'Cash', paidRatio: 0 },
    { daysAgo: 4, sku: 'SM-TV55', qty: 1, customer: 'Fatima Noor', method: 'Bank', paidRatio: 1 },
    { daysAgo: 3, sku: 'XI-RN13', qty: 1, customer: 'Ayesha Khan', method: 'Cash', paidRatio: 0.6 },
    { daysAgo: 2, sku: 'HP-15S-I5', qty: 1, customer: 'Mobile Hub — Model Town', method: 'Bank', paidRatio: 0 },
    { daysAgo: 1, sku: 'INF-H40', qty: 1, method: 'Cash', paidRatio: 1 },
    { daysAgo: 1, sku: 'AM-GTR4', qty: 1, customer: 'Fatima Noor', method: 'JazzCash', paidRatio: 1 },
    { daysAgo: 0, sku: 'SM-A556', qty: 1, customer: 'Ahmed Raza', method: 'Cash', paidRatio: 1, discountPct: 2 },
    { daysAgo: 0, sku: 'ANK-PB20', qty: 3, method: 'Cash', paidRatio: 1 },
    { daysAgo: 0, sku: 'APL-IP15', qty: 1, method: 'Bank', paidRatio: 1 },
    { daysAgo: 0, sku: 'LN-IP3', qty: 1, customer: 'Ayesha Khan', method: 'Cash', paidRatio: 1 },
  ];
  saleSpecs.forEach(spec => {
    const product = productBySku.get(spec.sku)!;
    const customer = spec.customer ? customerByName.get(spec.customer) : undefined;
    const date = offsetDate(-spec.daysAgo);
    const subtotal = product.price * spec.qty;
    const discount = Math.round(subtotal * (spec.discountPct || 0) / 100);
    const net = subtotal - discount;
    const tax = taxRate > 0 ? Math.round(net - net / (1 + taxRate / 100)) : 0;
    const total = net;
    const paid = Math.round(total * spec.paidRatio);
    const number = nextNumber(d, d.business.invoicePrefix || 'INV');
    product.stock = Math.max(0, product.stock - spec.qty);
    addStockMove(d, product.id, product.name, -spec.qty, 'Sale', number, product.stock, { date, demo: true });
    let soldImei: string | undefined;
    if (product.trackImei) {
      const rec = d.imeis.find(i => i.productId === product.id && i.status === 'Available' && i.demo);
      if (rec) {
        rec.status = 'Sold'; rec.saleRef = number; rec.soldAt = date; rec.customerId = customer?.id;
        const w = new Date(date); w.setMonth(w.getMonth() + product.warrantyMonths); rec.warrantyUntil = w.toISOString().slice(0, 10);
        soldImei = rec.imei;
      }
    }
    const costTotal = product.cost * spec.qty;
    d.sales.push({
      id: uid(), number, date, customerId: customer?.id, customerName: customer?.name || 'Walk-in Customer', branchId,
      lines: [{ productId: product.id, name: product.name, qty: spec.qty, price: product.price, cost: product.cost, discount, imei: soldImei }],
      subtotal, discount, tax, total, payments: paid ? [{ method: spec.method, amount: paid }] : [], paid, balanceDue: total - paid,
      status: paid >= total ? 'Completed' : paid > 0 ? 'Partial' : 'Credit', cashier: 'Ali Hassan', costTotal, margin: (net - tax) - costTotal, demo: true,
    });
    if (customer) customer.points += Math.floor(total / 1000);
    postJournal(d, date, number, 'Sale ' + number, branchId, [
      ...(paid ? [{ account: cashAccountFor(spec.method), debit: paid }] : []),
      ...(total - paid ? [{ account: 'Accounts Receivable', debit: total - paid }] : []),
      { account: 'Sales Revenue', credit: net - tax },
      ...(tax ? [{ account: 'Tax Payable', credit: tax }] : []),
      { account: 'Cost of Goods Sold', debit: costTotal }, { account: 'Inventory', credit: costTotal },
    ], true);
  });

  ([['Rent — main branch', 85000, 10], ['Utilities (electricity & internet)', 38500, 7], ['Fuel and delivery', 18200, 4], ['Marketing — social ads', 25000, 1]] as [string, number, number][]).forEach((e, i) => {
    const date = offsetDate(-e[2]);
    postJournal(d, date, 'EXP-DEMO-' + (i + 1), e[0], branchId, [
      { account: 'Operating Expenses', debit: e[1] }, { account: 'Cash in Hand', credit: e[1] },
    ], true);
  });

  const repairs: Repair[] = [
    { id: 'demo-repair-1', number: nextNumber(d, 'REP'), date: offsetDate(-2), customerName: 'Ahmed Raza', phone: '0300-1234567', device: 'Samsung Galaxy A55', imei: demoImei(900), complaint: 'Broken front glass, touch working', status: 'In Progress', technician: 'Bilal Ahmed', estimate: 18500, charges: 18500, partsCost: 13200, receivedAt: offsetDate(-2), notes: 'Folder ordered from supplier.', demo: true },
    { id: 'demo-repair-2', number: nextNumber(d, 'REP'), date: offsetDate(-5), customerName: 'Fatima Noor', phone: '0321-7654321', device: 'iPhone 12', imei: demoImei(901), complaint: 'Battery drains fast (health 76%)', status: 'Ready', technician: 'Bilal Ahmed', estimate: 9500, charges: 9500, partsCost: 6100, receivedAt: offsetDate(-5), notes: 'Battery replaced, QC passed.', demo: true },
    { id: 'demo-repair-3', number: nextNumber(d, 'REP'), date: offsetDate(-9), customerName: 'Usman Tariq', phone: '0333-5550192', device: 'HP Laptop 15s', imei: '5CG2401KXX', complaint: 'No power, charging IC suspected', status: 'Delivered', technician: 'Bilal Ahmed', estimate: 12000, charges: 11500, partsCost: 7400, receivedAt: offsetDate(-9), deliveredAt: offsetDate(-7), notes: 'Delivered and paid.', demo: true },
  ];
  d.repairs.push(...repairs);
  const deliveredRepair = repairs[2];
  postJournal(d, deliveredRepair.deliveredAt!, deliveredRepair.number, 'Repair income and parts ' + deliveredRepair.number, branchId, [
    { account: 'Cash in Hand', debit: deliveredRepair.charges }, { account: 'Sales Revenue', credit: deliveredRepair.charges },
    { account: 'Cost of Goods Sold', debit: deliveredRepair.partsCost }, { account: 'Cash in Hand', credit: deliveredRepair.partsCost },
  ], true);

  const mkSchedule = (startOffset: number, firstAmount: number, months: number, paidCount: number, principal: number): ScheduleRow[] => {
    const rows: ScheduleRow[] = [];
    for (let i = 0; i < months; i++) {
      const dueDate = offsetDate(startOffset + i * 30);
      const amount = i === months - 1 ? Math.max(0, principal - firstAmount * (months - 1)) : firstAmount;
      rows.push({ dueDate, amount, paidAmount: i < paidCount ? amount : 0, status: i < paidCount ? 'Paid' : dueDate < todayISO() ? 'Overdue' : 'Pending' });
    }
    return rows;
  };
  const installments: Installment[] = [
    { id: 'demo-installment-1', number: nextNumber(d, 'INS'), date: offsetDate(-65), customerId: 'demo-customer-5', customerName: 'Ayesha Khan', productName: 'Samsung Galaxy A55 5G', total: 179999, downPayment: 30000, principal: 149999, months: 12, markupRate: 0, monthly: 12500, paid: 30000 + 12500 + 12500, status: 'Active', guarantor: 'Imran Khan (brother) — 0300-7778899', schedule: mkSchedule(-35, 12500, 12, 2, 149999), demo: true },
    { id: 'demo-installment-2', number: nextNumber(d, 'INS'), date: offsetDate(-95), customerId: 'demo-customer-4', customerName: 'Usman Tariq', productName: 'Infinix Hot 40', total: 47999, downPayment: 10000, principal: 37999, months: 6, markupRate: 0, monthly: 6333, paid: 10000 + 6333 + 6333, status: 'Active', guarantor: 'Tariq Mehmood (father) — 0333-1112233', schedule: mkSchedule(-65, 6333, 6, 2, 37999), demo: true },
  ];
  d.installments.push(...installments);
  installments.forEach(ins => {
    postJournal(d, ins.date, ins.number, 'Installment financing ' + ins.number, branchId, [
      { account: 'Cash in Hand', debit: ins.downPayment }, { account: 'Accounts Receivable', debit: ins.principal }, { account: 'Sales Revenue', credit: ins.total },
    ], true);
    ins.schedule.filter(s => s.status === 'Paid').forEach(s => {
      postJournal(d, s.dueDate, ins.number, 'Installment received ' + ins.number, branchId, [
        { account: 'Cash in Hand', debit: s.paidAmount }, { account: 'Accounts Receivable', credit: s.paidAmount },
      ], true);
    });
  });

  const tradeImei = demoImei(950);
  const tradeProduct = productBySku.get('USED-IP11')!;
  tradeProduct.stock += 1;
  d.imeis.unshift({ id: 'demo-imei-tradein', imei: tradeImei, productId: tradeProduct.id, productName: tradeProduct.name, status: 'Available', pta: 'Approved', branchId, cost: 62000, purchaseRef: 'EXP-DEMO', condition: 'Used', demo: true });
  d.exchanges.push({ id: 'demo-exchange-1', date: offsetDate(-3), customerName: 'Usman Tariq', oldDevice: 'iPhone 11 128GB', imei: tradeImei, pta: 'Approved', batteryHealth: 88, condition: 'Good', valuation: 62000, newProduct: 'Samsung Galaxy A55 5G', cashDifference: 42999, status: 'Completed', demo: true });

  d.activities.unshift(
    { id: uid(), date: new Date().toISOString(), actor: 'Ali Hassan', action: 'Sale completed', detail: 'Latest demo invoice posted with stock and journal updates.', demo: true },
    { id: uid(), date: new Date(Date.now() - 864e5).toISOString(), actor: 'Bilal Ahmed', action: 'Repair status updated', detail: 'Samsung Galaxy A55 folder replacement in progress.', demo: true },
    { id: uid(), date: new Date(Date.now() - 2 * 864e5).toISOString(), actor: 'Sara Malik', action: 'Purchase received', detail: 'Demo stock received and IMEI records created.', demo: true },
  );

  d.sales.sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  d.purchases.sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  d.demoLoaded = true;
  return countDemoData(d);
}

export function removeDemoData(d: DB): DemoSummary {
  const removed = countDemoData(d);
  d.products = d.products.filter(x => !x.demo);
  d.customers = d.customers.filter(x => !x.demo);
  d.suppliers = d.suppliers.filter(x => !x.demo);
  d.employees = d.employees.filter(x => !x.demo);
  d.purchases = d.purchases.filter(x => !x.demo);
  d.sales = d.sales.filter(x => !x.demo);
  d.imeis = d.imeis.filter(x => !x.demo);
  d.repairs = d.repairs.filter(x => !x.demo);
  d.installments = d.installments.filter(x => !x.demo);
  d.exchanges = d.exchanges.filter(x => !x.demo);
  d.journal = d.journal.filter(x => !x.demo);
  d.stockMoves = d.stockMoves.filter(x => !x.demo);
  d.activities = d.activities.filter(x => !x.demo);
  d.branches = d.branches.filter(x => !x.demo);
  d.suppliers.forEach(s => { s.balance = d.purchases.filter(p => p.supplierId === s.id).reduce((a, p) => a + p.balance, 0); });
  d.demoLoaded = false;
  return removed;
}

export function clearBusinessData(d: DB): void {
  d.products = []; d.customers = []; d.suppliers = []; d.purchases = []; d.sales = []; d.imeis = [];
  d.repairs = []; d.installments = []; d.exchanges = []; d.journal = []; d.stockMoves = [];
  d.employees = []; d.activities = []; d.demoLoaded = false;
  d.seq = { INV: 0, PUR: 0, REP: 0, INS: 0, EXP: 0, HLD: 0, RET: 0 };
}

function loadDB(): DB {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.schemaVersion === 2 && parsed.business && Array.isArray(parsed.users)) return parsed as DB;
    }
  } catch { /* corrupted or legacy storage → start with the empty workspace */ }
  return emptyDB();
}

interface StoreCtx { db: DB; mutate: (fn: (d: DB) => void) => void; importDB: (d: DB) => boolean; loadDemoData: () => DemoSummary | null; removeDemoData: () => DemoSummary; clearAllBusinessData: () => boolean; currentUser: User | null; setCurrentUser: (u: User | null) => void; }
const Ctx = createContext<StoreCtx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB>(() => loadDB());
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  useEffect(() => { try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* quota — backup via export */ } }, [db]);
  useEffect(() => { try { const e = sessionStorage.getItem(SESSION_KEY); if (e) { const u = db.users.find(x => x.email === e && x.active); if (u) setCurrentUser(u); } } catch { /* noop */ } /* eslint-disable-next-line */ }, []);
  const cloneDB = (v: DB): DB => JSON.parse(JSON.stringify(v));
  const mutate = (fn: (d: DB) => void) => setDb(prev => { const draft = cloneDB(prev); fn(draft); return draft; });
  const importDB = (d: DB) => {
    if (!d || !d.business || !Array.isArray(d.products) || !Array.isArray(d.users)) return false;
    const base = emptyDB();
    const normalized: DB = { ...base, ...d, schemaVersion: 2 };
    (['products','customers','suppliers','purchases','sales','imeis','repairs','installments','exchanges','journal','stockMoves','employees','activities','branches','users'] as const).forEach(k => {
      if (!Array.isArray(normalized[k])) normalized[k] = [...base[k]] as never;
    });
    normalized.seq = d.seq || base.seq;
    normalized.demoLoaded = Boolean(d.demoLoaded || countDemoData(normalized).total > 0);
    setDb(normalized); return true;
  };
  const loadDemoData = (): DemoSummary | null => {
    const draft = cloneDB(db);
    const summary = buildDemoData(draft);
    if (!summary) return null;
    setDb(draft);
    return summary;
  };
  const removeDemoDataNow = (): DemoSummary => {
    const draft = cloneDB(db);
    const removed = removeDemoData(draft);
    if (countDemoData(draft).total !== 0) throw new Error('Demo removal verification failed');
    setDb(draft);
    return removed;
  };
  const clearAllBusinessData = (): boolean => {
    const draft = cloneDB(db);
    clearBusinessData(draft);
    const businessArrays: unknown[][] = [draft.products, draft.customers, draft.suppliers, draft.purchases, draft.sales, draft.imeis, draft.repairs, draft.installments, draft.exchanges, draft.journal, draft.stockMoves, draft.employees, draft.activities];
    if (businessArrays.some(a => a.length !== 0) || draft.users.length === 0) return false;
    setDb(draft);
    return true;
  };
  const value = useMemo(() => ({ db, mutate, importDB, loadDemoData, removeDemoData: removeDemoDataNow, clearAllBusinessData, currentUser, setCurrentUser }), [db, currentUser]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useStore(): StoreCtx { const c = useContext(Ctx); if (!c) throw new Error('useStore outside provider'); return c; }

export function downloadFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}
export function toCSV(rows: Record<string, any>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: any) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [headers.join(','), ...rows.map(r => headers.map(h => esc(r[h])).join(','))].join('\n');
}
