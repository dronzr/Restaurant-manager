'use client';
import { type ReactNode } from 'react';
import { PLATES, type MenuItem } from '@/lib/shared';

const P: Record<string, string> = {
  back: 'M15 6l-6 6 6 6', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10', chev: 'M9 6l6 6-6 6', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', shield: 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z',
  lock: 'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4', alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', water: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', napkin: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 9h16',
  cutlery: 'M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 3-3 6s1 4 3 4v8', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01',
  receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6', dots: 'M5 12h.01M12 12h.01M19 12h.01', mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 7l9 6 9-6',
  gift: 'M20 12v8H4v-8M2 7h20v5H2zM12 22V7M12 7H8a2 2 0 1 1 0-4c3 0 4 4 4 4zM12 7h4a2 2 0 1 0 0-4c-3 0-4 4-4 4z',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  thumb: 'M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1H7', thumbdown: 'M17 13V4h3v9zM17 13l-4 8a2 2 0 0 1-3-2l1-5H5a2 2 0 0 1-2-2l2-7a2 2 0 0 1 2-1h10',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', chevR: 'M9 6l6 6-6 6', trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3', chevD: 'M6 9l6 6 6-6', chevU: 'M18 15l-6-6-6 6', share: 'M8.6 13.5l6.8 4M15.4 6.5l-6.8 4M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', tv: 'M3 5h18v12H3zM8 21h8M12 17v4', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', bellOff: 'M13.7 21a2 2 0 0 1-3.4 0M18.6 13A17 17 0 0 1 18 8M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14M18 8a6 6 0 0 0-9.3-5M2 2l20 20', phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z', key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4', download: 'M12 4v12M7 11l5 5 5-5M4 20h16', print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z', refresh: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6', card: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 10h20',
  wifi: 'M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 19.5h.01', table: 'M3 10h18M5 10v9M19 10v9M8 6h8l2 4H6z',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.4 6.5 20.4l1-6.3L3 9.7l6.2-.9z', game: 'M6 9h4M8 7v4M15 10h.01M18 8h.01M7 5h10a5 5 0 0 1 5 5v2a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-2a5 5 0 0 1 5-5z',
  swap: 'M7 7h10l-3-3M17 17H7l3 3', copy: 'M9 9h10v10H9zM5 15V5h10', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', menu: 'M4 6h16M4 12h16M4 18h10', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c1-4 3.5-6 7-6s6 2 7 6M16 3.5a4 4 0 0 1 0 7.5M22 21c-.5-3-2-4.8-4-5.6',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15.1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 2z',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', del: 'M9 6h11v12H9l-6-6zM13 10l4 4M17 10l-4 4', fire: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1.5 1 2 2.5 2 4 1-1 1-4 1-7z',
};
export function Icon({ n, s = 20, c = 'currentColor', w = 2, fill }: { n: string; s?: number; c?: string; w?: number; fill?: string }) {
  return <svg className="svg" width={s} height={s} viewBox="0 0 24 24" fill={fill || 'none'} stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] || ''} /></svg>;
}

export function Plate({ seed, size = 116, h, r = 16 }: { seed: string; size?: number; h?: number; r?: number }) {
  let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b, c] = PLATES[x % PLATES.length];
  return <span className="plate" aria-hidden="true" style={{ width: size, height: h ?? size * 0.9, borderRadius: r, background: `radial-gradient(circle at 50% 55%, ${a} 0 34%, ${b} 35% 48%, ${c} 49%)` }} />;
}
export function DishPic({ m, size = 116, h, r = 16 }: { m: Pick<MenuItem, 'name' | 'photo_url'>; size?: number; h?: number; r?: number }) {
  return m.photo_url ? <img className="plate" src={m.photo_url} alt="" style={{ width: size, height: h ?? size * 0.9, borderRadius: r }} /> : <Plate seed={m.name} size={size} h={h} r={r} />;
}
export const Veg = ({ veg = true }: { veg?: boolean }) => <span className={`veg ${veg ? '' : 'nv'}`} aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'} />;
export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) =>
  <button role="switch" aria-checked={on} aria-label={label} className={`tog ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
export const TBadge = ({ n, c = '#15181D', s = 40 }: { n: number | string; c?: string; s?: number }) =>
  <span className="tbadge" style={{ width: s, height: s, background: c, fontSize: Math.round(s * 0.42), borderRadius: Math.round(s / 3.5) }}>{n}</span>;
export const Av = ({ name, color, s = 32 }: { name: string; color: string; s?: number }) => <span className="av" style={{ background: color, width: s, height: s }}>{(name || '?')[0].toUpperCase()}</span>;

export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  return <div className="sheetbg" onClick={onClose}><div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={e => e.stopPropagation()}><span className="grab" />{children}</div></div>;
}
export function Modal({ children, label, onClose }: { children: ReactNode; label: string; onClose?: () => void }) {
  return <div className="modalbg" onClick={onClose}><div className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={e => e.stopPropagation()}>{children}</div></div>;
}
export function Spinner({ text }: { text?: string }) {
  return <div className="loading"><span className="spin" />{text && <span>{text}</span>}</div>;
}
// Big round icon used on status screens
export const Badge = ({ n, bg, c, s = 76, r = 24 }: { n: string; bg: string; c: string; s?: number; r?: number }) =>
  <span style={{ width: s, height: s, borderRadius: r, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon n={n} s={Math.round(s * 0.45)} c={c} /></span>;
