import React, { useMemo, useState } from 'react';
import { useStore, fmtPKR, uid, num, todayISO, offsetDate, nextNumber, postJournal, logActivity, isValidIMEI, downloadFile, toCSV, type Repair, type IMEI } from '../lib/store';
import { Badge, Field, Modal, PageHead, statusTone } from '../components/ui';
import { useUnsavedGuard } from '../lib/runtime';

/* ---------------- REPAIRS ---------------- */
const FLOW = ['Received', 'Inspection', 'Estimate', 'Customer Approval', 'In Progress', 'Quality Check', 'Ready', 'Delivered'];
export function RepairsPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<string>('');
  const [f, setF] = useState({ customerName: '', phone: '', device: '', imei: '', complaint: '', technician: 'Bilal Ahmed', estimate: 0 });
  const [err, setErr] = useState('');

  const create = () => {
    if (!f.customerName.trim() || !f.device.trim()) return setErr('Customer name and device are required.');
    mutate(d => {
      const number = nextNumber(d, 'REP');
      d.repairs.unshift({ id: uid(), number, date: todayISO(), ...f, status: 'Received', charges: 0, partsCost: 0, receivedAt: todayISO(), notes: '' });
      logActivity(d, 'Repair received', `${number} · ${f.device} · ${f.customerName}`, actor);
    });
    setCreating(false); setErr(''); setF({ customerName: '', phone: '', device: '', imei: '', complaint: '', technician: 'Bilal Ahmed', estimate: 0 });
  };
  const advance = (r: Repair) => {
    mutate(d => {
      const rec = d.repairs.find(x => x.id === r.id); if (!rec) return;
      const idx = FLOW.indexOf(rec.status);
      rec.status = FLOW[Math.min(FLOW.length - 1, idx + 1)];
      if (rec.status === 'Delivered') { rec.deliveredAt = todayISO(); if (rec.charges > 0) postJournal(d, todayISO(), rec.number, `Repair income ${rec.number}`, rec.id && d.branches[0] ? d.branches[0].id : 'b1', [{ account: 'Cash in Hand', debit: rec.charges }, { account: 'Sales Revenue', credit: rec.charges }]); }
      logActivity(d, 'Repair status', `${rec.number} → ${rec.status}`, actor);
    });
  };
  const setStatus = (r: Repair, s: string) => mutate(d => { const rec = d.repairs.find(x => x.id === r.id); if (rec) rec.status = s; });
  const updateMoney = (r: Repair, charges: number, parts: number) => mutate(d => { const rec = d.repairs.find(x => x.id === r.id); if (rec) { rec.charges = charges; rec.partsCost = parts; } });

  const open = db.repairs.filter(r => !['Delivered', 'Cancelled'].includes(r.status));
  const det = db.repairs.find(r => r.id === detail);

  return (
    <>
      <PageHead title="Repair Centre" actions={<button className="btn primary" onClick={() => setCreating(true)}>+ New Job Card</button>} />
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap"><table>
          <thead><tr><th>Job</th><th>Customer / Device</th><th>Complaint</th><th>Technician</th><th>Estimate</th><th>Status</th><th>Profit</th><th></th></tr></thead>
          <tbody>{db.repairs.map(r => (
            <tr key={r.id}>
              <td><b>{r.number}</b><div className="small muted">{r.receivedAt}</div></td>
              <td><div style={{ fontWeight: 700 }}>{r.customerName}</div><div className="small muted">{r.device} {r.imei && `· ${r.imei}`}</div></td>
              <td style={{ maxWidth: 230 }}>{r.complaint}</td><td>{r.technician}</td>
              <td className="num">{fmtPKR(r.estimate)}</td>
              <td><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
              <td className="num" style={{ fontWeight: 800, color: r.charges - r.partsCost >= 0 ? 'var(--success)' : 'var(--danger)' }}>{r.charges ? fmtPKR(r.charges - r.partsCost) : '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="btn sm" onClick={() => setDetail(r.id)}>Open</button>{' '}
                {!['Delivered', 'Cancelled'].includes(r.status) && <button className="btn sm accent" onClick={() => advance(r)}>Advance ▸</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {!db.repairs.length && <div className="empty">No repair jobs yet.</div>}
      </div>
      <p className="small muted">Open jobs: <b>{open.length}</b> · Delivered jobs post repair income to Accounting on delivery when charges are set.</p>

      {creating && (
        <Modal title="New Repair Job Card" onClose={() => setCreating(false)} foot={<><button className="btn" onClick={() => setCreating(false)}>Cancel</button><button className="btn primary" onClick={create}>Register Device</button></>}>
          {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
          <div className="form-grid">
            <Field label="Customer name *"><input className="inp" value={f.customerName} onChange={e => setF({ ...f, customerName: e.target.value })} /></Field>
            <Field label="Phone"><input className="inp" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Device *"><input className="inp" value={f.device} onChange={e => setF({ ...f, device: e.target.value })} placeholder="Samsung Galaxy A55" /></Field>
            <Field label="IMEI / Serial"><input className="inp num" value={f.imei} onChange={e => setF({ ...f, imei: e.target.value })} /></Field>
            <Field label="Technician"><select className="inp" value={f.technician} onChange={e => setF({ ...f, technician: e.target.value })}>{[...new Set(db.employees.filter(e => e.role === 'Technician').map(e => e.name))].concat(db.employees.filter(e => e.role === 'Technician').length ? [] : ['Bilal Ahmed']).map(n => <option key={n}>{n}</option>)}</select></Field>
            <Field label="Estimate (PKR)"><input className="inp num" type="number" min="0" value={f.estimate || ''} onChange={e => setF({ ...f, estimate: num(e.target.value) })} /></Field>
            <Field label="Customer complaint" span><textarea className="inp" value={f.complaint} onChange={e => setF({ ...f, complaint: e.target.value })} placeholder="Describe the fault as reported…" /></Field>
          </div>
        </Modal>
      )}

      {det && <RepairDetail r={det} onClose={() => setDetail('')} onAdvance={() => advance(det)} onCancel={() => { setStatus(det, 'Cancelled'); setDetail(''); }} onMoney={(c, p) => updateMoney(det, c, p)} />}
    </>
  );
}

function RepairDetail({ r, onClose, onAdvance, onCancel, onMoney }: { r: Repair; onClose: () => void; onAdvance: () => void; onCancel: () => void; onMoney: (c: number, p: number) => void }) {
  const [charges, setCharges] = useState(r.charges);
  const [parts, setParts] = useState(r.partsCost);
  const idx = FLOW.indexOf(r.status);
  return (
    <Modal title={`${r.number} — ${r.device}`} onClose={onClose} wide
      foot={<><button className="btn danger" onClick={onCancel} disabled={r.status === 'Delivered'}>Cancel Job</button><span style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Close</button>{r.status !== 'Delivered' && r.status !== 'Cancelled' && <button className="btn accent" onClick={onAdvance}>Move to Next Stage ▸</button>}</>}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {FLOW.map((s, i) => <span key={s}><Badge tone={i < idx ? 'green' : i === idx ? 'dark' : 'grey'}>{s}</Badge>{i < FLOW.length - 1 && <span className="muted"> → </span>}</span>)}
        {r.status === 'Cancelled' && <Badge tone="red">Cancelled</Badge>}
      </div>
      <div className="form-grid">
        <div><p className="small muted" style={{ lineHeight: 1.8 }}><b style={{ color: 'var(--text)' }}>Customer:</b> {r.customerName} · {r.phone}<br /><b style={{ color: 'var(--text)' }}>Device:</b> {r.device}<br /><b style={{ color: 'var(--text)' }}>IMEI/Serial:</b> {r.imei || '—'}<br /><b style={{ color: 'var(--text)' }}>Received:</b> {r.receivedAt}{r.deliveredAt ? ` · Delivered ${r.deliveredAt}` : ''}<br /><b style={{ color: 'var(--text)' }}>Technician:</b> {r.technician}</p></div>
        <div><p className="small muted" style={{ lineHeight: 1.8 }}><b style={{ color: 'var(--text)' }}>Complaint:</b> {r.complaint || '—'}<br /><b style={{ color: 'var(--text)' }}>Notes:</b> {r.notes || '—'}<br /><b style={{ color: 'var(--text)' }}>Estimate:</b> {fmtPKR(r.estimate)}</p></div>
      </div>
      <div className="form-grid" style={{ marginTop: 16 }}>
        <Field label="Final charges (PKR)"><input className="inp num" type="number" min="0" value={charges || ''} onChange={e => setCharges(num(e.target.value))} onBlur={() => onMoney(charges, parts)} /></Field>
        <Field label="Spare parts cost (PKR)"><input className="inp num" type="number" min="0" value={parts || ''} onChange={e => setParts(num(e.target.value))} onBlur={() => onMoney(charges, parts)} /></Field>
      </div>
      <div className="ok" style={{ marginTop: 14 }}>Job profit: <b className="num">{fmtPKR(Math.max(0, charges - parts))}</b> (charges − parts cost). Technician commission is tracked per employee in Employees.</div>
    </Modal>
  );
}

/* ---------------- IMEI & WARRANTY ---------------- */
export function ImeiPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [q, setQ] = useState(''); const [status, setStatus] = useState('All');
  const [showReg, setShowReg] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [f, setF] = useState({ imei: '', productId: '', serial: '', pta: 'Approved', cost: 0 });
  const [bulk, setBulk] = useState('');

  const rows = useMemo(() => db.imeis.filter(i => (status === 'All' || i.status === status) && (i.imei + i.productName + (i.saleRef || '')).toLowerCase().includes(q.toLowerCase())), [db.imeis, q, status]);
  const sel = db.products.find(p => p.id === f.productId);

  const register = () => {
    setErr(''); setOk('');
    if (!isValidIMEI(f.imei)) return setErr('IMEI must be exactly 15 digits.');
    if (db.imeis.some(i => i.imei === f.imei.trim())) return setErr('This IMEI is already registered. Duplicate blocked.');
    if (!sel) return setErr('Select the product/device.');
    mutate(d => {
      d.imeis.unshift({ id: uid(), imei: f.imei.trim(), serial: f.serial || undefined, productId: sel.id, productName: sel.name, status: 'Available', pta: f.pta, branchId: d.branches[0]?.id || 'b1', cost: num(f.cost || sel.cost), condition: sel.condition });
      logActivity(d, 'IMEI registered', `${f.imei} · ${sel.name}`, actor);
    });
    setOk('IMEI registered as Available.'); setF({ imei: '', productId: '', serial: '', pta: 'Approved', cost: 0 });
  };
  const bulkImport = () => {
    setErr(''); setOk('');
    const list = bulk.split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
    const bad: string[] = []; const seen = new Set<string>();
    list.forEach(im => { if (!isValidIMEI(im) || db.imeis.some(i => i.imei === im) || seen.has(im)) bad.push(im); seen.add(im); });
    if (!sel) return setErr('Select a product first, then paste IMEIs to import for it.');
    if (bad.length) return setErr(`Rejected ${bad.length} entr${bad.length === 1 ? 'y' : 'ies'} (invalid format or duplicate): ${bad.slice(0, 5).join(', ')}. Nothing was imported — fix and retry.`);
    mutate(d => { list.forEach(im => d.imeis.unshift({ id: uid(), imei: im, productId: sel.id, productName: sel.name, status: 'Available', pta: f.pta, branchId: d.branches[0]?.id || 'b1', cost: num(f.cost || sel.cost), condition: sel.condition })); const prod = d.products.find(x => x.id === sel.id); if (prod) prod.stock += list.length; logActivity(d, 'IMEI bulk import', `${list.length} IMEIs for ${sel.name}`, actor); });
    setOk(`Imported ${list.length} IMEIs. Stock increased accordingly.`); setBulk('');
  };
  const setImeiStatus = (i: IMEI, s: string) => mutate(d => { const r = d.imeis.find(x => x.id === i.id); if (r) r.status = s; });

  const statuses = ['All', 'Available', 'Reserved', 'Sold', 'Returned', 'Repair', 'Damaged', 'In-transit'];
  return (
    <>
      <PageHead title="IMEI & Warranty"
        actions={<><button className="btn" onClick={() => downloadFile('imei-register.csv', toCSV(db.imeis.map(i => ({ IMEI: i.imei, Product: i.productName, Status: i.status, PTA: i.pta, Cost: i.cost, SaleRef: i.saleRef || '', WarrantyUntil: i.warrantyUntil || '', Condition: i.condition }))), 'text/csv')}>Export CSV</button><button className="btn primary" onClick={() => setShowReg(v => !v)}>Register / Import</button></>} />

      <div className="stat-inline card">
        <div><div className="v num">{db.imeis.filter(i => i.status === 'Available').length}</div><div className="l">Available</div></div>
        <div><div className="v num">{db.imeis.filter(i => i.status === 'Sold').length}</div><div className="l">Sold</div></div>
        <div><div className="v num">{db.imeis.filter(i => i.status === 'Repair').length}</div><div className="l">In Repair</div></div>
      </div>

      {showReg && (
        <div className="card">
          <h2 style={{ marginBottom: 4 }}>Register Device</h2>
          <p className="small muted" style={{ marginBottom: 14 }}>Duplicates are blocked at registration and at POS sale. PTA status is a manual record field only.</p>
          {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}{ok && <div className="ok" style={{ marginBottom: 12 }}>{ok}</div>}
          <div className="form-grid">
            <Field label="IMEI (15 digits) *"><input className="inp num" value={f.imei} maxLength={15} inputMode="numeric" onChange={e => setF({ ...f, imei: e.target.value.replace(/\D/g, '') })} placeholder="35xxxxxxxxxxxxx" /></Field>
            <Field label="Product *"><select className="inp" value={f.productId} onChange={e => setF({ ...f, productId: e.target.value })}><option value="">Select device…</option>{db.products.filter(p => p.trackImei).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Serial (optional)"><input className="inp" value={f.serial} onChange={e => setF({ ...f, serial: e.target.value })} /></Field>
            <Field label="PTA status"><select className="inp" value={f.pta} onChange={e => setF({ ...f, pta: e.target.value })}>{['Approved', 'Non-PTA', 'Pending', 'Blocked', 'Unknown'].map(x => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Cost (PKR)"><input className="inp num" type="number" min="0" value={f.cost || ''} onChange={e => setF({ ...f, cost: num(e.target.value) })} placeholder={sel ? String(sel.cost) : ''} /></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button className="btn primary" onClick={register}>Register IMEI</button></div>
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '20px 0' }} />
          <h3 style={{ marginBottom: 8 }}>Bulk Import IMEIs</h3>
          <p className="small muted">Uses the product selected above. Invalid or duplicate entries reject the whole batch (nothing is silently dropped).</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            <textarea className="inp num" rows={4} value={bulk} onChange={e => setBulk(e.target.value)} placeholder="Paste IMEIs, one per line…" />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn accent" onClick={bulkImport}>Import Batch</button></div>
          </div>
        </div>
      )}

      <div className="toolbar">
        <input className="inp" style={{ width: 270 }} placeholder="Search IMEI, product, invoice…" value={q} onChange={e => setQ(e.target.value)} />
        <select className="inp" value={status} onChange={e => setStatus(e.target.value)}>{statuses.map(s => <option key={s}>{s}</option>)}</select>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap"><table>
          <thead><tr><th>IMEI</th><th>Device</th><th>Status</th><th>PTA</th><th>Cost</th><th>Sale / Warranty</th><th></th></tr></thead>
          <tbody>{rows.map(i => (
            <tr key={i.id}>
              <td className="num" style={{ fontWeight: 700 }}>{i.imei}{i.serial && <div className="small muted">{i.serial}</div>}</td>
              <td><div style={{ fontWeight: 700 }}>{i.productName}</div><div className="small muted">{i.condition} · ref {i.purchaseRef || '—'}</div></td>
              <td><Badge tone={statusTone(i.status)}>{i.status}</Badge></td>
              <td><Badge tone={i.pta === 'Approved' ? 'green' : i.pta === 'Blocked' ? 'red' : 'amber'}>{i.pta}</Badge></td>
              <td className="num">{fmtPKR(i.cost)}</td>
              <td>{i.saleRef ? <span><b>{i.saleRef}</b><div className="small muted">Warranty to {i.warrantyUntil || '—'}</div></span> : <span className="muted">—</span>}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {i.status === 'Available' && <><button className="btn sm" onClick={() => setImeiStatus(i, 'Reserved')}>Reserve</button>{' '}<button className="btn sm" onClick={() => setImeiStatus(i, 'In-transit')}>In-transit</button></>}
                {i.status === 'Reserved' && <button className="btn sm" onClick={() => setImeiStatus(i, 'Available')}>Release</button>}
                {i.status === 'Sold' && <button className="btn sm" onClick={() => setImeiStatus(i, 'Repair')}>Send to Repair</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {!rows.length && <div className="empty">No devices found.</div>}
      </div>
    </>
  );
}

/* ---------------- INSTALLMENTS ---------------- */
export function InstallmentsPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [creating, setCreating] = useState(false); const [err, setErr] = useState('');
  const [f, setF] = useState({ customerId: '', productName: '', total: 0, downPayment: 0, months: 12, markup: 0, guarantor: '' });
  const principal = Math.max(0, num(f.total) - num(f.downPayment));
  const monthly = f.months > 0 ? Math.ceil((principal * (1 + num(f.markup) / 100)) / num(f.months)) : 0;

  const create = () => {
    const cust = db.customers.find(c => c.id === f.customerId);
    if (!cust) return setErr('Select a customer.');
    if (!f.productName.trim()) return setErr('Enter the product being financed.');
    if (num(f.total) <= 0 || num(f.months) <= 0) return setErr('Total and months must be greater than zero.');
    if (num(f.downPayment) > num(f.total)) return setErr('Down payment cannot exceed total.');
    mutate(d => {
      const number = nextNumber(d, 'INS');
      const sched = Array.from({ length: num(f.months) }, (_, i) => ({ dueDate: offsetDate(30 + i * 30), amount: i === num(f.months) - 1 ? monthly * num(f.months) - (monthly * (num(f.months) - 1) - principal * (1 + num(f.markup) / 100) + monthly * (num(f.months) - 1) - monthly * (num(f.months) - 1)) : monthly, paidAmount: 0, status: 'Pending' }));
      // normalize last row so schedule sums to financed amount
      const financed = Math.round(principal * (1 + num(f.markup) / 100));
      if (sched.length) sched[sched.length - 1].amount = Math.max(0, financed - monthly * (sched.length - 1));
      d.installments.unshift({ id: uid(), number, date: todayISO(), customerId: cust.id, customerName: cust.name, productName: f.productName, total: num(f.total), downPayment: num(f.downPayment), principal, months: num(f.months), markupRate: num(f.markup), monthly, paid: num(f.downPayment) + (num(f.markup) ? 0 : 0), status: 'Active', guarantor: f.guarantor, schedule: sched });
      if (num(f.downPayment) > 0) postJournal(d, todayISO(), number, `Installment down payment ${number}`, d.branches[0]?.id || 'b1', [{ account: 'Cash in Hand', debit: num(f.downPayment) }, { account: 'Sales Revenue', credit: num(f.downPayment) }]);
      logActivity(d, 'Installment created', `${number} · ${cust.name} · ${fmtPKR(monthly)}/mo × ${f.months}`, actor);
    });
    setCreating(false); setErr('');
  };

  const payNext = (id: string) => {
    mutate(d => {
      const ins = d.installments.find(x => x.id === id); if (!ins) return;
      const row = ins.schedule.find(s => s.paidAmount < s.amount);
      if (!row) { ins.status = 'Closed'; return; }
      const due = row.amount - row.paidAmount;
      if (ins.paid < ins.downPayment + 0) { /* down payment already counted */ }
      row.paidAmount = row.amount; row.status = 'Paid';
      ins.paid += due;
      if (ins.schedule.every(s => s.status === 'Paid')) ins.status = 'Closed';
      postJournal(d, todayISO(), ins.number, `Installment received ${ins.number}`, d.branches[0]?.id || 'b1', [{ account: 'Cash in Hand', debit: due }, { account: 'Accounts Receivable', credit: due }]);
      logActivity(d, 'Installment paid', `${ins.number} · ${fmtPKR(due)}`, actor);
    });
  };

  const overdueCount = db.installments.reduce((a, i) => a + i.schedule.filter(s => s.status === 'Overdue').length, 0);
  return (
    <>
      <PageHead title="Installments" actions={<button className="btn primary" onClick={() => setCreating(true)}>+ New Plan</button>} />
      <div className="card">
        <div className="stat-inline">
          <div><div className="v num">{db.installments.length}</div><div className="l">Active Plans</div></div>
          <div><div className="v num">{fmtPKR(db.installments.reduce((a, i) => a + Math.max(0, i.total + (i.principal * i.markupRate / 100) - i.paid), 0))}</div><div className="l">Outstanding</div></div>
          <div><div className="v num" style={{ color: overdueCount ? 'var(--danger)' : 'inherit' }}>{overdueCount}</div><div className="l">Overdue Rows</div></div>
        </div>
      </div>

      {db.installments.map(ins => {
        const outstanding = Math.max(0, ins.principal * (1 + ins.markupRate / 100) + ins.downPayment - ins.paid);
        const next = ins.schedule.find(s => s.paidAmount < s.amount);
        return (
          <div className="card" key={ins.id}>
            <div className="card-head">
              <div><h2>{ins.number} — {ins.productName}</h2><p className="small muted" style={{ marginTop: 3 }}>{ins.customerName} · started {ins.date} · guarantor: {ins.guarantor || '—'}</p></div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Badge tone={statusTone(ins.status)}>{ins.status}</Badge>{next && <button className="btn sm accent" onClick={() => payNext(ins.id)}>Record {fmtPKR(next.amount - next.paidAmount)}</button>}</div>
            </div>
            <div className="stat-inline" style={{ marginBottom: 12 }}>
              <div><div className="v num">{fmtPKR(ins.total)}</div><div className="l">Cash Price</div></div>
              <div><div className="v num">{fmtPKR(ins.downPayment)}</div><div className="l">Down Payment</div></div>
              <div><div className="v num">{fmtPKR(ins.monthly)}/mo</div><div className="l">× {ins.months} months</div></div>
              <div><div className="v num">{fmtPKR(outstanding)}</div><div className="l">Outstanding</div></div>
              <div><div className="v num">{fmtPKR(ins.paid)}</div><div className="l">Received</div></div>
            </div>
            <div className="bar-track" style={{ marginBottom: 12 }}><div className="bar-fill" style={{ width: `${Math.min(100, (ins.paid / Math.max(1, ins.total + ins.principal * ins.markupRate / 100)) * 100)}%` }} /></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ins.schedule.map((s, i) => <span key={i}><Badge tone={s.status === 'Paid' ? 'green' : s.status === 'Overdue' ? 'red' : 'grey'}>#{i + 1} {s.dueDate}: {fmtPKR(s.amount)}{s.paidAmount ? ` (paid ${fmtPKR(s.paidAmount)})` : ''}</Badge>{' '}</span>)}
            </div>
          </div>
        );
      })}
      {!db.installments.length && <div className="card empty">No installment plans yet.</div>}

      {creating && (
        <Modal title="New Installment Plan" onClose={() => setCreating(false)} foot={<><button className="btn" onClick={() => setCreating(false)}>Cancel</button><button className="btn primary" onClick={create}>Create Plan</button></>}>
          {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
          <div className="form-grid">
            <Field label="Customer *"><select className="inp" value={f.customerId} onChange={e => setF({ ...f, customerId: e.target.value })}><option value="">Select customer…</option>{db.customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Product *"><input className="inp" value={f.productName} onChange={e => setF({ ...f, productName: e.target.value })} placeholder="Samsung Galaxy A55 5G" /></Field>
            <Field label="Total cash price (PKR)"><input className="inp num" type="number" min="0" value={f.total || ''} onChange={e => setF({ ...f, total: num(e.target.value) })} /></Field>
            <Field label="Down payment (PKR)"><input className="inp num" type="number" min="0" value={f.downPayment || ''} onChange={e => setF({ ...f, downPayment: num(e.target.value) })} /></Field>
            <Field label="Months"><input className="inp num" type="number" min="1" value={f.months} onChange={e => setF({ ...f, months: num(e.target.value) })} /></Field>
            <Field label="Markup % (total)"><input className="inp num" type="number" min="0" value={f.markup || ''} onChange={e => setF({ ...f, markup: num(e.target.value) })} placeholder="0" /></Field>
            <Field label="Guarantor (name + phone)" span><input className="inp" value={f.guarantor} onChange={e => setF({ ...f, guarantor: e.target.value })} /></Field>
          </div>
          <div className="ok" style={{ marginTop: 14 }}>Financed: <b className="num">{fmtPKR(principal)}</b> → <b className="num">{fmtPKR(monthly)}/month</b> × {f.months} (first due in 30 days). Down payment posts to Cash/Sales immediately.</div>
        </Modal>
      )}
    </>
  );
}

/* ---------------- EXCHANGE / TRADE-IN ---------------- */
export function ExchangePage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [f, setF] = useState({ customerName: '', oldDevice: '', imei: '', pta: 'Approved', batteryHealth: 85, condition: 'Good', valuation: 0, newProduct: '', newPrice: 0 });
  const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const diff = num(f.newPrice) - num(f.valuation);
  useUnsavedGuard('unsaved-exchange', Boolean(f.customerName.trim() || f.oldDevice.trim() || f.imei.trim()), 'Unsaved trade-in form');

  const submit = () => {
    setErr(''); setOk('');
    if (!f.customerName.trim() || !f.oldDevice.trim()) return setErr('Customer and old device are required.');
    if (f.imei && !isValidIMEI(f.imei)) return setErr('Trade-in IMEI must be 15 digits (or leave blank if unknown).');
    if (f.imei && db.imeis.some(i => i.imei === f.imei.trim()) && db.imeis.find(i => i.imei === f.imei.trim())?.status !== 'Returned') return setErr('This IMEI already exists in the registry.');
    mutate(d => {
      const number = nextNumber(d, 'EXP');
      d.exchanges.unshift({ id: uid(), date: todayISO(), customerName: f.customerName, oldDevice: f.oldDevice, imei: f.imei, pta: f.pta, batteryHealth: num(f.batteryHealth), condition: f.condition, valuation: num(f.valuation), newProduct: f.newProduct || '—', cashDifference: diff, status: 'Completed' });
      if (f.imei) {
        const used = d.products.find(p => p.id === 'p13') || d.products.find(p => p.condition === 'Used') || d.products[0];
        d.imeis.unshift({ id: uid(), imei: f.imei.trim(), productId: used?.id || '', productName: f.oldDevice + ' (Trade-in)', status: 'Available', pta: f.pta, branchId: d.branches[0]?.id || 'b1', cost: num(f.valuation), purchaseRef: number, condition: 'Used' });
        if (used) used.stock += 1;
      }
      logActivity(d, 'Trade-in completed', `${number} · ${f.oldDevice} valued ${fmtPKR(num(f.valuation))}`, actor);
    });
    setOk(`Trade-in ${diff >= 0 ? 'recorded. Customer pays ' + fmtPKR(diff) + ' difference.' : 'recorded. Store credit of ' + fmtPKR(-diff) + ' applies.'} Used device added to IMEI registry${f.imei ? '' : ' (no IMEI captured)'}.`);
    setF({ customerName: '', oldDevice: '', imei: '', pta: 'Approved', batteryHealth: 85, condition: 'Good', valuation: 0, newProduct: '', newPrice: 0 });
  };

  return (
    <>
      <PageHead title="Exchange & Trade-In" />
      <div className="grid-main" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 style={{ marginBottom: 4 }}>New Trade-In</h2>
          <p className="small muted" style={{ marginBottom: 16 }}>The traded device is added to stock as a used unit.</p>
          {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}{ok && <div className="ok" style={{ marginBottom: 12 }}>{ok}</div>}
          <div className="form-grid">
            <Field label="Customer name *"><input className="inp" value={f.customerName} onChange={e => setF({ ...f, customerName: e.target.value })} /></Field>
            <Field label="Old device *"><input className="inp" value={f.oldDevice} onChange={e => setF({ ...f, oldDevice: e.target.value })} placeholder="iPhone 11 128GB" /></Field>
            <Field label="IMEI"><input className="inp num" value={f.imei} maxLength={15} inputMode="numeric" onChange={e => setF({ ...f, imei: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="PTA status"><select className="inp" value={f.pta} onChange={e => setF({ ...f, pta: e.target.value })}>{['Approved', 'Non-PTA', 'Pending', 'Blocked', 'Unknown'].map(x => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Battery health %"><input className="inp num" type="number" min="0" max="100" value={f.batteryHealth} onChange={e => setF({ ...f, batteryHealth: num(e.target.value) })} /></Field>
            <Field label="Condition"><select className="inp" value={f.condition} onChange={e => setF({ ...f, condition: e.target.value })}><option>Excellent</option><option>Good</option><option>Fair</option><option>Damaged</option></select></Field>
            <Field label="Valuation offered (PKR)"><input className="inp num" type="number" min="0" value={f.valuation || ''} onChange={e => setF({ ...f, valuation: num(e.target.value) })} /></Field>
            <Field label="New product"><input className="inp" value={f.newProduct} onChange={e => setF({ ...f, newProduct: e.target.value })} placeholder="Samsung Galaxy A55…" /></Field>
            <Field label="New product price (PKR)"><input className="inp num" type="number" min="0" value={f.newPrice || ''} onChange={e => setF({ ...f, newPrice: num(e.target.value) })} /></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, flexWrap: 'wrap', gap: 10 }}>
            <div><div className="small muted">{diff >= 0 ? 'Customer pays difference' : 'Store credit to customer'}</div><div className="num" style={{ fontSize: 22, fontWeight: 800, color: diff >= 0 ? 'var(--accent2)' : 'var(--success)' }}>{fmtPKR(Math.abs(diff))}</div></div>
            <button className="btn primary" onClick={submit}>Complete Trade-In</button>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div><h2>Trade-In History</h2><p className="small muted" style={{ marginTop: 3 }}>Used-device intake at cost = valuation</p></div></div>
          {db.exchanges.map(x => (
            <div className="list-row" key={x.id}>
              <div><div style={{ fontWeight: 700 }}>{x.oldDevice}</div><div className="small muted">{x.customerName} · {x.date} · Battery {x.batteryHealth}% · {x.condition} · PTA {x.pta}{x.imei ? ` · IMEI …${x.imei.slice(-6)}` : ''}</div></div>
              <div style={{ textAlign: 'right' }}><div className="num" style={{ fontWeight: 800 }}>{fmtPKR(x.valuation)}</div><div className="small muted">diff {fmtPKR(x.cashDifference)}</div></div>
            </div>
          ))}
          {!db.exchanges.length && <div className="empty">No trade-ins yet.</div>}
        </div>
      </div>
    </>
  );
}
