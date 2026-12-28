import React, { useId, useState } from 'react';
import { useUnsavedGuard } from '../lib/runtime';

/* Inline SVG icon set (stroke style, consistent 24px grid) — no emoji, no external libs */
const P: Record<string, string[]> = {
  dashboard: ['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  box: ['M21 8l-9-5-9 5v8l9 5 9-5V8z', 'M3 8l9 5 9-5', 'M12 13v8'],
  warehouse: ['M3 21V9l9-5 9 5v12', 'M7 21v-8h10v8', 'M7 17h10'],
  cart: ['M2 3h3l2.6 12.4a2 2 0 002 1.6h8.9a2 2 0 002-1.6L22 7H6', 'M9 21a1 1 0 100-2 1 1 0 000 2z', 'M18 21a1 1 0 100-2 1 1 0 000 2z'],
  truck: ['M1 4h13v12H1z', 'M14 10h4l3 3v3h-7z', 'M6 20a2 2 0 100-4 2 2 0 000 4z', 'M17 20a2 2 0 100-4 2 2 0 000 4z'],
  users: ['M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2', 'M9 11a4 4 0 100-8 4 4 0 000 8z', 'M23 21v-2a4 4 0 00-3-3.87', 'M16 3.13a4 4 0 010 7.75'],
  wrench: ['M14.7 6.3a4.5 4.5 0 00-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 006-6l-3 3-2.5-.5L11.7 9.3l3-3z'],
  scan: ['M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2', 'M7 12h10'],
  calendar: ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4M16 3v4'],
  swap: ['M17 3l4 4-4 4', 'M21 7H8', 'M7 21l-4-4 4-4', 'M3 17h13'],
  book: ['M4 19.5A2.5 2.5 0 016.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z'],
  chart: ['M3 3v18h18', 'M7 15l4-5 3 3 5-7'],
  briefcase: ['M2 7h20v14H2z', 'M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2', 'M2 13h20'],
  building: ['M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16', 'M16 9h4v12', 'M2 21h20', 'M8 7h2M8 11h2M8 15h2M12 7h0M12 11h0M12 15h0'],
  settings: ['M12 15a3 3 0 100-6 3 3 0 000 6z', 'M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z'],
  search: ['M11 19a8 8 0 100-16 8 8 0 000 16z', 'M21 21l-4.3-4.3'],
  plus: ['M12 5v14M5 12h14'],
  logout: ['M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  eye: ['M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z', 'M12 15a3 3 0 100-6 3 3 0 000 6z'],
  phone: ['M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.13.96.36 1.9.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0122 16.92z'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  alert: ['M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z', 'M12 9v4M12 17h.01'],
  check: ['M20 6L9 17l-5-5'],
  printer: ['M6 9V3h12v6', 'M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2', 'M6 14h12v7H6z'],
  download: ['M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  x: ['M18 6L6 18M6 6l12 12'],
};
export function Icon({ name, size = 19 }: { name: string; size?: number }) {
  const paths = P[name] || P.box;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

export function Badge({ tone = 'grey', children }: { tone?: string; children: React.ReactNode }) {
  return <span className={'badge b-' + tone}>{children}</span>;
}
export function statusTone(s: string): string {
  const v = (s || '').toLowerCase();
  if (['completed', 'received', 'delivered', 'paid', 'approved', 'available', 'active', 'ready', 'closed'].includes(v)) return 'green';
  if (['credit', 'partial', 'pending', 'reserved', 'in progress', 'in-progress', 'overdue', 'held'].includes(v)) return v === 'overdue' ? 'red' : 'amber';
  if (['returned', 'damaged', 'cancelled', 'blocked', 'sold'].includes(v)) return v === 'sold' ? 'dark' : 'red';
  return 'grey';
}

export function Modal({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: React.ReactNode; foot?: React.ReactNode; wide?: boolean }) {
  const modalId = useId();
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(`modal-${modalId}`, dirty, `Unsaved changes in "${title}"`);
  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        <div className="modal-head"><h2>{title}</h2><button className="x-btn" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body" onInput={() => { if (!dirty) setDirty(true); }}>{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, span }: { label: string; children: React.ReactNode; span?: boolean }) {
  return <label className="field" style={span ? { gridColumn: '1 / -1' } : undefined}><span>{label}</span>{children}</label>;
}

export function PageHead({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1></div>
      {actions && <div className="toolbar">{actions}</div>}
    </div>
  );
}
