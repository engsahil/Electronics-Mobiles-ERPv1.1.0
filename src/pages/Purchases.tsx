import React, { useState } from 'react';
import { useStore, fmtPKR, uid, num, todayISO, nextNumber, postJournal, addStockMove, logActivity, isValidIMEI } from '../lib/store';
import { Badge, Field, Modal, PageHead, statusTone } from '../components/ui';
import { useUnsavedGuard } from '../lib/runtime';
import type { Supplier } from '../lib/store';

export function PurchasesPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [tab, setTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState(1);
  const [cost, setCost] = useState(0);
  const [paidNow, setPaidNow] = useState(0);
  const [imeiText, setImeiText] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  useUnsavedGuard('unsaved-purchase', Boolean(imeiText.trim() || productId || paidNow > 0), 'Unsaved purchase entry');

  const product = db.products.find(p => p.id === productId);
  const total = num(qty) * num(cost || product?.cost || 0);

  const receive = () => {
    setErr(''); setOk('');
    const sup = db.suppliers.find(s => s.id === supplierId);
    const prod = db.products.find(p => p.id === productId);
    if (!sup) return setErr('Select a supplier.');
    if (!prod) return setErr('Select a product to receive.');
    if (num(qty) <= 0) return setErr('Quantity must be greater than zero.');
    const unitCost = num(cost || prod.cost);
    const imeiList = imeiText.split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
    if (prod.trackImei) {
      if (imeiList.length !== num(qty)) return setErr(`This product is IMEI-tracked: paste exactly ${qty} IMEI(s), one per line (found ${imeiList.length}).`);
      for (const im of imeiList) {
        if (!isValidIMEI(im)) return setErr(`"${im}" is not a valid 15-digit IMEI.`);
        if (db.imeis.some(i => i.imei === im)) return setErr(`IMEI ${im} already exists in the registry — duplicate blocked.`);
      }
      if (new Set(imeiList).size !== imeiList.length) return setErr('Duplicate IMEI inside the pasted list.');
    }
    const paid = Math.min(num(paidNow), total);
    mutate(d => {
      const number = nextNumber(d, 'PUR');
      const s = d.suppliers.find(x => x.id === sup.id)!;
      const p = d.products.find(x => x.id === prod.id)!;
      p.stock += num(qty); p.cost = unitCost;
      addStockMove(d, p.id, p.name, num(qty), 'Purchase', number, p.stock);
      imeiList.forEach(im => d.imeis.unshift({ id: uid(), imei: im, productId: p.id, productName: p.name, status: 'Available', pta: 'Approved', branchId: d.branches[0]?.id || 'b1', cost: unitCost, purchaseRef: number, condition: p.condition }));
      d.purchases.unshift({ id: uid(), number, date: todayISO(), supplierId: s.id, supplierName: s.name, lines: [{ productId: p.id, name: p.name, qty: num(qty), cost: unitCost }], total, paid, balance: total - paid, status: paid >= total ? 'Received' : 'Partial' });
      s.balance += total - paid;
      postJournal(d, todayISO(), number, `Purchase ${number} — ${s.name}`, d.branches[0]?.id || 'b1', [
        { account: 'Inventory', debit: total },
        { account: 'Accounts Payable', credit: total - paid },
        ...(paid ? [{ account: 'Accounts Payable', debit: paid }, { account: 'Cash in Hand', credit: paid }] : []),
      ]);
      logActivity(d, 'Purchase received', `${number} · ${p.name} ×${qty} · ${fmtPKR(total)}`, actor);
    });
    setOk(`Received ${qty} × ${prod.name}. Stock and (if applicable) IMEIs updated; journal posted.`);
    setImeiText(''); setPaidNow(0); setQty(1);
  };

  const saveSupplier = () => {
    if (!editingSupplier?.name.trim()) return;
    mutate(d => {
      if (editingSupplier.id) { const i = d.suppliers.findIndex(x => x.id === editingSupplier.id); if (i >= 0) d.suppliers[i] = editingSupplier; }
      else d.suppliers.push({ ...editingSupplier, id: uid(), balance: 0 });
    });
    setEditingSupplier(null);
  };

  return (
    <>
      <PageHead title="Purchases & Suppliers"
        actions={<div className="tabs"><button className={'tab' + (tab === 'purchases' ? ' active' : '')} onClick={() => setTab('purchases')}>Purchases</button><button className={'tab' + (tab === 'suppliers' ? ' active' : '')} onClick={() => setTab('suppliers')}>Suppliers ({db.suppliers.length})</button></div>} />

      {tab === 'purchases' ? (
        <>
          <div className="card">
            <h2 style={{ marginBottom: 4 }}>Receive New Purchase</h2>
            <p className="small muted" style={{ marginBottom: 16 }}>Receiving updates stock and supplier balance.</p>
            {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
            {ok && <div className="ok" style={{ marginBottom: 12 }}>{ok}</div>}
            <div className="form-grid">
              <Field label="Supplier *"><select className="inp" value={supplierId} onChange={e => setSupplierId(e.target.value)}><option value="">Select supplier…</option>{db.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
              <Field label="Product *"><select className="inp" value={productId} onChange={e => { setProductId(e.target.value); const p = db.products.find(x => x.id === e.target.value); if (p) setCost(p.cost); }}><option value="">Select product…</option>{db.products.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name} ({p.stock} in stock){p.trackImei ? ' · IMEI' : ''}</option>)}</select></Field>
              <Field label="Quantity"><input className="inp num" type="number" min="1" value={qty} onChange={e => setQty(num(e.target.value))} /></Field>
              <Field label="Unit cost (PKR)"><input className="inp num" type="number" min="0" value={cost || ''} onChange={e => setCost(num(e.target.value))} /></Field>
              <Field label="Paid now (PKR)"><input className="inp num" type="number" min="0" value={paidNow || ''} onChange={e => setPaidNow(num(e.target.value))} placeholder="0 = full credit" /></Field>
              <Field label="Purchase total"><div className="inp num" style={{ display: 'flex', alignItems: 'center', fontWeight: 800, background: 'var(--surface2)' }}>{fmtPKR(total)}</div></Field>
              {product?.trackImei && <Field label="IMEIs — one per line *" span><textarea className="inp num" rows={4} value={imeiText} onChange={e => setImeiText(e.target.value)} placeholder={'Paste ' + qty + ' IMEIs (15 digits each)…'} /><span className="small muted">Duplicates are rejected before anything is saved. Found: {imeiText.split(/[\s,]+/).filter(Boolean).length} / {qty}</span></Field>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button className="btn primary" onClick={receive}>Receive Goods</button></div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="tbl-wrap"><table>
              <thead><tr><th>PO / Invoice</th><th>Date</th><th>Supplier</th><th>Items</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
              <tbody>{db.purchases.map(p => (
                <tr key={p.id}><td style={{ fontWeight: 700 }}>{p.number}</td><td>{p.date}</td><td>{p.supplierName}</td><td>{p.lines.map(l => `${l.name} ×${l.qty}`).join(', ')}</td><td className="num">{fmtPKR(p.total)}</td><td className="num">{fmtPKR(p.paid)}</td><td className="num" style={{ color: p.balance ? 'var(--danger)' : 'inherit', fontWeight: p.balance ? 800 : 400 }}>{fmtPKR(p.balance)}</td><td><Badge tone={statusTone(p.status)}>{p.status}</Badge></td></tr>
              ))}</tbody>
            </table></div>
            {!db.purchases.length && <div className="empty">No purchases yet.</div>}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn primary" onClick={() => setEditingSupplier({ id: '', name: '', phone: '', email: '', address: '', balance: 0 })}>+ Add Supplier</button></div>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="tbl-wrap"><table>
              <thead><tr><th>Supplier</th><th>Contact</th><th>Address</th><th>Outstanding Payable</th><th></th></tr></thead>
              <tbody>{db.suppliers.map(s => (
                <tr key={s.id}><td style={{ fontWeight: 700 }}>{s.name}</td><td>{s.phone}<div className="small muted">{s.email}</div></td><td>{s.address}</td><td className="num" style={{ fontWeight: s.balance ? 800 : 400, color: s.balance ? 'var(--danger)' : 'inherit' }}>{fmtPKR(s.balance)}</td>
                <td><button className="btn sm" onClick={() => setEditingSupplier({ ...s })}>Edit</button></td></tr>
              ))}</tbody>
            </table></div>
            {!db.suppliers.length && <div className="empty">No suppliers yet.</div>}
          </div>
        </>
      )}

      {editingSupplier && (
        <Modal title={editingSupplier.id ? 'Edit Supplier' : 'Add Supplier'} onClose={() => setEditingSupplier(null)} foot={<><button className="btn" onClick={() => setEditingSupplier(null)}>Cancel</button><button className="btn primary" onClick={saveSupplier} disabled={!editingSupplier.name.trim()}>Save Supplier</button></>}>
          <div className="form-grid">
            <Field label="Company / name *"><input className="inp" value={editingSupplier.name} onChange={e => setEditingSupplier({ ...editingSupplier, name: e.target.value })} /></Field>
            <Field label="Phone / WhatsApp"><input className="inp" value={editingSupplier.phone} onChange={e => setEditingSupplier({ ...editingSupplier, phone: e.target.value })} /></Field>
            <Field label="Email"><input className="inp" value={editingSupplier.email} onChange={e => setEditingSupplier({ ...editingSupplier, email: e.target.value })} /></Field>
            <Field label="Address"><input className="inp" value={editingSupplier.address} onChange={e => setEditingSupplier({ ...editingSupplier, address: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
