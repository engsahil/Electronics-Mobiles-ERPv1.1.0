import React, { useMemo, useState } from 'react';
import { useStore, fmtPKR, todayISO, offsetDate } from '../lib/store';
import { Badge, Icon } from '../components/ui';
import { BrandMark } from '../components/Brand';
import type { PageKey } from '../App';

const CAT_COLORS = ['#94734D', '#B5A58B', '#267A58', '#C28A35', '#6B7F86', '#8A6FA8', '#B94B43'];

export function Dashboard({ go }: { go: (p: PageKey) => void }) {
  const { db } = useStore();
  const [range, setRange] = useState<'7' | '14' | '30'>('14');
  const today = todayISO();

  const calc = useMemo(() => {
    const active = db.sales.filter(s => s.status !== 'Returned' && s.status !== 'Held');
    const sumAmt = (list: typeof active) => list.reduce((a, s) => a + s.total, 0);
    const todays = active.filter(s => s.date === today);
    const yest = active.filter(s => s.date === offsetDate(-1));
    const expensesToday = db.journal.filter(j => j.account === 'Operating Expenses' && j.date === today).reduce((a, j) => a + j.debit, 0);
    const grossToday = todays.reduce((a, s) => a + s.margin, 0);
    const cashBank = db.journal.reduce((a, j) => a + (['Cash in Hand', 'Bank Account', 'JazzCash', 'Easypaisa'].includes(j.account) ? j.debit - j.credit : 0), 0);
    const receivables = active.reduce((a, s) => a + s.balanceDue, 0) + db.installments.reduce((a, i) => a + Math.max(0, i.total - i.paid), 0);
    const inventoryValue = db.products.filter(p => p.active).reduce((a, p) => a + p.stock * p.cost, 0);
    const lowStock = db.products.filter(p => p.active && p.stock <= p.reorderLevel);
    const pendingRepairs = db.repairs.filter(r => !['Delivered', 'Cancelled'].includes(r.status)).length;
    const overdueIns = db.installments.flatMap(i => i.schedule).filter(r => r.status === 'Overdue').length;

    // daily series
    const days = Number(range);
    const series = Array.from({ length: days }, (_, idx) => {
      const d = offsetDate(-(days - 1 - idx));
      const daySales = active.filter(s => s.date === d);
      return { date: d, sales: sumAmt(daySales), profit: daySales.reduce((a, s) => a + s.margin, 0), label: new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
    });
    // category revenue
    const catMap = new Map<string, number>();
    active.forEach(s => s.lines.forEach(l => {
      const cat = db.products.find(p => p.id === l.productId)?.category || 'Other';
      catMap.set(cat, (catMap.get(cat) || 0) + l.price * l.qty - l.discount);
    }));
    const cats = [...catMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    // top products
    const prodMap = new Map<string, { name: string; qty: number; rev: number }>();
    active.forEach(s => s.lines.forEach(l => {
      const cur = prodMap.get(l.productId) || { name: l.name, qty: 0, rev: 0 };
      cur.qty += l.qty; cur.rev += l.price * l.qty - l.discount; prodMap.set(l.productId, cur);
    }));
    const top = [...prodMap.values()].sort((a, b) => b.rev - a.rev).slice(0, 5);
    const warrantySoon = db.imeis.filter(i => i.status === 'Sold' && i.warrantyUntil && i.warrantyUntil >= today && i.warrantyUntil <= offsetDate(30)).sort((a, b) => String(a.warrantyUntil).localeCompare(String(b.warrantyUntil)));
    return { todays, todaySales: sumAmt(todays), yestSales: sumAmt(yest), grossToday, expensesToday, netToday: grossToday - expensesToday, cashBank, receivables, inventoryValue, lowStock, pendingRepairs, overdueIns, series, cats, top, warrantySoon, active };
  }, [db, range, today]);

  const maxSales = Math.max(1, ...calc.series.map(s => s.sales));
  const delta = calc.yestSales ? Math.round(((calc.todaySales - calc.yestSales) / calc.yestSales) * 100) : 0;
  const chartW = 640, chartH = 190, pad = 8;
  const pts = calc.series.map((s, i) => {
    const x = pad + (i * (chartW - pad * 2)) / Math.max(1, calc.series.length - 1);
    const y = chartH - 18 - (s.sales / maxSales) * (chartH - 46);
    return { x, y, ...s };
  });
  const line = pts.map(p => `${p.x},${p.y}`).join(' ');
  const area = `${pad},${chartH - 18} ${line} ${chartW - pad},${chartH - 18}`;
  const catTotal = calc.cats.reduce((a, c) => a + c[1], 0) || 1;
  let donutAcc = 0;
  const donutSegs = calc.cats.map((c, i) => {
    const frac = c[1] / catTotal; const start = donutAcc; donutAcc += frac;
    return { ...c, frac, start, color: CAT_COLORS[i % CAT_COLORS.length] };
  });
  const R = 52, CIRC = 2 * Math.PI * R;
  const periodTotal = calc.series.reduce((a, x) => a + x.sales, 0);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="dash-wrap">
      <div className="watermark" aria-hidden="true"><BrandMark variant="watermark" size={250} /></div>
      <section className="banner">
        <img className="bg" src="/images/banner-artwork.jpg" alt="" />
        <div className="overlay" />
        <div className="inner">
          <h1>{greeting}</h1>
          <p>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button className="btn accent" onClick={() => go('sales')}><Icon name="plus" size={16} /> New Sale (POS)</button>
            <button className="btn" onClick={() => go('products')}><Icon name="box" size={16} /> Add Product</button>
          </div>
        </div>
      </section>

      <section className="kpis">
        <div className="card kpi"><div className="label">Today's Sales</div><div className="value">{fmtPKR(calc.todaySales)}</div><div className="sub">{calc.todays.length} invoices today</div><span className={'delta ' + (delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat')}>{delta > 0 ? '▲' : delta < 0 ? '▼' : '■'} {Math.abs(delta)}% vs yesterday</span></div>
        <div className="card kpi"><div className="label">Gross Profit (today)</div><div className="value">{fmtPKR(calc.grossToday)}</div><div className="sub">Today's margin</div></div>
        <div className="card kpi"><div className="label">Net Profit (today)</div><div className="value">{fmtPKR(calc.netToday)}</div><div className="sub">After {fmtPKR(calc.expensesToday)} expenses</div></div>
        <div className="card kpi"><div className="label">Cash & Bank</div><div className="value">{fmtPKR(calc.cashBank)}</div></div>
        <div className="card kpi"><div className="label">Receivables</div><div className="value">{fmtPKR(calc.receivables)}</div><div className="sub">Credit sales + installments</div></div>
        <div className="card kpi"><div className="label">Inventory Value</div><div className="value">{fmtPKR(calc.inventoryValue)}</div><div className="sub">{db.products.filter(p => p.active).length} products · {calc.lowStock.length} low stock</div><span className="delta flat">{calc.overdueIns} overdue installments</span></div>
      </section>

      <section className="grid-main">
        <div className="card">
          <div className="card-head">
            <div><h2>Sales Analytics</h2></div>
            <div className="tabs">
              {(['7', '14', '30'] as const).map(r => <button key={r} className={'tab' + (range === r ? ' active' : '')} onClick={() => setRange(r)}>Last {r}d</button>)}
            </div>
          </div>
          {periodTotal <= 0 ? (
            <div className="empty" style={{ minHeight: 190, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <span>No sales in this period.</span>
              <button className="btn sm primary" onClick={() => go('sales')}>Start New Sale</button>
            </div>
          ) : (<>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} width="100%" height="190" role="img" aria-label="Daily sales chart">
            {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1={pad} x2={chartW - pad} y1={chartH - 18 - f * (chartH - 46)} y2={chartH - 18 - f * (chartH - 46)} stroke="#EDE7D8" strokeWidth="1" />)}
            <polygon points={area} fill="rgba(148,115,77,.16)" />
            <polyline points={line} fill="none" stroke="#94734D" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#94734D" strokeWidth="2"><title>{`${p.label}: ${fmtPKR(p.sales)}`}</title></circle>)}
          </svg>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
            <span>{calc.series[0]?.label}</span><span>Peak {fmtPKR(maxSales)}/day</span><span>{calc.series[calc.series.length - 1]?.label}</span>
          </div>
          <div className="legend" style={{ marginTop: 10 }}><span><i style={{ background: '#94734D' }} />Revenue</span></div>
          </>)}
        </div>

        <div className="card">
          <div className="card-head"><div><h2>Revenue by Category</h2></div></div>
          {!donutSegs.length ? <div className="empty">No category sales yet.</div> : (<div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
            <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Category revenue donut chart">
              <circle cx="70" cy="70" r={R} fill="none" stroke="#EAE5DC" strokeWidth="20" />
              {donutSegs.map((s, i) => (
                <circle key={i} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="20"
                  strokeDasharray={`${Math.max(0, s.frac * CIRC - 2)} ${CIRC}`} strokeDashoffset={-s.start * CIRC}
                  transform="rotate(-90 70 70)"><title>{`${s[0]}: ${fmtPKR(s[1])}`}</title></circle>
              ))}
              <text x="70" y="66" textAnchor="middle" fontFamily="Outfit" fontWeight="800" fontSize="16" fill="#292823">{fmtPKR(catTotal)}</text>
              <text x="70" y="84" textAnchor="middle" fontSize="10" fill="#777064">all-time</text>
            </svg>
            <div style={{ flex: 1, minWidth: 160 }}>
              {donutSegs.map((s, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '3px 0' }}>
                  <span><i style={{ width: 9, height: 9, borderRadius: 3, background: s.color, display: 'inline-block', marginRight: 7 }} />{s[0]}</span>
                  <span className="num" style={{ fontWeight: 700 }}>{Math.round(s.frac * 100)}%</span>
                </div>
              ))}
            </div>
          </div>)}
        </div>
      </section>

      <section className="grid-3">
        <div className="card">
          <div className="card-head"><div><h2>Top-Selling Products</h2></div><button className="btn sm ghost" onClick={() => go('reports')}>Reports →</button></div>
          {calc.top.map((t, i) => (
            <div className="list-row" key={i}>
              <div><div style={{ fontWeight: 700 }}>{t.name}</div><div className="small muted">{t.qty} sold</div></div>
              <div className="num" style={{ fontWeight: 800 }}>{fmtPKR(t.rev)}</div>
            </div>
          ))}
          {!calc.top.length && <div className="empty">No sales yet.</div>}
        </div>

        <div className="card">
          <div className="card-head"><div><h2>Recent Sales</h2></div><button className="btn sm ghost" onClick={() => go('sales')}>Open POS →</button></div>
          {calc.active.slice(0, 6).map(s => (
            <div className="list-row" key={s.id}>
              <div><div style={{ fontWeight: 700 }}>{s.number} <span className="muted small">· {s.customerName}</span></div><div className="small muted">{s.date} · {s.lines.reduce((a, l) => a + l.qty, 0)} item(s)</div></div>
              <div style={{ textAlign: 'right' }}><div className="num" style={{ fontWeight: 800 }}>{fmtPKR(s.total)}</div><Badge tone={s.balanceDue > 0 ? 'amber' : 'green'}>{s.balanceDue > 0 ? 'Due ' + fmtPKR(s.balanceDue) : 'Paid'}</Badge></div>
            </div>
          ))}
          {!calc.active.length && <div className="empty">No sales yet.</div>}
        </div>

        <div className="card">
          <div className="card-head"><div><h2>Alerts</h2></div></div>
          <h3 style={{ fontSize: 12.5, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>Low Stock ({calc.lowStock.length})</h3>
          {calc.lowStock.slice(0, 4).map(p => (
            <div className="list-row" key={p.id}>
              <div><div style={{ fontWeight: 700 }}>{p.name}</div><div className="small muted">Reorder at {p.reorderLevel}</div></div>
              <Badge tone={p.stock === 0 ? 'red' : 'amber'}>{p.stock} left</Badge>
            </div>
          ))}
          {!calc.lowStock.length && <p className="small muted" style={{ padding: '6px 0' }}>{db.products.filter(p => p.active).length ? 'All stock levels healthy.' : 'No products yet.'}</p>}
          <h3 style={{ fontSize: 12.5, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)', marginTop: 14 }}>Warranty Expiring (30d)</h3>
          {calc.warrantySoon.slice(0, 3).map(i => (
            <div className="list-row" key={i.id}>
              <div><div style={{ fontWeight: 700 }}>{i.productName}</div><div className="small muted">IMEI …{i.imei.slice(-6)} → {i.warrantyUntil}</div></div>
              <button className="btn sm" onClick={() => go('imei')}>View</button>
            </div>
          ))}
          {!calc.warrantySoon.length && <p className="small muted" style={{ padding: '6px 0' }}>No warranties expire in the next 30 days.</p>}
          <div style={{ marginTop: 12 }}><Badge tone={calc.overdueIns ? 'red' : 'green'}><Icon name="alert" size={13} /> {calc.overdueIns} overdue installment(s)</Badge> <Badge tone="dark">Repairs open: {calc.pendingRepairs}</Badge></div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Recent Activity</h2></div></div>
        <div className="grid-3">
          {db.activities.slice(0, 6).map(a => (
            <div className="list-row" key={a.id} style={{ alignItems: 'flex-start' }}>
              <div><div style={{ fontWeight: 700 }}>{a.action}</div><div className="small muted">{a.detail}</div></div>
              <div className="small muted" style={{ whiteSpace: 'nowrap' }}>{a.actor}<br />{new Date(a.date).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
            </div>
          ))}
          {!db.activities.length && <p className="muted small">No activity yet.</p>}
        </div>
      </section>
    </div>
  );
}
