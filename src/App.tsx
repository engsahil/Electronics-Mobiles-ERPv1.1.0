import React, { useMemo, useState } from 'react';
import { StoreProvider, useStore, hashLocal, SESSION_KEY, fmtPKR } from './lib/store';
import { Icon } from './components/ui';
import { BrandMark } from './components/Brand';
import { Dashboard } from './pages/Dashboard';
import { ProductsPage, InventoryPage } from './pages/Catalog';
import { SalesPage } from './pages/Sales';
import { PurchasesPage } from './pages/Purchases';
import { CustomersPage } from './pages/Customers';
import { RepairsPage, ImeiPage, InstallmentsPage, ExchangePage } from './pages/Operations';
import { AccountingPage, ReportsPage, EmployeesPage, BranchesPage, SettingsPage } from './pages/Admin';

export type PageKey = 'dashboard' | 'products' | 'inventory' | 'sales' | 'purchases' | 'customers' | 'repairs' | 'imei' | 'installments' | 'exchange' | 'accounting' | 'reports' | 'employees' | 'branches' | 'settings';

const NAV: { key: PageKey; label: string; icon: string }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { key: 'products', label: 'Products', icon: 'box' },
  { key: 'inventory', label: 'Inventory', icon: 'warehouse' },
  { key: 'sales', label: 'Sales / POS', icon: 'cart' },
  { key: 'purchases', label: 'Purchases', icon: 'truck' },
  { key: 'customers', label: 'Customers', icon: 'users' },
  { key: 'repairs', label: 'Repairs', icon: 'wrench' },
  { key: 'imei', label: 'IMEI & Warranty', icon: 'scan' },
  { key: 'installments', label: 'Installments', icon: 'calendar' },
  { key: 'exchange', label: 'Exchange', icon: 'swap' },
  { key: 'accounting', label: 'Accounting', icon: 'book' },
  { key: 'reports', label: 'Reports', icon: 'chart' },
  { key: 'employees', label: 'Employees', icon: 'briefcase' },
  { key: 'branches', label: 'Branches', icon: 'building' },
  { key: 'settings', label: 'Settings', icon: 'settings' },
];

/* Dedicated legal pages (routes: /privacy-policy, /terms-and-conditions, /copyright) */
type LegalKind = 'privacy' | 'terms' | 'copyright' | 'notfound';

function currentLegalRoute(): LegalKind | null {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  const key = path.startsWith('/privacy') || hash === 'privacy-policy' ? 'privacy'
    : path.startsWith('/terms') || hash === 'terms-and-conditions' ? 'terms'
    : path.startsWith('/copyright') || hash === 'copyright' ? 'copyright'
    : null;
  if (key) return key;
  return path === '/' ? null : 'notfound';
}

