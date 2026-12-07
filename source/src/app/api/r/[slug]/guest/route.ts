import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';
import {
  ApiError, DEVICE_COOKIE, clientIp, countAttempts, db, deviceId, getRestaurant, guestCookie, handle, must, notify, ok,
  readGuest, setCookie, signToken, topics, type Restaurant,
} from '@/lib/server';
import { billOf, menuFor, ordersFor, paymentsFor } from '@/lib/queries';
import { CALL_REASONS, GUEST_COLORS, LIMITS, PAY_METHODS, QUIZ, REVIEW_TAGS } from '@/lib/shared';

type Ctx = { params: Promise<{ slug: string }> };

async function tableByNumber(r: Restaurant, num: number) {
  const t = must(await db().from('dining_tables').select('id, number, qr_token').eq('restaurant_id', r.id).eq('number', num).eq('active', true).maybeSingle()) as { id: string; number: number; qr_token: string } | null;
  if (!t) throw new ApiError(404, 'no_table', 'This table does not exist. Please scan the QR code on your table again.');
  return t;
}
async function openSession(tableId: string) {
  return must(await db().from('table_sessions').select('id, join_code, failed_attempts, locked, bill_requested').eq('table_id', tableId).is('closed_at', null).maybeSingle()) as { id: string; join_code: string; failed_attempts: number; locked: boolean; bill_requested: boolean } | null;
}
const sameText = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

async function badQr(r: Restaurant, t: { id: string; number: number }, req: NextRequest) {
  await db().from('attempts').insert({ restaurant_id: r.id, kind: 'bad_qr', ip: clientIp(req) });
  // at most one alert per table every 10 minutes
  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const recent = must(await db().from('alerts').select('id').eq('restaurant_id', r.id).eq('table_id', t.id).eq('kind', 'security').gte('created_at', since).limit(1)) as unknown[];
  if (!recent.length) {
    await db().from('alerts').insert({ restaurant_id: r.id, table_id: t.id, kind: 'security', message: `An old QR code for Table ${t.number} was scanned. Someone may be using a photo of it.` });
    await notify(topics.staff(r.id));
  }
}

function publicRestaurant(r: Restaurant, menu: Awaited<ReturnType<typeof menuFor>>, joined: boolean) {
  const deal = r.deal_on && r.deal_item_id ? menu.find(m => m.id === r.deal_item_id && !m.sold_out) : undefined;
  return { name: r.name, tagline: r.tagline, wifi: joined && r.wifi_ssid ? { ssid: r.wifi_ssid, pass: r.wifi_pass } : null, deal: deal ? { name: deal.name, price: r.deal_price, usual: deal.price_full } : null };
}

