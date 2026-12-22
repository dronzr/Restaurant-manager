'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from './client';
import { Icon, Toggle } from './ui';

export type MoreSettings = { gstin: string; gst_rate: number; gst_included: boolean; receipt_note: string; phone: string; rewards_on: boolean; points_per_10: number; reward_points: number; reward_value: number; display_on: boolean };
export type KeyFlags = { razorpay: boolean; razorpayWebhook: boolean; keyId: string; email: boolean; from: string };

const row = (l: string, sub: string, right: ReactNode) => <div className="row wrap" style={{ gap: 16, padding: '14px 0', borderTop: '1px solid var(--line2)' }}><span className="col" style={{ gap: 2, flex: '1 1 260px' }}><b className="sm">{l}</b><span className="xs mut">{sub}</span></span>{right}</div>;

// The newer owner settings: GST and receipts, reward points, online payments, emailed receipts and the waiting display.
// Each card saves on its own.
export function MoreSettingsCards({ slug, s, keys: keys0, webhookUrl, members, toast, reload }: { slug: string; s: MoreSettings; keys: KeyFlags; webhookUrl: string; members: number; toast: (m: string) => void; reload: () => Promise<void> }) {
  const [f, setF] = useState(s), [keys, setKeys] = useState(keys0), [busy, setBusy] = useState('');
  useEffect(() => { setF(s); }, [JSON.stringify(s)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setKeys(keys0); }, [JSON.stringify(keys0)]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<MoreSettings>) => setF({ ...f, ...p });
  const go = async (k: string, body: Record<string, unknown>, msg: string) => {
    if (busy) return; setBusy(k);
    try { const r = await api<{ keys?: KeyFlags }>(`/api/r/${slug}/owner`, body); if (r.keys) setKeys(r.keys); toast(msg); await reload(); } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(''); }
  };
  const site = `${location.origin}${location.pathname}`;
  const displayUrl = `${site}?r=${slug}&v=display`;
  return <>
    <section className="card"><div className="row between"><h2 className="h3">GST and receipts</h2><button className="btn pri sm" disabled={!!busy} onClick={() => go('bill', { action: 'billing', gstin: f.gstin, gst_rate: Number(f.gst_rate), gst_included: f.gst_included, receipt_note: f.receipt_note, phone: f.phone }, 'GST and receipt saved')}>Save</button></div><div style={{ marginTop: 6 }}>
      {row('GSTIN', 'Printed on every receipt. Leave empty if you are not registered for GST.', <input className="in" style={{ width: 220, textTransform: 'uppercase' }} maxLength={15} placeholder="23ABCDE1234F1Z5" value={f.gstin} onChange={e => set({ gstin: e.target.value.toUpperCase() })} />)}
      {row('GST rate', 'Most restaurants charge 5%. The bill shows CGST and SGST as two halves.', <span className="row" style={{ gap: 8 }}>{[0, 5, 12, 18].map(r => <button key={r} className={`chip ${Number(f.gst_rate) === r ? 'on' : ''}`} onClick={() => set({ gst_rate: r })}>{r}%</button>)}</span>)}
      {row('Menu prices include GST', 'If off, GST is added on top of the menu prices at the bill.', <Toggle on={f.gst_included} onChange={v => set({ gst_included: v })} label="Menu prices include GST" />)}
      {row('Phone on the receipt', 'Shown to guests on the receipt', <input className="in" style={{ width: 220 }} maxLength={20} inputMode="tel" placeholder="07792 000000" value={f.phone} onChange={e => set({ phone: e.target.value })} />)}
      {row('Note at the bottom', 'A thank-you line or your opening hours', <input className="in" style={{ width: 320 }} maxLength={140} value={f.receipt_note} onChange={e => set({ receipt_note: e.target.value })} />)}
    </div></section>

    <section className="card"><div className="row between"><div className="row" style={{ gap: 10 }}><h2 className="h3">Reward points</h2><span className="pill">{members} member{members === 1 ? '' : 's'}</span></div><button className="btn pri sm" disabled={!!busy} onClick={() => go('rew', { action: 'rewards', rewards_on: f.rewards_on, points_per_10: Number(f.points_per_10), reward_points: Number(f.reward_points), reward_value: Number(f.reward_value) }, 'Reward points saved')}>Save</button></div><div style={{ marginTop: 6 }}>
      {row('Reward points', 'Guests save points to their phone number and use them as a discount. Staff confirm every reward.', <Toggle on={f.rewards_on} onChange={v => set({ rewards_on: v })} label="Reward points" />)}
      {f.rewards_on && <>
        {row('Points earned', 'For every ₹10 a guest pays', <input className="in" style={{ width: 90 }} type="number" min={0} max={10} value={f.points_per_10} onChange={e => set({ points_per_10: Number(e.target.value) })} />)}
        {row('Reward', 'How many points buy how much off a bill', <span className="row" style={{ gap: 8 }}><input className="in" style={{ width: 100 }} type="number" min={10} value={f.reward_points} onChange={e => set({ reward_points: Number(e.target.value) })} /><span className="sm mut">points = ₹</span><input className="in" style={{ width: 90 }} type="number" min={1} value={f.reward_value} onChange={e => set({ reward_value: Number(e.target.value) })} /><span className="sm mut">off</span></span>)}
        <div className="note s" style={{ marginTop: 6 }}><Icon n="shield" s={16} c="#B7791F" />Anyone can type a phone number, so a reward always goes to staff first. Staff ask for the last four digits before applying it.</div>
      </>}
    </div></section>

    <section className="card col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 12 }}><h2 className="h3">Online payments</h2><span className={`pill ${keys.razorpay ? 'g' : 's'}`}>{keys.razorpay ? `Razorpay connected · ${keys.keyId}` : 'Not connected'}</span></div>
      <p className="sm mut" style={{ lineHeight: '21px' }}>With Razorpay, guests pay their share by UPI app or card from their phone, and it is marked paid automatically. Without it, guests pay at the counter and staff confirm each payment.</p>
      <KeyRow slug={slug} k="razorpay_key_id" label="Key id" hint="From Razorpay Dashboard → Account & Settings → API keys. Starts with rzp_live_ or rzp_test_." set={keys.razorpay} onDone={setKeys} toast={toast} />
      <KeyRow slug={slug} k="razorpay_key_secret" label="Key secret" hint="Shown once by Razorpay when you make the key. Stored privately; nobody can read it back here." secret set={keys.razorpay} onDone={setKeys} toast={toast} />
      <KeyRow slug={slug} k="razorpay_webhook_secret" label="Webhook secret" hint="Lets payments complete even if the guest's phone loses signal." secret set={keys.razorpayWebhook} onDone={setKeys} toast={toast} />
      <div className="box col" style={{ gap: 6 }}><span className="xs mut">In Razorpay → Webhooks, add this address and tick payment.captured:</span><code className="sm" style={{ wordBreak: 'break-all' }}>{webhookUrl}</code><button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => navigator.clipboard.writeText(webhookUrl).then(() => toast('Copied'))}>Copy address</button></div>
    </section>

    <section className="card col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 12 }}><h2 className="h3">Emailed receipts</h2><span className={`pill ${keys.email ? 'g' : 's'}`}>{keys.email ? `On · from ${keys.from}` : 'Off'}</span></div>
      <p className="sm mut" style={{ lineHeight: '21px' }}>Guests can always download or share their receipt. To also email it, add a key from Resend (resend.com, free for small use) and an address on a domain you have set up there.</p>
      <KeyRow slug={slug} k="resend_api_key" label="Resend API key" hint="Starts with re_. Stored privately." secret set={keys.email} onDone={setKeys} toast={toast} />
      <KeyRow slug={slug} k="receipt_from" label="Send from" hint="For example: Sudama Kuti <receipts@sudamakuti.in>" set={!!keys.from} current={keys.from} onDone={setKeys} toast={toast} />
    </section>

    <section className="card"><div className="row between"><h2 className="h3">Waiting display</h2><Toggle on={f.display_on} onChange={v => { set({ display_on: v }); go('disp', { action: 'display', display_on: v }, v ? 'Waiting display on' : 'Waiting display off'); }} label="Waiting display" /></div>
      <p className="sm mut" style={{ lineHeight: '21px', marginTop: 8 }}>Open this page on a TV or spare tablet in the dining room. It shows which tables&apos; food is being prepared or on its way, and tonight&apos;s quiz scoreboard. It shows no names, prices or table codes.</p>
      <div className="row wrap" style={{ gap: 8, marginTop: 10 }}><a className="btn ghost sm" href={displayUrl} target="_blank" rel="noopener"><Icon n="tv" s={16} />Open the display</a><button className="btn ghost sm" onClick={() => navigator.clipboard.writeText(displayUrl).then(() => toast('Copied'))}>Copy link</button></div>
    </section>
  </>;
}

