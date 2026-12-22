import { db, must } from './server';
import { catRank, taxOf, type MenuItem, type Order, type OrderItem } from './shared';

export async function menuFor(rid: string, includeHidden = false): Promise<MenuItem[]> {
  let q = db().from('menu_items').select('id, category, name, description, price_full, price_half, veg, spice, allergens, station, deal_eligible, hidden, sold_out, photo_url, sort, label').eq('restaurant_id', rid).is('deleted_at', null);
  if (!includeHidden) q = q.eq('hidden', false);
  const rows = must(await q) as MenuItem[];
  return rows.sort((a, b) => catRank(a.category) - catRank(b.category) || a.sort - b.sort || a.name.localeCompare(b.name));
}

// Orders with their items and the guest's name, for one or more sessions.
export async function ordersFor(sessionIds: string[]): Promise<Order[]> {
  if (!sessionIds.length) return [];
  const orders = must(await db().from('orders').select('id, number, session_id, guest_id, status, reject_reason, created_at, confirmed_at, guests(name)').in('session_id', sessionIds).order('created_at')) as unknown as (Omit<Order, 'items' | 'guest_name'> & { guests: { name: string } | null })[];
  if (!orders.length) return [];
  const items = must(await db().from('order_items').select('id, order_id, menu_item_id, name, portion, qty, unit_price, spice_pref, note, station, is_deal, status, started_at, ready_at').in('order_id', orders.map(o => o.id))) as OrderItem[];
  return orders.map(o => ({ id: o.id, number: (o as { number?: number }).number ?? null, session_id: o.session_id, guest_id: o.guest_id, status: o.status, reject_reason: o.reject_reason, created_at: o.created_at, confirmed_at: o.confirmed_at, guest_name: o.guests?.name || 'Guest', items: items.filter(i => i.order_id === o.id) }));
}

// The bill counts confirmed orders only. With a tax setting, total is what the guest pays, GST included.
export function billOf(orders: Order[], tax?: { gst_rate: number; gst_included: boolean }) {
  const items = orders.filter(o => o.status === 'confirmed').flatMap(o => o.items.map(i => ({ ...i, guest_id: o.guest_id, guest_name: o.guest_name })));
  const itemsTotal = items.reduce((s, i) => s + i.unit_price * i.qty, 0);
  const gst = taxOf(itemsTotal, Number(tax?.gst_rate ?? 0), tax ? tax.gst_included : true);
  return { items, itemsTotal, gst, total: gst.total };
}

export async function paymentsFor(sessionIds: string[]) {
  type Pay = { id: string; session_id: string; guest_id: string | null; amount: number; tip: number; method: string; status: string; created_at: string; member_id: string | null; gateway_order: string | null };
  if (!sessionIds.length) return [] as Pay[];
  return must(await db().from('payments').select('id, session_id, guest_id, amount, tip, method, status, created_at, member_id, gateway_order').in('session_id', sessionIds)) as Pay[];
}

// A payment counts toward the bill once it is confirmed, or while staff are checking it.
// An online payment the guest started but never finished does not count.
export const counts = (p: { status: string; gateway_order: string | null }) => p.status === 'paid' || !p.gateway_order;

