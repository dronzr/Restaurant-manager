import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SignJWT, jwtVerify } from 'jose';
import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomInt } from 'crypto';
import type { Role } from './shared';

/* ---------- environment ---------- */
// Values come from globalThis.__ZENV when running as a Supabase Edge Function, else from process.env.
function getEnv(name: string): string | undefined {
  const z = (globalThis as { __ZENV?: Record<string, string> }).__ZENV;
  if (z && z[name] !== undefined) return z[name];
  return typeof process !== 'undefined' ? process.env[name] : undefined;
}
function need(name: string): string {
  const v = getEnv(name);
  if (!v) throw new Error(`Missing environment variable ${name}. See README.md.`);
  return v;
}
export const env = {
  get url() { return need('NEXT_PUBLIC_SUPABASE_URL'); },
  get service() { return need('SUPABASE_SERVICE_ROLE_KEY'); },
  get secret() { return need('APP_SECRET'); },
  get appUrl() { return (getEnv('NEXT_PUBLIC_APP_URL') || 'http://localhost:3000').replace(/\/$/, ''); },
  get setupToken() { return getEnv('SETUP_TOKEN') || ''; },
};

/* ---------- database (service role: server only) ---------- */
let _db: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!_db) _db = createClient(env.url, env.service, { auth: { persistSession: false, autoRefreshToken: false } });
  return _db;
}
// Unwraps a Supabase result or throws a 500.
// Database details go to the server log only, never to the browser.
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) { console.error('db_error', res.error.message); throw new ApiError(500, 'db_error', 'Something went wrong. Please try again.'); }
  return res.data as T;
}

/* ---------- errors & responses ---------- */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message || code); }
}
export function handle(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  return fn().catch((e: unknown) => {
    if (e instanceof ApiError) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
    // a request body that doesn't match the expected shape is the caller's mistake, not a server fault
    if (e && typeof e === 'object' && (e as { name?: string }).name === 'ZodError') return NextResponse.json({ error: 'bad_request', message: 'That request was not understood.' }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: 'server_error', message: 'Something went wrong.' }, { status: 500 });
  });
}
export const ok = (data: unknown = { ok: true }) => NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });

/* ---------- signed cookies ---------- */
const key = () => new TextEncoder().encode(env.secret);
export async function signToken(payload: Record<string, unknown>, ttlSec: number) {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + ttlSec).sign(key());
}
export async function readToken<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  try { return (await jwtVerify(token, key())).payload as T; } catch { return null; }
}
export function setCookie(res: NextResponse, name: string, value: string, maxAge: number) {
  res.cookies.set(name, value, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge });
}
export const guestCookie = (slug: string) => `g_${slug}`;
export const staffCookie = (slug: string) => `s_${slug}`;
export const trustCookie = (slug: string) => `d_${slug}`;
export const DEVICE_COOKIE = 'zdev';
export function deviceId(req: NextRequest): { id: string; isNew: boolean } {
  const v = req.cookies.get(DEVICE_COOKIE)?.value;
  if (v && /^[a-f0-9]{32}$/.test(v)) return { id: v, isNew: false };
  return { id: randomBytes(16).toString('hex'), isNew: true };
}
export function clientIp(req: NextRequest): string {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}

/* ---------- lookups & auth ---------- */
export type Restaurant = {
  id: string; slug: string; name: string; tagline: string; wifi_ssid: string; wifi_pass: string;
  confirm_every: boolean; deal_on: boolean; deal_item_id: string | null; deal_price: number;
  address: string; games_on: boolean; games: string[]; challenges_on: boolean; prize: string; prize_time: string;
  pause_on_food: boolean; google_review_url: string;
  gstin: string; gst_rate: number; gst_included: boolean; receipt_note: string; phone: string;
  rewards_on: boolean; points_per_10: number; reward_points: number; reward_value: number; display_on: boolean;
};
// Each restaurant's private keys (payments, email). Server only; never sent to a browser.
export type SecretKey = 'razorpay_key_id' | 'razorpay_key_secret' | 'razorpay_webhook_secret' | 'resend_api_key' | 'receipt_from';
export async function secretsOf(rid: string): Promise<Partial<Record<SecretKey, string>>> {
  const rows = must(await db().from('restaurant_secrets').select('key, value').eq('restaurant_id', rid)) as { key: SecretKey; value: string }[];
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}
export async function getRestaurant(slug: string): Promise<Restaurant> {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) throw new ApiError(404, 'not_found', 'Restaurant not found.');
  const r = must(await db().from('restaurants').select('*').eq('slug', slug).maybeSingle());
  if (!r) throw new ApiError(404, 'not_found', 'Restaurant not found.');
  return r as Restaurant;
}