function LegalPage({ kind }: { kind: LegalKind }) {
  const updated = 'Version 1.1.0 · Effective 27 December 2026';
  const body = kind === 'privacy' ? (
    <>
      <h2>1. Overview</h2>
      <p>Servixa Electronics ERP (frontend-only edition) is designed to operate inside your browser. Business records you create — products, customers, suppliers, sales, IMEIs, repairs, installments and accounting entries — are stored locally in your browser's localStorage. They are not transmitted to Servixa-operated application servers because this edition has no backend database.</p>
      <h2>2. Information stored in your browser</h2>
      <ul>
        <li>Business and operational records entered by your users.</li>
        <li>Local user accounts, including names, email addresses and password hashes used only for the local sign-in check.</li>
        <li>Settings such as business profile, tax rate, branch definitions and application availability.</li>
      </ul>
      <p>Because storage is local to the device and browser profile, anyone with access to that browser profile may be able to view or modify the stored data. Use a locked device and strong passwords.</p>
      <h2>3. Backups and exports</h2>
      <p>Backups and CSV exports are generated only when you choose them in Settings or Reports. A downloaded backup contains your business data in readable JSON format. Store backups securely, restrict access to them and delete obsolete copies responsibly.</p>
      <h2>4. Hosting and fonts</h2>
      <p>When deployed, the static application files are served by your hosting provider (Vercel in the reference deployment). Hosting providers ordinarily process technical request logs such as IP address, browser type and requested URL for security and delivery purposes. The interface loads Outfit and Lato fonts from Google Fonts; your browser sends its IP address to Google in connection with that request.</p>
      <h2>5. Cookies and tracking</h2>
      <p>This edition does not use advertising cookies or analytics tracking cookies. The browser may use storage mechanisms described above for local operation and PWA caching of static files.</p>
      <h2>6. Export and deletion</h2>
      <p>You may export your data at any time from Settings → Backup or Reports. You may delete business data from Settings → Clear All Data. Clearing browser site data also removes the local workspace. Retain backups where you have independent legal or tax obligations.</p>
      <h2>7. Security limitations</h2>
      <p>Local sign-in is not equivalent to server-side authentication. This edition must not be represented as a secure multi-user production system. The documented backend architecture in the project documentation should be implemented before relying on centralized access control, synchronization or regulated financial processing.</p>
      <h2>8. Changes</h2>
      <p>Material changes to this policy will be reflected on this page with an updated version and effective date.</p>
    </>
  ) : kind === 'terms' ? (
    <>
      <h2>1. Use of the software</h2>
      <p>Servixa Electronics ERP is provided for internal business management by the owner and authorised users of the workspace. You are responsible for the accuracy of records entered, user access, backups and lawful use of customer and supplier information.</p>
      <h2>2. Local data and backups</h2>
      <p>This frontend-only edition stores data in the browser in which it is used. Data is not automatically synchronized between devices, branches or users. You should download backups regularly and verify restored data before relying on it.</p>
      <h2>3. Business and accounting information</h2>
      <p>Reports, balances and accounting outputs are calculated from entered records. They are management information only and do not replace professional accounting, tax or legal advice. Validate statutory filings independently.</p>
      <h2>4. Demo data</h2>
      <p>Optional demo records are provided solely for evaluation, training and presentation. They are marked internally, can be removed without deleting genuine records, and must not be treated as business history.</p>
      <h2>5. IMEI and PTA information</h2>
      <p>IMEI and serial fields record identifiers supplied during purchasing, sales, repairs or trade-ins. PTA status in this edition is a manual record field; the software does not perform official PTA verification unless a separately authorised integration is configured.</p>
      <h2>6. Availability</h2>
      <p>The software is provided as-is, without warranty of uninterrupted operation. Hosting, browser storage limits, device loss or clearing site data may affect availability or stored information.</p>
      <h2>7. Limitation of liability</h2>
      <p>To the maximum extent permitted by law, Servixa is not liable for indirect, incidental or consequential loss arising from use of the software, incorrect entered data, loss of local browser data or reliance on management reports.</p>
      <h2>8. Changes</h2>
      <p>These terms may be updated for new releases. Continued use of an updated release constitutes acceptance of the updated terms.</p>
    </>
  ) : kind === 'copyright' ? (
    <>
      <h2>Copyright notice</h2>
      <p>© 2026 Servixa. All rights reserved.</p>
      <h2>Ownership</h2>
      <p>The Servixa name, brand symbol, software code, interface design and documentation in this release are owned by Servixa or its licensors and are protected by applicable copyright and related laws.</p>
      <h2>Permitted use</h2>
      <p>You may use the software internally for your business operations in accordance with the Terms &amp; Conditions. Except where permitted by law or a separate written licence, you may not copy, redistribute, sell, sublicense or present the software or its branding as your own product.</p>
      <h2>Third-party components</h2>
      <ul>
        <li>Outfit and Lato fonts are distributed under the SIL Open Font License.</li>
        <li>React, Vite and TypeScript are used under their respective open-source licences.</li>
        <li>Product names and trademarks referenced in records belong to their respective owners and do not imply endorsement.</li>
      </ul>
      <h2>Brand assets</h2>
      <p>The Servixa symbol and its approved variations are supplied for use with this software. Do not alter, recolour or combine the symbol in a manner that misrepresents Servixa or the software.</p>
    </>
  ) : (
    <>
      <p>The page you requested does not exist in this application.</p>
    </>
  );
  const titles: Record<LegalKind, string> = { privacy: 'Privacy Policy', terms: 'Terms & Conditions', copyright: 'Copyright', notfound: 'Page Not Found' };
  return (
    <div className="legal-wrap">
      <div className="legal-inner">
        <a className="back-link" href="/">← Back to Servixa</a>
        <div className="legal-card">
          <BrandMark variant="primary" size={44} />
          <h1 style={{ marginTop: 14 }}>{titles[kind]}</h1>
          {kind !== 'notfound' && <p className="legal-updated">{updated}</p>}
          {body}
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '26px 0 14px' }} />
          <p className="small muted">Servixa Electronics ERP · v1.1.0 · © 2026 Servixa. All rights reserved.</p>
        </div>
      </div>
    </div>
  );
}

