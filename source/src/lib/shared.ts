// Shared between server and browser. No secrets here.

export const STATIONS: Record<string, { name: string; target: number }> = {
  tandoor: { name: 'Tandoor', target: 8 },
  curry: { name: 'Kitchen', target: 12 },
  chinese: { name: 'Chinese', target: 10 },
  bar: { name: 'Sweets & drinks', target: 4 },
};
export const CATEGORY_ORDER = ['Thali', 'Starters', 'Main course', 'Mains', 'Chinese', 'Rice', 'Breads', 'Desserts', 'Drinks'];
export const ALLERGENS = ['Dairy', 'Nuts', 'Gluten', 'Soy', 'Sesame', 'Mustard'];
export const ROLES = { manager: 'Owner / manager', waiter: 'Waiter', kitchen: 'Kitchen' } as const;
export type Role = keyof typeof ROLES;
export const CALL_REASONS = ['Water', 'Napkins', 'Cutlery', 'Help with order', 'Bring the bill', 'Something else'];
export const REVIEW_TAGS = ['Tasty food', 'Quick service', 'Friendly staff', 'Good value', 'Too slow', 'Cold food'];
export const PAY_METHODS = ['UPI', 'Card', 'Cash'];

/* ---------- GST ---------- */
// Splits a bill into the amount before tax, GST (half CGST, half SGST) and the total the guest pays.
// When prices already include GST, the total stays the same and the tax is worked out of it.
export function taxOf(itemsTotal: number, rate: number, included: boolean) {
  const r = Math.max(0, rate) / 100;
  const total = included ? itemsTotal : Math.round(itemsTotal * (1 + r));
  const subtotal = included ? Math.round(itemsTotal / (1 + r) * 100) / 100 : itemsTotal;
  const tax = Math.round((total - subtotal) * 100) / 100;
  return { subtotal, tax, cgst: Math.round(tax * 50) / 100, sgst: Math.round(tax * 50) / 100, total, rate, included };
}
export const PHONE_RE = /^[6-9][0-9]{9}$/;
// Shows only the last four digits of a phone number.
export const maskPhone = (p: string) => '•••••• ' + p.slice(-4);
export const GUEST_COLORS = ['#0E7A5A', '#2F6FDB', '#B7791F', '#D93F3F', '#7A4FD6', '#0F8A8A'];
export const PLATES: [string, string, string][] = [['#E2733F', '#F6D6B8', '#FBEDE0'], ['#6E9A4E', '#DCEACB', '#F2F7EC'], ['#E39A3B', '#F7E0BF', '#FCF1E2'], ['#8A4B2B', '#E8D3C4', '#F6EDE6'], ['#E6C58C', '#F6EBD3', '#FBF6EC'], ['#F2B33D', '#FBE6B8', '#FEF5E0'], ['#C2452A', '#F4D3BF', '#FBEBE2'], ['#B5651D', '#EED9C4', '#F9F0E6']];

