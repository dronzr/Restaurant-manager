// Shared between server and browser. No secrets here.

export const STATIONS: Record<string, { name: string; target: number }> = {
  tandoor: { name: 'Tandoor', target: 8 },
  curry: { name: 'Curry', target: 12 },
  bar: { name: 'Bar & desserts', target: 4 },
};
export const CATEGORY_ORDER = ['Starters', 'Mains', 'Breads', 'Drinks', 'Desserts'];
export const ALLERGENS = ['Dairy', 'Nuts', 'Gluten', 'Egg', 'Soy', 'Sesame', 'Shellfish'];
export const ROLES = { manager: 'Manager', waiter: 'Waiter', kitchen: 'Kitchen' } as const;
export type Role = keyof typeof ROLES;
export const CALL_REASONS = ['Water', 'Napkins', 'Cutlery', 'Order help', 'Something else'];
export const REVIEW_TAGS = ['Tasty food', 'Quick service', 'Friendly staff', 'Good value', 'Too slow', 'Cold food'];
export const PAY_METHODS = ['UPI', 'Card', 'Apple Pay', 'Google Pay', 'Bank transfer', 'Cash'];
export const GUEST_COLORS = ['#A63D2F', '#35583E', '#593C2D', '#B7791F', '#7A5E4C', '#2F5D62'];
export const SWATCH = ['#F3D9C4', '#E2C7A8', '#F1DDAF', '#EFC1A6', '#D9E8C4', '#F7D58A', '#D9A27E', '#EADFB8'];
export const QUIZ = [
  { q: 'Which spice gives biryani its golden colour?', a: ['Cumin', 'Saffron', 'Clove'], c: 1 },
  { q: 'A tandoor is a…', a: ['Clay oven', 'Spice mix', 'Flatbread'], c: 0 },
  { q: 'Dal Makhani is made with which lentil?', a: ['Yellow moong', 'Red masoor', 'Black urad'], c: 2 },
  { q: 'Paneer is made from…', a: ['Chickpeas', 'Milk', 'Rice flour'], c: 1 },
  { q: 'Kulfi is closest to…', a: ['Ice cream', 'Custard tart', 'Sorbet'], c: 0 },
];

// Security limits
export const LIMITS = {
  codeTriesPerDevice: 3, // wrong table codes on one phone, per table session
  codeTriesPerTable: 5, // wrong codes on one table session before joining locks
  codeTriesPerIp15m: 12, // wrong codes from one network in 15 minutes, any table
  pinTriesPerIp15m: 10, // wrong staff PINs from one network in 15 minutes
};

export const rs = (n: number) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
export const mins = (ms: number) => Math.max(0, Math.round(ms / 60000)) + ' min';
export const spiceLabel = (n: number) => ['Not spicy', 'Mild', 'Medium', 'Hot'][n] || '';
export const stationName = (k: string) => (STATIONS[k] || { name: k }).name;
export const catRank = (c: string) => {
  const i = CATEGORY_ORDER.indexOf(c);
  return i < 0 ? 50 : i;
};

// Shapes the API returns to the browser
export type MenuItem = {
  id: string; category: string; name: string; description: string; price_full: number; price_half: number | null;
  veg: boolean; spice: number; allergens: string[]; station: string; deal_eligible: boolean; hidden: boolean;
  sold_out: boolean; photo_url: string | null; sort: number;
};
export type OrderItem = {
  id: string; order_id: string; name: string; portion: 'full' | 'half'; qty: number; unit_price: number; spice_pref: string;
  note: string; station: string; is_deal: boolean; status: 'new' | 'cooking' | 'ready' | 'served';
  started_at: string | null; ready_at: string | null; menu_item_id: string | null;
};
export type Order = {
  id: string; session_id: string; guest_id: string; guest_name: string; status: 'pending' | 'confirmed' | 'rejected';
  reject_reason: string | null; created_at: string; confirmed_at: string | null; items: OrderItem[]; table_number?: number;
};
