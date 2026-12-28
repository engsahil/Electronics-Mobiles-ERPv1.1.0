import React, { useMemo, useState } from 'react';
import { useStore, fmtPKR, uid, num, addStockMove, logActivity, type Product } from '../lib/store';
import { Badge, Field, Modal, PageHead, statusTone } from '../components/ui';

const emptyProduct: Product = { id: '', name: '', brand: '', category: 'Mobiles', sku: '', barcode: '', price: 0, cost: 0, wholesalePrice: 0, stock: 0, reorderLevel: 5, warrantyMonths: 12, condition: 'New', trackImei: false, active: true, color: '', storage: '' };
const CATEGORIES = ['Mobiles', 'Laptops', 'Accessories', 'Audio', 'Wearables', 'TVs & Home', 'Computers', 'Other'];
const CONDITIONS = ['New', 'Used', 'Refurbished', 'Open-box', 'Display', 'Damaged'];

export function ProductsPage() {
  const { db, mutate, currentUser } = useStore();
  const [q, setQ] = useState(''); const [cat, setCat] = useState('All');
  const [editing, setEditing] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [err, setErr] = useState('');
  const actor = currentUser?.name || 'Owner';

  const rows = useMemo(() => db.products.filter(p =>
    (cat === 'All' || p.category === cat) &&
    (p.name + p.brand + p.sku + p.barcode).toLowerCase().includes(q.toLowerCase())
  ), [db.products, q, cat]);
  const cats = ['All', ...Array.from(new Set(db.products.map(p => p.category)))];

  const save = () => {
    if (!editing) return;
    if (!editing.name.trim()) return setErr('Product name is required.');
    if (num(editing.price) < 0 || num(editing.cost) < 0) return setErr('Prices cannot be negative.');
    if (editing.price && num(editing.cost) > num(editing.price) && editing.condition === 'New') { /* allowed but warn via confirm-like inline */ }
    mutate(d => {
      const p = { ...editing, stock: num(editing.stock), price: num(editing.price), cost: num(editing.cost), wholesalePrice: num(editing.wholesalePrice) };
      if (p.id) { const i = d.products.findIndex(x => x.id === p.id); if (i >= 0) d.products[i] = p; }
      else { p.id = uid(); p.sku = p.sku || ('SKU-' + p.id.slice(0, 6).toUpperCase()); d.products.unshift(p); logActivity(d, 'Product added', p.name, actor); }
    });
    setEditing(null); setErr('');
  };

  const doAdjust = (p: Product, delta: number, reason: string) => {
    if (!delta) return;
    mutate(d => {
      const prod = d.products.find(x => x.id === p.id); if (!prod) return;
      prod.stock = Math.max(0, prod.stock + delta);
      addStockMove(d, p.id, p.name, delta, 'Adjustment', reason || 'Stock adjustment', prod.stock);
      logActivity(d, 'Stock adjusted', `${p.name}: ${delta > 0 ? '+' : ''}${delta} (${reason || 'adjustment'})`, actor);
    });
    setAdjusting(null);
  };

  return (
    <>
      <PageHead title="Products"
        actions={<><input className="inp" style={{ width: 240 }} placeholder="Search name, brand, SKU, barcode…" value={q} onChange={e => setQ(e.target.value)} />
          <select className="inp" value={cat} onChange={e => setCat(e.target.value)}>{cats.map(c => <option key={c}>{c}</option>)}</select>
          <button className="btn primary" onClick={() => { setEditing({ ...emptyProduct }); setErr(''); }}>+ Add Product</button></>} />

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="tbl-wrap"><table>
          <thead><tr><th>Product</th><th>Category</th><th>SKU / Barcode</th><th>Cost</th><th>Retail</th><th>Wholesale</th><th>Stock</th><th>Warranty</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.id} style={{ opacity: p.active ? 1 : .5 }}>
                <td><div style={{ fontWeight: 700 }}>{p.name} {p.trackImei && <Badge tone="accent">IMEI</Badge>}</div><div className="small muted">{p.brand} {[p.storage, p.color, p.condition].filter(Boolean).join(' · ')}</div></td>
                <td>{p.category}</td><td className="num">{p.sku}<div className="small muted">{p.barcode}</div></td>
                <td className="num">{fmtPKR(p.cost)}</td><td className="num" style={{ fontWeight: 700 }}>{fmtPKR(p.price)}</td><td className="num">{p.wholesalePrice ? fmtPKR(p.wholesalePrice) : '—'}</td>
                <td><Badge tone={p.stock === 0 ? 'red' : p.stock <= p.reorderLevel ? 'amber' : 'green'}>{p.stock} units</Badge></td>
                <td>{p.warrantyMonths} mo</td>
                <td><Badge tone={statusTone(p.active ? 'Active' : 'Inactive')}>{p.active ? 'Active' : 'Inactive'}</Badge></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn sm" onClick={() => { setEditing({ ...p }); setErr(''); }}>Edit</button>{' '}
                  <button className="btn sm" onClick={() => setAdjusting(p)}>Adjust</button>{' '}
                  <button className="btn sm ghost" onClick={() => mutate(d => { const x = d.products.find(z => z.id === p.id); if (x) x.active = !x.active; })}>{p.active ? 'Deactivate' : 'Reactivate'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {!rows.length && (db.products.length === 0 ? <div className="empty">No products yet.<div style={{ marginTop: 12 }}><button className="btn primary" onClick={() => setEditing({ ...emptyProduct })}>Add Product</button></div></div> : <div className="empty">No products found.</div>)}
      </div>

      {editing && (
        <Modal title={editing.id ? 'Edit Product' : 'Add Product'} onClose={() => setEditing(null)}
          foot={<><button className="btn" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary" onClick={save}>Save Product</button></>}>
          {err && <div className="err" style={{ marginBottom: 14 }}>{err}</div>}
          <div className="form-grid">
            <Field label="Product name *"><input className="inp" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="Samsung Galaxy A55 5G" /></Field>
            <Field label="Brand"><input className="inp" value={editing.brand} onChange={e => setEditing({ ...editing, brand: e.target.value })} placeholder="Samsung" /></Field>
            <Field label="Category"><select className="inp" value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value })}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Condition"><select className="inp" value={editing.condition} onChange={e => setEditing({ ...editing, condition: e.target.value })}>{CONDITIONS.map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="SKU"><input className="inp" value={editing.sku} onChange={e => setEditing({ ...editing, sku: e.target.value })} /></Field>
            <Field label="Barcode"><input className="inp" value={editing.barcode} onChange={e => setEditing({ ...editing, barcode: e.target.value })} /></Field>
            <Field label="Cost price (PKR)"><input className="inp num" type="number" min="0" value={editing.cost || ''} onChange={e => setEditing({ ...editing, cost: num(e.target.value) })} /></Field>
            <Field label="Retail price (PKR)"><input className="inp num" type="number" min="0" value={editing.price || ''} onChange={e => setEditing({ ...editing, price: num(e.target.value) })} /></Field>
            <Field label="Wholesale price (PKR)"><input className="inp num" type="number" min="0" value={editing.wholesalePrice || ''} onChange={e => setEditing({ ...editing, wholesalePrice: num(e.target.value) })} /></Field>
            <Field label="Opening stock"><input className="inp num" type="number" min="0" value={editing.stock} onChange={e => setEditing({ ...editing, stock: num(e.target.value) })} /></Field>
            <Field label="Reorder level"><input className="inp num" type="number" min="0" value={editing.reorderLevel} onChange={e => setEditing({ ...editing, reorderLevel: num(e.target.value) })} /></Field>
            <Field label="Warranty (months)"><input className="inp num" type="number" min="0" value={editing.warrantyMonths} onChange={e => setEditing({ ...editing, warrantyMonths: num(e.target.value) })} /></Field>
            <Field label="Storage / variant"><input className="inp" value={editing.storage || ''} onChange={e => setEditing({ ...editing, storage: e.target.value })} placeholder="8/256GB" /></Field>
            <Field label="Colour"><input className="inp" value={editing.color || ''} onChange={e => setEditing({ ...editing, color: e.target.value })} /></Field>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 700 }}>
              <input type="checkbox" checked={editing.trackImei} onChange={e => setEditing({ ...editing, trackImei: e.target.checked })} style={{ width: 18, height: 18 }} />
              Track by IMEI / serial (mobile devices)
            </label>
          </div>
        </Modal>
      )}
      {adjusting && <AdjustModal product={adjusting} onClose={() => setAdjusting(null)} onDone={doAdjust} />}
    </>
  );
}

