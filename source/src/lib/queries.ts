import { db, must } from './server';
import { catRank, type MenuItem, type Order, type OrderItem } from './shared';

export async function menuFor(rid: string, includeHidden = false): Promise<MenuItem[]> {
  let q = db().from('menu_items').select('id, category, name, description, price_full, price_half, veg, spice, allergens, station, deal_eligible, hidden, sold_out, photo_url, sort').eq('restaurant_id', rid).is('deleted_at', null);
  if (!includeHidden) q = q.eq('hidden', false);
  const rows = must(await q) as MenuItem[];
  return rows.sort((a, b) => catRank(a.category) - catRank(b.category) || a.sort - b.sort || a.name.localeCompare(b.name));
}

// Orders with their items and the guest's name, for one or more sessions.
export async function ordersFor(sessionIds: string[]): Promise<Order[]> {
  if (!sessionIds.length) return [];
  const orders = must(await db().from('orders').select('id, session_id, guest_id, status, reject_reason, created_at, confirmed_at, guests(name)').in('session_id', sessionIds).order('created_at')) as unknown as (Omit<Order, 'items' | 'guest_name'> & { guests: { name: string } | null })[];
  if (!orders.length) return [];
  const items = must(await db().from('order_items').select('id, order_id, menu_item_id, name, portion, qty, unit_price, spice_pref, note, station, is_deal, status, started_at, ready_at').in('order_id', orders.map(o => o.id))) as OrderItem[];
  return orders.map(o => ({ id: o.id, session_id: o.session_id, guest_id: o.guest_id, status: o.status, reject_reason: o.reject_reason, created_at: o.created_at, confirmed_at: o.confirmed_at, guest_name: o.guests?.name || 'Guest', items: items.filter(i => i.order_id === o.id) }));
}

export function billOf(orders: Order[]) {
  const items = orders.filter(o => o.status === 'confirmed').flatMap(o => o.items.map(i => ({ ...i, guest_id: o.guest_id, guest_name: o.guest_name })));
  return { items, total: items.reduce((s, i) => s + i.unit_price * i.qty, 0) };
}

export async function paymentsFor(sessionIds: string[]) {
  if (!sessionIds.length) return [] as { id: string; session_id: string; guest_id: string | null; amount: number; tip: number; method: string; status: string; created_at: string }[];
  return must(await db().from('payments').select('id, session_id, guest_id, amount, tip, method, status, created_at').in('session_id', sessionIds)) as { id: string; session_id: string; guest_id: string | null; amount: number; tip: number; method: string; status: string; created_at: string }[];
}

export const SAMPLE_MENU: Omit<MenuItem, 'id' | 'hidden' | 'sold_out' | 'photo_url'>[] = [
  ['Starters', 'Paneer Tikka', 'Chargrilled cottage cheese, mint chutney', 280, null, true, 2, ['Dairy'], 'tandoor', false],
  ['Starters', 'Hara Bhara Kebab', 'Spinach and green pea patties', 220, null, true, 1, [], 'tandoor', false],
  ['Mains', 'Paneer Makhani', 'Cottage cheese in a rich tomato-butter gravy', 320, 190, true, 2, ['Dairy', 'Nuts'], 'curry', true],
  ['Mains', 'Dal Makhani', 'Black lentils slow-cooked overnight', 280, 170, true, 1, ['Dairy'], 'curry', false],
  ['Mains', 'Veg Biryani', 'Saffron rice, vegetables, raita', 300, null, true, 2, ['Dairy'], 'curry', true],
  ['Mains', 'Butter Chicken', 'Tandoori chicken in makhani gravy', 360, 220, false, 2, ['Dairy', 'Nuts'], 'curry', true],
  ['Breads', 'Garlic Naan', 'Butter, garlic, coriander', 70, null, true, 0, ['Gluten', 'Dairy'], 'tandoor', false],
  ['Breads', 'Butter Roti', 'Whole wheat, tandoor-baked', 40, null, true, 0, ['Gluten'], 'tandoor', false],
  ['Drinks', 'Mango Lassi', 'Alphonso mango and yoghurt', 120, null, true, 0, ['Dairy'], 'bar', false],
  ['Drinks', 'Masala Chai', 'Ginger and cardamom', 60, null, true, 0, ['Dairy'], 'bar', false],
  ['Desserts', 'Gulab Jamun', 'Two warm dumplings in syrup', 80, null, true, 0, ['Dairy', 'Gluten'], 'bar', false],
].map((r, i) => ({ category: r[0] as string, name: r[1] as string, description: r[2] as string, price_full: r[3] as number, price_half: r[4] as number | null, veg: r[5] as boolean, spice: r[6] as number, allergens: r[7] as string[], station: r[8] as string, deal_eligible: r[9] as boolean, sort: i }));
