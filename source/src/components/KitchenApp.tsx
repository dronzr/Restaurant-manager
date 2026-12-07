'use client';
import { useState } from 'react';
import { StaffGate, api, useNow, useToast } from './client';
import { STATIONS, mmss, type Order, type Role } from '@/lib/shared';

type Data = { me: { name: string; role: Role }; restaurant: { name: string }; topics: string[]; orders: (Order & { table_number: number })[] };

export default function KitchenApp({ slug }: { slug: string }) {
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/kitchen`} title="Kitchen login" current="kitchen" poll={10000}>{(d, reload) => <Board slug={slug} d={d} reload={reload} />}</StaffGate>;
}

function Board({ slug, d, reload }: { slug: string; d: Data; reload: () => Promise<void> }) {
  const now = useNow(1000);
  const toast = useToast();
  const [station, setStation] = useState('all');
  const keys = station === 'all' ? Object.keys(STATIONS) : [station];
  const act = async (action: 'start' | 'ready', orderId: string, st: string) => { try { await api(`/api/r/${slug}/kitchen`, { action, orderId, station: st }); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); } };
  const allDay: Record<string, number> = {};
  d.orders.forEach(o => o.items.forEach(i => { if ((i.status === 'new' || i.status === 'cooking') && keys.includes(i.station)) allDay[i.name] = (allDay[i.name] || 0) + i.qty; }));
  return <section className="p-kitchen"><div className="kds">
    <div className="row between wrapr"><div className="row" style={{ gap: 12 }}><b style={{ fontSize: 18, letterSpacing: 2 }}>KITCHEN</b><span className="row" style={{ color: 'var(--bad)', fontWeight: 700, fontSize: 12 }}><span className="dot" style={{ background: 'var(--bad)' }} />LIVE</span></div>
      <div className="row wrapr" style={{ gap: 6 }}><span className="dm">Station:</span>{[['all', 'All'], ...Object.entries(STATIONS).map(([k, v]) => [k, v.name])].map(([k, l]) => <button key={k} className={`dchip ${station === k ? 'on' : ''}`} onClick={() => setStation(k)}>{l}</button>)}</div></div>
    <div className="col" style={{ gap: 6 }}><span className="dlbl">Cook now, all tickets</span><div className="allday">{Object.keys(allDay).length ? Object.entries(allDay).map(([n, q]) => <span key={n}><b>{q}</b> × {n}</span>) : <span className="dm" style={{ background: 'none', padding: 0 }}>Nothing to cook</span>}</div></div>
    <div className="stations">{keys.map(k => {
      const target = STATIONS[k].target * 60000;
      const tickets = d.orders.map(o => ({ o, its: o.items.filter(i => i.station === k && (i.status === 'new' || i.status === 'cooking')) })).filter(t => t.its.length);
      const waiting = d.orders.map(o => ({ o, rd: o.items.filter(i => i.station === k && i.status === 'ready') })).filter(t => t.rd.length);
      return <div key={k} className="stn"><div className="row between"><b style={{ letterSpacing: 1.5 }}>{STATIONS[k].name.toUpperCase()}</b><span className="dm">{tickets.length} open · target {STATIONS[k].target} min</span></div>
        {tickets.length ? tickets.map(({ o, its }) => { const ms = now - Date.parse(o.confirmed_at || o.created_at), lvl = ms > target ? 'late' : ms > target * 0.6 ? 'warn' : 'ok', started = its.every(i => i.status === 'cooking'); return (
          <div key={o.id} className="tk" data-lvl={lvl}><div className="row between"><b style={{ fontSize: 20 }}>Table {o.table_number}</b><span className="tm">{mmss(ms)}</span></div>
            {its.map(i => <div key={i.id} className="col" style={{ gap: 4 }}><span className="it">{i.qty} × {i.name}{i.portion === 'half' ? ' (Half)' : ''}{i.spice_pref ? <> · <b>{i.spice_pref}</b></> : null}</span>{i.note && <span className="nt">{i.note}</span>}</div>)}
            <span className="dm">{o.guest_name} · {started ? 'cooking' : 'not started'}</span>
            {started ? <button className="dbtn ok" onClick={() => act('ready', o.id, k)}>Mark ready</button> : <button className="dbtn lt" onClick={() => act('start', o.id, k)}>Start</button>}</div>); }) : <span className="dm" style={{ padding: '8px 4px' }}>No tickets</span>}
        {waiting.length > 0 && <div className="col" style={{ gap: 4, borderTop: '1px solid var(--dk3)', paddingTop: 8 }}><span className="dlbl">Waiting for pickup</span>{waiting.map(w => <span key={w.o.id} className="dm">Table {w.o.table_number} · {w.rd.map(i => `${i.qty}× ${i.name}`).join(', ')}</span>)}</div>}</div>;
    })}</div>
    <span className="dm">Timer colours: green on time, saffron past 60% of target, red late.</span>
  </div>{toast.node}</section>;
}