/* ---------------- GET: everything the guest screen needs ---------------- */
export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const menu = await menuFor(r.id);
    const g = await readGuest(req, r);
    const tableParam = Number(req.nextUrl.searchParams.get('table'));
    const k = req.nextUrl.searchParams.get('k') || '';

    if (g && g.open) {
      const sid = g.claims.sid;
      const sess = must(await db().from('table_sessions').select('id, bill_requested, dining_tables(number)').eq('id', sid).single()) as unknown as { id: string; bill_requested: boolean; dining_tables: { number: number } };
      if (Number.isFinite(tableParam) && tableParam > 0 && tableParam !== sess.dining_tables.number) {
        // they scanned a different table: drop the old join and show that table instead
      } else {
        const guests = must(await db().from('guests').select('id, name, color').eq('session_id', sid).eq('removed', false).order('joined_at')) as { id: string; name: string; color: string }[];
        const orders = await ordersFor([sid]);
        const bill = billOf(orders);
        const pays = await paymentsFor([sid]);
        const paid = pays.reduce((s, p) => s + p.amount, 0);
        const call = must(await db().from('service_calls').select('id, reason, ack_by, created_at').eq('session_id', sid).is('done_at', null).order('created_at', { ascending: false }).limit(1)) as { id: string; reason: string; ack_by: string | null }[];
        const open = must(await db().from('table_sessions').select('id, dining_tables(number)').eq('restaurant_id', r.id).is('closed_at', null)) as unknown as { id: string; dining_tables: { number: number } }[];
        const scores = open.length ? must(await db().from('quiz_scores').select('session_id, points').in('session_id', open.map(o => o.id))) as { session_id: string; points: number }[] : [];
        const board = open.map(o => ({ table: o.dining_tables.number, points: scores.filter(s => s.session_id === o.id).reduce((a, s) => a + s.points, 0), you: o.id === sid })).sort((a, b) => b.points - a.points).slice(0, 5);
        const hasConfirmed = orders.some(o => o.status === 'confirmed');
        return ok({
          mode: 'joined', restaurant: publicRestaurant(r, menu, true), menu, table: { number: sess.dining_tables.number },
          me: { id: g.guest.id, name: g.guest.name, color: g.guest.color }, guests, orders,
          bill: { items: bill.items, total: bill.total, paid, remaining: Math.max(0, bill.total - paid), mine: bill.items.filter(i => i.guest_id === g.guest.id).reduce((s, i) => s + i.unit_price * i.qty, 0), myPaid: pays.filter(p => p.guest_id === g.guest.id).reduce((s, p) => s + p.amount, 0), guestCount: guests.length, billRequested: sess.bill_requested },
          call: call[0] || null, board, staffChecks: r.confirm_every || !hasConfirmed, topics: [topics.session(sid)],
        });
      }
    }
    if (!Number.isFinite(tableParam) || tableParam <= 0) {
      return ok({ mode: g ? (g.removed ? 'removed' : 'ended') : 'no_table', restaurant: publicRestaurant(r, menu, false) });
    }
    const t = await tableByNumber(r, tableParam);
    if (!sameText(t.qr_token, k)) { await badQr(r, t, req); return ok({ mode: 'bad_qr', restaurant: publicRestaurant(r, menu, false), table: { number: t.number } }); }
    const s = await openSession(t.id);
    return ok({ mode: 'browse', restaurant: publicRestaurant(r, menu, false), menu, table: { number: t.number }, tableOpen: !!s, locked: !!s?.locked, ended: g ? (g.removed ? 'removed' : g.closed ? 'closed' : null) : null, topics: [] });
  });
}

/* ---------------- POST: guest actions ---------------- */
const JoinBody = z.object({ action: z.literal('join'), table: z.number().int().positive(), k: z.string().max(64), code: z.string().regex(/^\d{4}$/), name: z.string().trim().min(1).max(20) });
const OrderBody = z.object({ action: z.literal('order'), items: z.array(z.object({ id: z.string().uuid(), portion: z.enum(['full', 'half']), qty: z.number().int().min(1).max(20), spice: z.enum(['', 'Mild', 'Regular', 'Extra hot']), note: z.string().max(60), deal: z.boolean() })).min(1).max(30) });
const CallBody = z.object({ action: z.literal('call'), reason: z.string() });
const PayBody = z.object({ action: z.literal('pay'), split: z.enum(['mine', 'equal', 'custom']), custom: z.number().int().min(0).max(10_000_000).optional(), tipPct: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15)]), method: z.string() });
const ReviewBody = z.object({ action: z.literal('review'), stars: z.number().int().min(1).max(5), tags: z.array(z.string()).max(6), comment: z.string().max(300) });
const QuizBody = z.object({ action: z.literal('quiz'), q: z.number().int().min(0).max(QUIZ.length - 1), answer: z.number().int().min(0).max(5) });

