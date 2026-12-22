import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ApiError, db, env, getRestaurant, secretsOf, guestUrl, handle, must, notify, ok, qrToken, requireStaff, setCookie, signToken, staffCookie, topics, type Restaurant } from '@/lib/server';
import { billOf, counts, menuFor, ordersFor, paymentsFor } from '@/lib/queries';
import { ALLERGENS, LIMITS, STATIONS, type Role } from '@/lib/shared';
import { scoreboard } from '@/lib/games';

type Ctx = { params: Promise<{ slug: string }> };
const DAY = 86400000;

export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['manager']);
    const sp = req.nextUrl.searchParams, section = sp.get('section') || 'today';
    const tz = Math.max(-840, Math.min(840, Number(sp.get('tz')) || 0)); // browser getTimezoneOffset(), minutes
    const base = { me, restaurant: { name: r.name }, topics: [topics.staff(r.id)] };

    if (section === 'menu') return ok({ ...base, menu: await menuFor(r.id, true) });
    if (section === 'settings') return ok({ ...base, settings: { name: r.name, tagline: r.tagline, address: r.address, wifi_ssid: r.wifi_ssid, wifi_pass: r.wifi_pass, confirm_every: r.confirm_every, deal_on: r.deal_on, deal_item_id: r.deal_item_id, deal_price: r.deal_price, games_on: r.games_on, games: r.games, challenges_on: r.challenges_on, prize: r.prize, prize_time: r.prize_time, pause_on_food: r.pause_on_food, google_review_url: r.google_review_url, gstin: r.gstin, gst_rate: Number(r.gst_rate), gst_included: r.gst_included, receipt_note: r.receipt_note, phone: r.phone, rewards_on: r.rewards_on, points_per_10: r.points_per_10, reward_points: r.reward_points, reward_value: r.reward_value, display_on: r.display_on }, keys: await keyFlags(r.id), webhookUrl: `${env.url}/functions/v1/api/razorpay/${r.slug}`, members: await memberStats(r.id), openTables: (must(await db().from('table_sessions').select('id').eq('restaurant_id', r.id).is('closed_at', null)) as unknown[]).length, menu: (await menuFor(r.id, true)).map(m => ({ id: m.id, name: m.name })) });
    if (section === 'staff') {
      const staff = must(await db().from('staff').select('id, name, role').eq('restaurant_id', r.id).eq('active', true).order('name')) as { id: string; name: string; role: string }[];
      const opened = must(await db().from('table_sessions').select('opened_by, opened_at').eq('restaurant_id', r.id).order('opened_at', { ascending: false }).limit(300)) as { opened_by: string | null; opened_at: string }[];
      return ok({ ...base, staff: staff.map(s => ({ ...s, lastSeat: opened.find(o => o.opened_by === s.id)?.opened_at || null })) });
    }
    if (section === 'tables') {
      const tables = must(await db().from('dining_tables').select('id, number, seats, qr_token').eq('restaurant_id', r.id).eq('active', true).order('number')) as { id: string; number: number; seats: number; qr_token: string }[];
      const open = must(await db().from('table_sessions').select('table_id').eq('restaurant_id', r.id).is('closed_at', null)) as { table_id: string }[];
      return ok({ ...base, tables: await Promise.all(tables.map(async t => { const url = guestUrl(r.slug, t.number, t.qr_token); return { id: t.id, number: t.number, seats: t.seats, url, seated: open.some(o => o.table_id === t.id) }; })) });
    }
    // today / reports
    const localMidnight = (t: number) => { const local = t - tz * 60000; return local - (local % DAY) + tz * 60000; };
    const today = localMidnight(Date.now());
    const ranges: Record<string, [number, number]> = { today: [today, Date.now() + 1], yesterday: [today - DAY, today], week: [today - 6 * DAY, Date.now() + 1], month: [today - 29 * DAY, Date.now() + 1], all: [0, Date.now() + 1] };
    const [from, to] = ranges[section === 'today' ? 'today' : sp.get('range') || 'today'] || ranges.today;
    const rep = await report(r, from, to, localMidnight);
    const open = must(await db().from('table_sessions').select('id').eq('restaurant_id', r.id).is('closed_at', null)) as unknown[];
    const calls = must(await db().from('service_calls').select('id').eq('restaurant_id', r.id).is('done_at', null)) as unknown[];
    const alerts = must(await db().from('alerts').select('id, kind, message, created_at').eq('restaurant_id', r.id).is('dismissed_at', null).order('created_at', { ascending: false }).limit(10));
    return ok({ ...base, report: rep, alerts, live: { openTables: open.length, calls: calls.length }, board: await scoreboard(r, null), prize: r.games_on && r.prize ? { prize: r.prize, time: r.prize_time } : null });
  });
}

