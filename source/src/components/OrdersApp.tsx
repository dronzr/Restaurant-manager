'use client';
import { useMemo, useState } from 'react';
import { StaffGate, StaffTop, api, useNow, useToast } from './client';
import { Icon, TBadge } from './ui';
import { SoundButton, useAlertOn, useSound } from './alerts';
import { clock, rs, stationName, type Role } from '@/lib/shared';

type Line = { id: string; name: string; qty: number; portion: string; spice: string; note: string; station: string; status: string; price: number };
type Row = { id: string; number: number | null; table: number; open: boolean; session_id: string; guest: string; status: 'pending' | 'confirmed' | 'rejected'; stage: string; reject_reason: string | null; created_at: string; confirmed_at: string | null; total: number; items: Line[] };
type Data = { me: { name: string; role: Role }; restaurant: { name: string }; topics: string[]; orders: Row[]; from: string; to: string };

const STAGES: [string, string, string][] = [
  ['all', 'All', ''], ['pending', 'Waiting for staff', '#B7791F'], ['queued', 'Queued', '#5F6672'], ['cooking', 'Cooking', '#B7791F'],
  ['ready', 'Ready', '#0E7A5A'], ['served', 'Served', '#2F6FDB'], ['rejected', 'Rejected', '#D93F3F'],
];
const RANGES: [string, string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', '7 days'], ['month', '30 days']];

// Every order in one list: filter by stage, search by table, dish or guest, and act on it.
export default function OrdersApp({ slug }: { slug: string }) {
  const [range, setRange] = useState('today');
  const tz = new Date().getTimezoneOffset();
  return <StaffGate<Data> slug={slug} url={`/api/r/${slug}/orders?range=${range}&tz=${tz}`} poll={15000}>{(d, reload) => <>
    <StaffTop slug={slug} me={d.me} name={d.restaurant.name} current="orders" />
    <Orders slug={slug} d={d} reload={reload} range={range} setRange={setRange} />
  </>}</StaffGate>;
}

function Orders({ slug, d, reload, range, setRange }: { slug: string; d: Data; reload: () => Promise<void>; range: string; setRange: (r: string) => void }) {
  const now = useNow(30000);
  const toast = useToast();
  const sound = useSound();
  const [stage, setStage] = useState('all'), [q, setQ] = useState(''), [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState('');
  useAlertOn(d.orders.filter(o => o.status === 'pending').map(o => o.id), sound.on, 'New order', n => `${n} new order${n > 1 ? 's' : ''} to check`);
  const counts = useMemo(() => { const c: Record<string, number> = { all: d.orders.length }; d.orders.forEach(o => { const k = o.status === 'confirmed' ? o.stage : o.status; c[k] = (c[k] || 0) + 1; }); return c; }, [d.orders]);
  const needle = q.trim().toLowerCase();
  const list = d.orders.filter(o => (stage === 'all' || (o.status === 'confirmed' ? o.stage : o.status) === stage)
    && (!needle || String(o.table) === needle.replace(/^t(able)?\s*/, '') || String(o.number) === needle.replace(/^#/, '') || o.guest.toLowerCase().includes(needle) || o.items.some(i => i.name.toLowerCase().includes(needle))));
  const money = list.filter(o => o.status === 'confirmed').reduce((s, o) => s + o.total, 0);
  const canAct = d.me.role !== 'kitchen';
  const act = async (body: Record<string, unknown>, msg: string) => {
    const k = JSON.stringify(body); if (busy) return; setBusy(k);
    try { await api(`/api/r/${slug}/staff`, body); toast.show(msg); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(''); }
  };
  const ago = (iso: string) => { const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : clock(iso); };
  const tag = (o: Row) => { const k = o.status === 'confirmed' ? o.stage : o.status; const s = STAGES.find(x => x[0] === k)!; return <span className="pill" style={{ background: s[2] + '18', color: s[2] }}>{s[1]}</span>; };
  return <div className="page col" style={{ gap: 16 }}>
    <div className="row wrap between" style={{ gap: 12 }}>
      <div className="col" style={{ gap: 2 }}><h1 className="h1">All orders</h1><span className="sm mut">{list.length} order{list.length === 1 ? '' : 's'} · {rs(money)} confirmed{range === 'today' ? ' today' : ''}</span></div>
      <div className="row wrap" style={{ gap: 8 }}>
        {d.me.role === 'manager' && <div className="seg" style={{ width: 'auto' }}>{RANGES.map(([k, l]) => <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>{l}</button>)}</div>}
        <SoundButton s={sound} />
      </div>
    </div>
    <div className="row wrap" style={{ gap: 8 }}>
      <label className="row in" style={{ width: 280, gap: 8 }}><Icon n="search" s={18} c="#5F6672" /><input aria-label="Search orders" placeholder="Table, order number, dish or guest" value={q} onChange={e => setQ(e.target.value)} style={{ border: 0, outline: 0, background: 'none', width: '100%' }} /></label>
      {STAGES.map(([k, l]) => <button key={k} className={`chip ${stage === k ? 'on' : ''}`} onClick={() => setStage(k)}>{l}{counts[k] ? ` · ${counts[k]}` : ''}</button>)}
    </div>
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {!list.length && <div className="col center" style={{ padding: 40, gap: 6 }}><Icon n="receipt" s={28} c="#5F6672" /><b>No orders here</b><span className="sm mut">{d.orders.length ? 'Try another filter or search.' : 'Orders show up here as soon as guests place them.'}</span></div>}
      {list.map(o => {
        const isOpen = open === o.id;
        return <div key={o.id} className="orow" data-open={isOpen}>
          <button className="row ohead" onClick={() => setOpen(isOpen ? null : o.id)} aria-expanded={isOpen}>
            <TBadge n={o.table} c={o.open ? '#0E7A5A' : '#5F6672'} s={40} />
            <span className="col grow" style={{ gap: 1, textAlign: 'left' }}><b>{o.number ? `#${o.number} · ` : ''}{o.items.reduce((s, i) => s + i.qty, 0)} items · {rs(o.total)}</b><span className="sm mut ell">{o.guest} · {ago(o.created_at)} · {o.items.map(i => `${i.qty}× ${i.name}`).join(', ')}</span></span>
            {tag(o)}<Icon n={isOpen ? 'chevU' : 'chevD'} s={18} c="#5F6672" />
          </button>
          {isOpen && <div className="col obody" style={{ gap: 10 }}>
            {o.items.map(i => <div key={i.id} className="row between sm" style={{ gap: 12 }}>
              <span className="col" style={{ gap: 2 }}><b>{i.qty}× {i.name}{i.portion === 'half' ? ' · Half' : ''}</b><span className="xs mut">{stationName(i.station)}{i.spice ? ` · ${i.spice}` : ''}{i.note ? ` · “${i.note}”` : ''}</span></span>
              <span className="row" style={{ gap: 10 }}><span className="xs mut">{o.status === 'confirmed' ? ({ new: 'Queued', cooking: 'Cooking', ready: 'Ready', served: 'Served' } as Record<string, string>)[i.status] : ''}</span><span>{rs(i.price * i.qty)}</span></span></div>)}
            {o.reject_reason && <div className="note r">Rejected: {o.reject_reason}</div>}
            <div className="row wrap between xs mut" style={{ gap: 8 }}><span>Placed {clock(o.created_at)}{o.confirmed_at ? ` · sent to kitchen ${clock(o.confirmed_at)}` : ''}</span>
              {canAct && o.open && <span className="row" style={{ gap: 8 }}>
                {o.status === 'pending' && <><button className="btn danger sm" disabled={!!busy} onClick={() => act({ action: 'reject', orderId: o.id }, 'Order rejected')}>Reject</button><button className="btn pri sm" disabled={!!busy} onClick={() => act({ action: 'confirm', orderId: o.id }, 'Sent to the kitchen')}>Send to kitchen</button></>}
                {o.status === 'confirmed' && o.stage === 'ready' && <button className="btn dark sm" disabled={!!busy} onClick={() => act({ action: 'served', orderId: o.id }, 'Marked as served')}>Served</button>}
              </span>}</div>
          </div>}
        </div>;
      })}
    </div>
    {toast.node}
  </div>;
}
