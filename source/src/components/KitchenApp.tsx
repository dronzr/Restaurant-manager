'use client';
import { useState } from 'react';
import { StaffGate, api, signOut, useNow, useToast } from './client';
import { SoundButton, useAlertOn, useSound, useWakeLock } from './alerts';
import { STATIONS, mmss, stationName, type Order, type Role } from '@/lib/shared';

type Data = { me: { name: string; role: Role }; restaurant: { name: string }; topics: string[]; orders: (Order & { table_number: number })[] };

export default function KitchenApp({ slug }: { slug: string }) {
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/kitchen`} poll={10000}>{(d, reload) => <Board slug={slug} d={d} reload={reload} />}</StaffGate>;
}

function Board({ slug, d, reload }: { slug: string; d: Data; reload: () => Promise<void> }) {
  const now = useNow(1000);
  const toast = useToast();
  const [station, setStation] = useState('all');
  const [busy, setBusy] = useState('');
  const act = async (action: 'start' | 'ready', orderId: string, st: string) => {
    const k = action + orderId + st; if (busy) return; setBusy(k);
    try { await api(`/api/r/${slug}/kitchen`, { action, orderId, station: st }); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(''); }
  };
  const used = Object.keys(STATIONS).filter(k => d.orders.some(o => o.items.some(i => i.station === k)));
  const keys = station === 'all' ? Object.keys(STATIONS) : [station];
  const open = (k: string) => d.orders.filter(o => o.items.some(i => i.station === k && (i.status === 'new' || i.status === 'cooking'))).length;
  const toCook: Record<string, number> = {};
  d.orders.forEach(o => o.items.forEach(i => { if ((i.status === 'new' || i.status === 'cooking') && keys.includes(i.station)) toCook[i.name] = (toCook[i.name] || 0) + i.qty; }));
  const tickets = d.orders.flatMap(o => keys.map(k => ({ o, k, its: o.items.filter(i => i.station === k && (i.status === 'new' || i.status === 'cooking')) }))).filter(t => t.its.length);
  const pickup = d.orders.map(o => ({ o, rd: o.items.filter(i => i.status === 'ready' && keys.includes(i.station)) })).filter(t => t.rd.length);
  const sound = useSound();
  useWakeLock();
  useAlertOn(tickets.map(t => t.o.id + t.k), sound.on, 'New ticket', n => `${n} new kitchen ticket${n > 1 ? 's' : ''}`);
  const print = (o: Data['orders'][number], k: string, its: Data['orders'][number]['items']) => printTicket(d.restaurant.name, o, k, its);
  return <div className="kds">
    <div className="row wrap" style={{ gap: 10 }}>
      <span className="hf" style={{ fontSize: 20, fontWeight: 800, marginRight: 6 }}>Kitchen</span>
      <button className={`kchip ${station === 'all' ? 'on' : ''}`} onClick={() => setStation('all')}>All stations</button>
      {(used.length ? used : Object.keys(STATIONS)).map(k => <button key={k} className={`kchip ${station === k ? 'on' : ''}`} onClick={() => setStation(k)}>{STATIONS[k].name} · {open(k)}</button>)}
      <span style={{ marginLeft: 'auto' }}><SoundButton s={sound} dark /></span>
      <span className="sm hide-s" style={{ color: '#B9BEC7' }}>{d.me.name} · <a href={`?r=${slug}&v=staff`} style={{ color: '#B9BEC7' }}>Floor</a> · <button style={{ color: '#B9BEC7', textDecoration: 'underline' }} onClick={() => signOut(slug)}>Sign out</button></span>
    </div>
    <div className="row wrap" style={{ background: 'var(--k2)', borderRadius: 12, padding: '10px 14px', gap: 14 }}><span className="xs b" style={{ color: '#B9BEC7', letterSpacing: 1 }}>TO COOK</span>
      {Object.keys(toCook).length ? Object.entries(toCook).map(([n, q]) => <span key={n}><b>{q}</b> {n}</span>) : <span style={{ color: '#B9BEC7' }}>Nothing right now</span>}</div>
    <div className="kgrid">{tickets.map(({ o, k, its }) => {
      const ms = now - Date.parse(o.confirmed_at || o.created_at), target = STATIONS[k]?.target * 60000 || 600000;
      const lvl = ms > target ? 'late' : ms > target * 0.6 ? 'warn' : 'ok', started = its.every(i => i.status === 'cooking');
      return <div key={o.id + k} className="ticket" data-lvl={lvl}>
        <div className="th"><span>Table {o.table_number}{o.number ? <span style={{ opacity: .8, fontWeight: 600 }}> · #{o.number}</span> : null}</span><span className="row" style={{ gap: 8 }}>{mmss(ms)}<button aria-label={`Print ticket for table ${o.table_number}`} onClick={() => print(o, k, its)} style={{ display: 'flex' }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z" /></svg></button></span></div>
        <div className="tb">
          {its.map(i => <div key={i.id} className="col" style={{ gap: 4 }}><span className="it"><b>{i.qty}×</b> {i.name}{i.portion === 'half' ? ' · Half' : ''}</span>
            {(i.spice_pref || i.note) && <span className="pill r" style={{ alignSelf: 'flex-start', fontSize: 13 }}>{[i.spice_pref.toUpperCase(), i.note].filter(Boolean).join(' · ')}</span>}</div>)}
          <span className="sm mut">{stationName(k)} · {o.guest_name} · {started ? 'cooking' : 'new'} · {STATIONS[k]?.target} min target</span>
          {started ? <button className="btn pri full" disabled={!!busy} onClick={() => act('ready', o.id, k)}>Mark ready</button> : <button className="btn dark full" disabled={!!busy} onClick={() => act('start', o.id, k)}>Start cooking</button>}
        </div></div>; })}
      {!tickets.length && <div style={{ color: '#B9BEC7', padding: '40px 0' }}>No tickets. New orders appear here as soon as a waiter sends them.</div>}</div>
    <div className="row wrap between sm" style={{ marginTop: 'auto', color: '#B9BEC7', gap: 14 }}>
      <span className="row wrap" style={{ gap: 14 }}>{[['#0E7A5A', 'On time'], ['#F5A524', 'Past 60% of target'], ['#D93F3F', 'Late']].map(([c, l]) => <span key={l} className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: c }} />{l}</span>)}</span>
      {pickup.length > 0 && <span>Ready for pickup: {pickup.map(p => `Table ${p.o.table_number} · ${p.rd.map(i => `${i.qty}× ${i.name}`).join(', ')}`).join(' | ')}</span>}
    </div>
    {toast.node}
  </div>;
}

// A kitchen ticket sized for an 80 mm receipt printer (or any printer), opened in its own small window.
function printTicket(name: string, o: Data['orders'][number], k: string, its: Data['orders'][number]['items']) {
  const esc = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const w = window.open('', '_blank', 'width=360,height=600');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>Ticket</title><style>body{font-family:ui-monospace,monospace;width:72mm;margin:0 auto;padding:8px;font-size:14px}h1{font-size:22px;margin:4px 0}.i{font-size:18px;font-weight:700;margin:8px 0 2px}.n{border:1px solid #000;padding:2px 6px;display:inline-block;margin:2px 0}hr{border:0;border-top:1px dashed #000}@page{margin:4mm}</style></head><body>
<div>${esc(name)}</div><h1>Table ${o.table_number}${o.number ? ' · #' + o.number : ''}</h1><div>${esc(STATIONS[k]?.name || k)} · ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${esc(o.guest_name)}</div><hr>
${its.map(i => `<div class="i">${i.qty} × ${esc(i.name)}${i.portion === 'half' ? ' (HALF)' : ''}</div>${i.spice_pref || i.note ? `<div class="n">${esc([i.spice_pref.toUpperCase(), i.note].filter(Boolean).join(' · '))}</div>` : ''}`).join('')}
<hr></body></html>`);
  w.document.close();
  w.focus(); w.print(); setTimeout(() => w.close(), 500);
}
