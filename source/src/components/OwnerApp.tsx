'use client';
import { useState } from 'react';
import { StaffGate, api, useToast } from './client';
import { qrDataUrl } from './qr';
import { ALLERGENS, CATEGORY_ORDER, ROLES, STATIONS, SWATCH, mins, rs, spiceLabel, stationName, type MenuItem, type Role } from '@/lib/shared';

type Report = {
  from: number; to: number; sales: number; tips: number; visits: number; guests: number; orders: number; avgBill: number; avgKitchenMs: number; avgRating: number | null;
  byDay: Record<string, number>; dishes: Record<string, { qty: number; revenue: number }>; methods: Record<string, number>;
  history: { id: string; table: number; party: number; opened_at: string; closed_at: string | null; total: number; paid: number; items: { name: string; qty: number; price: number; guest: string }[]; payments: { amount: number; tip: number; method: string; status: string }[]; reviews: { stars: number; comment: string; name: string }[] }[];
};
type Settings = { name: string; tagline: string; wifi_ssid: string; wifi_pass: string; confirm_every: boolean; deal_on: boolean; deal_item_id: string | null; deal_price: number };
type Data = {
  me: { name: string; role: Role; stid: string }; restaurant: { name: string }; topics: string[];
  report?: Report; menu?: MenuItem[]; tables?: { id: string; number: number; seats: number; url: string; seated: boolean }[];
  staff?: { id: string; name: string; role: Role }[]; settings?: Settings;
};
const TABS = [['today', 'Today'], ['reports', 'Reports'], ['menu', 'Menu'], ['tables', 'Tables & QR'], ['staff', 'Staff'], ['settings', 'Settings']] as const;
const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', '7 days'], ['month', '30 days'], ['all', 'All time']] as const;
const DAY = 86400000;
const dayLabel = (t: number) => new Date(t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export default function OwnerApp({ slug }: { slug: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('today');
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('week');
  const tz = typeof window === 'undefined' ? 0 : new Date().getTimezoneOffset();
  const section = tab === 'reports' ? 'reports' : tab;
  const url = `/api/r/${slug}/owner?section=${section}&range=${range}&tz=${tz}`;
  return <StaffGate<Data> slug={slug} url={url} title="Manager login" current="owner" poll={30000}>{(d, reload) => (
    <section className="p-staff"><div className="tablet"><div className="th"><h2>Owner</h2><div className="tabsd">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>
      <div className="sbody"><div className="floor">
        {tab === 'today' && d.report && <ReportView r={d.report} title="Today" />}
        {tab === 'reports' && d.report && <><div className="row between wrapr"><h3 style={{ fontSize: 17 }}>Reports</h3><div className="row wrapr" style={{ gap: 6 }}>{RANGES.map(([k, l]) => <button key={k} className={`dchip ${range === k ? 'on' : ''}`} onClick={() => setRange(k)}>{l}</button>)}</div></div><ReportView r={d.report} full /></>}
        {tab === 'menu' && d.menu && <MenuEditor slug={slug} menu={d.menu} reload={reload} />}
        {tab === 'tables' && d.tables && <Tables slug={slug} tables={d.tables} reload={reload} />}
        {tab === 'staff' && d.staff && <StaffList slug={slug} staff={d.staff} meId={d.me.stid} reload={reload} />}
        {tab === 'settings' && d.settings && <SettingsForm slug={slug} s={d.settings} menu={(d.menu || []) as { id: string; name: string }[]} reload={reload} />}
      </div></div></div></section>)}</StaffGate>;
}

function ReportView({ r, title, full }: { r: Report; title?: string; full?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const toast = useToast();
  const days: number[] = [];
  if (full) { const keys = Object.keys(r.byDay).map(Number); const start = r.from || (keys.length ? Math.min(...keys) : Date.now()); for (let t = start; t < r.to && days.length < 31; t += DAY) days.push(t); }
  const maxDay = Math.max(1, ...Object.values(r.byDay));
  const dayAmount = (t: number) => Object.entries(r.byDay).filter(([k]) => Math.abs(Number(k) - t) < DAY / 2).reduce((s, [, v]) => s + v, 0);
  const dishes = Object.entries(r.dishes).sort((a, b) => b[1].revenue - a[1].revenue);
  const methodTot = Object.values(r.methods).reduce((a, b) => a + b, 0) || 1;
  const copyCsv = () => {
    const rows = [['opened', 'table', 'guests', 'total', 'paid', 'rating'], ...r.history.map(h => [new Date(h.opened_at).toLocaleString('en-IN'), h.table, h.party, h.total, h.paid, h.reviews[0]?.stars ?? ''])];
    const csv = rows.map(x => x.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)).join(',')).join('\n');
    navigator.clipboard?.writeText(csv).then(() => toast.show(`Copied ${rows.length - 1} rows. Paste into a spreadsheet.`), () => toast.show('Could not copy.'));
  };
  return <>
    {title && <h3 style={{ fontSize: 17 }}>{title}</h3>}
    <div className="stats">{([['Sales', rs(r.sales)], ['Tips', rs(r.tips)], ['Table visits', r.visits], ['Guests', r.guests], ['Orders', r.orders], ['Avg bill per table', r.avgBill ? rs(r.avgBill) : '–'], ['Avg kitchen time', r.avgKitchenMs ? mins(r.avgKitchenMs) : '–'], ['Avg rating', r.avgRating ? r.avgRating.toFixed(1) : '–']] as [string, string | number][]).map(([l, v]) => <div key={l} className="stat"><span className="dm">{l}</span><b>{v}</b></div>)}</div>
    {full && <div className="panel"><div className="row between"><span className="dlbl">Sales by day</span><button className="dbtn ln" style={{ height: 34 }} onClick={copyCsv}>Copy history as CSV</button></div>
      {days.map(t => { const v = dayAmount(t); return <div key={t} className="row" style={{ gap: 10 }}><span className="dm" style={{ width: 96, flexShrink: 0 }}>{dayLabel(t)}</span><div style={{ flex: 1 }}><div className="bar" style={{ width: `${Math.max(1, v / maxDay * 100)}%`, background: v ? undefined : 'var(--dk3)' }} /></div><span style={{ width: 80, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rs(v)}</span></div>; })}</div>}
    <div className="grid2" style={{ gap: 14 }}>
      <div className="panel"><span className="dlbl">Sales by dish</span>{dishes.length ? <div className="scroll"><table className="tbl"><thead><tr><th>Dish</th><th className="n">Sold</th><th className="n">Revenue</th></tr></thead><tbody>{dishes.map(([n, v]) => <tr key={n}><td>{n}</td><td className="n">{v.qty}</td><td className="n">{rs(v.revenue)}</td></tr>)}</tbody></table></div> : <span className="dm">No orders in this period.</span>}</div>
      <div className="panel"><span className="dlbl">How guests paid</span>{Object.keys(r.methods).length ? Object.entries(r.methods).sort((a, b) => b[1] - a[1]).map(([m, v]) => <div key={m} className="col" style={{ gap: 4 }}><div className="row between"><span>{m}</span><span>{rs(v)} · {Math.round(v / methodTot * 100)}%</span></div><div className="bar" style={{ width: `${v / methodTot * 100}%`, height: 8 }} /></div>) : <span className="dm">No payments in this period.</span>}</div></div>
    {full && <div className="panel"><span className="dlbl">Order history · table visits</span>{r.history.length ? r.history.map(h => <div key={h.id} style={{ borderBottom: '1px solid var(--dk3)' }}>
      <button className="row between" style={{ width: '100%', padding: '10px 0', textAlign: 'left' }} aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}><span className="col" style={{ gap: 2 }}><b>Table {h.table} · {dayLabel(Date.parse(h.opened_at))}, {new Date(h.opened_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</b><span className="dm">{h.party} guests · {h.closed_at ? mins(Date.parse(h.closed_at) - Date.parse(h.opened_at)) : 'still seated'}{h.reviews.length ? ' · ' + h.reviews.map(x => x.stars + '★').join(' ') : ''}</span></span><span className="col" style={{ gap: 2, textAlign: 'right' }}><b>{rs(h.total)}</b><span className="dm">{h.total && h.paid >= h.total ? 'paid' : `paid ${rs(h.paid)}`}</span></span></button>
      {open === h.id && <div className="col" style={{ gap: 6, background: 'var(--dk)', borderRadius: 12, padding: 12, marginBottom: 10 }}>{h.items.map((i, n) => <div key={n} className="row between"><span>{i.qty} × {i.name} <span className="dm">· {i.guest}</span></span><span>{rs(i.price * i.qty)}</span></div>)}
        <div className="row between" style={{ borderTop: '1px solid var(--dk3)', paddingTop: 6 }}><b>Total</b><b>{rs(h.total)}</b></div>
        {h.payments.map((p, n) => <div key={n} className="row between dm"><span>{p.method}{p.status === 'pending' ? ' (cash not collected)' : ''}</span><span>{rs(p.amount)}{p.tip ? ` + ${rs(p.tip)} tip` : ''}</span></div>)}
        {h.reviews.map((x, n) => <span key={n} className="dm">{'★'.repeat(x.stars)} {x.name}{x.comment ? `: “${x.comment}”` : ''}</span>)}</div>}</div>) : <span className="dm">No table visits in this period.</span>}</div>}
    {toast.node}</>;
}

type Draft = { id: string | null; name: string; description: string; category: string; newCat: string; price_full: string; price_half: string; veg: boolean; spice: number; allergens: string[]; station: string; deal_eligible: boolean; hidden: boolean; photo_url: string | null };
function MenuEditor({ slug, menu, reload }: { slug: string; menu: MenuItem[]; reload: () => Promise<void> }) {
  const [e, setE] = useState<Draft | null>(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [delArm, setDelArm] = useState(false);
  const toast = useToast();
  const cats = [...CATEGORY_ORDER, ...menu.map(m => m.category).filter((c, i, a) => !CATEGORY_ORDER.includes(c) && a.indexOf(c) === i)];
  const edit = (m?: MenuItem) => { setErr(''); setDelArm(false); setE(m ? { id: m.id, name: m.name, description: m.description, category: m.category, newCat: '', price_full: String(m.price_full), price_half: m.price_half ? String(m.price_half) : '', veg: m.veg, spice: m.spice, allergens: [...m.allergens], station: m.station, deal_eligible: m.deal_eligible, hidden: m.hidden, photo_url: m.photo_url } : { id: null, name: '', description: '', category: 'Mains', newCat: '', price_full: '', price_half: '', veg: true, spice: 0, allergens: [], station: 'curry', deal_eligible: false, hidden: false, photo_url: null }); };
  const upload = async (file: File) => {
    try {
      const img = await createImageBitmap(file);
      const S = 640, c = document.createElement('canvas'); c.width = S; c.height = S; const x = c.getContext('2d')!;
      const r = Math.max(S / img.width, S / img.height); x.drawImage(img, (S - img.width * r) / 2, (S - img.height * r) / 2, img.width * r, img.height * r);
      const blob: Blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Could not read that image.')), 'image/jpeg', 0.82));
      const fd = new FormData(); fd.append('file', blob, 'dish.jpg');
      const out = await api<{ url: string }>(`/api/r/${slug}/owner/photo`, fd);
      setE(cur => cur ? { ...cur, photo_url: out.url } : cur);
    } catch (er) { toast.show(er instanceof Error ? er.message : 'Upload failed.'); }
  };
  const saveItem = async () => {
    if (!e) return;
    const category = e.category === '__new' ? e.newCat.trim() : e.category, full = Math.round(Number(e.price_full)), half = e.price_half ? Math.round(Number(e.price_half)) : null;
    if (!e.name.trim()) return setErr('Please give the dish a name.');
    if (!category) return setErr('Please name the new category.');
    if (!(full > 0)) return setErr('Please enter a full price above 0.');
    if (half !== null && !(half > 0 && half < full)) return setErr('The half price must be less than the full price.');
    setBusy(true);
    try { await api(`/api/r/${slug}/owner`, { action: 'saveItem', id: e.id, name: e.name.trim(), description: e.description.trim(), category, price_full: full, price_half: half, veg: e.veg, spice: e.spice, allergens: e.allergens, station: e.station, deal_eligible: e.deal_eligible, hidden: e.hidden, photo_url: e.photo_url }); toast.show(`${e.name.trim()} saved`); setE(null); await reload(); }
    catch (er) { setErr(er instanceof Error ? er.message : 'Could not save.'); } finally { setBusy(false); }
  };
  if (e) return <><div className="row between wrapr"><h3 style={{ fontSize: 17 }}>{e.id ? 'Edit dish' : 'New dish'}</h3><button className="dbtn ln" onClick={() => setE(null)}>Cancel</button></div>
    <div className="panel"><div className="row wrapr" style={{ gap: 16, alignItems: 'flex-start' }}>
      <div className="col" style={{ gap: 8, alignItems: 'center' }}>{e.photo_url ? <img src={e.photo_url} alt="" style={{ width: 120, height: 120, borderRadius: 14, objectFit: 'cover' }} /> : <span className="dm" style={{ width: 120, height: 120, borderRadius: 14, background: 'var(--dk)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>No photo</span>}
        <label className="dbtn ln" style={{ height: 36, cursor: 'pointer' }}>Upload photo<input type="file" accept="image/*" style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} onChange={ev => { const f = ev.target.files?.[0]; if (f) upload(f); }} /></label>
        {e.photo_url && <button className="dbtn ln" style={{ height: 34 }} onClick={() => setE({ ...e, photo_url: null })}>Remove photo</button>}</div>
      <div className="col" style={{ flex: '1 1 280px', gap: 12 }}>
        <label className="col" style={{ gap: 4 }}><span className="dlbl">Name</span><input className="dfield" maxLength={40} value={e.name} onChange={ev => setE({ ...e, name: ev.target.value })} /></label>
        <label className="col" style={{ gap: 4 }}><span className="dlbl">Description</span><textarea className="dfield" maxLength={120} value={e.description} onChange={ev => setE({ ...e, description: ev.target.value })} /></label>
        <div className="grid2">
          <label className="col" style={{ gap: 4 }}><span className="dlbl">Category</span><select className="dfield" value={e.category} onChange={ev => setE({ ...e, category: ev.target.value })}>{cats.map(c => <option key={c} value={c}>{c}</option>)}<option value="__new">New category…</option></select></label>
          <label className="col" style={{ gap: 4 }}><span className="dlbl">Kitchen station</span><select className="dfield" value={e.station} onChange={ev => setE({ ...e, station: ev.target.value })}>{Object.entries(STATIONS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label></div>
        {e.category === '__new' && <label className="col" style={{ gap: 4 }}><span className="dlbl">New category name</span><input className="dfield" maxLength={24} value={e.newCat} onChange={ev => setE({ ...e, newCat: ev.target.value })} /></label>}
        <div className="grid2"><label className="col" style={{ gap: 4 }}><span className="dlbl">Price, full (₹)</span><input className="dfield" inputMode="numeric" value={e.price_full} onChange={ev => setE({ ...e, price_full: ev.target.value.replace(/\D/g, '') })} /></label><label className="col" style={{ gap: 4 }}><span className="dlbl">Price, half (₹, optional)</span><input className="dfield" inputMode="numeric" value={e.price_half} onChange={ev => setE({ ...e, price_half: ev.target.value.replace(/\D/g, '') })} /></label></div>
        <div className="row wrapr" style={{ gap: 6 }}><button className={`dchip ${e.veg ? 'on' : ''}`} onClick={() => setE({ ...e, veg: true })}>Veg</button><button className={`dchip ${!e.veg ? 'on' : ''}`} onClick={() => setE({ ...e, veg: false })}>Non-veg</button></div>
        <div className="row wrapr" style={{ gap: 6 }}>{[0, 1, 2, 3].map(n => <button key={n} className={`dchip ${e.spice === n ? 'on' : ''}`} onClick={() => setE({ ...e, spice: n })}>{spiceLabel(n)}</button>)}</div>
        <div className="row wrapr" style={{ gap: 6 }}>{ALLERGENS.map(a => <button key={a} className={`dchip ${e.allergens.includes(a) ? 'on' : ''}`} onClick={() => setE({ ...e, allergens: e.allergens.includes(a) ? e.allergens.filter(x => x !== a) : [...e.allergens, a] })}>{a}</button>)}</div>
        <div className="row wrapr" style={{ gap: 6 }}><button className={`dchip ${e.deal_eligible ? 'on' : ''}`} onClick={() => setE({ ...e, deal_eligible: !e.deal_eligible })}>Part of the drink deal</button><button className={`dchip ${e.hidden ? 'on' : ''}`} onClick={() => setE({ ...e, hidden: !e.hidden })}>Hide from menu</button></div>
        {err && <span className="err" style={{ color: '#F3C9BF' }} role="alert">{err}</span>}
        <div className="row wrapr"><button className="dbtn pri" disabled={busy} onClick={saveItem}>Save dish</button>
          {e.id && (delArm ? <><button className="dbtn danger" onClick={async () => { await api(`/api/r/${slug}/owner`, { action: 'deleteItem', id: e.id }); setE(null); toast.show('Dish deleted'); await reload(); }}>Yes, delete it</button><button className="dbtn ln" onClick={() => setDelArm(false)}>Keep it</button></> : <button className="dbtn ln" onClick={() => setDelArm(true)}>Delete dish</button>)}</div></div></div></div>{toast.node}</>;
  return <><div className="row between wrapr"><h3 style={{ fontSize: 17 }}>Menu</h3><button className="dbtn pri" onClick={() => edit()}>+ Add dish</button></div>
    {cats.map(c => { const ds = menu.filter(m => m.category === c); if (!ds.length) return null; return <div key={c} className="panel"><span className="dlbl">{c} · {ds.length}</span>{ds.map(m => <div key={m.id} className="li"><span className="row" style={{ gap: 12 }}>{m.photo_url ? <img className="ph" src={m.photo_url} alt="" /> : <span className="ph" style={{ background: SWATCH[m.name.length % SWATCH.length] }} />}<span className="col" style={{ gap: 2 }}><b>{m.name}{m.hidden && <span className="dm"> (hidden)</span>}</b><span className="dm">{m.price_half ? `${rs(m.price_half)} / ` : ''}{rs(m.price_full)} · {stationName(m.station)}{m.deal_eligible ? ' · deal' : ''}{m.sold_out ? ' · sold out' : ''}</span></span></span><button className="dbtn ln" style={{ height: 36 }} onClick={() => edit(m)}>Edit</button></div>)}</div>; })}
    {toast.node}</>;
}

function Tables({ slug, tables, reload }: { slug: string; tables: NonNullable<Data['tables']>; reload: () => Promise<void> }) {
  // QR links point at wherever this site is hosted (GitHub Pages, Netlify, your own domain).
  const here = (u: string) => { try { return location.origin + location.pathname + new URL(u).search; } catch { return u; } };
  tables = tables.map(t => ({ ...t, url: here(t.url) }));
  const [big, setBig] = useState<string | null>(null), [delArm, setDelArm] = useState<string | null>(null);
  const toast = useToast();
  const act = async (b: Record<string, unknown>, msg?: string) => { try { await api(`/api/r/${slug}/owner`, b); if (msg) toast.show(msg); await reload(); } catch (e) { toast.show(e instanceof Error ? e.message : 'Something went wrong.'); } };
  const bt = tables.find(t => t.id === big);
  return <><div className="row between wrapr"><h3 style={{ fontSize: 17 }}>Tables &amp; QR codes</h3><button className="dbtn pri" onClick={() => act({ action: 'addTable' }, 'Table added')}>+ Add table</button></div>
    <span className="dm">Each table has its own QR code. Print it and stick it on the table. Replacing a code makes old photos of it stop working.</span>
    <div className="stats" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))' }}>{tables.map(t => <div key={t.id} className="qrcard"><b style={{ fontSize: 18 }}>Table {t.number}</b><img src={qrDataUrl(t.url)} alt={`QR code for table ${t.number}`} />
      <div className="step"><span className="dm">Seats</span><button onClick={() => act({ action: 'seats', id: t.id, seats: Math.max(1, t.seats - 1) })} aria-label="Fewer seats">−</button><b>{t.seats}</b><button onClick={() => act({ action: 'seats', id: t.id, seats: Math.min(30, t.seats + 1) })} aria-label="More seats">+</button></div>
      <div className="row wrapr" style={{ justifyContent: 'center', gap: 6 }}><button className="dbtn lt" style={{ height: 36 }} onClick={() => setBig(t.id)}>Show big</button><a className="dbtn ln" style={{ height: 36, textDecoration: 'none' }} href={qrDataUrl(t.url, 12)} download={`table-${t.number}-qr.png`}>Download</a></div>
      <div className="row wrapr" style={{ justifyContent: 'center', gap: 6 }}><button className="dbtn ln" style={{ height: 36 }} onClick={() => act({ action: 'replaceQr', id: t.id }, `New QR code for Table ${t.number}. Print it and replace the old one.`)}>Replace QR</button>
        {!t.seated && <button className="dbtn ln" style={{ height: 36 }} onClick={() => delArm === t.id ? (setDelArm(null), act({ action: 'deleteTable', id: t.id }, 'Table deleted')) : setDelArm(t.id)}>{delArm === t.id ? 'Tap again to delete' : 'Delete'}</button>}</div></div>)}</div>
    {bt && <div className="overlay" role="dialog" aria-modal="true" aria-label={`QR code for table ${bt.number}`} onClick={() => setBig(null)}><div className="box" onClick={ev => ev.stopPropagation()}><b style={{ fontSize: 22 }}>Table {bt.number}</b><span className="muted">Scan with your phone camera to see the menu and order</span><img src={qrDataUrl(bt.url, 10)} alt="" /><span className="small muted" style={{ wordBreak: 'break-all' }}>{bt.url}</span><button className="btn dark full" onClick={() => setBig(null)}>Close</button></div></div>}
    {toast.node}</>;
}

function StaffList({ slug, staff, meId, reload }: { slug: string; staff: { id: string; name: string; role: Role }[]; meId: string; reload: () => Promise<void> }) {
  const [n, setN] = useState({ name: '', role: 'waiter' as Role, pin: '' });
  const [pinEdit, setPinEdit] = useState<{ id: string; pin: string } | null>(null);
  const [delArm, setDelArm] = useState<string | null>(null), [err, setErr] = useState('');
  const toast = useToast();
  const act = async (b: Record<string, unknown>, msg: string) => { setErr(''); try { await api(`/api/r/${slug}/owner`, b); toast.show(msg); await reload(); return true; } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); return false; } };
  return <><h3 style={{ fontSize: 17 }}>Staff</h3><span className="dm">Each person logs in with their own PIN. Waiters see the floor, kitchen staff see the kitchen display, managers see everything.</span>
    <div className="panel"><div className="list">{staff.map(s => <div key={s.id} className="li wrapr"><span className="col" style={{ gap: 2 }}><b>{s.name}{s.id === meId ? ' (you)' : ''}</b><span className="dm">{ROLES[s.role]}</span></span>
      {pinEdit?.id === s.id ? <span className="row"><input className="dfield" style={{ width: 120 }} type="password" inputMode="numeric" maxLength={6} placeholder="New PIN" value={pinEdit.pin} onChange={e => setPinEdit({ ...pinEdit, pin: e.target.value.replace(/\D/g, '') })} /><button className="dbtn pri" style={{ height: 40 }} onClick={async () => { if (await act({ action: 'setPin', id: s.id, pin: pinEdit.pin }, 'PIN changed')) setPinEdit(null); }}>Save</button><button className="dbtn ln" style={{ height: 40 }} onClick={() => setPinEdit(null)}>Cancel</button></span>
        : <span className="row"><button className="dbtn ln" style={{ height: 36 }} onClick={() => setPinEdit({ id: s.id, pin: '' })}>Change PIN</button>{s.id !== meId && <button className="dbtn ln" style={{ height: 36 }} onClick={() => delArm === s.id ? (setDelArm(null), act({ action: 'removeStaff', id: s.id }, `${s.name} removed`)) : setDelArm(s.id)}>{delArm === s.id ? 'Tap again to remove' : 'Remove'}</button>}</span>}</div>)}</div></div>
    <div className="panel"><span className="dlbl">Add a staff member</span><div className="row wrapr" style={{ gap: 10, alignItems: 'flex-end' }}>
      <label className="col" style={{ gap: 4, flex: '1 1 160px' }}><span className="dm">Name</span><input className="dfield" maxLength={24} value={n.name} onChange={e => setN({ ...n, name: e.target.value })} /></label>
      <label className="col" style={{ gap: 4, flex: '0 1 130px' }}><span className="dm">PIN (4–6 digits)</span><input className="dfield" type="password" inputMode="numeric" maxLength={6} value={n.pin} onChange={e => setN({ ...n, pin: e.target.value.replace(/\D/g, '') })} /></label></div>
      <div className="row wrapr" style={{ gap: 6 }}>{(Object.keys(ROLES) as Role[]).map(r => <button key={r} className={`dchip ${n.role === r ? 'on' : ''}`} onClick={() => setN({ ...n, role: r })}>{ROLES[r]}</button>)}</div>
      {err && <span className="err" style={{ color: '#F3C9BF' }} role="alert">{err}</span>}
      <button className="dbtn pri" disabled={!n.name.trim() || n.pin.length < 4} onClick={async () => { if (await act({ action: 'addStaff', name: n.name.trim(), role: n.role, pin: n.pin }, `${n.name.trim()} added`)) setN({ name: '', role: 'waiter', pin: '' }); }}>Add staff member</button></div>
    {toast.node}</>;
}

function SettingsForm({ slug, s, menu, reload }: { slug: string; s: Settings; menu: { id: string; name: string }[]; reload: () => Promise<void> }) {
  const [f, setF] = useState<Settings>(s);
  const [err, setErr] = useState('');
  const toast = useToast();
  const save = async (next: Settings) => { setErr(''); try { await api(`/api/r/${slug}/owner`, { action: 'settings', ...next, deal_price: Number(next.deal_price) || 0 }); toast.show('Settings saved'); await reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.'); } };
  const field = (k: keyof Settings, label: string, max: number) => <label className="col" style={{ gap: 4 }}><span className="dm">{label}</span><input className="dfield" maxLength={max} value={String(f[k] ?? '')} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  return <><h3 style={{ fontSize: 17 }}>Settings</h3>
    <div className="panel"><span className="dlbl">Restaurant</span><div className="grid2">{field('name', 'Name', 40)}{field('tagline', 'Tagline', 60)}{field('wifi_ssid', 'Guest Wi-Fi name', 32)}{field('wifi_pass', 'Guest Wi-Fi password', 63)}</div></div>
    <div className="panel"><span className="dlbl">Ordering</span>
      <div className="row between"><span className="col" style={{ gap: 2 }}><b>Staff check every order</b><span className="dm">When off, only a table&apos;s first order needs a waiter&apos;s tap.</span></span><button className={`tog ${f.confirm_every ? 'on' : 'off'}`} onClick={() => setF({ ...f, confirm_every: !f.confirm_every })}>{f.confirm_every ? 'On' : 'Off'}</button></div>
      <div className="row between"><span className="col" style={{ gap: 2 }}><b>Drink deal</b><span className="dm">A discounted drink with dishes marked &ldquo;Part of the drink deal&rdquo;.</span></span><button className={`tog ${f.deal_on ? 'on' : 'off'}`} onClick={() => setF({ ...f, deal_on: !f.deal_on })}>{f.deal_on ? 'On' : 'Off'}</button></div>
      <div className="grid2"><label className="col" style={{ gap: 4 }}><span className="dm">Deal drink</span><select className="dfield" value={f.deal_item_id || ''} onChange={e => setF({ ...f, deal_item_id: e.target.value || null })}><option value="">None</option>{menu.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="col" style={{ gap: 4 }}><span className="dm">Deal price (₹)</span><input className="dfield" inputMode="numeric" value={String(f.deal_price)} onChange={e => setF({ ...f, deal_price: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label></div></div>
    {err && <span className="err" style={{ color: '#F3C9BF' }} role="alert">{err}</span>}
    <button className="dbtn pri" style={{ alignSelf: 'flex-start' }} onClick={() => save(f)}>Save settings</button>{toast.node}</>;
}
