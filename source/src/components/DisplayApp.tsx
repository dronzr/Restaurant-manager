'use client';
import { useLive, useNow } from './client';
import { Icon } from './ui';
import { useWakeLock } from './alerts';

type Data = {
  restaurant: { name: string; tagline: string }; topics: string[];
  orders: { number: number | null; table: number; stage: 'queued' | 'cooking' | 'ready'; items: number; since: string }[];
  board: { table: number; team: string; points: number; wins: number }[];
  prize: { prize: string; time: string } | null; seated: number; now: number;
};

// The waiting display: a TV or spare tablet in the dining room. No sign-in, and it shows no names or prices.
export default function DisplayApp({ slug }: { slug: string }) {
  const { data, error } = useLive<Data>(`/api/r/${slug}/display`, 10000);
  const now = useNow(1000);
  useWakeLock();
  if (error && !data) return <div className="tv" style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
    <h1 className="hf" style={{ fontSize: 40 }}>{error.code === 'display_off' ? 'The waiting display is switched off' : 'Connecting…'}</h1>
    <p style={{ color: '#B9BEC7' }}>{error.code === 'display_off' ? 'The owner can switch it on in Settings.' : error.message}</p></div>;
  if (!data) return <div className="tv" style={{ alignItems: 'center', justifyContent: 'center' }}><p style={{ color: '#B9BEC7' }}>Loading…</p></div>;
  const cooking = data.orders.filter(o => o.stage !== 'ready'), ready = data.orders.filter(o => o.stage === 'ready');
  const mins = (iso: string) => Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  const time = new Date(now).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  return <div className="tv">
    <div className="tvh">
      <div className="col grow" style={{ gap: 2 }}><span className="hf" style={{ fontSize: 34, fontWeight: 800 }}>{data.restaurant.name}</span><span style={{ color: '#B9BEC7' }}>{data.restaurant.tagline}</span></div>
      <span className="live" style={{ color: '#B9BEC7' }}><i />Live</span>
      <span className="hf" style={{ fontSize: 34, fontWeight: 800 }}>{time}</span>
    </div>
    <div className="tvcols">
      <section className="col2" aria-label="Being prepared">
        <div className="row between"><h2 className="hf" style={{ fontSize: 26 }}>Being prepared</h2><span className="pill" style={{ background: 'var(--k3)', color: '#fff' }}>{cooking.length}</span></div>
        <div className="tick">{cooking.map((o, i) => <div key={i} className="tk"><span style={{ color: '#B9BEC7', fontSize: 15 }}>Table</span><b>{o.table}</b><span style={{ color: '#B9BEC7', fontSize: 15 }}>{o.number ? `Order #${o.number} · ` : ''}{o.stage === 'cooking' ? 'cooking' : 'in the queue'} · {mins(o.since)} min</span></div>)}
          {!cooking.length && <span style={{ color: '#B9BEC7', gridColumn: '1 / -1' }}>Nothing waiting right now.</span>}</div>
      </section>
      <section className="col2" aria-label="Ready">
        <div className="row between"><h2 className="hf" style={{ fontSize: 26 }}>On its way to you</h2><span className="pill" style={{ background: 'var(--g)', color: '#fff' }}>{ready.length}</span></div>
        <div className="tick">{ready.map((o, i) => <div key={i} className="tk r"><span style={{ color: '#CDEBDF', fontSize: 15 }}>Table</span><b>{o.table}</b><span style={{ color: '#CDEBDF', fontSize: 15 }}>{o.number ? `Order #${o.number} · ` : ''}ready</span></div>)}
          {!ready.length && <span style={{ color: '#B9BEC7', gridColumn: '1 / -1' }}>Ready orders show up here.</span>}</div>
      </section>
      <section className="col2" aria-label="Tonight's scoreboard">
        <div className="row" style={{ gap: 10 }}><Icon n="trophy" c="#F5A524" /><h2 className="hf" style={{ fontSize: 24 }}>Tonight&apos;s scoreboard</h2></div>
        {data.prize && <div className="note" style={{ background: 'var(--k3)', color: '#fff' }}>Top quiz table at {data.prize.time} wins {data.prize.prize}</div>}
        <div className="board">{data.board.map((b, i) => <div key={i} className="brow"><b className="hf" style={{ fontSize: 22, width: 28, color: i === 0 ? '#F5A524' : '#fff' }}>{i + 1}</b><span className="col grow" style={{ gap: 0 }}><b>{b.team}</b><span style={{ color: '#B9BEC7', fontSize: 15 }}>Table {b.table}{b.wins ? ` · ${b.wins} challenge win${b.wins > 1 ? 's' : ''}` : ''}</span></span><b className="hf" style={{ fontSize: 22 }}>{b.points}</b></div>)}
          {!data.board.length && <span style={{ color: '#B9BEC7' }}>Play the Food Quiz on your phone while you wait. Scan the QR code on your table.</span>}</div>
        <div className="col" style={{ marginTop: 'auto', gap: 6, color: '#B9BEC7', fontSize: 15 }}><span className="row" style={{ gap: 8 }}><Icon n="qr" s={18} c="#B9BEC7" />Scan the QR code on your table to order, play and pay.</span></div>
      </section>
    </div>
  </div>;
}
