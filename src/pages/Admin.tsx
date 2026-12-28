import React, { useMemo, useRef, useState } from 'react';
import { useStore, fmtPKR, uid, num, todayISO, postJournal, logActivity, hashLocal, downloadFile, toCSV, countDemoData, type DemoSummary } from '../lib/store';
import { Badge, Field, Modal, PageHead, statusTone } from '../components/ui';
import { useRuntime } from '../lib/runtime';

const COA = [
  { code: '1000', name: 'Cash in Hand', type: 'Asset' }, { code: '1010', name: 'Bank Account', type: 'Asset' },
  { code: '1020', name: 'JazzCash', type: 'Asset' }, { code: '1030', name: 'Easypaisa', type: 'Asset' },
  { code: '1100', name: 'Accounts Receivable', type: 'Asset' }, { code: '1200', name: 'Inventory', type: 'Asset' },
  { code: '2000', name: 'Accounts Payable', type: 'Liability' }, { code: '2100', name: 'Tax Payable', type: 'Liability' },
  { code: '3000', name: 'Owner Capital', type: 'Equity' }, { code: '4000', name: 'Sales Revenue', type: 'Income' },
  { code: '4100', name: 'Sales Returns', type: 'Contra-Income' }, { code: '5000', name: 'Cost of Goods Sold', type: 'Expense' },
  { code: '5100', name: 'Operating Expenses', type: 'Expense' },
];

