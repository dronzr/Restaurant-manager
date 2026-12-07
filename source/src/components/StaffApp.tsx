'use client';
import { useState } from 'react';
import { StaffGate, api, useNow, useToast } from './client';
import { mins, rs, stationName, type Order, type Role } from '@/lib/shared';

type TableView = { id: string; number: number; seats: number; state: string; session: null | { id: string; party: number; code: string; failed: number; locked: boolean; openedAt: string; total: number; paid: number; guests: { id: string; name: string; color: string }[] } };
type Data = {
  me: { name: string; role: Role }; restaurant: { name: string }; topics: string[]; tables: TableView[];
  alerts: { id: string; kind: string; message: string; created_at: string; table: number; locked: boolean; table_id: string | null }[];
  calls: { id: string; table: number; reason: string; created_at: string; ack_by: string | null; name: string }[];
  pending: Order[]; ready: Order[]; cash: { id: string; table: number; name: string; amount: number; tip: number }[];
  stock: { id: string; name: string; category: string; station: string; sold_out: boolean }[];
};
const STATE: Record<string, [string, string]> = { free: ['Free', '#8C7A68'], seated: ['Seated', '#E8D7B7'], ordering: ['New order', '#E8D7B7'], waiting: ['Food coming', '#C9A27A'], eating: ['Eating', '#7FA585'], help: ['Needs help', '#E0604B'], bill: ['Bill', '#E4B343'], paid: ['Paid', '#4F8A5B'] };

