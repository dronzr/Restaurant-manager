import './polyfills';
import { NextRequest, NextResponse } from './next-shim';
import { db } from '@/lib/server';
import * as guest from '@/app/api/r/[slug]/guest/route';
import * as staff from '@/app/api/r/[slug]/staff/route';
import * as kitchen from '@/app/api/r/[slug]/kitchen/route';
import * as owner from '@/app/api/r/[slug]/owner/route';
import * as photo from '@/app/api/r/[slug]/owner/photo/route';
import * as auth from '@/app/api/r/[slug]/auth/route';
import * as orders from '@/app/api/r/[slug]/orders/route';
import * as display from '@/app/api/r/[slug]/display/route';
import * as razorpay from '@/app/api/razorpay/[slug]/route';
import * as setup from '@/app/api/setup/route';

declare const Deno: { serve(h: (r: Request) => Promise<Response>): void };
type Handler = (req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => Promise<Response>;
const MODS: Record<string, Record<string, Handler | undefined>> = { guest, staff, kitchen, owner, auth, orders, display } as never;
const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-zaika-tokens',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'x-zaika-set-tokens',
  'Access-Control-Max-Age': '86400',
};

// Private settings live in the app_config table (service role only). Reloaded every 5 minutes.
let loadedAt = 0;
async function loadConfig() {
  if (Date.now() - loadedAt < 300000) return;
  const { data, error } = await db().from('app_config').select('key, value');
  if (error) throw new Error('config: ' + error.message);
  const z = (globalThis as unknown as { __ZENV: Record<string, string> }).__ZENV;
  for (const row of data as { key: string; value: string }[]) {
    if (row.key === 'app_secret') z.APP_SECRET = row.value;
    if (row.key === 'setup_token') z.SETUP_TOKEN = row.value;
    if (row.key === 'app_url') z.NEXT_PUBLIC_APP_URL = row.value;
  }
  loadedAt = Date.now();
}

Deno.serve(async (raw: Request) => {
  if (raw.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let res: Response;
  try {
    await loadConfig();
    const path = new URL(raw.url).pathname;
    const m = path.match(/\/r\/([a-z0-9-]{3,40})\/(guest|staff|kitchen|owner|auth|orders|display)(\/photo)?\/?$/);
    const pay = path.match(/\/razorpay\/([a-z0-9-]{3,40})\/?$/);
    const req = new NextRequest(raw);
    if (m) {
      const fn = m[3] ? (photo as Record<string, Handler | undefined>)[raw.method] : MODS[m[2]][raw.method];
      res = fn ? await fn(req, { params: Promise.resolve({ slug: m[1] }) }) : NextResponse.json({ error: 'method_not_allowed' }, { status: 405 });
    } else if (pay && raw.method === 'POST') {
      res = await (razorpay.POST as unknown as Handler)(req, { params: Promise.resolve({ slug: pay[1] }) });
    } else if (/\/setup\/?$/.test(path) && raw.method === 'POST') {
      res = await (setup.POST as unknown as (r: NextRequest) => Promise<Response>)(req);
    } else if (/\/health\/?$/.test(path)) {
      res = NextResponse.json({ ok: true });
    } else {
      res = NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
  } catch (e) {
    console.error(e);
    res = NextResponse.json({ error: 'server_error', message: 'Something went wrong.' }, { status: 500 });
  }
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) h.set(k, v);
  return new Response(res.body, { status: res.status, headers: h });
});