function AdjustModal({ product, onClose, onDone }: { product: Product; onClose: () => void; onDone: (p: Product, delta: number, reason: string) => void }) {
  const [delta, setDelta] = useState(0); const [reason, setReason] = useState('Physical count correction');
  return (
    <Modal title={`Adjust Stock — ${product.name}`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => onDone(product, delta, reason)} disabled={!delta}>Apply Adjustment</button></>}>
      <p className="muted" style={{ marginBottom: 14 }}>Current stock: <b className="num">{product.stock}</b> units. Enter + or − quantity. Every adjustment is written to the stock ledger.</p>
      <div className="form-grid">
        <Field label="Quantity change (+ / −)"><input className="inp num" type="number" value={delta || ''} onChange={e => setDelta(Math.trunc(num(e.target.value)))} placeholder="e.g. -2 or 5" /></Field>
        <Field label="Reason"><select className="inp" value={reason} onChange={e => setReason(e.target.value)}><option>Physical count correction</option><option>Damaged stock</option><option>Found in warehouse</option><option>Return to supplier</option><option>Display unit</option><option>Other</option></select></Field>
      </div>
      {delta !== 0 && <div className="ok" style={{ marginTop: 14 }}>New stock will be: <b className="num">{Math.max(0, product.stock + delta)}</b> units</div>}
    </Modal>
  );
}