// Starting menu for a new restaurant (Sudama Kuti Restaurant, pure veg). Prices are starting points for the owner to edit.
export const SAMPLE_MENU: Omit<MenuItem, 'id' | 'hidden' | 'sold_out' | 'photo_url'>[] = ([
  ["Thali", "Sudama Kuti Special Thali", "Two sabzi, dal, rice, four roti, salad, papad and a sweet", 180, null, true, 1, ["Dairy", "Gluten"], "curry", true, "Popular"],
  ["Thali", "Mini Thali", "One sabzi, dal, rice and three roti", 120, null, true, 1, ["Dairy", "Gluten"], "curry", true, ""],
  ["Starters", "Paneer Tikka", "Paneer cubes marinated in spiced curd, grilled in the tandoor", 180, null, true, 2, ["Dairy"], "tandoor", false, ""],
  ["Starters", "Paneer Pakoda", "Paneer fritters in gram flour batter, green chutney", 120, null, true, 1, ["Dairy"], "curry", false, ""],
  ["Starters", "Veg Pakoda", "Onion, potato and spinach fritters", 80, null, true, 1, [], "curry", false, ""],
  ["Starters", "Masala Papad", "Roasted papad topped with onion, tomato and masala", 40, null, true, 1, [], "curry", false, ""],
  ["Main course", "Sev Tamatar", "Tangy tomato curry topped with crunchy sev", 110, null, true, 2, [], "curry", true, "Popular"],
  ["Main course", "Kadai Paneer", "Paneer, capsicum and onion in kadai masala", 180, 110, true, 2, ["Dairy"], "curry", true, "Popular"],
  ["Main course", "Paneer Butter Masala", "Paneer in a rich tomato, butter and cashew gravy", 190, 120, true, 1, ["Dairy", "Nuts"], "curry", true, "Chef's pick"],
  ["Main course", "Shahi Paneer", "Paneer in a mild, creamy gravy", 190, 120, true, 1, ["Dairy", "Nuts"], "curry", true, ""],
  ["Main course", "Malai Kofta", "Paneer and potato koftas in a creamy gravy", 180, 110, true, 1, ["Dairy", "Nuts"], "curry", true, ""],
  ["Main course", "Mix Veg", "Seasonal vegetables cooked with onion and tomato", 130, 80, true, 2, [], "curry", true, ""],
  ["Main course", "Chana Masala", "Chickpeas in a spiced onion-tomato gravy", 120, null, true, 2, [], "curry", true, ""],
  ["Main course", "Aloo Jeera", "Potatoes tossed with cumin and green chilli", 90, null, true, 1, [], "curry", true, ""],
  ["Main course", "Dal Tadka", "Yellow dal tempered with ghee, jeera and garlic", 110, 70, true, 1, ["Dairy"], "curry", true, "Popular"],
  ["Main course", "Dal Fry", "Toor dal cooked with onion and tomato", 100, 60, true, 1, [], "curry", true, ""],
  ["Main course", "Dal Makhani", "Black urad dal slow-cooked with butter and cream", 150, 90, true, 1, ["Dairy"], "curry", true, ""],
  ["Chinese", "Veg Chowmein", "Stir-fried noodles with cabbage, capsicum and carrot", 90, null, true, 2, ["Gluten", "Soy"], "chinese", false, "Popular"],
  ["Chinese", "Hakka Noodles", "Thin noodles tossed with vegetables and soy", 110, null, true, 1, ["Gluten", "Soy"], "chinese", false, ""],
  ["Chinese", "Veg Manchurian", "Vegetable balls in a spicy Manchurian sauce", 120, 70, true, 2, ["Gluten", "Soy"], "chinese", false, ""],
  ["Chinese", "Chilli Paneer", "Crisp paneer with capsicum, onion and chilli sauce", 170, null, true, 3, ["Dairy", "Gluten", "Soy"], "chinese", false, ""],
  ["Chinese", "Veg Fried Rice", "Rice wok-tossed with vegetables", 110, null, true, 1, ["Soy"], "chinese", false, ""],
  ["Chinese", "Spring Roll", "Crisp rolls stuffed with vegetables", 100, null, true, 1, ["Gluten"], "chinese", false, ""],
  ["Rice", "Jeera Rice", "Basmati rice tempered with cumin", 90, null, true, 0, [], "curry", false, ""],
  ["Rice", "Plain Rice", "Steamed basmati rice", 60, null, true, 0, [], "curry", false, ""],
  ["Rice", "Veg Pulao", "Rice cooked with vegetables and whole spices", 110, null, true, 1, [], "curry", false, ""],
  ["Rice", "Veg Biryani", "Layered rice and vegetables with saffron and fried onion", 150, null, true, 2, ["Dairy"], "curry", false, ""],
  ["Breads", "Tandoori Roti", "Whole wheat roti from the tandoor", 12, null, true, 0, ["Gluten"], "tandoor", false, ""],
  ["Breads", "Butter Roti", "Tandoori roti brushed with butter", 18, null, true, 0, ["Gluten", "Dairy"], "tandoor", false, ""],
  ["Breads", "Plain Naan", "Soft leavened bread", 35, null, true, 0, ["Gluten", "Dairy"], "tandoor", false, ""],
  ["Breads", "Butter Naan", "Naan brushed with butter", 45, null, true, 0, ["Gluten", "Dairy"], "tandoor", false, ""],
  ["Breads", "Garlic Naan", "Naan with garlic and coriander", 55, null, true, 0, ["Gluten", "Dairy"], "tandoor", false, ""],
  ["Breads", "Lachha Paratha", "Layered, flaky paratha", 45, null, true, 0, ["Gluten", "Dairy"], "tandoor", false, ""],
  ["Desserts", "Gulab Jamun", "Two warm gulab jamun in syrup", 40, null, true, 0, ["Dairy", "Gluten"], "bar", false, ""],
  ["Desserts", "Rasmalai", "Two soft rasmalai in saffron milk", 70, null, true, 0, ["Dairy", "Nuts"], "bar", false, ""],
  ["Desserts", "Ice Cream", "Vanilla, strawberry or butterscotch", 50, null, true, 0, ["Dairy"], "bar", false, ""],
  ["Drinks", "Sweet Lassi", "Thick, chilled curd lassi", 50, null, true, 0, ["Dairy"], "bar", false, ""],
  ["Drinks", "Masala Chaas", "Spiced buttermilk with roasted jeera", 30, null, true, 0, ["Dairy"], "bar", false, ""],
  ["Drinks", "Cold Coffee", "Blended with milk and ice cream", 70, null, true, 0, ["Dairy"], "bar", false, ""],
  ["Drinks", "Masala Chai", "Tea with ginger and elaichi", 20, null, true, 0, ["Dairy"], "bar", false, ""],
  ["Drinks", "Fresh Lime Soda", "Sweet or salted", 50, null, true, 0, [], "bar", false, ""],
  ["Drinks", "Mineral Water", "1 litre bottle", 20, null, true, 0, [], "bar", false, ""],
] as [string, string, string, number, number | null, boolean, number, string[], string, boolean, string][]).map((r, i) => ({ category: r[0], name: r[1], description: r[2], price_full: r[3], price_half: r[4], veg: r[5], spice: r[6], allergens: r[7], station: r[8], deal_eligible: r[9], label: r[10], sort: i }));
export const SAMPLE_DEAL = { item: 'Masala Chaas', price: 20 };
