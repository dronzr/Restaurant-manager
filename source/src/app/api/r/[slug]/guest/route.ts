import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';
import {
  ApiError, DEVICE_COOKIE, clientIp, db, deviceId, getRestaurant, guestCookie, handle, must, notify, ok,
  readGuest, secretsOf, setCookie, signToken, topics, type Restaurant,
} from '@/lib/server';
import { menuFor, ordersFor } from '@/lib/queries';
import { billFor, checkoutSignatureOk, onlineReady, razorpayOrder, razorpayOrderState, receiptOf, sendReceiptEmail, settleOnline, shareOf } from '@/lib/money';
import { CALL_REASONS, GUEST_COLORS, LIMITS, PAY_METHODS, PHONE_RE, REACTIONS, REVIEW_TAGS, maskPhone } from '@/lib/shared';
import { challengeView, duelAnswer, ensureTeam, initState, myRun, quizAnswer, quizStart, raceDone, runView, scoreboard, tttMove, withChallenge, type Challenge } from '@/lib/games';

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
  return {
    name: r.name, tagline: r.tagline, address: r.address, wifi: joined && r.wifi_ssid ? { ssid: r.wifi_ssid, pass: r.wifi_pass } : null,
    deal: deal ? { name: deal.name, price: r.deal_price, usual: deal.price_full } : null,
    games: r.games_on ? r.games : [], challenges: r.games_on && r.challenges_on, prize: r.prize, prizeTime: r.prize_time, pauseOnFood: r.pause_on_food, googleReview: r.google_review_url,
  };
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
      const sess = must(await db().from('table_sessions').select('id, bill_requested, confirm_all, dining_tables(number)').eq('id', sid).single()) as unknown as { id: string; bill_requested: boolean; confirm_all: boolean; dining_tables: { number: number } };
      if (Number.isFinite(tableParam) && tableParam > 0 && tableParam !== sess.dining_tables.number) {
        // they scanned a different table: drop the old join and show that table instead
      } else {
        const guests = must(await db().from('guests').select('id, name, color').eq('session_id', sid).eq('removed', false).order('joined_at')) as { id: string; name: string; color: string }[];
        const b = await billFor(r, sid, g.guest.id);
        const { orders, bill, paid } = b;
        const keys = await secretsOf(r.id);
        const member = await memberOf(g.guest.id);
        const call = must(await db().from('service_calls').select('id, reason, note, ack_by, created_at').eq('session_id', sid).is('done_at', null).order('created_at', { ascending: false }).limit(1)) as { id: string; reason: string; ack_by: string | null }[];
        const hasConfirmed = orders.some(o => o.status === 'confirmed');
        return ok({
          mode: 'joined', restaurant: publicRestaurant(r, menu, true), menu, table: { number: sess.dining_tables.number },
          me: { id: g.guest.id, name: g.guest.name, color: g.guest.color }, guests, orders,
          bill: { items: bill.items, total: bill.total, gst: bill.gst, paid, remaining: b.remaining, mine: b.mine, myPaid: b.myPaid, guestCount: b.guests, billRequested: sess.bill_requested, pending: b.live.some(p => p.guest_id === g.guest.id && p.status === 'pending') },
          rewards: r.rewards_on ? { perTen: r.points_per_10, need: r.reward_points, value: r.reward_value, member: member ? { phone: maskPhone(member.phone), points: member.points } : null } : null,
          online: onlineReady(keys), emailReceipts: !!(keys.resend_api_key && keys.receipt_from),
          receiptInfo: { address: r.address, phone: r.phone, gstin: r.gstin, note: r.receipt_note },
          call: call[0] || null, staffChecks: r.confirm_every || sess.confirm_all || !hasConfirmed, topics: [topics.session(sid)], now: Date.now(),
          ...(await gamesPayload(r, sid, g.guest.id, req.nextUrl.searchParams.get('games') === '1')),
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
const CallBody = z.object({ action: z.literal('call'), reason: z.string(), note: z.string().max(80).optional() });
const PayBody = z.object({ action: z.literal('pay'), split: z.enum(['mine', 'equal', 'custom']), custom: z.number().int().min(0).max(10_000_000).optional(), tipPct: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15)]), method: z.string() });
const OnlineBody = z.object({ action: z.literal('payOnline'), split: z.enum(['mine', 'equal', 'custom']), custom: z.number().int().min(0).max(10_000_000).optional(), tipPct: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15)]) });
const VerifyBody = z.object({ action: z.literal('payVerify'), orderId: z.string().min(6).max(60), paymentId: z.string().min(6).max(60), signature: z.string().regex(/^[a-f0-9]{64}$/) });
const MemberBody = z.object({ action: z.literal('member'), phone: z.string().regex(/^\d{10}$/) });
const EmailBody = z.object({ action: z.literal('emailReceipt'), email: z.string().trim().email().max(120) });
const ReviewBody = z.object({ action: z.literal('review'), stars: z.number().int().min(1).max(5), tags: z.array(z.string()).max(6), comment: z.string().max(300), dishes: z.record(z.string().max(60), z.union([z.literal(1), z.literal(-1)])).optional() });
const Id = z.string().uuid();
const GameBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('quizStart') }),
  z.object({ action: z.literal('quizAnswer'), runId: Id, answer: z.number().int().min(-1).max(5) }),
  z.object({ action: z.literal('team'), shuffle: z.boolean() }),
  z.object({ action: z.literal('look') }),
  z.object({ action: z.literal('noChallenges'), off: z.boolean() }),
  z.object({ action: z.literal('challenge'), to: Id, game: z.enum(['quiz', 'ttt', 'race']) }),
  z.object({ action: z.literal('respond'), id: Id, accept: z.boolean() }),
  z.object({ action: z.literal('cancel'), id: Id }),
  z.object({ action: z.literal('duelAnswer'), id: Id, answer: z.number().int().min(0).max(5) }),
  z.object({ action: z.literal('tttMove'), id: Id, cell: z.number().int().min(0).max(8) }),
  z.object({ action: z.literal('raceDone'), id: Id, ms: z.number().int().min(0).max(3_600_000) }),
  z.object({ action: z.literal('react'), id: Id, text: z.string() }),
  z.object({ action: z.literal('seen'), id: Id }),
]);
const GAME_ACTIONS = new Set(['quizStart', 'quizAnswer', 'team', 'look', 'noChallenges', 'challenge', 'respond', 'cancel', 'duelAnswer', 'tttMove', 'raceDone', 'react', 'seen']);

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

    if (GAME_ACTIONS.has(action)) return games(r, sid, gid, GameBody.parse(body));

    switch (action) {
      case 'order': {
        const b = OrderBody.parse(body);
        const waiting = must(await db().from('orders').select('id').eq('session_id', sid).eq('status', 'pending').limit(LIMITS.pendingOrdersPerSession)) as unknown[];
        if (waiting.length >= LIMITS.pendingOrdersPerSession) throw new ApiError(429, 'too_many_waiting', 'Your table has several orders waiting for the staff. Please wait for them to be confirmed.');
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
        const sx = must(await db().from('table_sessions').select('confirm_all').eq('id', sid).single()) as { confirm_all: boolean };
        const auto = !r.confirm_every && !sx.confirm_all && prior.length > 0;
        const o = must(await db().from('orders').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, status: auto ? 'confirmed' : 'pending', confirmed_at: auto ? new Date().toISOString() : null, confirmed_by: auto ? 'auto' : null }).select('id').single()) as { id: string };
        must(await db().from('order_items').insert(lines.map(l => ({ ...l, restaurant_id: r.id, order_id: o.id }))));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true, orderId: o.id, status: auto ? 'confirmed' : 'pending' });
      }
      case 'call': {
        const b = CallBody.parse(body);
        if (!CALL_REASONS.includes(b.reason)) throw new ApiError(400, 'bad_reason');
        const open = must(await db().from('service_calls').select('id').eq('session_id', sid).is('done_at', null).limit(1)) as unknown[];
        if (!open.length) must(await db().from('service_calls').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, reason: b.reason, note: (b.note || '').trim() }));
        if (b.reason === 'Bring the bill') must(await db().from('table_sessions').update({ bill_requested: true }).eq('id', sid));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok();
      }
      case 'bill': {
        must(await db().from('table_sessions').update({ bill_requested: true }).eq('id', sid));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok();
      }
      case 'pay': {
        const b0 = PayBody.parse(body);
        if (!PAY_METHODS.includes(b0.method)) throw new ApiError(400, 'bad_method');
        const b = await billFor(r, sid, gid);
        if (b.live.some(p => p.guest_id === gid && p.status === 'pending')) throw new ApiError(409, 'payment_waiting', 'Your last payment is still waiting for staff to confirm it.');
        const { amount, tip } = shareOf(b, b0);
        // Paid at the counter or to a waiter, so staff confirm it once they see the money.
        must(await db().from('payments').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, amount, tip, method: b0.method, status: 'pending' }));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true, amount, tip, method: b0.method });
      }
      case 'payOnline': {
        const b0 = OnlineBody.parse(body);
        const keys = await secretsOf(r.id);
        if (!onlineReady(keys)) throw new ApiError(409, 'online_off', 'Online payment is not switched on here. Please pay at the counter.');
        // Earlier online attempts by this guest: ask Razorpay about each before starting another, so money that
        // already arrived (for example, the phone lost signal before the confirmation) is recorded, never lost.
        const earlier = must(await db().from('payments').select('id, gateway_order').eq('session_id', sid).eq('guest_id', gid).eq('status', 'pending').not('gateway_order', 'is', null).order('created_at', { ascending: false })) as { id: string; gateway_order: string }[];
        if (earlier.length >= 5) throw new ApiError(429, 'too_many_tries', 'Too many online payment tries. Please pay at the counter.');
        for (const e of earlier) {
          if (e.gateway_order.startsWith('new_')) { await db().from('payments').delete().eq('id', e.id).eq('status', 'pending'); continue; } // never reached Razorpay
          const st = await razorpayOrderState(keys, e.gateway_order);
          if (st.paid) {
            await settleOnline(e.gateway_order, st.paid);
            await notify(topics.staff(r.id), topics.session(sid));
            throw new ApiError(409, 'already_paid', 'Your earlier online payment went through, so your bill is updated. No need to pay again.');
          }
          if (st.processing) throw new ApiError(409, 'payment_waiting', 'Your earlier online payment is still being processed. Please wait a minute before trying again.');
          // not paid: the row stays (it doesn't count toward the bill) so a late webhook can still settle it
        }
        const b = await billFor(r, sid, gid);
        if (b.live.some(p => p.guest_id === gid && p.status === 'pending')) throw new ApiError(409, 'payment_waiting', 'Your last payment is still waiting for staff to confirm it.');
        const { amount, tip } = shareOf(b, b0);
        const pay = must(await db().from('payments').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, amount, tip, method: 'Online', status: 'pending', gateway_order: 'new_' + crypto.randomUUID() }).select('id').single()) as { id: string };
        const orderId = await razorpayOrder(keys, (amount + tip) * 100, pay.id.slice(0, 40), { restaurant: r.slug, table_session: sid });
        must(await db().from('payments').update({ gateway_order: orderId }).eq('id', pay.id));
        return ok({ orderId, keyId: keys.razorpay_key_id, amount: amount + tip, name: r.name, guest: g.guest.name });
      }
      case 'payVerify': {
        const b0 = VerifyBody.parse(body);
        const keys = await secretsOf(r.id);
        if (!keys.razorpay_key_secret || !checkoutSignatureOk(keys.razorpay_key_secret, b0.orderId, b0.paymentId, b0.signature)) throw new ApiError(400, 'bad_signature', 'We could not confirm this payment. If money left your account, show this screen to staff.');
        const mine = must(await db().from('payments').select('id').eq('gateway_order', b0.orderId).eq('guest_id', gid).maybeSingle());
        if (!mine) throw new ApiError(404, 'no_payment');
        await settleOnline(b0.orderId, b0.paymentId);
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true });
      }
      case 'member': {
        const b0 = MemberBody.parse(body);
        if (!r.rewards_on) throw new ApiError(409, 'rewards_off', 'Reward points are switched off.');
        if (!PHONE_RE.test(b0.phone)) throw new ApiError(400, 'bad_phone', 'Please enter a 10-digit mobile number.');
        const me = must(await db().from('guests').select('member_id').eq('id', gid).single()) as { member_id: string | null };
        if (me.member_id) throw new ApiError(409, 'already_saved', 'Your points are already being saved to a number.');
        let m = must(await db().from('members').select('id').eq('restaurant_id', r.id).eq('phone', b0.phone).maybeSingle()) as { id: string } | null;
        if (!m) {
          const ins = await db().from('members').insert({ restaurant_id: r.id, phone: b0.phone, name: g.guest.name }).select('id').single();
          m = ins.data as { id: string } | null;
          if (!m) m = must(await db().from('members').select('id').eq('restaurant_id', r.id).eq('phone', b0.phone).single()) as { id: string }; // added by someone else a moment ago
        }
        must(await db().from('guests').update({ member_id: m.id }).eq('id', gid));
        // points for payments already confirmed during this visit
        const done = must(await db().from('payments').select('id').eq('session_id', sid).eq('guest_id', gid).eq('status', 'paid').neq('method', 'Reward')) as { id: string }[];
        for (const p of done) await db().rpc('rm_points_for_payment', { p_payment: p.id });
        const after = await memberOf(gid);
        return ok({ member: after ? { phone: maskPhone(after.phone), points: after.points } : null });
      }
      case 'redeem': {
        if (!r.rewards_on) throw new ApiError(409, 'rewards_off', 'Reward points are switched off.');
        const m = await memberOf(gid);
        if (!m || m.points < r.reward_points) throw new ApiError(409, 'not_enough', `You need ${r.reward_points} points for ₹${r.reward_value} off.`);
        const b = await billFor(r, sid, gid);
        if (b.live.some(p => p.status === 'pending' && (p.guest_id === gid || (p.method === 'Reward' && p.member_id === m.id)))) throw new ApiError(409, 'payment_waiting', 'Your last payment is still waiting for staff to confirm it.');
        const amount = Math.min(r.reward_value, b.remaining);
        if (amount <= 0) throw new ApiError(400, 'nothing_to_pay', 'There is nothing left to pay.');
        must(await db().from('payments').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, amount, tip: 0, method: 'Reward', status: 'pending', member_id: m.id }));
        await notify(topics.staff(r.id), topics.session(sid));
        return ok({ ok: true, amount });
      }
      case 'receipt': {
        const b = await billFor(r, sid, gid);
        return ok({ receipt: receiptOf(r, await tableNo(sid), b, await memberOf(gid)) });
      }
      case 'emailReceipt': {
        const b0 = EmailBody.parse(body);
        const keys = await secretsOf(r.id);
        if (!keys.resend_api_key || !keys.receipt_from) throw new ApiError(409, 'email_off', 'Emailed receipts are not switched on here. You can download it instead.');
        const sent = must(await db().from('receipt_emails').select('id').eq('session_id', sid).eq('guest_id', gid).limit(LIMITS.receiptEmailsPerGuest)) as unknown[];
        if (sent.length >= LIMITS.receiptEmailsPerGuest) throw new ApiError(429, 'email_limit', 'We have already emailed this receipt. You can download it instead.');
        const b = await billFor(r, sid, gid);
        must(await db().from('receipt_emails').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid }));
        await sendReceiptEmail(keys.resend_api_key, keys.receipt_from, b0.email, receiptOf(r, await tableNo(sid), b, null));
        return ok({ ok: true });
      }
      case 'review': {
        const b = ReviewBody.parse(body);
        const before = must(await db().from('reviews').select('id').eq('session_id', sid).eq('guest_id', gid).limit(1)) as unknown[];
        if (before.length) throw new ApiError(409, 'already_reviewed', 'Thanks, we already have your review.');
        const tags = b.tags.filter(t => REVIEW_TAGS.includes(t));
        must(await db().from('reviews').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, stars: b.stars, tags, comment: b.comment.trim(), dish_votes: b.dishes || {} }));
        if (b.stars <= 3) {
          const s = must(await db().from('table_sessions').select('table_id, dining_tables(number)').eq('id', sid).single()) as unknown as { table_id: string; dining_tables: { number: number } };
          must(await db().from('alerts').insert({ restaurant_id: r.id, table_id: s.table_id, kind: 'review', message: `${g.guest.name} at Table ${s.dining_tables.number} rated ${b.stars}★${tags.length ? ' (' + tags.join(', ') + ')' : ''}${b.comment.trim() ? ': "' + b.comment.trim().slice(0, 80) + '"' : ''}. They may still be at the table.` }));
          await notify(topics.staff(r.id));
        }
        return ok();
      }
      default:
        throw new ApiError(400, 'unknown_action');
    }
  });
}