function LegalLinks() {
  return (
    <span className="footer-links">
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/terms-and-conditions">Terms &amp; Conditions</a>
      <a href="/copyright">Copyright</a>
    </span>
  );
}

function Login() {
  const { db, setCurrentUser } = useStore();
  const [email, setEmail] = useState('owner@servixa.pk');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const u = db.users.find(x => x.email === email.trim().toLowerCase() && x.active);
    if (!u || u.passwordHash !== hashLocal(password)) { setErr('Invalid email or password for this local workspace.'); return; }
    try { if (remember) sessionStorage.setItem(SESSION_KEY, u.email); } catch { /* noop */ }
    setCurrentUser(u);
  };

  return (
    <div className="login-wrap">
      <div className="login-art"><img src="/images/login-artwork.jpg" alt="Electronics — smartphones, laptop, headphones and smartwatch" /></div>
      <div className="login-side">
        <form className="login-card" onSubmit={submit}>
          <div className="brand-mark">
            <BrandMark variant="primary" size={46} />
            <div><div className="brand-name">SERVIXA</div><div className="brand-sub">Electronics ERP</div></div>
          </div>
          <h1 style={{ fontSize: 26 }}>Welcome back</h1>
          {err && <div className="err" style={{ marginBottom: 14 }}>{err}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label className="field"><span>Email address</span><input className="inp" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <label className="field"><span>Password</span>
              <div style={{ position: 'relative' }}>
                <input className="inp" type={showPw ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required style={{ paddingRight: 46 }} />
                <button type="button" className="x-btn" style={{ position: 'absolute', right: 6, top: 4, border: 'none', background: 'transparent' }} onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}><Icon name="eye" size={18} /></button>
              </div>
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 18px' }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700, fontSize: 13.5 }}><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} style={{ width: 17, height: 17 }} /> Remember me</label>
            <button type="button" className="btn sm ghost" style={{ color: 'var(--accent2)' }} onClick={() => setErr('Ask the workspace Owner to reset your password in Settings → Local Users.')}>Forgot password?</button>
          </div>
          <button className="btn primary" type="submit" style={{ width: '100%', height: 46, justifyContent: 'center', fontSize: 15 }}>Sign In</button>
          <div className="login-note">
            <b>Owner:</b> owner@servixa.pk / Servixa@123
          </div>
          <div style={{ textAlign: 'center', marginTop: 18 }}><LegalLinks /></div>
        </form>
      </div>
    </div>
  );
}