/* ---------------- ACCOUNTING ---------------- */
export function AccountingPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [exp, setExp] = useState({ title: '', amount: 0, account: 'Cash in Hand' });
  const [man, setMan] = useState({ debitAccount: 'Operating Expenses', creditAccount: 'Cash in Hand', amount: 0, narration: '' });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  const bal = useMemo(() => {
    const m = new Map<string, number>();
    db.journal.forEach(j => { if (j.account) m.set(j.account, (m.get(j.account) || 0) + j.debit - j.credit); });
    return m;
  }, [db.journal]);
  const totalDebit = db.journal.reduce((a, j) => a + j.debit, 0);
  const totalCredit = db.journal.reduce((a, j) => a + j.credit, 0);
  const revenue = (bal.get('Sales Revenue') || 0) * -1;
  const cogs = bal.get('Cost of Goods Sold') || 0;
  const expenses = bal.get('Operating Expenses') || 0;
  const returns = bal.get('Sales Returns') || 0;
  const gross = revenue - returns - cogs;
  const net = gross - expenses;

  const addExpense = () => {
    setErr(''); setMsg('');
    if (!exp.title.trim() || num(exp.amount) <= 0) return setErr('Expense title and a positive amount are required.');
    mutate(d => {
      postJournal(d, todayISO(), 'EXP-NEW', exp.title, d.branches[0]?.id || 'b1', [{ account: 'Operating Expenses', debit: num(exp.amount) }, { account: exp.account, credit: num(exp.amount) }]);
      logActivity(d, 'Expense recorded', `${exp.title} · ${fmtPKR(num(exp.amount))}`, actor);
    });
    setMsg(`Expense posted: Dr Operating Expenses / Cr ${exp.account} — ${fmtPKR(num(exp.amount))}.`); setExp({ title: '', amount: 0, account: 'Cash in Hand' });
  };
  const addManual = () => {
    setErr(''); setMsg('');
    if (man.debitAccount === man.creditAccount) return setErr('Debit and credit accounts must differ.');
    if (num(man.amount) <= 0) return setErr('Amount must be greater than zero.');
    mutate(d => { postJournal(d, todayISO(), 'JV-' + Date.now().toString().slice(-6), man.narration || 'Manual journal entry', d.branches[0]?.id || 'b1', [{ account: man.debitAccount, debit: num(man.amount) }, { account: man.creditAccount, credit: num(man.amount) }]); logActivity(d, 'Journal entry', `${man.debitAccount} ← ${man.creditAccount} · ${fmtPKR(num(man.amount))}`, actor); });
    setMsg('Balanced journal entry posted (debit = credit). Posted entries are never edited — correct with a reversal entry.');
  };

  return (
    <>
      <PageHead title="Accounting" />
      {err && <div className="err">{err}</div>}{msg && <div className="ok">{msg}</div>}

      <section className="grid-3">
        <div className="card kpi"><div className="label">Revenue (net of tax)</div><div className="value">{fmtPKR(revenue - returns)}</div><div className="sub">Sales Revenue − Returns</div></div>
        <div className="card kpi"><div className="label">Gross Profit</div><div className="value">{fmtPKR(gross)}</div><div className="sub">After COGS {fmtPKR(cogs)}</div></div>
        <div className="card kpi"><div className="label">Net Profit</div><div className="value">{fmtPKR(net)}</div><div className="sub">After expenses {fmtPKR(expenses)}</div></div>
      </section>

      <div className="grid-main" style={{ alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 18px 4px' }}><h2>General Ledger</h2><p className="small muted" style={{ marginTop: 3 }}>Trial balance check: debits {fmtPKR(totalDebit)} = credits {fmtPKR(totalCredit)} — <b style={{ color: totalDebit === totalCredit ? 'var(--success)' : 'var(--danger)' }}>{totalDebit === totalCredit ? 'BALANCED' : 'OUT OF BALANCE'}</b></p></div>
          <div className="tbl-wrap"><table>
            <thead><tr><th>Date</th><th>Ref</th><th>Account</th><th>Narration</th><th>Debit</th><th>Credit</th></tr></thead>
            <tbody>{[...db.journal].reverse().slice(0, 60).map(j => (
              <tr key={j.id}><td>{j.date}</td><td className="num" style={{ fontWeight: 700 }}>{j.ref}</td><td>{j.account}</td><td className="muted">{j.narration}</td><td className="num">{j.debit ? fmtPKR(j.debit) : ''}</td><td className="num">{j.credit ? fmtPKR(j.credit) : ''}</td></tr>
            ))}</tbody>
          </table></div>
          {!db.journal.length && <div className="empty">No journal entries yet.</div>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>Chart of Accounts & Balances</h3>
            {COA.map(a => {
              const b = bal.get(a.name) || 0;
              const shown = ['Sales Revenue', 'Accounts Payable', 'Tax Payable', 'Owner Capital'].includes(a.name) ? -b : b;
              return <div className="list-row" key={a.code}><div><b className="num">{a.code}</b> · {a.name}<div className="small muted">{a.type}</div></div><span className="num" style={{ fontWeight: 800 }}>{fmtPKR(shown)}</span></div>;
            })}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>Record Expense</h3>
            <div className="form-grid">
              <Field label="Title"><input className="inp" value={exp.title} onChange={e => setExp({ ...exp, title: e.target.value })} placeholder="Rent, utilities, fuel…" /></Field>
              <Field label="Amount (PKR)"><input className="inp num" type="number" min="0" value={exp.amount || ''} onChange={e => setExp({ ...exp, amount: num(e.target.value) })} /></Field>
              <Field label="Paid from"><select className="inp" value={exp.account} onChange={e => setExp({ ...exp, account: e.target.value })}>{['Cash in Hand', 'Bank Account', 'JazzCash', 'Easypaisa'].map(x => <option key={x}>{x}</option>)}</select></Field>
            </div>
            <button className="btn primary" style={{ marginTop: 14 }} onClick={addExpense}>Post Expense</button>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 12 }}>Manual Journal Entry</h3>
            <div className="form-grid">
              <Field label="Debit account"><select className="inp" value={man.debitAccount} onChange={e => setMan({ ...man, debitAccount: e.target.value })}>{COA.map(a => <option key={a.code}>{a.name}</option>)}</select></Field>
              <Field label="Credit account"><select className="inp" value={man.creditAccount} onChange={e => setMan({ ...man, creditAccount: e.target.value })}>{COA.map(a => <option key={a.code}>{a.name}</option>)}</select></Field>
              <Field label="Amount (PKR)"><input className="inp num" type="number" min="0" value={man.amount || ''} onChange={e => setMan({ ...man, amount: num(e.target.value) })} /></Field>
              <Field label="Narration"><input className="inp" value={man.narration} onChange={e => setMan({ ...man, narration: e.target.value })} placeholder="Correction / adjustment…" /></Field>
            </div>
            <button className="btn accent" style={{ marginTop: 14 }} onClick={addManual}>Post Balanced Entry</button>
            <p className="small muted" style={{ marginTop: 10, lineHeight: 1.6 }}>Posted entries cannot be edited or deleted. Use a reversal entry for corrections so the audit trail stays intact.</p>
          </div>
        </div>
      </div>

    </>
  );
}

