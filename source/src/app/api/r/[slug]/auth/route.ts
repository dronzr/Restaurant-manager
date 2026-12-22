import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { randomBytes } from 'crypto';
import { ApiError, clientIp, db, getRestaurant, handle, must, notify, ok, readToken, setCookie, signToken, staffCookie, topics, trustCookie, type StaffClaims } from '@/lib/server';
import { LIMITS, type Role } from '@/lib/shared';

type Ctx = { params: Promise<{ slug: string }> };

// Who is logged in on this device?
export function GET(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const c = await readToken<StaffClaims>(req.cookies.get(staffCookie(slug))?.value);
    const pub = { name: r.name, tagline: r.tagline, address: r.address };
    if (!c || c.rid !== r.id) return ok({ staff: null, restaurant: pub });
    const s = must(await db().from('staff').select('id, name, role, active, tokens_valid_after').eq('id', c.stid).maybeSingle()) as { id: string; name: string; role: Role; active: boolean; tokens_valid_after: string | null } | null;
    const valid = !!s && s.active && !(s.tokens_valid_after && (c.iat || 0) * 1000 < Date.parse(s.tokens_valid_after));
    return ok({ staff: valid ? { id: s!.id, name: s!.name, role: s!.role } : null, restaurant: pub });
  });
}

// Log in with a PIN. PINs are unique per restaurant, so the PIN alone identifies the person.
export function POST(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await getRestaurant(slug);
    const { pin } = z.object({ pin: z.string().regex(/^\d{4,6}$/) }).parse(await req.json().catch(() => ({})));
    const ip = clientIp(req);
    // A phone or tablet that signed in here before carries a signed "trusted device" token. It gets its own small
    // limit, so a stranger guessing PINs from the internet can't lock the restaurant's own tablets out.
    // Everyone else shares a tight limit per hour and per day, so guessing a PIN would take months, not hours.
    const trust = await readToken<{ typ: string; rid: string; did: string }>(req.cookies.get(trustCookie(slug))?.value);
    const device = trust && trust.typ === 'tdev' && trust.rid === r.id && /^[a-f0-9]{32}$/.test(trust.did) ? trust.did : '';
    // Reserve the try first (counted as wrong until proven right), so parallel guesses can't slip past the limits.
    const gate = must(await db().rpc('rm_login_gate2', { p_restaurant: r.id, p_ip: ip, p_device: device, p_max_device: LIMITS.pinTriesPerDevice15m, p_max_ip: LIMITS.pinTriesPerIp15m, p_max_unknown_hour: LIMITS.pinTriesUnknownPerHour, p_max_unknown_day: LIMITS.pinTriesUnknownPerDay })) as { result: string; attempt?: number; first?: boolean };
    if (gate.result === 'device_limit' || gate.result === 'ip_limit') throw new ApiError(429, 'slow_down', 'Too many wrong PINs. Wait 15 minutes and try again.');
    if (gate.result === 'restaurant_limit') {
      if (gate.first) { await db().from('alerts').insert({ restaurant_id: r.id, kind: 'security', message: 'Many wrong staff PINs were tried from phones that never signed in here. New phones can sign in again in about an hour; your usual tablets still work.' }); await notify(topics.staff(r.id)); }
      throw new ApiError(429, 'slow_down', 'Sign-in from new phones is paused for a while. Please use a tablet that has signed in here before, or try again later.');
    }
    const staff = must(await db().from('staff').select('id, name, role, pin_hash').eq('restaurant_id', r.id).eq('active', true)) as { id: string; name: string; role: Role; pin_hash: string }[];
    let match: (typeof staff)[number] | undefined;
    for (const s of staff) { if (await bcrypt.compare(pin, s.pin_hash)) { match = s; break; } }
    if (match) await db().from('attempts').update({ success: true }).eq('id', gate.attempt!);
    if (!match) throw new ApiError(401, 'wrong_pin', 'That PIN is not right.');
    const token = await signToken({ typ: 'staff', stid: match.id, rid: r.id, role: match.role, name: match.name }, 12 * 3600);
    const res = ok({ staff: { id: match.id, name: match.name, role: match.role } });
    setCookie(res, staffCookie(slug), token, 12 * 3600);
    // remember this phone or tablet as one of the restaurant's own (180 days)
    if (!device) setCookie(res, trustCookie(slug), await signToken({ typ: 'tdev', rid: r.id, did: randomBytes(16).toString('hex') }, 180 * 86400), 180 * 86400);
    return res;
  });
}

export function DELETE(req: NextRequest, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const res = ok();
    setCookie(res, staffCookie(slug), '', 0);
    return res;
  });
}