function Shell() {
  const { db, currentUser, setCurrentUser } = useStore();
  const [page, setPage] = useState<PageKey>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');

  const go = (p: PageKey) => { setPage(p); setMenuOpen(false); window.scrollTo({ top: 0 }); };
  const badges: Partial<Record<PageKey, number>> = {
    repairs: db.repairs.filter(r => !['Delivered', 'Cancelled'].includes(r.status)).length || undefined,
    installments: db.installments.reduce((a, i) => a + i.schedule.filter(s => s.status === 'Overdue').length, 0) || undefined,
    inventory: db.products.filter(p => p.active && p.stock <= p.reorderLevel).length || undefined,
  };

  const searchHits = useMemo(() => {
    const q = search.trim().toLowerCase(); if (q.length < 2) return [] as {label:string;sub:string;page:PageKey}[];
    const hits: {label:string;sub:string;page:PageKey}[] = [];
    db.products.filter(p => p.active && (p.name + p.sku + p.barcode).toLowerCase().includes(q)).slice(0, 4).forEach(p => hits.push({ label: p.name, sub: `${fmtPKR(p.price)} · ${p.stock} in stock`, page: 'products' }));
    db.imeis.filter(i => i.imei.includes(q)).slice(0, 3).forEach(i => hits.push({ label: i.imei, sub: `${i.productName} · ${i.status}`, page: 'imei' }));
    db.customers.filter(c => (c.name + c.phone).toLowerCase().includes(q)).slice(0, 3).forEach(c => hits.push({ label: c.name, sub: c.phone, page: 'customers' }));
    return hits;
  }, [search, db]);

  const logout = () => { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* noop */ } setCurrentUser(null); };


  return (
    <div className="shell">
      <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
        <div className="brand-mark">
          <BrandMark variant="light" size={42} />
          <div className="brand-text"><div className="brand-name">SERVIXA</div><div className="brand-sub" style={{ color: '#9b9585' }}>Electronics ERP</div></div>
        </div>
        <nav className="nav" aria-label="Main">
          {NAV.map(n => (
            <button key={n.key} className={'nav-item' + (page === n.key ? ' active' : '')} onClick={() => go(n.key)} title={n.label}>
              <Icon name={n.icon} /> <span>{n.label}</span>
              {badges[n.key] ? <span className="nav-badge">{badges[n.key]}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {currentUser ? <>{currentUser.name} · {currentUser.role}<br /></> : null}
          v1.1.0
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="btn sm menu-toggle" onClick={() => setMenuOpen(v => !v)} aria-label="Toggle menu"><Icon name="menu" size={18} /></button>
          <div className="global-search">
            <input className="inp" placeholder="Search products, IMEI, customers…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Global search" />
            {searchHits.length > 0 && (
              <div className="search-results">
                {searchHits.map((h, i) => <button key={i} onClick={() => { go(h.page); setSearch(''); }}><span style={{ fontWeight: 700 }}>{h.label}</span><span className="muted small">{h.sub}</span></button>)}
              </div>
            )}
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="avatar" title={currentUser?.name}>{(currentUser?.name || 'S').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</div>
            <div style={{ lineHeight: 1.25 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5 }}>{currentUser?.name}</div>
              <div className="small muted">{currentUser?.role}</div>
            </div>
            <button className="btn sm" onClick={logout}><Icon name="logout" size={15} /> Logout</button>
          </div>
        </header>

        {db.appStatus === 'Maintenance' && <div className="status-banner maint"><span><b>Maintenance mode (this browser):</b> data entry continues locally — back up before any maintenance window.</span><button className="btn sm" onClick={() => go('settings')}>Settings</button></div>}
        {db.appStatus === 'Paused' && <div className="status-banner paused"><span><b>Paused (this browser):</b> the owner paused this workspace. You can still review records; resume in Settings.</span><button className="btn sm" onClick={() => go('settings')}>Settings</button></div>}

        <main className="content">
          {page === 'dashboard' && <Dashboard go={go} />}
          {page === 'products' && <ProductsPage />}
          {page === 'inventory' && <InventoryPage />}
          {page === 'sales' && <SalesPage />}
          {page === 'purchases' && <PurchasesPage />}
          {page === 'customers' && <CustomersPage />}
          {page === 'repairs' && <RepairsPage />}
          {page === 'imei' && <ImeiPage />}
          {page === 'installments' && <InstallmentsPage />}
          {page === 'exchange' && <ExchangePage />}
          {page === 'accounting' && <AccountingPage />}
          {page === 'reports' && <ReportsPage />}
          {page === 'employees' && <EmployeesPage />}
          {page === 'branches' && <BranchesPage />}
          {page === 'settings' && <SettingsPage />}
          <LegalLinks />
        </main>
      </div>
    </div>
  );
}

function Root() {
  const { currentUser } = useStore();
  return currentUser ? <Shell /> : <Login />;
}

export default function App() {
  const legal = currentLegalRoute();
  if (legal) return <LegalPage kind={legal} />;
  return <StoreProvider><Root /></StoreProvider>;
}