async function report(r: Restaurant, from: number, to: number, localMidnight: (t: number) => number) {
  const f = new Date(from).toISOString(), t = new Date(to).toISOString();
  const sessions = must(await db().from('table_sessions').select('id, party, opened_at, closed_at, dining_tables(number)').eq('restaurant_id', r.id).gte('opened_at', f).lt('opened_at', t).order('opened_at', { ascending: false }).limit(500)) as unknown as { id: string; party: number; opened_at: string; closed_at: string | null; dining_tables: { number: number } }[];
  const sids = sessions.map(s => s.id);
  const [orders, pays] = await Promise.all([ordersFor(sids), paymentsFor(sids)]);
  const reviews = sids.length ? must(await db().from('reviews').select('session_id, stars, tags, comment, created_at, dish_votes, guests(name)').in('session_id', sids)) as unknown as { session_id: string; stars: number; tags: string[]; comment: string; created_at: string; dish_votes: Record<string, number>; guests: { name: string } | null }[] : [];
  const paidAll = pays.filter(p => p.status === 'paid');
  const paid = paidAll.filter(p => p.method !== 'Reward'); // rewards are a discount, not money in
  const rewards = paidAll.filter(p => p.method === 'Reward').reduce((s, p) => s + p.amount, 0);
  const confirmed = orders.filter(o => o.status === 'confirmed');
  const kitchenTimes = confirmed.flatMap(o => o.items.filter(i => i.ready_at && o.confirmed_at).map(i => Date.parse(i.ready_at!) - Date.parse(o.confirmed_at!)));
  const dishes: Record<string, { qty: number; revenue: number }> = {};
  confirmed.forEach(o => o.items.forEach(i => { const d = (dishes[i.name] ||= { qty: 0, revenue: 0 }); d.qty += i.qty; d.revenue += i.qty * i.unit_price; }));
  const methods: Record<string, number> = {};
  paid.forEach(p => { methods[p.method] = (methods[p.method] || 0) + p.amount + p.tip; });
  const byDay: Record<string, number> = {}, byHour: Record<string, number> = {};
  paid.forEach(p => { const t = Date.parse(p.created_at), k = String(localMidnight(t)); byDay[k] = (byDay[k] || 0) + p.amount; const h = String(Math.floor((t - localMidnight(t)) / 3600000)); byHour[h] = (byHour[h] || 0) + p.amount; });
  const sales = paid.reduce((s, p) => s + p.amount, 0);
  return {
    from, to, sales, rewards, gst: Math.round(sessions.reduce((s, x) => s + billOf(orders.filter(o => o.session_id === x.id), r).gst.tax, 0) * 100) / 100, tips: paid.reduce((s, p) => s + p.tip, 0), visits: sessions.length, guests: sessions.reduce((s, x) => s + x.party, 0), orders: confirmed.length,
    avgBill: sessions.length ? sales / sessions.length : 0,
    avgKitchenMs: kitchenTimes.length ? kitchenTimes.reduce((a, b) => a + b, 0) / kitchenTimes.length : 0,
    avgRating: reviews.length ? reviews.reduce((s, x) => s + x.stars, 0) / reviews.length : null,
    byDay, byHour, dishes, methods, splitTables: sessions.filter(s => pays.filter(p => p.session_id === s.id).length > 1).length,
    likes: reviews.reduce((acc, x) => { for (const [k, v] of Object.entries(x.dish_votes || {})) { const d = (acc[k] ||= { up: 0, down: 0 }); if (v > 0) d.up++; else d.down++; } return acc; }, {} as Record<string, { up: number; down: number }>),
    history: sessions.slice(0, 60).map(s => {
      const os = orders.filter(o => o.session_id === s.id), bill = billOf(os, r), ps = pays.filter(p => p.session_id === s.id && counts(p));
      return { id: s.id, table: s.dining_tables.number, party: s.party, opened_at: s.opened_at, closed_at: s.closed_at, total: bill.total, paid: ps.reduce((a, p) => a + p.amount, 0),
        items: bill.items.map(i => ({ name: i.name, qty: i.qty, price: i.unit_price, guest: i.guest_name })), payments: ps.map(p => ({ amount: p.amount, tip: p.tip, method: p.method, status: p.status })),
        reviews: reviews.filter(x => x.session_id === s.id).map(x => ({ stars: x.stars, tags: x.tags, comment: x.comment, name: x.guests?.name || 'Guest' })) };
    }),
  };
}