export function InventoryPage() {
  const { db } = useStore();
  const [q, setQ] = useState('');
  const value = db.products.filter(p => p.active).reduce((a, p) => a + p.stock * p.cost, 0);
  const low = db.products.filter(p => p.active && p.stock <= p.reorderLevel);
  const moves = db.stockMoves.filter(m => (m.productName + m.ref + m.type).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Inventory" />
      <section className="grid-3">
        <div className="card kpi"><div className="label">Stock Valuation (at cost)</div><div className="value">{fmtPKR(value)}</div><div className="sub">Weighted from product costs</div></div>
        <div className="card kpi"><div className="label">Total Units</div><div className="value">{db.products.reduce((a, p) => a + p.stock, 0).toLocaleString()}</div><div className="sub">Across {db.products.filter(p => p.active).length} products</div></div>
        <div className="card kpi"><div className="label">Low / Out of Stock</div><div className="value">{low.length}</div><div className="sub">At or below reorder level</div></div>
      </section>
      <div className="grid-main">
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 18px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2>Stock Ledger</h2>
            <input className="inp" style={{ width: 230 }} placeholder="Search ledger…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="tbl-wrap"><table>
            <thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Qty</th><th>Reference</th><th>Balance After</th></tr></thead>
            <tbody>{moves.slice(0, 40).map(m => (
              <tr key={m.id}><td>{m.date}</td><td style={{ fontWeight: 700 }}>{m.productName}</td><td><Badge tone={m.qty >= 0 ? 'green' : 'amber'}>{m.type}</Badge></td><td className="num" style={{ fontWeight: 800, color: m.qty >= 0 ? 'var(--success)' : 'var(--danger)' }}>{m.qty > 0 ? '+' : ''}{m.qty}</td><td>{m.ref}</td><td className="num">{m.balanceAfter}</td></tr>
            ))}</tbody>
          </table></div>
          {!moves.length && <div className="empty">No stock movements yet.</div>}
        </div>
        <div className="card">
          <div className="card-head"><div><h2>Reorder Suggestions</h2><p className="small muted" style={{ marginTop: 3 }}>At/below reorder level</p></div></div>
          {low.map(p => (
            <div className="list-row" key={p.id}>
              <div><div style={{ fontWeight: 700 }}>{p.name}</div><div className="small muted">{p.category} · reorder at {p.reorderLevel}</div></div>
              <div style={{ textAlign: 'right' }}><Badge tone={p.stock === 0 ? 'red' : 'amber'}>{p.stock} left</Badge><div className="small muted" style={{ marginTop: 3 }}>suggest +{Math.max(1, p.reorderLevel * 2 - p.stock)}</div></div>
            </div>
          ))}
          {!low.length && <div className="empty">Nothing to reorder.</div>}
          <p className="small muted" style={{ marginTop: 12, lineHeight: 1.6 }}>Valuation uses product cost. Adjust stock from Products → Adjust.</p>
        </div>
      </div>
    </>
  );
}
