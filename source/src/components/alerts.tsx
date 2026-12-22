'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';

// New-order and waiter-call alerts for staff and kitchen screens: a chime, a buzz on phones,
// and a notification when the screen is in the background. Off until someone taps "Sound on",
// because browsers only allow sound after a tap.
const KEY = 'rm-sound';
let ctx: AudioContext | null = null;
// Inside the Android or iPhone app, Capacitor's native bridge provides these plugins.
type Plug = { LocalNotifications?: { schedule(o: unknown): Promise<unknown>; requestPermissions(): Promise<unknown> }; KeepAwake?: { keepAwake(): Promise<unknown> } };
type Native = { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown>; registerPlugin?: (n: string) => unknown } };
function native(): { isNativePlatform?: () => boolean; Plugins?: Plug } | undefined {
  const c = (window as unknown as Native).Capacitor;
  if (!c?.isNativePlatform?.()) return undefined;
  const get = (n: string) => (c.Plugins?.[n] || c.registerPlugin?.(n)) as never;
  return { isNativePlatform: c.isNativePlatform, Plugins: { LocalNotifications: get('LocalNotifications'), KeepAwake: get('KeepAwake') } };
}
export const isApp = () => !!native();

export function chime(kind: 'order' | 'call' = 'order') {
  try {
    ctx ||= new AudioContext();
    const notes = kind === 'call' ? [880, 660, 880, 660] : [660, 880, 1100];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.18;
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.17);
    });
  } catch { /* no audio */ }
  try { navigator.vibrate?.(kind === 'call' ? [200, 100, 200, 100, 200] : [180, 80, 180]); } catch { /* no vibration */ }
}
function notifyOs(title: string, body: string) {
  const ln = native()?.Plugins?.LocalNotifications;
  if (ln) { ln.schedule({ notifications: [{ id: Date.now() % 2147483647, title, body }] }).catch(() => null); return; }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try { new Notification(title, { body, tag: 'rm-' + title }); } catch { /* not allowed */ }
  }
}
export function useSound() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } });
  const toggle = async () => {
    const next = !on; setOn(next);
    try { localStorage.setItem(KEY, next ? '1' : '0'); } catch { /* private mode */ }
    if (next) {
      chime();
      const ln = native()?.Plugins?.LocalNotifications;
      if (ln) ln.requestPermissions().catch(() => null);
      else if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => null);
    }
  };
  return { on, toggle };
}
// Chimes when a list of ids gains a new one (not on first load).
export function useAlertOn(ids: string[], on: boolean, title: string, body: (n: number) => string, kind: 'order' | 'call' = 'order') {
  const seen = useRef<Set<string> | null>(null);
  const key = ids.join(',');
  useEffect(() => {
    const now = new Set(ids);
    if (seen.current) {
      const fresh = ids.filter(i => !seen.current!.has(i));
      if (fresh.length && on) { chime(kind); notifyOs(title, body(fresh.length)); }
    }
    seen.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
}
export function SoundButton({ s, dark }: { s: { on: boolean; toggle: () => void }; dark?: boolean }) {
  return <button className={`btn sm ${dark ? '' : 'ghost'}`} style={dark ? { background: s.on ? 'var(--g)' : 'var(--k3)', color: '#fff' } : undefined} onClick={s.toggle} aria-pressed={s.on} title="Chime for new orders and waiter calls">
    <Icon n={s.on ? 'bell' : 'bellOff'} s={16} c={dark ? '#fff' : undefined} />{s.on ? 'Sound on' : 'Sound off'}</button>;
}
// Keeps a kitchen tablet or TV awake while this screen is open.
export function useWakeLock(active = true) {
  useEffect(() => {
    if (!active) return;
    native()?.Plugins?.KeepAwake?.keepAwake().catch(() => null);
    let lock: { release(): Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
    const get = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => null); };
    get(); document.addEventListener('visibilitychange', get);
    return () => { document.removeEventListener('visibilitychange', get); lock?.release().catch(() => null); };
  }, [active]);
}