/* ---------------- REPORTS ---------------- */
export function ReportsPage() {
  const { db } = useStore();
  const [from, setFrom] = useState('2026-01-01'); const [to, setTo] = useState(todayISO());
  const inRange = (d: string) => d >= from && d <= to;
  const sales = db.sales.filter(s => inRange(s.date) && s.status !== 'Returned' && s.status !== 'Held');
  const salesTotal = sales.reduce((a, s) => a + s.total, 0);
  const profit = sales.reduce((a, s) => a + s.margin, 0);
  const purchases = db.purchases.filter(p => inRange(p.date));
  const invValue = db.products.filter(p => p.active).reduce((a, p) => a + p.stock * p.cost, 0);
  const receivables = sales.reduce((a, s) => a + s.balanceDue, 0) + db.installments.reduce((a, i) => a + Math.max(0, i.total - i.paid), 0);
  const payables = purchases.reduce((a, p) => a + p.balance, 0);

  const exportSales = () => downloadFile(`sales-report-${from}-${to}.csv`, toCSV(sales.map(s => ({ Invoice: s.number, Date: s.date, Customer: s.customerName, Total: s.total, Paid: s.paid, Due: s.balanceDue, Status: s.status }))), 'text/csv');
  const exportStock = () => downloadFile('inventory-valuation.csv', toCSV(db.products.map(p => ({ Product: p.name, Category: p.category, Stock: p.stock, Cost: p.cost, Value: p.stock * p.cost }))), 'text/csv');
  const exportImei = () => downloadFile('imei-register.csv', toCSV(db.imeis.map(i => ({ IMEI: i.imei, Product: i.productName, Status: i.status, PTA: i.pta, Cost: i.cost, SaleRef: i.saleRef || '' }))), 'text/csv');
  const exportJournal = () => downloadFile('general-ledger.csv', toCSV(db.journal.map(j => ({ Date: j.date, Ref: j.ref, Account: j.account, Debit: j.debit, Credit: j.credit, Narration: j.narration }))), 'text/csv');

  return (
    <>
      <PageHead title="Reports"
        actions={<><input className="inp" type="date" value={from} onChange={e => setFrom(e.target.value)} /><input className="inp" type="date" value={to} onChange={e => setTo(e.target.value)} /><button className="btn" onClick={() => window.print()}>Print</button></>} />
      <section className="grid-3">
        <div className="card kpi"><div className="label">Sales in Period</div><div className="value">{fmtPKR(salesTotal)}</div><div className="sub">{sales.length} invoices · margin {fmtPKR(profit)}</div></div>
        <div className="card kpi"><div className="label">Purchases in Period</div><div className="value">{fmtPKR(purchases.reduce((a, p) => a + p.total, 0))}</div><div className="sub">{purchases.length} receipts</div></div>
        <div className="card kpi"><div className="label">Inventory Value</div><div className="value">{fmtPKR(invValue)}</div><div className="sub">Receivables {fmtPKR(receivables)} · Payables {fmtPKR(payables)}</div></div>
      </section>
      <div className="grid-3">
        {([
          ['Sales Report', `${sales.length} invoices · ${fmtPKR(salesTotal)}`, exportSales],
          ['Inventory Valuation', `${db.products.filter(p => p.active).length} products · ${fmtPKR(invValue)}`, exportStock],
          ['IMEI Register', `${db.imeis.length} devices tracked`, exportImei],
          ['General Ledger', `${db.journal.length} journal lines`, exportJournal],
        ] as const).map(([t, d, fn]) => (
          <div className="card" key={t}><h3>{t}</h3><p className="small muted" style={{ margin: '6px 0 14px' }}>{d}</p><button className="btn sm primary" onClick={fn}>Export CSV</button></div>
        ))}
        <div className="card"><h3>Receivables Ageing (summary)</h3><p className="small muted" style={{ marginTop: 8, lineHeight: 1.7 }}>Credit-sale balances: <b className="num">{fmtPKR(sales.reduce((a, s) => a + s.balanceDue, 0))}</b><br />Installment outstanding: <b className="num">{fmtPKR(db.installments.reduce((a, i) => a + Math.max(0, i.total - i.paid), 0))}</b><br />Overdue installment rows: <b className="num">{db.installments.reduce((a, i) => a + i.schedule.filter(s => s.status === 'Overdue').length, 0)}</b></p></div>
        <div className="card"><h3>Warranty Expiring (30 days)</h3>{db.imeis.filter(i => i.status === 'Sold' && i.warrantyUntil && i.warrantyUntil >= todayISO() && i.warrantyUntil <= new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)).slice(0, 5).map(i => <div className="list-row" key={i.id}><div>{i.productName}<div className="small muted">IMEI …{i.imei.slice(-6)}</div></div><Badge tone="amber">{i.warrantyUntil}</Badge></div>)}{!db.imeis.some(i => i.status === 'Sold' && i.warrantyUntil) && <p className="small muted" style={{ marginTop: 8 }}>No sold devices with warranty dates yet.</p>}</div>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 18px 4px' }}><h2>Sales in Selected Period</h2></div>
        <div className="tbl-wrap"><table>
          <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Total</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>{sales.map(s => <tr key={s.id}><td style={{ fontWeight: 700 }}>{s.number}</td><td>{s.date}</td><td>{s.customerName}</td><td className="num">{fmtPKR(s.total)}</td><td className="num">{fmtPKR(s.balanceDue)}</td><td><Badge tone={statusTone(s.status)}>{s.status}</Badge></td></tr>)}</tbody>
        </table></div>
        {!sales.length && <div className="empty">No sales in this period. Widen the date range.</div>}
      </div>
    </>
  );
}