export default function StaffApp({ slug }: { slug: string }) {
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/staff`} title="Staff login" current="staff">{(d, reload) => <Floor slug={slug} d={d} reload={reload} />}</StaffGate>;
}

function Floor({ slug, d, reload }: { slug: string; d: Data; reload: () => Promise<void> }) {
  const now = useNow(15000);
  const toast = useToast();
  const [tab, setTab] = useState<'floor' | 'stock'>('floor');
  const [sel, setSel] = useState<string | null>(null);
  const [party, setParty] = useState(2);
  const [closeArm, setCloseArm] = useState<string | null>(null);
  const act = async (body: Record<string, unknown>, msg?: string) => { try { await api(`/api/r/${slug}/staff`, body); if (msg) toast.show(msg); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); } };
  const ago = (iso: string) => mins(now - Date.parse(iso)) + ' ago';
  const selT = d.tables.find(t => t.id === sel) || d.tables[0];
  const queue = d.alerts.length + d.calls.length + d.pending.length + d.ready.length + d.cash.length;

  return <section className="p-staff"><div className="tablet">
    <div className="th"><div className="row" style={{ gap: 12 }}><h2>Floor</h2>{queue > 0 && <span className="badge" style={{ background: '#5A2A20', color: 'var(--acc2)' }}>{queue} need{queue === 1 ? 's' : ''} you</span>}</div>
      <div className="tabsd"><button className={tab === 'floor' ? 'on' : ''} onClick={() => setTab('floor')}>Floor</button><button className={tab === 'stock' ? 'on' : ''} onClick={() => setTab('stock')}>Menu stock</button></div></div>
    <div className="sbody">{tab === 'stock' ? (
      <div className="floor"><h3 style={{ fontSize: 17 }}>Menu stock</h3><span className="dm">Mark a dish sold out and it greys out on every guest&apos;s phone at once.</span>
        <div className="list">{d.stock.map(m => <div key={m.id} className="li"><span className="col" style={{ gap: 2 }}><b>{m.name}</b><span className="dm">{m.category} · {stationName(m.station)}</span></span><button className={`tog ${m.sold_out ? 'off' : 'on'}`} onClick={() => act({ action: 'stock', itemId: m.id, soldOut: !m.sold_out })}>{m.sold_out ? 'Sold out' : 'Available'}</button></div>)}</div></div>
    ) : (<>
      <div className="queue"><span className="dlbl">Needs you · {queue}</span>
        {d.alerts.map(a => <div key={a.id} className="dcard alert"><div className="row between"><b>{a.kind === 'review' ? 'Unhappy guest' : 'Security'}{a.table ? ` · Table ${a.table}` : ''}</b><span className="dm">{ago(a.created_at)}</span></div><span className="dm" style={{ color: '#F3C9BF' }}>{a.message}</span>
          <div className="row">{a.kind === 'security' && a.locked && <button className="dbtn lt" onClick={() => { const s = d.tables.find(t => t.id === a.table_id)?.session; if (s) act({ action: 'unlock', sessionId: s.id }, 'Joining unlocked'); }}>Unlock joining</button>}<button className="dbtn ln" onClick={() => act({ action: 'dismiss', alertId: a.id })}>Dismiss</button></div></div>)}
        {d.calls.map(c => <div key={c.id} className="dcard hot"><div className="row between wrapr"><div className="col" style={{ gap: 2 }}><b style={{ fontSize: 16 }}>Table {c.table} · Call waiter</b><span style={{ color: 'var(--acc2)', fontSize: 13 }}>{c.name}: {c.reason} · {ago(c.created_at)}</span></div>
          {c.ack_by ? <button className="dbtn ok" onClick={() => act({ action: 'callDone', callId: c.id })}>Done</button> : <button className="dbtn pri" onClick={() => act({ action: 'callAck', callId: c.id })}>On my way</button>}</div></div>)}
        {d.pending.map(o => <div key={o.id} className="dcard new"><div className="row between"><b style={{ fontSize: 16 }}>Table {o.table_number} · New order</b><span className="dm">{o.guest_name} · {ago(o.created_at)}</span></div>
          <div className="col" style={{ gap: 4 }}>{o.items.map(i => <div key={i.id}><div className="row between" style={{ fontSize: 14, color: '#EADFCB' }}><span>{i.name}{i.portion === 'half' ? ' (Half)' : ''}{i.spice_pref ? ` · ${i.spice_pref}` : ''}</span><span>×{i.qty}</span></div>{i.note && <span style={{ fontSize: 12, color: 'var(--acc2)' }}>Note: {i.note}</span>}</div>)}</div>
          <div className="dm">{o.items.reduce((s, i) => s + i.qty, 0)} items · <b style={{ color: '#fff' }}>{rs(o.items.reduce((s, i) => s + i.qty * i.unit_price, 0))}</b></div>
          <div className="row"><button className="dbtn ln" onClick={() => act({ action: 'reject', orderId: o.id })}>Reject</button><button className="dbtn pri" style={{ flex: 1 }} onClick={() => act({ action: 'confirm', orderId: o.id })}>Send to kitchen →</button></div></div>)}
        {d.ready.map(o => { const its = o.items.filter(i => i.status === 'ready'); return <div key={o.id} className="dcard"><div className="row between wrapr"><div className="col" style={{ gap: 2 }}><b style={{ fontSize: 16 }}>Table {o.table_number} · Food ready</b><span className="dm">{its.map(i => `${i.qty}× ${i.name}`).join(', ')} · pick up at {[...new Set(its.map(i => stationName(i.station)))].join(', ')}</span></div><button className="dbtn ok" onClick={() => act({ action: 'served', orderId: o.id })}>Served</button></div></div>; })}
        {d.cash.map(p => <div key={p.id} className="dcard"><div className="row between wrapr"><div className="col" style={{ gap: 2 }}><b style={{ fontSize: 16 }}>Table {p.table} · Collect cash</b><span className="dm">{p.name} · {rs(p.amount + p.tip)}{p.tip ? ` incl. ${rs(p.tip)} tip` : ''}</span></div><button className="dbtn ok" onClick={() => act({ action: 'cashOk', paymentId: p.id })}>Collected</button></div></div>)}
        {queue === 0 && <div className="dcard"><span className="dm">All caught up. New orders, calls and alerts appear here instantly.</span></div>}
      </div>
      <div className="floor"><div className="row between wrapr"><h3 style={{ fontSize: 17 }}>Floor map</h3><div className="legend">{Object.entries(STATE).filter(([k]) => k !== 'ordering').map(([k, [l, c]]) => <span key={k} className="row" style={{ gap: 5 }}><span className="dot" style={{ background: c }} />{l}</span>)}</div></div>
        <div className="map">{d.tables.map(t => { const [l, c] = STATE[t.state] || STATE.free; return <button key={t.id} className={`tb ${selT?.id === t.id ? 'sel' : ''}`} style={{ borderColor: c }} aria-pressed={selT?.id === t.id} onClick={() => { setSel(t.id); setCloseArm(null); }}><b>{t.number}</b><span style={{ fontSize: 12, color: c }}>{l}</span><span style={{ fontSize: 11, color: 'var(--dkm)' }}>{t.session ? `${t.session.guests.length}/${t.session.party} on app` : `${t.seats} seats`}</span></button>; })}</div>
        {selT && (!selT.session ? (
          <div className="panel"><div className="row between"><b style={{ fontSize: 18 }}>Table {selT.number}</b><span className="dm">Free · {selT.seats} seats</span></div>
            <div className="row between wrapr"><div className="step"><span className="dm">Guests</span><button onClick={() => setParty(Math.max(1, party - 1))} aria-label="Fewer guests">−</button><b style={{ fontSize: 18, minWidth: 22, textAlign: 'center' }}>{party}</b><button onClick={() => setParty(Math.min(30, party + 1))} aria-label="More guests">+</button></div>
              <button className="dbtn pri" onClick={() => act({ action: 'seat', tableId: selT.id, party }, `Table ${selT.number} is open. Tell the guests the code.`)}>Seat guests</button></div>
            <span className="dm">Seating the table opens it for ordering and makes a new table code.</span></div>
        ) : (() => { const s = selT.session; const [l, c] = STATE[selT.state] || STATE.free; return (
          <div className="panel"><div className="row between wrapr"><b style={{ fontSize: 18 }}>Table {selT.number} · <span style={{ color: c }}>{l}</span></b><span className="dm">Seated {ago(s.openedAt)}</span></div>
            <div className="row between wrapr" style={{ gap: 12, background: 'var(--dk)', borderRadius: 14, padding: '12px 14px' }}><div className="col" style={{ gap: 2 }}><span className="dlbl">Table code · tell your guests</span><span className="bigcode">{s.code}</span></div><button className="dbtn ln" onClick={() => act({ action: 'newCode', sessionId: s.id }, 'New code made. Guests already joined stay in.')}>New code</button></div>
            {s.locked ? <div className="row between" style={{ background: '#4A1E18', borderRadius: 12, padding: '10px 12px' }}><span style={{ color: '#F3C9BF', fontSize: 13 }}>Joining is locked after {s.failed} wrong codes.</span><button className="dbtn lt" onClick={() => act({ action: 'unlock', sessionId: s.id })}>Unlock</button></div> : s.failed > 0 && <span className="dm">{s.failed} wrong code attempt{s.failed > 1 ? 's' : ''} so far.</span>}
            <div className="col" style={{ gap: 6 }}><span className="dlbl">On the app ({s.guests.length} of {s.party})</span>{s.guests.length ? s.guests.map(g => <div key={g.id} className="row between"><span className="row" style={{ gap: 8 }}><span className="av" style={{ background: g.color, borderColor: 'var(--dk2)' }}>{(g.name[0] || '?').toUpperCase()}</span>{g.name}</span><button className="dbtn ln" style={{ height: 34 }} onClick={() => act({ action: 'kick', guestId: g.id })}>Remove</button></div>) : <span className="dm">Nobody has joined yet.</span>}
              {s.guests.length > s.party && <span style={{ color: 'var(--acc2)', fontSize: 13 }}>More phones than guests seated. Check the table.</span>}</div>
            <div className="row between"><span className="dm">Bill {rs(s.total)} · paid {rs(s.paid)}</span><span style={{ fontWeight: 700 }}>{s.total - s.paid > 0 ? `${rs(s.total - s.paid)} left` : s.total ? 'Fully paid' : ''}</span></div>
            <div className="row wrapr">{closeArm === s.id ? <><span style={{ color: 'var(--acc2)', fontSize: 13, flex: 1 }}>{s.total - s.paid > 0 ? `${rs(s.total - s.paid)} is still unpaid. ` : ''}Close the table?</span><button className="dbtn ln" onClick={() => setCloseArm(null)}>Cancel</button><button className="dbtn pri" onClick={() => { setCloseArm(null); act({ action: 'close', sessionId: s.id }, `Table ${selT.number} closed. Its old code no longer works.`); }}>Yes, close</button></>
              : <button className="dbtn lt" onClick={() => setCloseArm(s.id)}>Close table</button>}</div></div>); })())}
      </div></>)}
    </div></div>{toast.node}</section>;
}