const ItemBody = z.object({
  action: z.literal('saveItem'), id: z.string().uuid().nullable(), name: z.string().trim().min(1).max(40), description: z.string().trim().max(120), category: z.string().trim().min(1).max(24),
  price_full: z.number().int().positive().max(1_000_000), price_half: z.number().int().positive().nullable(), veg: z.boolean(), spice: z.number().int().min(0).max(3),
  allergens: z.array(z.string()).max(ALLERGENS.length), station: z.string(), deal_eligible: z.boolean(), hidden: z.boolean(), photo_url: z.string().url().nullable(), label: z.string().trim().max(20), sold_out: z.boolean().optional(),
});
const Body = z.discriminatedUnion('action', [
  ItemBody,
  z.object({ action: z.literal('deleteItem'), id: z.string().uuid() }),
  z.object({ action: z.literal('addTable') }),
  z.object({ action: z.literal('seats'), id: z.string().uuid(), seats: z.number().int().min(1).max(30) }),
  z.object({ action: z.literal('replaceQr'), id: z.string().uuid() }),
  z.object({ action: z.literal('deleteTable'), id: z.string().uuid() }),
  z.object({ action: z.literal('addStaff'), name: z.string().trim().min(1).max(24), role: z.enum(['manager', 'waiter', 'kitchen']), pin: z.string().regex(/^\d{4,6}$/) }),
  z.object({ action: z.literal('setPin'), id: z.string().uuid(), pin: z.string().regex(/^\d{4,6}$/) }),
  z.object({ action: z.literal('removeStaff'), id: z.string().uuid() }),
  z.object({ action: z.literal('settings'), name: z.string().trim().min(1).max(40), tagline: z.string().trim().max(60), address: z.string().trim().max(120), wifi_ssid: z.string().trim().max(32), wifi_pass: z.string().max(63), confirm_every: z.boolean(), deal_on: z.boolean(), deal_item_id: z.string().uuid().nullable(), deal_price: z.number().int().min(0).max(100000),
    games_on: z.boolean(), games: z.array(z.enum(['quiz', 'memory', 'ttt'])), challenges_on: z.boolean(), prize: z.string().trim().max(40), prize_time: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/), pause_on_food: z.boolean(), google_review_url: z.string().trim().max(300).refine(v => v === '' || /^https:\/\//.test(v), 'Use a link that starts with https://') }),
  z.object({ action: z.literal('closeAll') }),
  z.object({ action: z.literal('billing'), gstin: z.string().trim().toUpperCase().regex(/^$|^[0-9]{2}[A-Z0-9]{13}$/, 'A GSTIN has 15 letters and numbers'), gst_rate: z.number().min(0).max(28), gst_included: z.boolean(), receipt_note: z.string().trim().max(140), phone: z.string().trim().max(20) }),
  z.object({ action: z.literal('rewards'), rewards_on: z.boolean(), points_per_10: z.number().int().min(0).max(10), reward_points: z.number().int().min(10).max(100000), reward_value: z.number().int().min(1).max(100000) }),
  z.object({ action: z.literal('display'), display_on: z.boolean() }),
  z.object({ action: z.literal('secret'), key: z.enum(['razorpay_key_id', 'razorpay_key_secret', 'razorpay_webhook_secret', 'resend_api_key', 'receipt_from']), value: z.string().trim().max(200).nullable(), pin: z.string().regex(/^\d{4,6}$/) }),
]);

// Managers can do everything, so new or changed manager PINs must be long enough not to be guessed.
function checkManagerPin(role: string, pin: string) {
  if (role === 'manager' && pin.length < LIMITS.managerPinDigits) throw new ApiError(400, 'pin_short', `A manager needs a ${LIMITS.managerPinDigits}-digit PIN.`);
}

async function pinInUse(rid: string, pin: string, exceptId?: string) {
  const staff = must(await db().from('staff').select('id, pin_hash').eq('restaurant_id', rid).eq('active', true)) as { id: string; pin_hash: string }[];
  for (const s of staff) if (s.id !== exceptId && await bcrypt.compare(pin, s.pin_hash)) return true;
  return false;
}

export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const me = await requireStaff(req, r, ['manager']);
    const b = Body.parse(await req.json().catch(() => ({})));
    switch (b.action) {
      case 'saveItem': {
        if (!STATIONS[b.station]) throw new ApiError(400, 'bad_station');
        if (b.price_half && b.price_half >= b.price_full) throw new ApiError(400, 'bad_price', 'The half price must be less than the full price.');
        if (b.photo_url && !b.photo_url.startsWith(env.url + '/storage/')) throw new ApiError(400, 'bad_photo');
        const row = { restaurant_id: r.id, name: b.name, description: b.description, category: b.category, price_full: b.price_full, price_half: b.price_half, veg: b.veg, spice: b.spice, allergens: b.allergens.filter(a => ALLERGENS.includes(a)), station: b.station, deal_eligible: b.deal_eligible, hidden: b.hidden, photo_url: b.photo_url, label: b.label, ...(b.sold_out === undefined ? {} : { sold_out: b.sold_out }) };
        if (b.id) must(await db().from('menu_items').update(row).eq('id', b.id).eq('restaurant_id', r.id));
        else must(await db().from('menu_items').insert({ ...row, sort: Math.floor(Date.now() / 1000) }));
        break;
      }
      case 'deleteItem': must(await db().from('menu_items').update({ deleted_at: new Date().toISOString() }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'addTable': {
        const last = must(await db().from('dining_tables').select('number').eq('restaurant_id', r.id).order('number', { ascending: false }).limit(1)) as { number: number }[];
        must(await db().from('dining_tables').insert({ restaurant_id: r.id, number: (last[0]?.number || 0) + 1, seats: 4, qr_token: qrToken() }));
        break;
      }
      case 'seats': must(await db().from('dining_tables').update({ seats: b.seats }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'replaceQr': must(await db().from('dining_tables').update({ qr_token: qrToken() }).eq('id', b.id).eq('restaurant_id', r.id)); break;
      case 'deleteTable': {
        const open = must(await db().from('table_sessions').select('id').eq('table_id', b.id).is('closed_at', null).limit(1)) as unknown[];
        if (open.length) throw new ApiError(409, 'table_open', 'Close the table before deleting it.');
        // keep the row for order history; give its number back so it can be reused
        must(await db().from('dining_tables').update({ active: false, number: 100000 + Math.floor(Math.random() * 899999) }).eq('id', b.id).eq('restaurant_id', r.id));
        break;
      }
      case 'addStaff': {
        checkManagerPin(b.role, b.pin);
        if (await pinInUse(r.id, b.pin)) throw new ApiError(409, 'pin_taken', 'Someone already uses that PIN. Pick another.');
        must(await db().from('staff').insert({ restaurant_id: r.id, name: b.name, role: b.role as Role, pin_hash: await bcrypt.hash(b.pin, 10) }));
        break;
      }
      case 'setPin': {
        const who = must(await db().from('staff').select('role').eq('id', b.id).eq('restaurant_id', r.id).maybeSingle()) as { role: Role } | null;
        if (!who) throw new ApiError(404, 'not_found');
        checkManagerPin(who.role, b.pin);
        if (await pinInUse(r.id, b.pin, b.id)) throw new ApiError(409, 'pin_taken', 'Someone already uses that PIN. Pick another.');
        // A new PIN signs that person out on every phone. Whole seconds, so a token issued right after still counts.
        const cutoff = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
        must(await db().from('staff').update({ pin_hash: await bcrypt.hash(b.pin, 10), tokens_valid_after: cutoff }).eq('id', b.id).eq('restaurant_id', r.id));
        if (b.id === me.stid) {
          // keep the manager who changed their own PIN signed in on this phone
          const res = ok();
          setCookie(res, staffCookie(slug), await signToken({ typ: 'staff', stid: me.stid, rid: r.id, role: me.role, name: me.name }, 12 * 3600), 12 * 3600);
          return res;
        }
        break;
      }
      case 'removeStaff': {
        if (b.id === me.stid) throw new ApiError(400, 'self', 'You cannot remove yourself.');
        const target = must(await db().from('staff').select('role').eq('id', b.id).eq('restaurant_id', r.id).maybeSingle()) as { role: Role } | null;
        if (!target) throw new ApiError(404, 'not_found');
        must(await db().from('staff').update({ active: false, tokens_valid_after: new Date().toISOString() }).eq('id', b.id).eq('restaurant_id', r.id));
        break;
      }
      case 'billing': must(await db().from('restaurants').update({ gstin: b.gstin, gst_rate: b.gst_rate, gst_included: b.gst_included, receipt_note: b.receipt_note, phone: b.phone }).eq('id', r.id)); break;
      case 'rewards': must(await db().from('restaurants').update({ rewards_on: b.rewards_on, points_per_10: b.points_per_10, reward_points: b.reward_points, reward_value: b.reward_value }).eq('id', r.id)); break;
      case 'display': must(await db().from('restaurants').update({ display_on: b.display_on }).eq('id', r.id)); break;
      case 'secret': {
        // Keys are write-only: they can be replaced or removed, never read back.
        // Payment and email keys decide where guests' money and receipts go, so the manager types their own PIN again,
        // and every change leaves an alert on the staff screens.
        const mine = must(await db().from('staff').select('pin_hash').eq('id', me.stid).maybeSingle()) as { pin_hash: string } | null;
        if (!mine || !(await bcrypt.compare(b.pin, mine.pin_hash))) {
          await db().from('alerts').insert({ restaurant_id: r.id, kind: 'security', message: `${me.name} tried to change a payment or email key with a wrong PIN.` });
          await notify(topics.staff(r.id));
          throw new ApiError(403, 'wrong_pin', 'That PIN is not right. Type your own PIN to change keys.');
        }
        if (b.key === 'razorpay_key_id' && b.value && !/^rzp_(test|live)_[A-Za-z0-9]{8,}$/.test(b.value)) throw new ApiError(400, 'bad_key', 'A Razorpay key id starts with rzp_test_ or rzp_live_.');
        if (b.key === 'receipt_from' && b.value && !/^[^<>]{0,60}<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(b.value)) throw new ApiError(400, 'bad_from', 'Use an address like Sudama Kuti <receipts@yourdomain.in>.');
        if (b.value) must(await db().from('restaurant_secrets').upsert({ restaurant_id: r.id, key: b.key, value: b.value, updated_at: new Date().toISOString() }));
        else must(await db().from('restaurant_secrets').delete().eq('restaurant_id', r.id).eq('key', b.key));
        const names: Record<string, string> = { razorpay_key_id: 'Razorpay key id', razorpay_key_secret: 'Razorpay key secret', razorpay_webhook_secret: 'Razorpay webhook secret', resend_api_key: 'Resend API key', receipt_from: 'receipt sender address' };
        await db().from('alerts').insert({ restaurant_id: r.id, kind: 'security', message: `${me.name} ${b.value ? 'changed' : 'removed'} the ${names[b.key]}.` });
        await notify(topics.staff(r.id));
        return ok({ ok: true, keys: await keyFlags(r.id) });
      }
      case 'settings': {
        if (b.deal_item_id) { const d = must(await db().from('menu_items').select('id').eq('id', b.deal_item_id).eq('restaurant_id', r.id).maybeSingle()); if (!d) throw new ApiError(400, 'bad_item'); }
        must(await db().from('restaurants').update({ name: b.name, tagline: b.tagline, address: b.address, wifi_ssid: b.wifi_ssid, wifi_pass: b.wifi_pass, confirm_every: b.confirm_every, deal_on: b.deal_on, deal_item_id: b.deal_item_id, deal_price: b.deal_price, games_on: b.games_on, games: b.games, challenges_on: b.challenges_on, prize: b.prize, prize_time: b.prize_time, pause_on_food: b.pause_on_food, google_review_url: b.google_review_url }).eq('id', r.id));
        break;
      }
      case 'closeAll': {
        const now = new Date().toISOString();
        const open = must(await db().from('table_sessions').update({ closed_at: now }).eq('restaurant_id', r.id).is('closed_at', null).select('id')) as { id: string }[];
        must(await db().from('service_calls').update({ done_at: now }).eq('restaurant_id', r.id).is('done_at', null));
        await notify(...open.map(o => topics.session(o.id)));
        break;
      }
    }
    await notify(topics.staff(r.id));
    return ok();
  });
}

// Which private keys are set, without their values.
async function keyFlags(rid: string) {
  const k = await secretsOf(rid);
  return { razorpay: !!(k.razorpay_key_id && k.razorpay_key_secret), razorpayWebhook: !!k.razorpay_webhook_secret, keyId: k.razorpay_key_id ? k.razorpay_key_id.slice(0, 9) + '…' : '', email: !!(k.resend_api_key && k.receipt_from), from: k.receipt_from || '' };
}
async function memberStats(rid: string) {
  const { count } = await db().from('members').select('id', { count: 'exact', head: true }).eq('restaurant_id', rid);
  return count || 0;
}
