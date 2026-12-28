import React, { useMemo, useState } from 'react';
import { useStore, fmtPKR, uid, num, type Customer } from '../lib/store';
import { Badge, Field, Modal, PageHead } from '../components/ui';

export function CustomersPage() {
  const { db, mutate } = useStore();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string>('');
  const [editing, setEditing] = useState<Customer | null>(null);

  const rows = useMemo(() => db.customers.filter(c => (c.name + c.phone + c.email + c.group).toLowerCase().includes(q.toLowerCase())), [db.customers, q]);
  const balanceOf = (c: Customer) => db.sales.filter(s => s.customerId === c.id).reduce((a, s) => a + s.balanceDue, 0) + db.installments.filter(i => i.customerId === c.id).reduce((a, i) => a + Math.max(0, i.total - i.paid), 0);
  const sel = db.customers.find(c => c.id === selected);
  const selSales = sel ? db.sales.filter(s => s.customerId === sel.id) : [];

  const save = () => {
    if (!editing?.name.trim()) return;
    mutate(d => {
      if (editing.id) { const i = d.customers.findIndex(x => x.id === editing.id); if (i >= 0) d.customers[i] = editing; }
      else d.customers.unshift({ ...editing, id: uid(), points: 0 });
    });
    setEditing(null);
  };

  return (
    <>
      <PageHead title="Customers"
        actions={<><input className="inp" style={{ width: 240 }} placeholder="Search customers…" value={q} onChange={e => setQ(e.target.value)} /><button className="btn primary" onClick={() => setEditing({ id: '', name: '', phone: '', email: '', address: '', creditLimit: 100000, points: 0, group: 'Retail' })}>+ Add Customer</button></>} />

      <div className="grid-main" style={{ alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="tbl-wrap"><table>
            <thead><tr><th>Customer</th><th>Group</th><th>Contact</th><th>Credit Limit</th><th>Balance Due</th><th>Points</th></tr></thead>
            <tbody>{rows.map(c => (
              <tr key={c.id} onClick={() => setSelected(c.id)} style={{ cursor: 'pointer', background: selected === c.id ? '#F3EEE1' : undefined }}>
                <td><div style={{ fontWeight: 700 }}>{c.name}</div><div className="small muted">{c.address}</div></td>
                <td><Badge tone={c.group === 'Wholesale' ? 'dark' : c.group === 'Dealer' ? 'accent' : 'grey'}>{c.group}</Badge></td>
                <td>{c.phone}<div className="small muted">{c.email}</div></td>
                <td className="num">{fmtPKR(c.creditLimit)}</td>
                <td className="num" style={{ fontWeight: 800, color: balanceOf(c) > 0 ? 'var(--danger)' : 'var(--success)' }}>{fmtPKR(balanceOf(c))}</td>
                <td className="num">{c.points.toLocaleString()}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!rows.length && <div className="empty">{db.customers.length === 0 ? 'No customers yet.' : 'No customers found.'}</div>}
        </div>

        <div className="card">
          {sel ? (
            <>
              <div className="card-head"><div><h2>{sel.name}</h2><p className="small muted" style={{ marginTop: 3 }}>{sel.group} customer · since opening</p></div><button className="btn sm" onClick={() => setEditing({ ...sel })}>Edit</button></div>
              <div className="stat-inline" style={{ marginBottom: 14 }}>
                <div><div className="v num">{fmtPKR(balanceOf(sel))}</div><div className="l">Balance Due</div></div>
                <div><div className="v num">{selSales.length}</div><div className="l">Invoices</div></div>
                <div><div className="v num">{fmtPKR(selSales.reduce((a, s) => a + s.total, 0))}</div><div className="l">Lifetime Sales</div></div>
                <div><div className="v num">{sel.points}</div><div className="l">Loyalty Points</div></div>
              </div>
              <p className="small muted" style={{ lineHeight: 1.7 }}>{sel.phone} · {sel.email}<br />{sel.address}<br />Credit limit: <b>{fmtPKR(sel.creditLimit)}</b> — enforced at POS checkout.</p>
              <h3 style={{ margin: '16px 0 8px' }}>Purchase History</h3>
              {selSales.slice(0, 8).map(s => (
                <div className="list-row" key={s.id}><div><b>{s.number}</b> <span className="small muted">{s.date}</span></div><span className="num" style={{ fontWeight: 700 }}>{fmtPKR(s.total)}{s.balanceDue ? <span style={{ color: 'var(--danger)' }}> · due {fmtPKR(s.balanceDue)}</span> : ''}</span></div>
              ))}
              {!selSales.length && <p className="small muted">No purchases yet.</p>}
              <h3 style={{ margin: '16px 0 8px' }}>Installments</h3>
              {db.installments.filter(i => i.customerId === sel.id).map(i => (
                <div className="list-row" key={i.id}><div><b>{i.number}</b> · {i.productName}</div><span className="num">{fmtPKR(i.monthly)}/mo · {i.status}</span></div>
              ))}
            </>
          ) : (
            <div className="empty">Select a customer to see their ledger, purchase history and installments.</div>
          )}
        </div>
      </div>

      {editing && (
        <Modal title={editing.id ? 'Edit Customer' : 'Add Customer'} onClose={() => setEditing(null)} foot={<><button className="btn" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary" onClick={save} disabled={!editing.name.trim()}>Save Customer</button></>}>
          <div className="form-grid">
            <Field label="Full name *"><input className="inp" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="Group"><select className="inp" value={editing.group} onChange={e => setEditing({ ...editing, group: e.target.value })}><option>Retail</option><option>Wholesale</option><option>Dealer</option></select></Field>
            <Field label="Phone"><input className="inp" value={editing.phone} onChange={e => setEditing({ ...editing, phone: e.target.value })} /></Field>
            <Field label="Email"><input className="inp" value={editing.email} onChange={e => setEditing({ ...editing, email: e.target.value })} /></Field>
            <Field label="Credit limit (PKR)"><input className="inp num" type="number" min="0" value={editing.creditLimit || ''} onChange={e => setEditing({ ...editing, creditLimit: num(e.target.value) })} /></Field>
            <Field label="Address"><input className="inp" value={editing.address} onChange={e => setEditing({ ...editing, address: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
