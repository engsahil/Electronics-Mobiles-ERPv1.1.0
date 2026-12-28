import React, { useMemo, useRef, useState } from 'react';
import { useStore, fmtPKR, uid, num, todayISO, nextNumber, postJournal, addStockMove, logActivity, cashAccountFor, isValidIMEI, luhnImei, downloadFile, toCSV, type Product, type Sale } from '../lib/store';
import { Badge, Field, Modal, PageHead, statusTone, Icon } from '../components/ui';
import { useUnsavedGuard } from '../lib/runtime';

interface CartLine { productId: string; name: string; qty: number; price: number; cost: number; trackImei: boolean; imei: string; }
const METHODS = ['Cash', 'Bank', 'Card', 'JazzCash', 'Easypaisa', 'Credit'];

export function SalesPage() {
  const { db, mutate, currentUser } = useStore();
  const actor = currentUser?.name || 'Owner';
  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [q, setQ] = useState('');
  const [scan, setScan] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [discPct, setDiscPct] = useState(0);
  const [payments, setPayments] = useState<{ method: string; amount: number }[]>([{ method: 'Cash', amount: 0 }]);
  const [err, setErr] = useState('');
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [detail, setDetail] = useState<Sale | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  useUnsavedGuard('active-sale', cart.length > 0, 'Active POS sale in progress');

  const customer = db.customers.find(c => c.id === customerId);
  const subtotal = cart.reduce((a, l) => a + l.price * l.qty, 0);
  const discAmt = Math.round(subtotal * num(discPct) / 100);
  const net = subtotal - discAmt;
  const taxRate = db.business.taxRate || 0;
  const taxIncluded = Math.round(net - net / (1 + taxRate / 100));
  const total = net;
  const paidSum = payments.filter(p => p.method !== 'Credit').reduce((a, p) => a + num(p.amount), 0);
  const balanceDue = Math.max(0, total - paidSum);
  const change = Math.max(0, paidSum - total);

  const products = useMemo(() => db.products.filter(p => p.active && (p.name + p.brand + p.sku + p.barcode).toLowerCase().includes(q.toLowerCase())), [db.products, q]);

  const addToCart = (p: Product, imeiFill = '') => {
    setErr('');
    if (p.stock <= 0) { setErr(`${p.name} is out of stock.`); return; }
    setCart(prev => {
      const ex = prev.find(l => l.productId === p.id && (!p.trackImei || l.imei === imeiFill));
      if (ex) {
        if (p.trackImei) { setErr('IMEI devices are sold one unit per line. Add the next IMEI separately.'); return prev; }
        if (ex.qty >= p.stock) { setErr(`Only ${p.stock} in stock.`); return prev; }
        return prev.map(l => l === ex ? { ...l, qty: l.qty + 1 } : l);
      }
      return [...prev, { productId: p.id, name: p.name, qty: 1, price: p.price, cost: p.cost, trackImei: p.trackImei, imei: imeiFill }];
    });
  };

  const doScan = () => {
    const v = scan.trim(); if (!v) return;
    const imeiRec = db.imeis.find(i => i.imei === v);
    if (imeiRec) {
      if (imeiRec.status !== 'Available') { setErr(`IMEI ${v} is ${imeiRec.status} — it cannot be sold again.`); setScan(''); return; }
      const p = db.products.find(x => x.id === imeiRec.productId);
      if (p) { addToCart(p, v); setScan(''); scanRef.current?.focus(); return; }
    }
    const p = db.products.find(x => x.barcode === v || x.sku.toLowerCase() === v.toLowerCase());
    if (p) { addToCart(p); setScan(''); scanRef.current?.focus(); return; }
    setErr(`No available product/IMEI matched “${v}”.`);
    setScan('');
  };

  const checkout = () => {
    setErr('');
    if (!cart.length) return setErr('Cart is empty. Scan or tap a product to add it.');
    // IMEI validation (duplicate + sold prevention)
    for (const l of cart) {
      const p = db.products.find(x => x.id === l.productId);
      if (!p || l.qty > p.stock) return setErr(`Insufficient stock for ${l.name} (available ${p?.stock ?? 0}).`);
      if (l.trackImei) {
        if (!isValidIMEI(l.imei)) return setErr(`Enter a valid 15-digit IMEI for ${l.name}.`);
        const rec = db.imeis.find(i => i.imei === l.imei.trim());
        if (rec && rec.status === 'Sold') return setErr(`IMEI ${l.imei} has already been sold. Duplicate sale blocked.`);
        if (rec && !['Available', 'Returned'].includes(rec.status)) return setErr(`IMEI ${l.imei} status is ${rec.status}.`);
      }
    }
    if (customer && balanceDue > 0 && balanceDue > customer.creditLimit) return setErr(`Credit amount ${fmtPKR(balanceDue)} exceeds ${customer.name}'s credit limit (${fmtPKR(customer.creditLimit)}). Take more payment or choose another customer.`);
    const realPayments = payments.filter(p => num(p.amount) > 0 && p.method !== 'Credit').map(p => ({ method: p.method, amount: num(p.amount) }));
    const paid = Math.min(paidSum, total);
    const costTotal = cart.reduce((a, l) => a + l.cost * l.qty, 0);
    const margin = net - taxIncluded - costTotal;
    let created: Sale | null = null;
    mutate(d => {
      const number = nextNumber(d, d.business.invoicePrefix || 'INV');
      const sale: Sale = {
        id: uid(), number, date: todayISO(), customerId: customer?.id, customerName: customer?.name || 'Walk-in Customer',
        branchId: d.branches[0]?.id || 'b1',
        lines: cart.map(l => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, cost: l.cost, discount: 0, imei: l.trackImei ? l.imei.trim() : undefined })),
        subtotal, discount: discAmt, tax: taxIncluded, total, payments: realPayments, paid, balanceDue: total - paid,
        status: balanceDue === 0 ? 'Completed' : paid > 0 ? 'Partial' : 'Credit',
        cashier: actor, costTotal, margin,
      };
      // distribute invoice discount across lines for reporting consistency
      if (discAmt > 0 && subtotal > 0) sale.lines.forEach(l => { l.discount = Math.round(discAmt * (l.price * l.qty) / subtotal); });
      d.sales.unshift(sale); created = sale;
      // stock + IMEI + moves
      cart.forEach(l => {
        const prod = d.products.find(x => x.id === l.productId); if (!prod) return;
        prod.stock = Math.max(0, prod.stock - l.qty);
        addStockMove(d, l.productId, l.name, -l.qty, 'Sale', number, prod.stock);
        if (l.trackImei) {
          let rec = d.imeis.find(i => i.imei === l.imei.trim());
          if (!rec) { rec = { id: uid(), imei: l.imei.trim(), productId: l.productId, productName: l.name, status: 'Available', pta: 'Unknown', branchId: sale.branchId, cost: l.cost, condition: prod.condition }; d.imeis.unshift(rec); }
          rec.status = 'Sold'; rec.saleRef = number; rec.soldAt = todayISO(); rec.customerId = customer?.id;
          const w = new Date(); w.setMonth(w.getMonth() + (prod.warrantyMonths || 12)); rec.warrantyUntil = w.toISOString().slice(0, 10);
        }
      });
      if (customer) { const c = d.customers.find(x => x.id === customer.id); if (c) c.points += Math.floor(total / 1000); }
      // balanced double-entry journal
      const lines: { account: string; debit?: number; credit?: number }[] = [];
      realPayments.slice(0, 99).forEach(p => { const amt = Math.min(p.amount, total); lines.push({ account: cashAccountFor(p.method), debit: amt }); });
      const paidCapped = Math.min(realPayments.reduce((a, p) => a + p.amount, 0), total);
      if (total - paidCapped > 0) lines.push({ account: 'Accounts Receivable', debit: total - paidCapped });
      lines.push({ account: 'Sales Revenue', credit: net - taxIncluded });
      if (taxIncluded) lines.push({ account: 'Tax Payable', credit: taxIncluded });
      lines.push({ account: 'Cost of Goods Sold', debit: costTotal });
      lines.push({ account: 'Inventory', credit: costTotal });
      postJournal(d, todayISO(), number, `Sale ${number} — ${sale.customerName}`, sale.branchId, lines);
      logActivity(d, 'Sale completed', `${number} · ${fmtPKR(total)} · ${sale.customerName}`, actor);
    });
    setLastSale(created); setCart([]); setDiscPct(0); setPayments([{ method: 'Cash', amount: 0 }]); setCustomerId('');
  };

  const holdBill = () => {
    if (!cart.length) return setErr('Nothing to hold — cart is empty.');
    mutate(d => {
      const number = nextNumber(d, 'HLD');
      d.sales.unshift({ id: uid(), number, date: todayISO(), customerId: customer?.id, customerName: customer?.name || 'Walk-in Customer', branchId: d.branches[0]?.id || 'b1', lines: cart.map(l => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, cost: l.cost, discount: 0, imei: l.trackImei ? l.imei.trim() : undefined })), subtotal, discount: discAmt, tax: taxIncluded, total, payments: [], paid: 0, balanceDue: total, status: 'Held', cashier: actor, costTotal: cart.reduce((a, l) => a + l.cost * l.qty, 0), margin: 0 });
      logActivity(d, 'Bill held', `${number} · ${fmtPKR(total)}`, actor);
    });
    setCart([]); setErr(''); setDiscPct(0);
  };

  const resumeHeld = (s: Sale) => {
    setCart(s.lines.map(l => { const p = db.products.find(x => x.id === l.productId); return { productId: l.productId, name: l.name, qty: l.qty, price: l.price, cost: l.cost, trackImei: p?.trackImei || !!l.imei, imei: l.imei || '' }; }));
    if (s.customerId) setCustomerId(s.customerId);
    mutate(d => { d.sales = d.sales.filter(x => x.id !== s.id); });
    setTab('pos');
  };

  const returnSale = (s: Sale) => {
    if (!confirm(`Return invoice ${s.number}? Stock will be restored and a reversal journal posted.`)) return;
    mutate(d => {
      const sale = d.sales.find(x => x.id === s.id); if (!sale || sale.status === 'Returned') return;
      sale.lines.forEach(l => {
        const prod = d.products.find(x => x.id === l.productId);
        if (prod) { prod.stock += l.qty; addStockMove(d, l.productId, l.name, l.qty, 'Return', sale.number, prod.stock); }
        if (l.imei) { const rec = d.imeis.find(i => i.imei === l.imei); if (rec) { rec.status = 'Returned'; rec.saleRef = undefined; } }
      });
      const rev = nextNumber(d, 'RET');
      postJournal(d, todayISO(), rev, `Return reversal for ${sale.number}`, sale.branchId, [
        { account: 'Sales Returns', debit: sale.total - sale.tax, credit: 0 },
        { account: 'Tax Payable', debit: sale.tax, credit: 0 },
        { account: 'Cash in Hand', credit: sale.paid, debit: 0 },
        { account: 'Accounts Receivable', credit: sale.balanceDue, debit: 0 },
        { account: 'Inventory', debit: sale.costTotal, credit: 0 },
        { account: 'Cost of Goods Sold', credit: sale.costTotal, debit: 0 },
      ]);
      sale.status = 'Returned'; sale.balanceDue = 0;
      logActivity(d, 'Sale returned', `${sale.number} reversed via ${rev}`, actor);
    });
    setDetail(null);
  };

  const held = db.sales.filter(s => s.status === 'Held');
  const history = db.sales.filter(s => s.status !== 'Held');

  return (
    <>
      <PageHead title="Sales — POS"
        actions={<div className="tabs"><button className={'tab' + (tab === 'pos' ? ' active' : '')} onClick={() => setTab('pos')}>Point of Sale</button><button className={'tab' + (tab === 'history' ? ' active' : '')} onClick={() => setTab('history')}>Sales History ({history.length})</button></div>} />

      {tab === 'pos' ? (
        <div className="pos-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <input ref={scanRef} className="inp" style={{ flex: 1, minWidth: 220 }} placeholder="Scan barcode / SKU / IMEI then Enter…" value={scan} onChange={e => setScan(e.target.value)} onKeyDown={e => e.key === 'Enter' && doScan()} />
              <button className="btn accent" onClick={doScan}>Add Scanned</button>
              <input className="inp" style={{ width: 250 }} placeholder="Search products…" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            {err && <div className="err">{err}</div>}
            <div className="pos-products">
              {products.map(p => (
                <button key={p.id} className="pos-p" onClick={() => addToCart(p)} disabled={!p.active}>
                  <span className="nm">{p.name}</span>
                  <span className="muted small">{p.brand} · {p.category} {[p.storage, p.color].filter(Boolean).join(' ')}</span>
                  <span className="num" style={{ fontWeight: 800, marginTop: 4 }}>{fmtPKR(p.price)}</span>
                  <span><Badge tone={p.stock === 0 ? 'red' : p.stock <= p.reorderLevel ? 'amber' : 'green'}>{p.stock} in stock</Badge> {p.trackImei && <Badge tone="accent">IMEI</Badge>}</span>
                </button>
              ))}
            </div>
            {!products.length && <div className="card empty">No products found.</div>}
          </div>

          <div className="card" style={{ position: 'sticky', top: 84 }}>
            <div className="card-head"><div><h2>Current Bill</h2><p className="small muted" style={{ marginTop: 3 }}>{cart.length} line(s) · {db.business.name}</p></div><button className="btn sm ghost" onClick={() => { setCart([]); setErr(''); }}>Clear</button></div>
            <Field label="Customer"><select className="inp" value={customerId} onChange={e => setCustomerId(e.target.value)}><option value="">Walk-in Customer</option>{db.customers.map(c => <option key={c.id} value={c.id}>{c.name} — {c.group}</option>)}</select></Field>
            {customer && <p className="small muted" style={{ marginTop: 6 }}>Credit limit: <b>{fmtPKR(customer.creditLimit)}</b> · Loyalty points: <b>{customer.points}</b></p>}

            <div style={{ marginTop: 12, maxHeight: 320, overflowY: 'auto', paddingRight: 4 }}>
              {cart.map((l, i) => (
                <div className="cart-line" key={i}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{l.name}</div>
                    <div className="small muted">{fmtPKR(l.price)} each</div>
                    {l.trackImei && (
                      <div style={{ marginTop: 5 }}>
                        <input className="inp num" style={{ height: 36, fontSize: 13 }} placeholder="IMEI (15 digits) — scan or type" value={l.imei} inputMode="numeric" maxLength={15}
                          onChange={e => setCart(prev => prev.map((x, xi) => xi === i ? { ...x, imei: e.target.value.replace(/\D/g, '') } : x))} />
                        {l.imei.length === 15 && <div className="small" style={{ color: luhnImei(l.imei) ? 'var(--success)' : 'var(--warning)', marginTop: 3 }}>{luhnImei(l.imei) ? 'IMEI check digit OK' : 'Check digit does not match — verify the number'}</div>}
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="qty-ctl">
                      <button onClick={() => setCart(prev => prev.map((x, xi) => xi === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x))} disabled={l.trackImei}>−</button>
                      <b className="num" style={{ minWidth: 22, textAlign: 'center' }}>{l.qty}</b>
                      <button onClick={() => setCart(prev => prev.map((x, xi) => xi === i ? { ...x, qty: x.qty + 1 } : x))} disabled={l.trackImei}>+</button>
                      <button onClick={() => setCart(prev => prev.filter((_, xi) => xi !== i))} style={{ color: 'var(--danger)' }}>✕</button>
                    </div>
                    <div className="num" style={{ fontWeight: 800, marginTop: 4 }}>{fmtPKR(l.price * l.qty)}</div>
                  </div>
                </div>
              ))}
              {!cart.length && <div className="empty" style={{ padding: 22 }}>Cart is empty.<br />Tap a product or scan a barcode.</div>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end', marginTop: 10 }}>
              <Field label={`Invoice discount %`}><input className="inp num" type="number" min="0" max="100" value={discPct || ''} onChange={e => setDiscPct(Math.min(100, num(e.target.value)))} placeholder="0" /></Field>
              <button className="btn sm" onClick={() => setPayments(p => [...p, { method: 'Cash', amount: 0 }])}>+ Split payment</button>
            </div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {payments.map((p, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 130px 32px', gap: 8 }}>
                  <select className="inp" value={p.method} onChange={e => setPayments(prev => prev.map((x, xi) => xi === i ? { ...x, method: e.target.value } : x))}>{METHODS.map(m => <option key={m}>{m}</option>)}</select>
                  <input className="inp num" type="number" min="0" placeholder="Amount" value={p.amount || ''} disabled={p.method === 'Credit'} onChange={e => setPayments(prev => prev.map((x, xi) => xi === i ? { ...x, amount: num(e.target.value) } : x))} />
                  <button className="x-btn" onClick={() => setPayments(prev => prev.filter((_, xi) => xi !== i))} disabled={payments.length === 1}>✕</button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm" onClick={() => setPayments([{ method: 'Cash', amount: total }])}>Full Cash</button>
                <button className="btn sm" onClick={() => setPayments([{ method: 'Credit', amount: 0 }])}>Full Credit Sale</button>
                <button className="btn sm" onClick={() => setPayments([{ method: 'Cash', amount: Math.round(total / 2) }, { method: 'JazzCash', amount: total - Math.round(total / 2) }])}>Cash + JazzCash 50/50</button>
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <div className="tot-row"><span>Subtotal</span><span className="num">{fmtPKR(subtotal)}</span></div>
              <div className="tot-row"><span>Discount</span><span className="num">− {fmtPKR(discAmt)}</span></div>
              <div className="tot-row"><span>Tax included ({taxRate}%)</span><span className="num">{fmtPKR(taxIncluded)}</span></div>
              <div className="tot-row grand"><span>Total</span><span>{fmtPKR(total)}</span></div>
              <div className="tot-row"><span>Paid</span><span className="num">{fmtPKR(Math.min(paidSum, total))}</span></div>
              <div className="tot-row" style={{ color: balanceDue > 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 800 }}><span>{balanceDue > 0 ? 'Balance due (credit)' : change > 0 ? 'Change to return' : 'Fully paid'}</span><span className="num">{fmtPKR(balanceDue || change)}</span></div>
            </div>
            {err && cart.length > 0 && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
              <button className="btn" onClick={holdBill}><Icon name="calendar" size={16} /> Hold Bill</button>
              <button className="btn accent" onClick={checkout} disabled={!cart.length}>Complete Sale</button>
            </div>
            <p className="small muted" style={{ marginTop: 10, lineHeight: 1.55 }}>Stock, IMEI, points and journal entries update on completion. Held bills: {held.length}.</p>
          </div>
        </div>
      ) : (
        <>
          {held.length > 0 && (
            <div className="card">
              <h2 style={{ marginBottom: 10 }}>Held Bills ({held.length})</h2>
              {held.map(s => (
                <div className="list-row" key={s.id}>
                  <div><b>{s.number}</b> · {s.customerName} · {s.lines.length} line(s)</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="num" style={{ fontWeight: 800 }}>{fmtPKR(s.total)}</span><button className="btn sm primary" onClick={() => resumeHeld(s)}>Resume</button></div>
                </div>
              ))}
            </div>
          )}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="tbl-wrap"><table>
              <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th><th></th></tr></thead>
              <tbody>{history.map(s => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700 }}>{s.number}</td><td>{s.date}</td><td>{s.customerName}</td>
                  <td>{s.lines.reduce((a, l) => a + l.qty, 0)}</td><td className="num">{fmtPKR(s.total)}</td><td className="num">{fmtPKR(s.paid)}</td>
                  <td className="num" style={{ color: s.balanceDue ? 'var(--danger)' : 'inherit', fontWeight: s.balanceDue ? 800 : 400 }}>{fmtPKR(s.balanceDue)}</td>
                  <td><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn sm" onClick={() => setDetail(s)}>View</button>{' '}
                    {s.status !== 'Returned' && <button className="btn sm ghost" style={{ color: 'var(--danger)' }} onClick={() => returnSale(s)}>Return</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
            {!history.length && <div className="empty">No sales yet.</div>}
          </div>
        </>
      )}

      {lastSale && (
        <Modal title={`Invoice ${lastSale.number} — Complete`} onClose={() => setLastSale(null)}
          foot={<><button className="btn" onClick={() => { downloadFile(lastSale.number + '.csv', toCSV(lastSale.lines.map(l => ({ Item: l.name, Qty: l.qty, Price: l.price, IMEI: l.imei || '' }))), 'text/csv'); }}>Export Lines CSV</button><button className="btn primary" onClick={() => window.print()}><Icon name="printer" size={16} /> Print Receipt</button><button className="btn accent" onClick={() => setLastSale(null)}>Done</button></>}>
          <div id="print-area"><Receipt sale={lastSale} business={db.business} /></div>
        </Modal>
      )}
      {detail && (
        <Modal title={`Invoice ${detail.number}`} onClose={() => setDetail(null)} wide
          foot={<>{detail.status !== 'Returned' && <button className="btn danger" onClick={() => returnSale(detail)}>Process Return</button>}<button className="btn primary" onClick={() => setDetail(null)}>Close</button></>}>
          <div id="print-area"><Receipt sale={detail} business={db.business} /></div>
        </Modal>
      )}
    </>
  );
}

export function Receipt({ sale, business }: { sale: Sale; business: { name: string; address: string; phone: string; taxRate: number } }) {
  return (
    <div className="receipt">
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ fontSize: 19 }}>{business.name}</h2>
        <p className="small muted">{business.address}<br />{business.phone}</p>
      </div>
      <hr style={{ border: 'none', borderTop: '1px dashed #c9c0ab', margin: '14px 0' }} />
      <div className="tot-row"><span>Invoice</span><b>{sale.number}</b></div>
      <div className="tot-row"><span>Date</span><span>{sale.date}</span></div>
      <div className="tot-row"><span>Customer</span><span>{sale.customerName}</span></div>
      <div className="tot-row"><span>Cashier</span><span>{sale.cashier}</span></div>
      <hr style={{ border: 'none', borderTop: '1px dashed #c9c0ab', margin: '12px 0' }} />
      {sale.lines.map((l, i) => (
        <div key={i} style={{ marginBottom: 8 }}>
          <div className="tot-row"><span>{l.name} × {l.qty}</span><span className="num">{fmtPKR(l.price * l.qty - l.discount)}</span></div>
          {l.imei && <div className="small muted num">IMEI: {l.imei}</div>}
        </div>
      ))}
      <hr style={{ border: 'none', borderTop: '1px dashed #c9c0ab', margin: '12px 0' }} />
      <div className="tot-row"><span>Subtotal</span><span className="num">{fmtPKR(sale.subtotal)}</span></div>
      {sale.discount > 0 && <div className="tot-row"><span>Discount</span><span className="num">− {fmtPKR(sale.discount)}</span></div>}
      <div className="tot-row"><span>Tax included ({business.taxRate}%)</span><span className="num">{fmtPKR(sale.tax)}</span></div>
      <div className="tot-row grand"><span>Total</span><span>{fmtPKR(sale.total)}</span></div>
      <div className="tot-row"><span>Paid</span><span className="num">{fmtPKR(sale.paid)}</span></div>
      {sale.balanceDue > 0 && <div className="tot-row" style={{ color: 'var(--danger)', fontWeight: 800 }}><span>Balance Due</span><span className="num">{fmtPKR(sale.balanceDue)}</span></div>}
      <div className="tot-row"><span>Payments</span><span>{sale.payments.map(p => `${p.method}: ${fmtPKR(p.amount)}`).join(' · ') || '—'}</span></div>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 14, lineHeight: 1.6 }}>Thank you for shopping at Servixa.<br />Please keep this receipt for warranty claims.<br />© 2026 Servixa. All rights reserved.</p>
    </div>
  );
}