export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : '';

    if (action === 'join') return join(req, r, JoinBody.parse(body));

    const g = await readGuest(req, r);
    if (!g || !g.open) throw new ApiError(401, 'not_joined', g?.removed ? 'You were removed from this table.' : 'This table session has ended.');
    const sid = g.claims.sid, gid = g.guest.id;

    switch (action) {
      case 'order': {
        const b = OrderBody.parse(body);
        const ids = [...new Set(b.items.map(i => i.id))];
        const rows = must(await db().from('menu_items').select('id, name, price_full, price_half, station, sold_out, hidden, deal_eligible').eq('restaurant_id', r.id).is('deleted_at', null).in('id', ids)) as { id: string; name: string; price_full: number; price_half: number | null; station: string; sold_out: boolean; hidden: boolean; deal_eligible: boolean }[];
        const byId = new Map(rows.map(m => [m.id, m]));
        const gone = b.items.filter(i => { const m = byId.get(i.id); return !m || m.hidden || m.sold_out; }).map(i => byId.get(i.id)?.name || 'An item');
        if (gone.length) throw new ApiError(409, 'unavailable', `${[...new Set(gone)].join(', ')} is no longer available. Please remove it.`);
        const lines = b.items.map(i => { const m = byId.get(i.id)!; const half = i.portion === 'half' && m.price_half; return { menu_item_id: m.id, name: m.name, portion: half ? 'half' : 'full', qty: i.qty, unit_price: half ? m.price_half! : m.price_full, spice_pref: i.spice === 'Regular' ? '' : i.spice, note: i.note.trim(), station: m.station, is_deal: false }; });
        // the drink deal: one discounted drink per eligible dish line that asked for it
        if (r.deal_on && r.deal_item_id) {
          const dealCount = b.items.filter(i => i.deal && byId.get(i.id)?.deal_eligible).length;
          if (dealCount) {
            const d = must(await db().from('menu_items').select('id, name, station, sold_out, hidden').eq('id', r.deal_item_id).is('deleted_at', null).maybeSingle()) as { id: string; name: string; station: string; sold_out: boolean; hidden: boolean } | null;
            if (d && !d.sold_out && !d.hidden) lines.push({ menu_item_id: d.id, name: d.name + ' (deal)', portion: 'full', qty: dealCount, unit_price: r.deal_price, spice_pref: '', note: '', station: d.station, is_deal: true });
          }
        }
        const prior = must(await db().from('orders').select('id').eq('session_id', sid).eq('status', 'confirmed').limit(1)) as unknown[];
        const auto = !r.confirm_every && prior.length > 0;
        const o = must(await db().from('orders').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, status: auto ? 'confirmed' : 'pending', confirmed_at: auto ? new Date().toISOString() : null, confirmed_by: auto ? 'auto' : null }).select('id').single()) as { id: string };
        must(await db().from('order_items').insert(lines.map(l => ({ ...l, restaurant_id: r.id, order_id: o.id }))));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true, orderId: o.id, status: auto ? 'confirmed' : 'pending' });
      }
      case 'call': {
        const b = CallBody.parse(body);
        if (!CALL_REASONS.includes(b.reason)) throw new ApiError(400, 'bad_reason');
        const open = must(await db().from('service_calls').select('id').eq('session_id', sid).is('done_at', null).limit(1)) as unknown[];
        if (!open.length) must(await db().from('service_calls').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, reason: b.reason }));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok();
      }
      case 'bill': {
        must(await db().from('table_sessions').update({ bill_requested: true }).eq('id', sid));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok();
      }
      case 'pay': {
        const b = PayBody.parse(body);
        if (!PAY_METHODS.includes(b.method)) throw new ApiError(400, 'bad_method');
        const orders = await ordersFor([sid]);
        const bill = billOf(orders);
        const pays = await paymentsFor([sid]);
        const paid = pays.reduce((s, p) => s + p.amount, 0);
        const remaining = Math.max(0, bill.total - paid);
        const myPaid = pays.filter(p => p.guest_id === gid).reduce((s, p) => s + p.amount, 0);
        const mine = bill.items.filter(i => i.guest_id === gid).reduce((s, i) => s + i.unit_price * i.qty, 0);
        const n = Math.max(1, (must(await db().from('guests').select('id').eq('session_id', sid).eq('removed', false)) as unknown[]).length);
        const base = b.split === 'mine' ? mine - myPaid : b.split === 'equal' ? bill.total / n - myPaid : (b.custom || 0);
        const amount = Math.max(0, Math.min(remaining, Math.round(base)));
        if (amount <= 0) throw new ApiError(400, 'nothing_to_pay', 'There is nothing to pay for this split.');
        const tip = Math.round(amount * b.tipPct / 100);
        // PAYMENT GATEWAY: create a Razorpay/Stripe order here and confirm it by webhook before marking it paid.
        must(await db().from('payments').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, amount, tip, method: b.method, status: b.method === 'Cash' ? 'pending' : 'paid' }));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true, amount, tip, method: b.method });
      }
      case 'review': {
        const b = ReviewBody.parse(body);
        const tags = b.tags.filter(t => REVIEW_TAGS.includes(t));
        must(await db().from('reviews').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, stars: b.stars, tags, comment: b.comment.trim() }));
        if (b.stars <= 3) {
          const s = must(await db().from('table_sessions').select('table_id, dining_tables(number)').eq('id', sid).single()) as unknown as { table_id: string; dining_tables: { number: number } };
          must(await db().from('alerts').insert({ restaurant_id: r.id, table_id: s.table_id, kind: 'review', message: `${g.guest.name} at Table ${s.dining_tables.number} rated ${b.stars}★${tags.length ? ' (' + tags.join(', ') + ')' : ''}${b.comment.trim() ? ': "' + b.comment.trim().slice(0, 80) + '"' : ''}. They may still be at the table.` }));
          await notify(topics.staff(r.id));
        }
        return ok();
      }
      case 'quiz': {
        const b = QuizBody.parse(body);
        const right = QUIZ[b.q].c === b.answer;
        if (right) {
          const cur = must(await db().from('quiz_scores').select('points').eq('guest_id', gid).maybeSingle()) as { points: number } | null;
          const points = Math.min(QUIZ.length, (cur?.points || 0) + 1);
          must(await db().from('quiz_scores').upsert({ guest_id: gid, restaurant_id: r.id, session_id: sid, points }));
          await notify(topics.session(sid));
        }
        return ok({ right, correct: QUIZ[b.q].a[QUIZ[b.q].c] });
      }
      default:
        throw new ApiError(400, 'unknown_action');
    }
  });
}