export type StaffClaims = { typ: 'staff'; stid: string; rid: string; role: Role; name: string; iat?: number };
export async function requireStaff(req: NextRequest, r: Restaurant, roles: Role[]): Promise<StaffClaims> {
  const c = await readToken<StaffClaims>(req.cookies.get(staffCookie(r.slug))?.value);
  if (!c || c.typ !== 'staff' || c.rid !== r.id) throw new ApiError(401, 'login_required', 'Please log in.');
  // re-check the database so removing a staff member takes effect immediately
  const s = must(await db().from('staff').select('id, role, active, name, tokens_valid_after').eq('id', c.stid).maybeSingle()) as { role: Role; active: boolean; name: string; tokens_valid_after: string | null } | null;
  if (!s || !s.active) throw new ApiError(401, 'login_required', 'Please log in.');
  // a PIN change signs the person out everywhere: tokens issued before it no longer count
  if (s.tokens_valid_after && (c.iat || 0) * 1000 < Date.parse(s.tokens_valid_after)) throw new ApiError(401, 'login_required', 'Please log in again.');
  if (!roles.includes(s.role)) throw new ApiError(403, 'forbidden', 'Your role cannot open this screen.');
  return { ...c, role: s.role, name: s.name };
}

export type GuestClaims = { typ: 'guest'; gid: string; sid: string; rid: string; tid: string };
export async function readGuest(req: NextRequest, r: Restaurant) {
  const c = await readToken<GuestClaims>(req.cookies.get(guestCookie(r.slug))?.value);
  if (!c || c.typ !== 'guest' || c.rid !== r.id) return null;
  const g = must(await db().from('guests').select('id, name, color, removed, session_id').eq('id', c.gid).maybeSingle()) as { id: string; name: string; color: string; removed: boolean; session_id: string } | null;
  if (!g) return null;
  const s = must(await db().from('table_sessions').select('id, closed_at, table_id').eq('id', c.sid).maybeSingle()) as { id: string; closed_at: string | null; table_id: string } | null;
  return { claims: c, guest: g, open: !!s && !s.closed_at && !g.removed, removed: g.removed, closed: !s || !!s.closed_at };
}

/* ---------- misc ---------- */
export const joinCode = () => String(randomInt(1000, 10000));
export const qrToken = () => randomBytes(9).toString('base64url');
export const guestUrl = (slug: string, number: number, token: string) => `${env.appUrl}/?r=${slug}&t=${number}&k=${encodeURIComponent(token)}`;

export async function countAttempts(rid: string, kind: string, since: Date, filter: { ip?: string; device_id?: string; session_id?: string }) {
  let q = db().from('attempts').select('id', { count: 'exact', head: true }).eq('restaurant_id', rid).eq('kind', kind).eq('success', false).gte('created_at', since.toISOString());
  if (filter.ip !== undefined) q = q.eq('ip', filter.ip);
  if (filter.device_id !== undefined) q = q.eq('device_id', filter.device_id);
  if (filter.session_id !== undefined) q = q.eq('session_id', filter.session_id);
  const { count, error } = await q;
  if (error) { console.error('db_error', error.message); throw new ApiError(500, 'db_error', 'Something went wrong. Please try again.'); }
  return count || 0;
}

// Live updates: a data-free "changed" ping on Supabase Realtime Broadcast.
// Screens listening on the topic refetch through the API, which checks access.
export const topics = {
  staff: (rid: string) => `r-${rid}-staff`,
  session: (sid: string) => `s-${sid}`,
  display: (rid: string) => `r-${rid}-display`,
};
export async function notify(...t0: string[]) {
  // the waiting display follows every change the staff screens see
  const t = [...new Set(t0.flatMap(x => /^r-.+-staff$/.test(x) ? [x, x.replace(/-staff$/, '-display')] : [x]))];
  try {
    await fetch(`${env.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.service, Authorization: `Bearer ${env.service}` },
      body: JSON.stringify({ messages: t.map(topic => ({ topic, event: 'changed', payload: {}, private: false })) }),
    });
  } catch (e) {
    console.warn('notify failed (screens will catch up by polling)', e);
  }
}