async function memberOf(gid: string) {
  const g = must(await db().from('guests').select('member_id').eq('id', gid).maybeSingle()) as { member_id: string | null } | null;
  if (!g?.member_id) return null;
  return must(await db().from('members').select('id, phone, points').eq('id', g.member_id).maybeSingle()) as { id: string; phone: string; points: number } | null;
}

/* ---------------- joining a table: the anti-fraud gate ---------------- */
async function join(req: NextRequest, r: Restaurant, b: z.infer<typeof JoinBody>): Promise<NextResponse> {
  const ip = clientIp(req), dev = deviceId(req);
  const t = await tableByNumber(r, b.table);
  if (!sameText(t.qr_token, b.k)) { await badQr(r, t, req); throw new ApiError(403, 'bad_qr', 'This QR code no longer works. Please scan the code on your table.'); }
  const s = await openSession(t.id);
  if (!s) throw new ApiError(409, 'not_open', 'This table is not open yet. Your waiter opens it when they seat you.');
  if (s.locked) throw new ApiError(423, 'locked', 'Joining this table is paused. Please ask your waiter.');
  // One guess at a time per table, checked and counted inside the database, so a burst of guesses can't get past the limits.
  const a = must(await db().rpc('rm_join_attempt', { p_session: s.id, p_code: b.code, p_ip: ip, p_device: dev.id, p_max_device: LIMITS.codeTriesPerDevice, p_max_table: LIMITS.codeTriesPerTable, p_max_ip: LIMITS.codeTriesPerIp15m })) as { result: string; failed?: number; locked?: boolean; left?: number };
  if (a.result === 'not_open') throw new ApiError(409, 'not_open', 'This table is not open yet. Your waiter opens it when they seat you.');
  if (a.result === 'locked') throw new ApiError(423, 'locked', 'Joining this table is paused. Please ask your waiter.');
  if (a.result === 'ip_limit') throw new ApiError(429, 'slow_down', 'Too many wrong codes from this network. Please ask your waiter.');
  if (a.result === 'device_limit') throw new ApiError(429, 'device_blocked', 'Too many wrong codes on this phone. Please ask your waiter.');
  if (a.result === 'wrong') {
    if (a.locked) await db().from('alerts').insert({ restaurant_id: r.id, table_id: t.id, kind: 'security', message: `${a.failed} wrong table codes were tried on Table ${t.number}. Joining is locked until staff unlock it.` });
    await notify(topics.staff(r.id));
    const left = a.left || 0;
    const res = NextResponse.json({ error: 'wrong_code', message: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left on this phone.` : 'Too many wrong codes on this phone. Please ask your waiter.', triesLeft: Math.max(0, left) }, { status: 400 });
    if (dev.isNew) setCookie(res, DEVICE_COOKIE, dev.id, 60 * 60 * 24 * 365);
    return res;
  }
  const color = GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)];
  const gRow = must(await db().from('guests').insert({ restaurant_id: r.id, session_id: s.id, name: b.name, color, device_id: dev.id }).select('id').single()) as { id: string };
  const token = await signToken({ typ: 'guest', gid: gRow.id, sid: s.id, rid: r.id, tid: t.id }, 8 * 3600);
  await notify(topics.staff(r.id), topics.session(s.id));
  const res = ok({ ok: true });
  setCookie(res, guestCookie(r.slug), token, 8 * 3600);
  if (dev.isNew) setCookie(res, DEVICE_COOKIE, dev.id, 60 * 60 * 24 * 365);
  return res;
}

/* ---------------- games and table challenges ---------------- */
type Teams = { from: { team: string; table: number; session: string }; to: { team: string; table: number; session: string } };
async function teamsOf(c: Challenge): Promise<Teams> {
  const rows = must(await db().from('table_sessions').select('id, team, dining_tables(number)').in('id', [c.from_session, c.to_session])) as unknown as { id: string; team: string; dining_tables: { number: number } }[];
  const f = rows.find(x => x.id === c.from_session), t = rows.find(x => x.id === c.to_session);
  return { from: { team: f?.team || 'Team', table: f?.dining_tables.number || 0, session: c.from_session }, to: { team: t?.team || 'Team', table: t?.dining_tables.number || 0, session: c.to_session } };
}
// The challenge this table should see now: an invite, a game in play, or a result not yet closed.
async function currentChallenge(sid: string): Promise<Challenge | null> {
  const since = new Date(Date.now() - 20 * 60000).toISOString();
  const rows = must(await db().from('challenges').select('*').or(`from_session.eq.${sid},to_session.eq.${sid}`).gte('created_at', since).order('created_at', { ascending: false }).limit(5)) as Challenge[];
  for (const c0 of rows) {
    let c = c0;
    if (c.status === 'pending' || c.status === 'active') c = await withChallenge(c.id, sid);
    const side = c.from_session === sid ? 'from' : 'to';
    if (c.status === 'pending' || c.status === 'active') return c;
    if (c.status === 'done' && !c.state.seen?.[side]) return c;
    if ((c.status === 'declined' || c.status === 'expired') && side === 'from' && !c.state.seen?.from && Date.now() - Date.parse(c.updated_at) < 60000) return c;
  }
  return null;
}
async function gamesPayload(r: Restaurant, sid: string, gid: string, full: boolean) {
  if (!r.games_on) return { games: null };
  const [run, ch] = await Promise.all([myRun(gid), r.challenges_on ? currentChallenge(sid) : Promise.resolve(null)]);
  const challenge = ch ? challengeView(ch, ch.from_session === sid ? 'from' : 'to', await teamsOf(ch)) : null;
  const out: Record<string, unknown> = { quiz: runView(run), challenge };
  if (full) {
    out.board = await scoreboard(r, sid);
    out.team = await ensureTeam(r, sid);
    if (r.challenges_on) out.rivals = await rivals(r, sid);
    const me = must(await db().from('table_sessions').select('no_challenges').eq('id', sid).single()) as { no_challenges: boolean };
    out.noChallenges = me.no_challenges;
  }
  return { games: out };
}
// Other seated tables this table could challenge.
async function rivals(r: Restaurant, sid: string) {
  const open = must(await db().from('table_sessions').select('id, team, no_challenges, looking_until, dining_tables(number)').eq('restaurant_id', r.id).is('closed_at', null).neq('id', sid)) as unknown as { id: string; team: string; no_challenges: boolean; looking_until: string | null; dining_tables: { number: number } }[];
  if (!open.length) return [];
  const ids = open.map(o => o.id);
  const busy = must(await db().from('challenges').select('from_session, to_session').in('status', ['pending', 'active']).or(`from_session.in.(${ids.join(',')}),to_session.in.(${ids.join(',')})`)) as { from_session: string; to_session: string }[];
  const orders = await ordersFor(ids);
  const board = await scoreboard(r, null);
  return open.map(o => {
    const items = orders.filter(x => x.session_id === o.id && x.status === 'confirmed').flatMap(x => x.items);
    const eating = items.length > 0 && items.every(i => i.status === 'served');
    const inGame = busy.some(b => b.from_session === o.id || b.to_session === o.id);
    const state = o.no_challenges ? 'off' : inGame ? 'busy' : eating ? 'eating' : 'waiting';
    return { id: o.id, table: o.dining_tables.number, team: o.team || `Table ${o.dining_tables.number}`, state, looking: !!o.looking_until && Date.parse(o.looking_until) > Date.now(), wins: board.find(b => b.table === o.dining_tables.number)?.wins || 0 };
  }).sort((a, b) => (a.state === 'waiting' ? 0 : 1) - (b.state === 'waiting' ? 0 : 1) || Number(b.looking) - Number(a.looking) || a.table - b.table);
}

async function games(r: Restaurant, sid: string, gid: string, b: z.infer<typeof GameBody>): Promise<NextResponse> {
  if (!r.games_on) throw new ApiError(403, 'games_off', 'Games are switched off right now.');
  const needChallenges = () => { if (!r.challenges_on) throw new ApiError(403, 'challenges_off', 'Table challenges are switched off right now.'); };
  switch (b.action) {
    case 'quizStart': return ok({ quiz: await quizStart(r, sid, gid) });
    case 'quizAnswer': return ok(await quizAnswer(r, sid, gid, b.runId, b.answer));
    case 'team': { const team = await ensureTeam(r, sid, b.shuffle); await notify(topics.session(sid)); return ok({ team }); }
    case 'look': must(await db().from('table_sessions').update({ looking_until: new Date(Date.now() + 5 * 60000).toISOString() }).eq('id', sid)); return ok();
    case 'noChallenges': must(await db().from('table_sessions').update({ no_challenges: b.off }).eq('id', sid)); await notify(topics.session(sid)); return ok();
    case 'challenge': {
      needChallenges();
      const target = must(await db().from('table_sessions').select('id, no_challenges, closed_at').eq('id', b.to).eq('restaurant_id', r.id).maybeSingle()) as { id: string; no_challenges: boolean; closed_at: string | null } | null;
      if (!target || target.closed_at || target.id === sid) throw new ApiError(404, 'no_table', 'That table has left.');
      if (target.no_challenges) throw new ApiError(409, 'not_playing', 'That table is not taking challenges right now.');
      if (await currentChallenge(sid).then(c => c && (c.status === 'pending' || c.status === 'active'))) throw new ApiError(409, 'busy', 'Finish your current challenge first.');
      if (await currentChallenge(b.to).then(c => c && (c.status === 'pending' || c.status === 'active'))) throw new ApiError(409, 'busy_them', 'That table is already playing. Try another table.');
      await ensureTeam(r, sid); await ensureTeam(r, b.to);
      const c = must(await db().from('challenges').insert({ restaurant_id: r.id, from_session: sid, to_session: b.to, game: b.game }).select('id').single()) as { id: string };
      await notify(topics.session(sid), topics.session(b.to));
      return ok({ id: c.id });
    }
    case 'respond': {
      needChallenges();
      await withChallenge(b.id, sid, (c, side) => {
        if (side !== 'to' || c.status !== 'pending') return;
        return { ...c, status: b.accept ? 'active' : 'declined', state: b.accept ? { ...initState(c.game) } as Challenge['state'] : c.state };
      });
      return ok();
    }
    case 'cancel': await withChallenge(b.id, sid, c => c.status === 'pending' || c.status === 'active' ? { ...c, status: 'cancelled' } : undefined); return ok();
    case 'duelAnswer': await withChallenge(b.id, sid, (c, side) => duelAnswer(c, side, b.answer)); return ok();
    case 'tttMove': await withChallenge(b.id, sid, (c, side) => tttMove(c, side, b.cell)); return ok();
    case 'raceDone': await withChallenge(b.id, sid, (c, side) => raceDone(c, side, b.ms)); return ok();
    case 'react': {
      if (!REACTIONS.includes(b.text)) throw new ApiError(400, 'bad_reaction');
      await withChallenge(b.id, sid, (c, side) => ({ ...c, state: { ...c.state, reactions: { ...(c.state.reactions || {}), [side]: { t: b.text, at: Date.now() } } } }));
      return ok();
    }
    case 'seen': await withChallenge(b.id, sid, (c, side) => (c.status === 'pending' || c.status === 'active') ? undefined : ({ ...c, state: { ...c.state, seen: { ...(c.state.seen || {}), [side]: true } } })); return ok();
  }
}

async function tableNo(sid: string) {
  const t = must(await db().from('table_sessions').select('dining_tables(number)').eq('id', sid).single()) as unknown as { dining_tables: { number: number } };
  return t.dining_tables.number;
}