/* ---------- games ---------- */
// [question, options, correct index, short fact shown after answering]
export const QUIZ: [string, string[], number, string][] = [
  ['Dhokla, the soft steamed snack, comes from which state?', ['Gujarat', 'Rajasthan', 'Maharashtra', 'Punjab'], 0, 'Dhokla is made from a fermented gram flour batter.'],
  ['Which spice gives kesar pulao its golden colour?', ['Turmeric', 'Saffron', 'Paprika', 'Cinnamon'], 1, 'Kesar is the Hindi word for saffron.'],
  ['Paneer is made by curdling…', ['Soy milk', 'Milk', 'Coconut milk', 'Curd'], 1, 'Hot milk is split with lemon juice or vinegar, then pressed.'],
  ['Dal Makhani is made mainly from which lentil?', ['Yellow moong', 'Red masoor', 'Whole black urad', 'Chana dal'], 2, 'It is cooked slowly with butter and cream.'],
  ['A tandoor is a…', ['Clay oven', 'Spice mix', 'Flatbread', 'Steel pan'], 0, 'Naan and tandoori roti are slapped onto its hot inner wall.'],
  ['Poha is made from…', ['Semolina', 'Flattened rice', 'Broken wheat', 'Sago'], 1, 'Poha with jalebi is a famous breakfast in Madhya Pradesh.'],
  ['Which city in Madhya Pradesh is famous for poha-jalebi?', ['Gwalior', 'Jabalpur', 'Indore', 'Sagar'], 2, 'Indori poha is topped with sev and pomegranate.'],
  ['Sev is made from which flour?', ['Rice flour', 'Wheat flour', 'Gram flour', 'Corn flour'], 2, 'Gram flour is also called besan.'],
  ['Haldi is the Hindi name for…', ['Turmeric', 'Ginger', 'Saffron', 'Mustard'], 0, 'It gives dal and sabzi their yellow colour.'],
  ['Jeera is the Hindi name for…', ['Fennel', 'Cumin', 'Coriander', 'Carom'], 1, 'Jeera rice is rice tempered with cumin seeds.'],
  ['Elaichi is the Hindi name for…', ['Clove', 'Cardamom', 'Nutmeg', 'Star anise'], 1, 'Green cardamom flavours chai and kheer.'],
  ['Pav Bhaji first became popular in which city?', ['Delhi', 'Kolkata', 'Mumbai', 'Chennai'], 2, 'It began as a quick meal for mill workers.'],
  ['Dal Baati is most famous in which state?', ['Kerala', 'Rajasthan', 'Assam', 'Punjab'], 1, 'Baati is a hard wheat roll baked and dipped in ghee.'],
  ['Sarson ka saag is made from the leaves of…', ['Spinach', 'Mustard', 'Fenugreek', 'Radish'], 1, 'It is eaten with makki ki roti in Punjab.'],
  ['Kulfi is a frozen dessert made mainly from…', ['Milk', 'Coconut water', 'Rice flour', 'Curd'], 0, 'Milk is boiled down for hours until thick.'],
  ['Gulab jamun dough is mainly made of…', ['Khoya', 'Besan', 'Rice', 'Paneer only'], 0, 'Khoya is milk cooked down to soft solids.'],
  ['Chhole are…', ['Kidney beans', 'Chickpeas', 'Black-eyed peas', 'Green peas'], 1, 'Chhole bhature is a favourite in North India.'],
  ['Rajma are…', ['Kidney beans', 'Chickpeas', 'Moong beans', 'Soy beans'], 0, 'Rajma chawal is a classic Sunday lunch.'],
  ['Bajra roti is made from which grain?', ['Pearl millet', 'Sorghum', 'Barley', 'Maize'], 0, 'Bajra is a hardy millet that grows in dry areas.'],
  ['Lassi is made by churning…', ['Milk and tea', 'Curd and water', 'Cream and coffee', 'Coconut and milk'], 1, 'Sweet lassi or salted lassi, both cool you down.'],
  ['Which leaf is used to wrap paan?', ['Banana', 'Betel', 'Curry', 'Bay'], 1, 'Paan is often served after a meal to help digestion.'],
  ['Which sweet is made by frying batter in spirals?', ['Barfi', 'Jalebi', 'Peda', 'Ladoo'], 1, 'The spirals are soaked in sugar syrup while hot.'],
  ['In Kadai Paneer, a "kadai" is…', ['A spice', 'A deep cooking pan', 'A type of cheese', 'A sauce'], 1, 'The wide, deep pan is like a wok.'],
  ['What does "tadka" mean in cooking?', ['Boiling rice', 'Spices fried in hot ghee or oil', 'Grinding flour', 'Freezing milk'], 1, 'The sizzling spices are poured over dal at the end.'],
  ['Sabudana is made from…', ['Tapioca', 'Rice', 'Wheat', 'Potato'], 0, 'Sabudana khichdi is popular on fasting days.'],
  ['Kasuri methi is the dried leaf of…', ['Mint', 'Fenugreek', 'Coriander', 'Curry plant'], 1, 'A pinch gives butter masala dishes their aroma.'],
  ['Which river flows through Narsinghpur district?', ['Ganga', 'Narmada', 'Godavari', 'Chambal'], 1, 'The Narmada flows west to the Arabian Sea.'],
  ['Chaas is…', ['Spiced buttermilk', 'Sugarcane juice', 'Lemon water', 'Rose milk'], 0, 'It is the classic drink after a heavy lunch.'],
  ['Idli is cooked by…', ['Frying', 'Steaming', 'Baking', 'Grilling'], 1, 'The batter is rice and urad dal, left to ferment overnight.'],
  ['The sour taste in sambar usually comes from…', ['Lemon', 'Tamarind', 'Vinegar', 'Raw mango'], 1, 'Tamarind pulp is soaked and squeezed into the pot.'],
];
export const TEAM_NAMES = ['The Paneer Gang', 'Spice Squad', 'Naan Stop', 'Masala Mavericks', 'Dal Dynasty', 'Tadka Titans', 'Chai Champions', 'Jalebi Jammers', 'Samosa Society', 'Lassi Legends', 'Kesar Crew', 'Poha Patrol', 'Roti Rangers', 'Chutney Chiefs', 'Kulfi Kings', 'Pakoda Pack'];
export const REACTIONS = ['Nice one!', 'So close', 'Rematch?', 'Good game'];
export const SPICES: [string, string, string][] = [
  ['Haldi', '#F2B705', 'Turmeric, the golden spice in almost every dal'],
  ['Mirchi', '#D93F3F', 'Red chilli, dried in the sun before grinding'],
  ['Elaichi', '#7FB069', 'Green cardamom, used in chai and kheer'],
  ['Dalchini', '#8A4B2B', 'Cinnamon, the rolled bark of a tree'],
  ['Jeera', '#B08850', 'Cumin, crackled in hot ghee for tadka'],
  ['Kesar', '#F58A24', 'Saffron, the costliest spice in the world'],
  ['Laung', '#5B3A29', 'Clove, a dried flower bud'],
  ['Saunf', '#9DB86B', 'Fennel, chewed after meals'],
];
export const GAME_NAMES: Record<string, string> = { quiz: 'Food Quiz', memory: 'Spice Match', ttt: 'Tic-tac-toe' };
export const DUEL_NAMES: Record<string, string> = { quiz: 'Quiz Duel', ttt: 'Tic-tac-toe', race: 'Spice Race' };
export const DUEL = { quizQuestions: 5, quizSeconds: 15, tttSeconds: 21, inviteSeconds: 30, raceMinMs: 8000, raceMaxMs: 600000 };
export const QUIZ_ROUND = { questions: 10, seconds: 15 };
// Points for a right answer: 50 to 150 depending on speed.
export const answerPoints = (ms: number, limitSec: number) => Math.round(50 + 100 * Math.max(0, 1 - ms / (limitSec * 1000)));
export const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export function tttWinner(b: string[]): 'X' | 'O' | 'draw' | null {
  for (const [a, c, d] of TTT_LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a] as 'X' | 'O';
  return b.every(Boolean) ? 'draw' : null;
}
// Seeded shuffle so both tables in a Spice Race get the same board.
export function seededDeck(seed: number): number[] {
  const deck = [...Array(8).keys(), ...Array(8).keys()];
  let x = seed || 1;
  for (let i = deck.length - 1; i > 0; i--) { x = (x * 1103515245 + 12345) & 0x7fffffff; const j = x % (i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}

// Security limits
export const LIMITS = {
  codeTriesPerDevice: 3, // wrong table codes on one phone, per table session
  codeTriesPerTable: 5, // wrong codes on one table session before joining locks
  codeTriesPerIp15m: 12, // wrong codes from one network in 15 minutes, any table
  pinTriesPerIp15m: 5, // wrong staff PINs from one network in 15 minutes (devices that never signed in)
  pinTriesUnknownPerHour: 8, // wrong staff PINs per hour from all devices that never signed in here
  pinTriesUnknownPerDay: 30, // the same, per 24 hours
  pinTriesPerDevice15m: 5, // wrong staff PINs from one trusted device (one that signed in before) in 15 minutes
  managerPinDigits: 6, // new or changed manager PINs need this many digits
  pendingOrdersPerSession: 6, // orders waiting for staff at one table before new ones are refused
  quizStartsPerGuest30m: 20, // solo quiz rounds one guest can start in 30 minutes
  receiptEmailsPerGuest: 2, // emailed receipts per guest per visit
};

export const rs = (n: number) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
export const mins = (ms: number) => Math.max(0, Math.round(ms / 60000)) + ' min';
export const clock = (iso: string | number) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
// Start of today in India (the restaurants are in IST), as a timestamp.
export const istMidnight = (t = Date.now()) => { const off = 330 * 60000; const local = t + off; return local - (local % 86400000) - off; };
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
  sold_out: boolean; photo_url: string | null; sort: number; label: string;
};
export type OrderItem = {
  id: string; order_id: string; name: string; portion: 'full' | 'half'; qty: number; unit_price: number; spice_pref: string;
  note: string; station: string; is_deal: boolean; status: 'new' | 'cooking' | 'ready' | 'served';
  started_at: string | null; ready_at: string | null; menu_item_id: string | null;
};
export type Order = {
  id: string; number: number | null; session_id: string; guest_id: string; guest_name: string; status: 'pending' | 'confirmed' | 'rejected';
  reject_reason: string | null; created_at: string; confirmed_at: string | null; items: OrderItem[]; table_number?: number;
};