/* ---------------- EMPLOYEES & BRANCHES ---------------- */
export function EmployeesPage() {
  const { db, mutate } = useStore();
  const [f, setF] = useState({ name: '', role: 'Cashier', phone: '', email: '', branchId: 'b1', salary: 0 });
  const [err, setErr] = useState('');
  const add = () => {
    if (!f.name.trim()) return setErr('Name is required.');
    mutate(d => d.employees.push({ id: uid(), ...f, salary: num(f.salary), status: 'Active' }));
    setF({ name: '', role: 'Cashier', phone: '', email: '', branchId: 'b1', salary: 0 }); setErr('');
  };
  return (
    <>
      <PageHead title="Employees" />
      {err && <div className="err">{err}</div>}
      <div className="card">
        <h2 style={{ marginBottom: 14 }}>Add Employee</h2>
        <div className="form-grid">
          <Field label="Name *"><input className="inp" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Role"><select className="inp" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option>Owner</option><option>Manager</option><option>Cashier</option><option>Technician</option><option>Accountant</option><option>Salesperson</option></select></Field>
          <Field label="Phone"><input className="inp" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Email"><input className="inp" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Branch"><select className="inp" value={f.branchId} onChange={e => setF({ ...f, branchId: e.target.value })}>{db.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
          <Field label="Monthly salary (PKR)"><input className="inp num" type="number" min="0" value={f.salary || ''} onChange={e => setF({ ...f, salary: num(e.target.value) })} /></Field>
        </div>
        <button className="btn primary" style={{ marginTop: 14 }} onClick={add}>Add Employee</button>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap"><table>
          <thead><tr><th>Employee</th><th>Role</th><th>Branch</th><th>Contact</th><th>Salary</th><th>Status</th><th></th></tr></thead>
          <tbody>{db.employees.map(e => (
            <tr key={e.id}><td style={{ fontWeight: 700 }}>{e.name}</td><td>{e.role}</td><td>{db.branches.find(b => b.id === e.branchId)?.name || '—'}</td><td>{e.phone}<div className="small muted">{e.email}</div></td><td className="num">{fmtPKR(e.salary)}</td><td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
            <td><button className="btn sm ghost" onClick={() => mutate(d => { const x = d.employees.find(z => z.id === e.id); if (x) x.status = x.status === 'Active' ? 'Inactive' : 'Active'; })}>{e.status === 'Active' ? 'Deactivate' : 'Reactivate'}</button></td></tr>
          ))}</tbody>
        </table></div>
        {!db.employees.length && <div className="empty">No employees yet.</div>}
      </div>
    </>
  );
}

export function BranchesPage() {
  const { db, mutate } = useStore();
  const [f, setF] = useState({ name: '', city: '', address: '', phone: '' });
  return (
    <>
      <PageHead title="Branches" />
      <div className="card">
        <h2 style={{ marginBottom: 14 }}>Add Branch / Warehouse</h2>
        <div className="form-grid">
          <Field label="Name"><input className="inp" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Servixa — Karachi" /></Field>
          <Field label="City"><input className="inp" value={f.city} onChange={e => setF({ ...f, city: e.target.value })} /></Field>
          <Field label="Address"><input className="inp" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Phone"><input className="inp" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
        </div>
        <button className="btn primary" style={{ marginTop: 14 }} disabled={!f.name.trim()} onClick={() => { mutate(d => d.branches.push({ id: uid(), ...f })); setF({ name: '', city: '', address: '', phone: '' }); }}>Add Branch</button>
      </div>
      <div className="grid-3">
        {db.branches.map(b => (
          <div className="card" key={b.id}><h3>{b.name}</h3><p className="small muted" style={{ marginTop: 6, lineHeight: 1.7 }}>{b.city} · {b.address}<br />{b.phone}</p><div style={{ marginTop: 10 }}><Badge tone={b.isWarehouse ? 'dark' : 'accent'}>{b.isWarehouse ? 'Central Warehouse' : 'Retail Branch'}</Badge></div></div>
        ))}
      </div>
    </>
  );
}

/* ---------------- SETTINGS ---------------- */
export function SettingsPage() {
  const { db, mutate, importDB, loadDemoData, removeDemoData, clearAllBusinessData, currentUser } = useStore();
  const { remoteStatus, currentVersion, availableVersion, checking, checkNow, updateRemoteStatus } = useRuntime();
  const actor = currentUser?.name || 'Owner';
  const [biz, setBiz] = useState({ ...db.business });
  const [saved, setSaved] = useState('');
  const [adminSecret, setAdminSecret] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusErr, setStatusErr] = useState('');
  const [demoDialog, setDemoDialog] = useState<null | 'load' | 'remove' | 'clear1' | 'clear2'>(null);
  const [clearPhrase, setClearPhrase] = useState('');
  const [clearPassword, setClearPassword] = useState('');
  const [clearAck, setClearAck] = useState(false);
  const [clearError, setClearError] = useState('');
  const [importPreview, setImportPreview] = useState<any>(null);
  const [importErr, setImportErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'Cashier' });

  const saveBiz = () => { mutate(d => { d.business = { ...biz, taxRate: num(biz.taxRate), currency: 'PKR' }; logActivity(d, 'Settings updated', 'Business profile saved', actor); }); setSaved('Business profile saved. Tax rate applies to new POS invoices.'); setTimeout(() => setSaved(''), 3500); };
  const backup = () => { downloadFile(`servixa-backup-${todayISO()}.json`, JSON.stringify(db, null, 2), 'application/json'); };
  const onImportFile = (file: File) => {
    setImportErr(''); setImportPreview(null);
    file.text().then(txt => {
      try { const parsed = JSON.parse(txt); if (!parsed.business || !parsed.products) return setImportErr('Not a Servixa backup (missing business/products). Nothing imported.'); setImportPreview(parsed); }
      catch { setImportErr('File is not valid JSON. Nothing imported.'); }
    });
  };
  const applyImport = () => { if (!importPreview) return; const okk = importDB(importPreview); setImportPreview(null); setSaved(okk ? 'Backup restored successfully. Verify figures on the Dashboard and Accounting.' : 'Import failed validation.'); };
  const demoCount = countDemoData(db);
  const ownerRecord = db.users.find(u => u.id === currentUser?.id || u.email === currentUser?.email);
  const isOwner = Boolean(ownerRecord && ownerRecord.active && ownerRecord.role === 'Owner');
  const summaryText = (x: DemoSummary) => `${x.total} records (${x.products} products, ${x.customers} customers, ${x.suppliers} suppliers, ${x.purchases} purchases, ${x.sales} sales, ${x.imeis} IMEIs, ${x.repairs} repairs, ${x.installments} installments, ${x.journal} journal lines)`;
  const doLoadDemo = () => {
    const x = loadDemoData();
    setDemoDialog(null);
    setSaved(x ? `Demo data loaded: ${summaryText(x)}.` : 'Demo data is already loaded.');
  };
  const doRemoveDemo = () => {
    const x = removeDemoData();
    setDemoDialog(null);
    setSaved(`Demo data removed: ${summaryText(x)}. Genuine records were preserved.`);
  };
  const doClearAll = () => {
    setClearError('');
    if (!isOwner || !ownerRecord) { setClearError('Clear All Data requires an active Owner sign-in.'); return; }
    if (clearPhrase !== 'CLEAR ALL DATA') { setClearError('Type CLEAR ALL DATA exactly to confirm.'); return; }
    if (hashLocal(clearPassword) !== ownerRecord.passwordHash) { setClearError('Owner password is incorrect.'); return; }
    if (!clearAck) { setClearError('Please confirm that you understand this is permanent.'); return; }
    if (!clearAllBusinessData()) { setClearError('Clear failed verification — no changes were saved.'); return; }
    setDemoDialog(null); setClearPhrase(''); setClearPassword(''); setClearAck(false);
    setSaved('All business data cleared. Your owner account, business profile and branch definitions were preserved.');
  };
  const addUser = () => {
    if (!newUser.name.trim() || !newUser.email.includes('@') || newUser.password.length < 6) return setSaved('User needs a name, valid email and a password of 6+ characters.');
    mutate(d => { if (d.users.some(u => u.email === newUser.email.toLowerCase())) return; d.users.push({ id: uid(), name: newUser.name, email: newUser.email.toLowerCase(), passwordHash: hashLocal(newUser.password), role: newUser.role, branchId: d.branches[0]?.id || 'b1', active: true }); logActivity(d, 'User created', `${newUser.email} (${newUser.role})`, actor); });
    setNewUser({ name: '', email: '', password: '', role: 'Cashier' }); setSaved('Local user created.');
  };

  return (
    <>
      <PageHead title="Settings" />
      {saved && <div className="ok">{saved}</div>}

      <div className="grid-main" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Business Profile</h2>
            <div className="form-grid">
              <Field label="Business name"><input className="inp" value={biz.name} onChange={e => setBiz({ ...biz, name: e.target.value })} /></Field>
              <Field label="Tagline"><input className="inp" value={biz.tagline} onChange={e => setBiz({ ...biz, tagline: e.target.value })} /></Field>
              <Field label="Phone"><input className="inp" value={biz.phone} onChange={e => setBiz({ ...biz, phone: e.target.value })} /></Field>
              <Field label="Email"><input className="inp" value={biz.email} onChange={e => setBiz({ ...biz, email: e.target.value })} /></Field>
              <Field label="Tax rate % (included in prices)"><input className="inp num" type="number" min="0" value={biz.taxRate} onChange={e => setBiz({ ...biz, taxRate: num(e.target.value) })} /></Field>
              <Field label="Invoice prefix"><input className="inp" value={biz.invoicePrefix} onChange={e => setBiz({ ...biz, invoicePrefix: e.target.value })} /></Field>
              <Field label="Address" span><input className="inp" value={biz.address} onChange={e => setBiz({ ...biz, address: e.target.value })} /></Field>
            </div>
            <button className="btn primary" style={{ marginTop: 14 }} onClick={saveBiz}>Save Profile</button>
            <p className="small muted" style={{ marginTop: 10 }}>Currency: <b>PKR</b> · Timezone: Asia/Karachi · Build: <b className="num">{currentVersion}</b>{availableVersion ? <> · <span style={{ color: 'var(--accent2)', fontWeight: 700 }}>Update ready ({availableVersion})</span></> : null}</p>
          </div>

          <div className="card">
            <div className="card-head" style={{ marginBottom: 8 }}>
              <div>
                <h2>Remote Application Status</h2>
                <p className="small muted" style={{ marginTop: 3 }}>Server-controlled across all connected browsers (no redeploy required).</p>
              </div>
              <button className="btn sm" onClick={() => void checkNow({ includeVersion: true })} disabled={checking}>
                {checking ? 'Checking…' : 'Refresh'}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <Badge tone={remoteStatus.status === 'ACTIVE' ? 'green' : 'red'}>{remoteStatus.status}</Badge>
              <span className="small muted">
                {remoteStatus.configured ? 'Connected to server status store' : 'Server store not yet connected (defaulting to ACTIVE)'}
              </span>
            </div>
            {!remoteStatus.configured && (
              <div className="err" style={{ marginBottom: 12 }}>
                Connect Vercel KV / Upstash Redis (<code>KV_REST_API_URL</code>, <code>KV_REST_API_TOKEN</code>) and set <code>ADMIN_CONTROL_SECRET</code> in Vercel Environment Variables to enable persistent remote pause/resume.
              </div>
            )}
            {statusErr && <div className="err" style={{ marginBottom: 12 }}>{statusErr}</div>}
            {isOwner ? (
              <>
                <div className="form-grid">
                  <Field label="Admin Control Secret (not saved)">
                    <input className="inp" type="password" autoComplete="off" value={adminSecret} onChange={e => setAdminSecret(e.target.value)} placeholder="Server ADMIN_CONTROL_SECRET" />
                  </Field>
                  <Field label="Message when paused (optional)">
                    <input className="inp" maxLength={240} value={statusMessage} onChange={e => setStatusMessage(e.target.value)} placeholder="Scheduled maintenance…" />
                  </Field>
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                  <button
                    className="btn sm danger"
                    disabled={statusBusy || !adminSecret.trim() || remoteStatus.status === 'PAUSED'}
                    onClick={async () => {
                      setStatusBusy(true); setStatusErr('');
                      const res = await updateRemoteStatus({ secret: adminSecret.trim(), status: 'PAUSED', message: statusMessage, updatedBy: actor });
                      setStatusBusy(false);
                      setAdminSecret('');
                      if (!res.ok) setStatusErr(res.error);
                      else setSaved('Application paused globally for all connected browsers.');
                    }}
                  >Pause Application</button>
                  <button
                    className="btn sm primary"
                    disabled={statusBusy || !adminSecret.trim() || remoteStatus.status === 'ACTIVE'}
                    onClick={async () => {
                      setStatusBusy(true); setStatusErr('');
                      const res = await updateRemoteStatus({ secret: adminSecret.trim(), status: 'ACTIVE', message: '', updatedBy: actor });
                      setStatusBusy(false);
                      setAdminSecret('');
                      if (!res.ok) setStatusErr(res.error);
                      else setSaved('Application resumed globally for all connected browsers.');
                    }}
                  >Resume Application</button>
                </div>
              </>
            ) : (
              <p className="small muted">Only the Owner can change remote application status. Changes require the server-side Admin Control Secret.</p>
            )}
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Local Users</h2>
            <p className="small muted" style={{ marginBottom: 12, lineHeight: 1.6 }}>Stored in this browser. Anyone with browser access can inspect local data — use strong passwords.</p>
            {db.users.map(u => <div className="list-row" key={u.id}><div><b>{u.name}</b> <span className="small muted">{u.email}</span></div><Badge tone={u.role === 'Owner' ? 'dark' : 'grey'}>{u.role}</Badge></div>)}
            <div className="form-grid" style={{ marginTop: 14 }}>
              <Field label="New user name"><input className="inp" value={newUser.name} onChange={e => setNewUser({ ...newUser, name: e.target.value })} /></Field>
              <Field label="Email"><input className="inp" value={newUser.email} onChange={e => setNewUser({ ...newUser, email: e.target.value })} /></Field>
              <Field label="Password"><input className="inp" type="password" value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} /></Field>
              <Field label="Role"><select className="inp" value={newUser.role} onChange={e => setNewUser({ ...newUser, role: e.target.value })}><option>Owner</option><option>Manager</option><option>Cashier</option><option>Technician</option><option>Accountant</option></select></Field>
            </div>
            <button className="btn" style={{ marginTop: 12 }} onClick={addUser}>Create Local User</button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h2 style={{ marginBottom: 6 }}>Backup & Restore</h2>
            <p className="small muted" style={{ marginBottom: 14, lineHeight: 1.6 }}>Existing business records remain in legacy browser storage until a centralized database (ADR-001) is provisioned. Download a JSON backup before migration or clearing.</p>
            {importErr && <div className="err" style={{ marginBottom: 10 }}>{importErr}</div>}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn primary" onClick={backup}>Download Backup (JSON)</button>
              <button className="btn" onClick={() => fileRef.current?.click()}>Import Backup…</button>
              <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) onImportFile(f); e.target.value = ''; }} />
            </div>
            {importPreview && (
              <div className="ok" style={{ marginTop: 14 }}>
                Preview: <b>{importPreview.business?.name}</b> · {importPreview.products?.length} products · {importPreview.sales?.length} sales · {importPreview.journal?.length} journal lines.
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><button className="btn sm danger" onClick={applyImport}>Restore This Backup</button><button className="btn sm" onClick={() => setImportPreview(null)}>Cancel</button></div>
              </div>
            )}
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Data Management</h2>
            <div className="list-row">
              <div><div style={{ fontWeight: 700 }}>Load Demo Data</div><div className="small muted">Adds sample products, customers, suppliers, purchases, sales, IMEIs, repairs, installments and accounting entries.</div></div>
              <button className="btn sm primary" disabled={demoCount.total > 0 || Boolean(db.demoLoaded)} onClick={() => setDemoDialog('load')}>{demoCount.total > 0 ? 'Demo Loaded' : 'Load Demo Data'}</button>
            </div>
            <div className="list-row">
              <div><div style={{ fontWeight: 700 }}>Remove Demo Data</div><div className="small muted">{demoCount.total > 0 ? `${demoCount.total} demo records are loaded. Genuine records are preserved.` : 'No demo records loaded.'}</div></div>
              <button className="btn sm" disabled={demoCount.total === 0} onClick={() => setDemoDialog('remove')}>Remove Demo Data</button>
            </div>
            <div className="list-row" style={{ borderBottom: 'none' }}>
              <div><div style={{ fontWeight: 700, color: 'var(--danger)' }}>Clear All Data</div><div className="small muted">Permanently deletes all business records. Owner sign-in required.</div></div>
              <button className="btn sm danger" disabled={!isOwner} onClick={() => { setClearError(''); setDemoDialog('clear1'); }}>Clear All Data</button>
            </div>
            {!isOwner && <p className="small muted" style={{ marginTop: 8 }}>Sign in as Owner to use Clear All Data.</p>}
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 10 }}>Legal</h2>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13.5, fontWeight: 700 }}>
              <a href="/privacy-policy">Privacy Policy</a>
              <a href="/terms-and-conditions">Terms &amp; Conditions</a>
              <a href="/copyright">Copyright</a>
            </div>
          </div>
        </div>
      </div>
      {demoDialog === 'load' && (
        <Modal title="Load Demo Data" onClose={() => setDemoDialog(null)}
          foot={<><button className="btn" onClick={() => setDemoDialog(null)}>Cancel</button><button className="btn primary" onClick={doLoadDemo}>Confirm — Load Demo Data</button></>}>
          <p style={{ lineHeight: 1.65 }}>Sample business records will be added: products, customers, suppliers, employees, purchases, sales, IMEIs, repairs, installments, expenses and balanced accounting entries.</p>
          <p className="small muted" style={{ marginTop: 10, lineHeight: 1.65 }}>Existing genuine records are preserved. Demo records are marked internally and can be removed later from Remove Demo Data. Demo data cannot be loaded twice.</p>
        </Modal>
      )}
      {demoDialog === 'remove' && (
        <Modal title="Remove Demo Data" onClose={() => setDemoDialog(null)}
          foot={<><button className="btn" onClick={() => setDemoDialog(null)}>Cancel</button><button className="btn danger" onClick={doRemoveDemo}>Confirm — Remove Demo Data</button></>}>
          <p style={{ lineHeight: 1.65 }}>This will remove <b>{summaryText(demoCount)}</b>.</p>
          <p className="small muted" style={{ marginTop: 10, lineHeight: 1.65 }}>Only records loaded as demo data will be deleted. Genuine customer and business records are preserved, and dashboard figures are recalculated.</p>
        </Modal>
      )}
      {demoDialog === 'clear1' && (
        <Modal title="Clear All Data — Step 1 of 2" onClose={() => setDemoDialog(null)}
          foot={<><button className="btn" onClick={() => setDemoDialog(null)}>Cancel</button><button className="btn" onClick={backup}>Download Backup First</button><button className="btn danger" onClick={() => setDemoDialog('clear2')}>Continue</button></>}>
          <div className="err">This is destructive and cannot be undone without a backup.</div>
          <p style={{ marginTop: 14, lineHeight: 1.65 }}>All business data will be permanently deleted, including products, inventory, IMEIs, customers, suppliers, employees, purchases, sales, payments, expenses, repairs, installments, accounting entries, branch operational records and activity history.</p>
          <p className="small muted" style={{ marginTop: 10, lineHeight: 1.65 }}>Your owner account, business profile, branch definitions and application configuration will be preserved.</p>
        </Modal>
      )}
      {demoDialog === 'clear2' && (
        <Modal title="Clear All Data — Step 2 of 2" onClose={() => setDemoDialog(null)}
          foot={<><button className="btn" onClick={() => setDemoDialog('clear1')}>Back</button><button className="btn" onClick={() => setDemoDialog(null)}>Cancel</button><button className="btn danger" disabled={clearPhrase !== 'CLEAR ALL DATA' || !clearAck || !clearPassword} onClick={doClearAll}>Permanently Clear All Data</button></>}>
          {clearError && <div className="err" style={{ marginBottom: 14 }}>{clearError}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field label="Type CLEAR ALL DATA to confirm"><input className="inp" value={clearPhrase} onChange={e => setClearPhrase(e.target.value)} placeholder="CLEAR ALL DATA" autoComplete="off" /></Field>
            <Field label="Owner password"><input className="inp" type="password" value={clearPassword} onChange={e => setClearPassword(e.target.value)} autoComplete="current-password" /></Field>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 700, lineHeight: 1.55 }}>
              <input type="checkbox" checked={clearAck} onChange={e => setClearAck(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2 }} />
              I understand this permanently deletes all business data in this browser and cannot be undone without a backup.
            </label>
          </div>
        </Modal>
      )}
    </>
  );
}