/* ---------------- joining a table: the anti-fraud gate ---------------- */
async function join(req: NextRequest, r: Restaurant, b: z.infer<typeof JoinBody>): Promise<NextResponse> {
  const ip = clientIp(req), dev = deviceId(req);
  const t = await tableByNumber(r, b.table);
  if (!sameText(t.qr_token, b.k)) { await badQr(r, t, req); throw new ApiError(403, 'bad_qr', 'This QR code no longer works. Please scan the code on your table.'); }
  const s = await openSession(t.id);
  if (!s) throw new ApiError(409, 'not_open', 'This table is not open yet. Your waiter opens it when they seat you.');
  if (s.locked) throw new ApiError(423, 'locked', 'Joining this table is paused. Please ask your waiter.');
  const since = new Date(Date.now() - 15 * 60000);
  if (await countAttempts(r.id, 'join', since, { ip }) >= LIMITS.codeTriesPerIp15m) throw new ApiError(429, 'slow_down', 'Too many wrong codes from this network. Please ask your waiter.');
  const devFails = await countAttempts(r.id, 'join', new Date(0), { device_id: dev.id, session_id: s.id });
  if (devFails >= LIMITS.codeTriesPerDevice) throw new ApiError(429, 'device_blocked', 'Too many wrong codes on this phone. Please ask your waiter.');

  if (!sameText(s.join_code, b.code)) {
    await db().from('attempts').insert({ restaurant_id: r.id, kind: 'join', ip, device_id: dev.id, session_id: s.id, success: false });
    const failed = s.failed_attempts + 1, locked = failed >= LIMITS.codeTriesPerTable;
    await db().from('table_sessions').update({ failed_attempts: failed, locked }).eq('id', s.id);
    if (locked) await db().from('alerts').insert({ restaurant_id: r.id, table_id: t.id, kind: 'security', message: `${failed} wrong table codes were tried on Table ${t.number}. Joining is locked until staff unlock it.` });
    await notify(topics.staff(r.id));
    const left = LIMITS.codeTriesPerDevice - devFails - 1;
    const res = NextResponse.json({ error: 'wrong_code', message: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left on this phone.` : 'Too many wrong codes on this phone. Please ask your waiter.', triesLeft: Math.max(0, left) }, { status: 400 });
    if (dev.isNew) setCookie(res, DEVICE_COOKIE, dev.id, 60 * 60 * 24 * 365);
    return res;
  }
  await db().from('attempts').insert({ restaurant_id: r.id, kind: 'join', ip, device_id: dev.id, session_id: s.id, success: true });
  const color = GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)];
  const gRow = must(await db().from('guests').insert({ restaurant_id: r.id, session_id: s.id, name: b.name, color, device_id: dev.id }).select('id').single()) as { id: string };
  const token = await signToken({ typ: 'guest', gid: gRow.id, sid: s.id, rid: r.id, tid: t.id }, 8 * 3600);
  await notify(topics.staff(r.id), topics.session(s.id));
  const res = ok({ ok: true });
  setCookie(res, guestCookie(r.slug), token, 8 * 3600);
  if (dev.isNew) setCookie(res, DEVICE_COOKIE, dev.id, 60 * 60 * 24 * 365);
  return res;
}