function KeyRow({ slug, k, label, hint, secret, set, current, onDone, toast }: { slug: string; k: string; label: string; hint: string; secret?: boolean; set: boolean; current?: string; onDone: (f: KeyFlags) => void; toast: (m: string) => void }) {
  const [v, setV] = useState(''), [pin, setPin] = useState(''), [busy, setBusy] = useState(false);
  // changing where money or receipts go needs the manager's own PIN again
  const pinOk = /^\d{4,6}$/.test(pin);
  const save = async (value: string | null) => {
    setBusy(true);
    try { const r = await api<{ keys: KeyFlags }>(`/api/r/${slug}/owner`, { action: 'secret', key: k, value, pin }); onDone(r.keys); setV(''); setPin(''); toast(value ? `${label} saved` : `${label} removed`); }
    catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };
  return row(label, hint, <span className="row wrap" style={{ gap: 8 }}>
    <input className="in" style={{ width: 230 }} type={secret ? 'password' : 'text'} autoComplete="off" placeholder={set ? (secret ? '•••••••• saved' : current || 'Saved') : 'Paste here'} value={v} onChange={e => setV(e.target.value.trim())} />
    <input className="in" style={{ width: 110 }} type="password" inputMode="numeric" autoComplete="off" aria-label="Your PIN" placeholder="Your PIN" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
    <button className="btn pri sm" disabled={busy || !v || !pinOk} onClick={() => save(v)}>Save</button>
    {set && <button className="btn ghost sm" disabled={busy || !pinOk} onClick={() => save(null)}>Remove</button>}
  </span>);
}
