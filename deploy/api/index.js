var Vt = Object.defineProperty;
var Q = (t, n) => {
  for (var s in n)
    Vt(t, s, { get: n[s], enumerable: !0 });
};

// edge/polyfills.ts
import { Buffer as Ht } from "node:buffer";
globalThis.Buffer = Ht;
globalThis.__ZENV = {
  NEXT_PUBLIC_SUPABASE_URL: Deno.env.get("SUPABASE_URL") || "",
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
};

// edge/next-shim.ts
var he = class extends Request {
  nextUrl;
  _tokens;
  cookies;
  constructor(n) {
    super(n), this.nextUrl = new URL(n.url);
    try {
      this._tokens = JSON.parse(n.headers.get("x-zaika-tokens") || "{}");
    } catch {
      this._tokens = {};
    }
    this.cookies = { get: (s) => typeof this._tokens[s] == "string" && this._tokens[s] ? { value: this._tokens[s] } : void 0 };
  }
}, F = class t extends Response {
  _set = {};
  cookies;
  constructor(n, s) {
    super(n, s), this.cookies = { set: (e, i, a) => {
      this._set[e] = a && a.maxAge === 0 ? "" : i, this.headers.set("x-zaika-set-tokens", JSON.stringify(this._set));
    } };
  }
  static json(n, s) {
    return new t(JSON.stringify(n), { status: s?.status || 200, headers: { "content-type": "application/json", ...s?.headers || {} } });
  }
};

// src/lib/server.ts
import { createClient as Jt } from "npm:@supabase/supabase-js@2.49.4";
import { SignJWT as Yt, jwtVerify as Wt } from "npm:jose@5.9.6";
import { randomBytes as et, randomInt as Xt } from "node:crypto";
function ze(t) {
  let n = globalThis.__ZENV;
  return n && n[t] !== void 0 ? n[t] : typeof process < "u" ? process.env[t] : void 0;
}
function Ce(t) {
  let n = ze(t);
  if (!n) throw new Error(`Missing environment variable ${t}. See README.md.`);
  return n;
}
var U = {
  get url() {
    return Ce("NEXT_PUBLIC_SUPABASE_URL");
  },
  get service() {
    return Ce("SUPABASE_SERVICE_ROLE_KEY");
  },
  get secret() {
    return Ce("APP_SECRET");
  },
  get appUrl() {
    return (ze("NEXT_PUBLIC_APP_URL") || "http://localhost:3000").replace(/\/$/, "");
  },
  get setupToken() {
    return ze("SETUP_TOKEN") || "";
  }
}, Ie = null;
function l() {
  return Ie || (Ie = Jt(U.url, U.service, { auth: { persistSession: !1, autoRefreshToken: !1 } })), Ie;
}
function u(t) {
  if (t.error)
    throw console.error("db_error", t.error.message), new g(500, "db_error", "Something went wrong. Please try again.");
  return t.data;
}
var g = class extends Error {
  constructor(s, e, i) {
    super(i || e);
    this.status = s;
    this.code = e;
  }
};
function O(t) {
  return t().catch((n) => n instanceof g ? F.json({ error: n.code, message: n.message }, { status: n.status }) : n && typeof n == "object" && n.name === "ZodError" ? F.json({ error: "bad_request", message: "That request was not understood." }, { status: 400 }) : (console.error(n), F.json({ error: "server_error", message: "Something went wrong." }, { status: 500 })));
}
var y = (t = { ok: !0 }) => F.json(t, { headers: { "Cache-Control": "no-store" } }), tt = () => new TextEncoder().encode(U.secret);
async function ee(t, n) {
  return new Yt(t).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1e3) + n).sign(tt());
}
async function ue(t) {
  if (!t) return null;
  try {
    return (await Wt(t, tt())).payload;
  } catch {
    return null;
  }
}
function V(t, n, s, e) {
  t.cookies.set(n, s, { httpOnly: !0, secure: !0, sameSite: "lax", path: "/", maxAge: e });
}
var Oe = (t) => `g_${t}`, te = (t) => `s_${t}`, De = (t) => `d_${t}`, be = "zdev";
function at(t) {
  let n = t.cookies.get(be)?.value;
  return n && /^[a-f0-9]{32}$/.test(n) ? { id: n, isNew: !1 } : { id: et(16).toString("hex"), isNew: !0 };
}
function ce(t) {
  return (t.headers.get("x-forwarded-for") || "").split(",")[0].trim() || t.headers.get("x-real-ip") || "";
}
async function J(t) {
  let n = u(await l().from("restaurant_secrets").select("key, value").eq("restaurant_id", t));
  return Object.fromEntries(n.map((s) => [s.key, s.value]));
}
async function A(t) {
  if (!/^[a-z0-9-]{3,40}$/.test(t)) throw new g(404, "not_found", "Restaurant not found.");
  let n = u(await l().from("restaurants").select("*").eq("slug", t).maybeSingle());
  if (!n) throw new g(404, "not_found", "Restaurant not found.");
  return n;
}
async function L(t, n, s) {
  let e = await ue(t.cookies.get(te(n.slug))?.value);
  if (!e || e.typ !== "staff" || e.rid !== n.id) throw new g(401, "login_required", "Please log in.");
  let i = u(await l().from("staff").select("id, role, active, name, tokens_valid_after").eq("id", e.stid).maybeSingle());
  if (!i || !i.active) throw new g(401, "login_required", "Please log in.");
  if (i.tokens_valid_after && (e.iat || 0) * 1e3 < Date.parse(i.tokens_valid_after)) throw new g(401, "login_required", "Please log in again.");
  if (!s.includes(i.role)) throw new g(403, "forbidden", "Your role cannot open this screen.");
  return { ...e, role: i.role, name: i.name };
}
async function Ae(t, n) {
  let s = await ue(t.cookies.get(Oe(n.slug))?.value);
  if (!s || s.typ !== "guest" || s.rid !== n.id) return null;
  let e = u(await l().from("guests").select("id, name, color, removed, session_id").eq("id", s.gid).maybeSingle());
  if (!e) return null;
  let i = u(await l().from("table_sessions").select("id, closed_at, table_id").eq("id", s.sid).maybeSingle());
  return { claims: s, guest: e, open: !!i && !i.closed_at && !e.removed, removed: e.removed, closed: !i || !!i.closed_at };
}
var Ee = () => String(Xt(1e3, 1e4)), me = () => et(9).toString("base64url"), nt = (t, n, s) => `${U.appUrl}/?r=${t}&t=${n}&k=${encodeURIComponent(s)}`;
var k = {
  staff: (t) => `r-${t}-staff`,
  session: (t) => `s-${t}`,
  display: (t) => `r-${t}-display`
};
async function C(...t) {
  let n = [...new Set(t.flatMap((s) => /^r-.+-staff$/.test(s) ? [s, s.replace(/-staff$/, "-display")] : [s]))];
  try {
    await fetch(`${U.url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: U.service, Authorization: `Bearer ${U.service}` },
      body: JSON.stringify({ messages: n.map((s) => ({ topic: s, event: "changed", payload: {}, private: !1 })) })
    });
  } catch (s) {
    console.warn("notify failed (screens will catch up by polling)", s);
  }
}

// src/app/api/r/[slug]/guest/route.ts
var Ke = {};
Q(Ke, {
  GET: () => ia,
  POST: () => wa
});
import { timingSafeEqual as sa } from "node:crypto";
import { z as p } from "npm:zod@3.25.76";

// src/lib/shared.ts
var st = {
  tandoor: { name: "Tandoor", target: 8 },
  curry: { name: "Kitchen", target: 12 },
  chinese: { name: "Chinese", target: 10 },
  bar: { name: "Sweets & drinks", target: 4 }
}, Qt = ["Thali", "Starters", "Main course", "Mains", "Chinese", "Rice", "Breads", "Desserts", "Drinks"], Me = ["Dairy", "Nuts", "Gluten", "Soy", "Sesame", "Mustard"];
var it = ["Water", "Napkins", "Cutlery", "Help with order", "Bring the bill", "Something else"], rt = ["Tasty food", "Quick service", "Friendly staff", "Good value", "Too slow", "Cold food"], ot = ["UPI", "Card", "Cash"];
function lt(t, n, s) {
  let e = Math.max(0, n) / 100, i = s ? t : Math.round(t * (1 + e)), a = s ? Math.round(t / (1 + e) * 100) / 100 : t, r = Math.round((i - a) * 100) / 100;
  return { subtotal: a, tax: r, cgst: Math.round(r * 50) / 100, sgst: Math.round(r * 50) / 100, total: i, rate: n, included: s };
}
var dt = /^[6-9][0-9]{9}$/, ae = (t) => "\u2022\u2022\u2022\u2022\u2022\u2022 " + t.slice(-4), Ne = ["#0E7A5A", "#2F6FDB", "#B7791F", "#D93F3F", "#7A4FD6", "#0F8A8A"];
var G = [
  ["Dhokla, the soft steamed snack, comes from which state?", ["Gujarat", "Rajasthan", "Maharashtra", "Punjab"], 0, "Dhokla is made from a fermented gram flour batter."],
  ["Which spice gives kesar pulao its golden colour?", ["Turmeric", "Saffron", "Paprika", "Cinnamon"], 1, "Kesar is the Hindi word for saffron."],
  ["Paneer is made by curdling\u2026", ["Soy milk", "Milk", "Coconut milk", "Curd"], 1, "Hot milk is split with lemon juice or vinegar, then pressed."],
  ["Dal Makhani is made mainly from which lentil?", ["Yellow moong", "Red masoor", "Whole black urad", "Chana dal"], 2, "It is cooked slowly with butter and cream."],
  ["A tandoor is a\u2026", ["Clay oven", "Spice mix", "Flatbread", "Steel pan"], 0, "Naan and tandoori roti are slapped onto its hot inner wall."],
  ["Poha is made from\u2026", ["Semolina", "Flattened rice", "Broken wheat", "Sago"], 1, "Poha with jalebi is a famous breakfast in Madhya Pradesh."],
  ["Which city in Madhya Pradesh is famous for poha-jalebi?", ["Gwalior", "Jabalpur", "Indore", "Sagar"], 2, "Indori poha is topped with sev and pomegranate."],
  ["Sev is made from which flour?", ["Rice flour", "Wheat flour", "Gram flour", "Corn flour"], 2, "Gram flour is also called besan."],
  ["Haldi is the Hindi name for\u2026", ["Turmeric", "Ginger", "Saffron", "Mustard"], 0, "It gives dal and sabzi their yellow colour."],
  ["Jeera is the Hindi name for\u2026", ["Fennel", "Cumin", "Coriander", "Carom"], 1, "Jeera rice is rice tempered with cumin seeds."],
  ["Elaichi is the Hindi name for\u2026", ["Clove", "Cardamom", "Nutmeg", "Star anise"], 1, "Green cardamom flavours chai and kheer."],
  ["Pav Bhaji first became popular in which city?", ["Delhi", "Kolkata", "Mumbai", "Chennai"], 2, "It began as a quick meal for mill workers."],
  ["Dal Baati is most famous in which state?", ["Kerala", "Rajasthan", "Assam", "Punjab"], 1, "Baati is a hard wheat roll baked and dipped in ghee."],
  ["Sarson ka saag is made from the leaves of\u2026", ["Spinach", "Mustard", "Fenugreek", "Radish"], 1, "It is eaten with makki ki roti in Punjab."],
  ["Kulfi is a frozen dessert made mainly from\u2026", ["Milk", "Coconut water", "Rice flour", "Curd"], 0, "Milk is boiled down for hours until thick."],
  ["Gulab jamun dough is mainly made of\u2026", ["Khoya", "Besan", "Rice", "Paneer only"], 0, "Khoya is milk cooked down to soft solids."],
  ["Chhole are\u2026", ["Kidney beans", "Chickpeas", "Black-eyed peas", "Green peas"], 1, "Chhole bhature is a favourite in North India."],
  ["Rajma are\u2026", ["Kidney beans", "Chickpeas", "Moong beans", "Soy beans"], 0, "Rajma chawal is a classic Sunday lunch."],
  ["Bajra roti is made from which grain?", ["Pearl millet", "Sorghum", "Barley", "Maize"], 0, "Bajra is a hardy millet that grows in dry areas."],
  ["Lassi is made by churning\u2026", ["Milk and tea", "Curd and water", "Cream and coffee", "Coconut and milk"], 1, "Sweet lassi or salted lassi, both cool you down."],
  ["Which leaf is used to wrap paan?", ["Banana", "Betel", "Curry", "Bay"], 1, "Paan is often served after a meal to help digestion."],
  ["Which sweet is made by frying batter in spirals?", ["Barfi", "Jalebi", "Peda", "Ladoo"], 1, "The spirals are soaked in sugar syrup while hot."],
  ['In Kadai Paneer, a "kadai" is\u2026', ["A spice", "A deep cooking pan", "A type of cheese", "A sauce"], 1, "The wide, deep pan is like a wok."],
  ['What does "tadka" mean in cooking?', ["Boiling rice", "Spices fried in hot ghee or oil", "Grinding flour", "Freezing milk"], 1, "The sizzling spices are poured over dal at the end."],
  ["Sabudana is made from\u2026", ["Tapioca", "Rice", "Wheat", "Potato"], 0, "Sabudana khichdi is popular on fasting days."],
  ["Kasuri methi is the dried leaf of\u2026", ["Mint", "Fenugreek", "Coriander", "Curry plant"], 1, "A pinch gives butter masala dishes their aroma."],
  ["Which river flows through Narsinghpur district?", ["Ganga", "Narmada", "Godavari", "Chambal"], 1, "The Narmada flows west to the Arabian Sea."],
  ["Chaas is\u2026", ["Spiced buttermilk", "Sugarcane juice", "Lemon water", "Rose milk"], 0, "It is the classic drink after a heavy lunch."],
  ["Idli is cooked by\u2026", ["Frying", "Steaming", "Baking", "Grilling"], 1, "The batter is rice and urad dal, left to ferment overnight."],
  ["The sour taste in sambar usually comes from\u2026", ["Lemon", "Tamarind", "Vinegar", "Raw mango"], 1, "Tamarind pulp is soaked and squeezed into the pot."]
], ye = ["The Paneer Gang", "Spice Squad", "Naan Stop", "Masala Mavericks", "Dal Dynasty", "Tadka Titans", "Chai Champions", "Jalebi Jammers", "Samosa Society", "Lassi Legends", "Kesar Crew", "Poha Patrol", "Roti Rangers", "Chutney Chiefs", "Kulfi Kings", "Pakoda Pack"], ut = ["Nice one!", "So close", "Rematch?", "Good game"];
var j = { quizQuestions: 5, quizSeconds: 15, tttSeconds: 21, inviteSeconds: 30, raceMinMs: 8e3, raceMaxMs: 6e5 }, ge = { questions: 10, seconds: 15 }, je = (t, n) => Math.round(50 + 100 * Math.max(0, 1 - t / (n * 1e3))), Zt = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function ct(t) {
  for (let [n, s, e] of Zt) if (t[n] && t[n] === t[s] && t[n] === t[e]) return t[n];
  return t.every(Boolean) ? "draw" : null;
}
var E = {
  codeTriesPerDevice: 3,
  // wrong table codes on one phone, per table session
  codeTriesPerTable: 5,
  // wrong codes on one table session before joining locks
  codeTriesPerIp15m: 12,
  // wrong codes from one network in 15 minutes, any table
  pinTriesPerIp15m: 5,
  // wrong staff PINs from one network in 15 minutes (devices that never signed in)
  pinTriesUnknownPerHour: 8,
  // wrong staff PINs per hour from all devices that never signed in here
  pinTriesUnknownPerDay: 30,
  // the same, per 24 hours
  pinTriesPerDevice15m: 5,
  // wrong staff PINs from one trusted device (one that signed in before) in 15 minutes
  managerPinDigits: 6,
  // new or changed manager PINs need this many digits
  pendingOrdersPerSession: 6,
  // orders waiting for staff at one table before new ones are refused
  quizStartsPerGuest30m: 20,
  // solo quiz rounds one guest can start in 30 minutes
  receiptEmailsPerGuest: 2
  // emailed receipts per guest per visit
};
var mt = (t = Date.now()) => {
  let s = t + 198e5;
  return s - s % 864e5 - 198e5;
};
var Be = (t) => {
  let n = Qt.indexOf(t);
  return n < 0 ? 50 : n;
};

// src/lib/queries.ts
async function ne(t, n = !1) {
  let s = l().from("menu_items").select("id, category, name, description, price_full, price_half, veg, spice, allergens, station, deal_eligible, hidden, sold_out, photo_url, sort, label").eq("restaurant_id", t).is("deleted_at", null);
  return n || (s = s.eq("hidden", !1)), u(await s).sort((i, a) => Be(i.category) - Be(a.category) || i.sort - a.sort || i.name.localeCompare(a.name));
}
async function B(t) {
  if (!t.length) return [];
  let n = u(await l().from("orders").select("id, number, session_id, guest_id, status, reject_reason, created_at, confirmed_at, guests(name)").in("session_id", t).order("created_at"));
  if (!n.length) return [];
  let s = u(await l().from("order_items").select("id, order_id, menu_item_id, name, portion, qty, unit_price, spice_pref, note, station, is_deal, status, started_at, ready_at").in("order_id", n.map((e) => e.id)));
  return n.map((e) => ({ id: e.id, number: e.number ?? null, session_id: e.session_id, guest_id: e.guest_id, status: e.status, reject_reason: e.reject_reason, created_at: e.created_at, confirmed_at: e.confirmed_at, guest_name: e.guests?.name || "Guest", items: s.filter((i) => i.order_id === e.id) }));
}
function Z(t, n) {
  let s = t.filter((a) => a.status === "confirmed").flatMap((a) => a.items.map((r) => ({ ...r, guest_id: a.guest_id, guest_name: a.guest_name }))), e = s.reduce((a, r) => a + r.unit_price * r.qty, 0), i = lt(e, Number(n?.gst_rate ?? 0), n ? n.gst_included : !0);
  return { items: s, itemsTotal: e, gst: i, total: i.total };
}
async function se(t) {
  return t.length ? u(await l().from("payments").select("id, session_id, guest_id, amount, tip, method, status, created_at, member_id, gateway_order").in("session_id", t)) : [];
}
var ie = (t) => t.status === "paid" || !t.gateway_order, gt = [
  ["Thali", "Sudama Kuti Special Thali", "Two sabzi, dal, rice, four roti, salad, papad and a sweet", 180, null, !0, 1, ["Dairy", "Gluten"], "curry", !0, "Popular"],
  ["Thali", "Mini Thali", "One sabzi, dal, rice and three roti", 120, null, !0, 1, ["Dairy", "Gluten"], "curry", !0, ""],
  ["Starters", "Paneer Tikka", "Paneer cubes marinated in spiced curd, grilled in the tandoor", 180, null, !0, 2, ["Dairy"], "tandoor", !1, ""],
  ["Starters", "Paneer Pakoda", "Paneer fritters in gram flour batter, green chutney", 120, null, !0, 1, ["Dairy"], "curry", !1, ""],
  ["Starters", "Veg Pakoda", "Onion, potato and spinach fritters", 80, null, !0, 1, [], "curry", !1, ""],
  ["Starters", "Masala Papad", "Roasted papad topped with onion, tomato and masala", 40, null, !0, 1, [], "curry", !1, ""],
  ["Main course", "Sev Tamatar", "Tangy tomato curry topped with crunchy sev", 110, null, !0, 2, [], "curry", !0, "Popular"],
  ["Main course", "Kadai Paneer", "Paneer, capsicum and onion in kadai masala", 180, 110, !0, 2, ["Dairy"], "curry", !0, "Popular"],
  ["Main course", "Paneer Butter Masala", "Paneer in a rich tomato, butter and cashew gravy", 190, 120, !0, 1, ["Dairy", "Nuts"], "curry", !0, "Chef's pick"],
  ["Main course", "Shahi Paneer", "Paneer in a mild, creamy gravy", 190, 120, !0, 1, ["Dairy", "Nuts"], "curry", !0, ""],
  ["Main course", "Malai Kofta", "Paneer and potato koftas in a creamy gravy", 180, 110, !0, 1, ["Dairy", "Nuts"], "curry", !0, ""],
  ["Main course", "Mix Veg", "Seasonal vegetables cooked with onion and tomato", 130, 80, !0, 2, [], "curry", !0, ""],
  ["Main course", "Chana Masala", "Chickpeas in a spiced onion-tomato gravy", 120, null, !0, 2, [], "curry", !0, ""],
  ["Main course", "Aloo Jeera", "Potatoes tossed with cumin and green chilli", 90, null, !0, 1, [], "curry", !0, ""],
  ["Main course", "Dal Tadka", "Yellow dal tempered with ghee, jeera and garlic", 110, 70, !0, 1, ["Dairy"], "curry", !0, "Popular"],
  ["Main course", "Dal Fry", "Toor dal cooked with onion and tomato", 100, 60, !0, 1, [], "curry", !0, ""],
  ["Main course", "Dal Makhani", "Black urad dal slow-cooked with butter and cream", 150, 90, !0, 1, ["Dairy"], "curry", !0, ""],
  ["Chinese", "Veg Chowmein", "Stir-fried noodles with cabbage, capsicum and carrot", 90, null, !0, 2, ["Gluten", "Soy"], "chinese", !1, "Popular"],
  ["Chinese", "Hakka Noodles", "Thin noodles tossed with vegetables and soy", 110, null, !0, 1, ["Gluten", "Soy"], "chinese", !1, ""],
  ["Chinese", "Veg Manchurian", "Vegetable balls in a spicy Manchurian sauce", 120, 70, !0, 2, ["Gluten", "Soy"], "chinese", !1, ""],
  ["Chinese", "Chilli Paneer", "Crisp paneer with capsicum, onion and chilli sauce", 170, null, !0, 3, ["Dairy", "Gluten", "Soy"], "chinese", !1, ""],
  ["Chinese", "Veg Fried Rice", "Rice wok-tossed with vegetables", 110, null, !0, 1, ["Soy"], "chinese", !1, ""],
  ["Chinese", "Spring Roll", "Crisp rolls stuffed with vegetables", 100, null, !0, 1, ["Gluten"], "chinese", !1, ""],
  ["Rice", "Jeera Rice", "Basmati rice tempered with cumin", 90, null, !0, 0, [], "curry", !1, ""],
  ["Rice", "Plain Rice", "Steamed basmati rice", 60, null, !0, 0, [], "curry", !1, ""],
  ["Rice", "Veg Pulao", "Rice cooked with vegetables and whole spices", 110, null, !0, 1, [], "curry", !1, ""],
  ["Rice", "Veg Biryani", "Layered rice and vegetables with saffron and fried onion", 150, null, !0, 2, ["Dairy"], "curry", !1, ""],
  ["Breads", "Tandoori Roti", "Whole wheat roti from the tandoor", 12, null, !0, 0, ["Gluten"], "tandoor", !1, ""],
  ["Breads", "Butter Roti", "Tandoori roti brushed with butter", 18, null, !0, 0, ["Gluten", "Dairy"], "tandoor", !1, ""],
  ["Breads", "Plain Naan", "Soft leavened bread", 35, null, !0, 0, ["Gluten", "Dairy"], "tandoor", !1, ""],
  ["Breads", "Butter Naan", "Naan brushed with butter", 45, null, !0, 0, ["Gluten", "Dairy"], "tandoor", !1, ""],
  ["Breads", "Garlic Naan", "Naan with garlic and coriander", 55, null, !0, 0, ["Gluten", "Dairy"], "tandoor", !1, ""],
  ["Breads", "Lachha Paratha", "Layered, flaky paratha", 45, null, !0, 0, ["Gluten", "Dairy"], "tandoor", !1, ""],
  ["Desserts", "Gulab Jamun", "Two warm gulab jamun in syrup", 40, null, !0, 0, ["Dairy", "Gluten"], "bar", !1, ""],
  ["Desserts", "Rasmalai", "Two soft rasmalai in saffron milk", 70, null, !0, 0, ["Dairy", "Nuts"], "bar", !1, ""],
  ["Desserts", "Ice Cream", "Vanilla, strawberry or butterscotch", 50, null, !0, 0, ["Dairy"], "bar", !1, ""],
  ["Drinks", "Sweet Lassi", "Thick, chilled curd lassi", 50, null, !0, 0, ["Dairy"], "bar", !1, ""],
  ["Drinks", "Masala Chaas", "Spiced buttermilk with roasted jeera", 30, null, !0, 0, ["Dairy"], "bar", !1, ""],
  ["Drinks", "Cold Coffee", "Blended with milk and ice cream", 70, null, !0, 0, ["Dairy"], "bar", !1, ""],
  ["Drinks", "Masala Chai", "Tea with ginger and elaichi", 20, null, !0, 0, ["Dairy"], "bar", !1, ""],
  ["Drinks", "Fresh Lime Soda", "Sweet or salted", 50, null, !0, 0, [], "bar", !1, ""],
  ["Drinks", "Mineral Water", "1 litre bottle", 20, null, !0, 0, [], "bar", !1, ""]
].map((t, n) => ({ category: t[0], name: t[1], description: t[2], price_full: t[3], price_half: t[4], veg: t[5], spice: t[6], allergens: t[7], station: t[8], deal_eligible: t[9], label: t[10], sort: n })), $e = { item: "Masala Chaas", price: 20 };

// src/lib/money.ts
import { createHmac as ea, timingSafeEqual as ta } from "node:crypto";
async function oe(t, n, s) {
  let e = await B([n]), i = Z(e, t), a = await se([n]), r = a.filter(ie), o = r.reduce((h, q) => h + q.amount, 0), c = i.itemsTotal ? i.total / i.itemsTotal : 1, d = Math.round(i.items.filter((h) => h.guest_id === s).reduce((h, q) => h + q.unit_price * q.qty, 0) * c), f = r.filter((h) => h.guest_id === s).reduce((h, q) => h + q.amount, 0), b = Math.max(1, u(await l().from("guests").select("id").eq("session_id", n).eq("removed", !1)).length);
  return { orders: e, bill: i, pays: a, live: r, paid: o, remaining: Math.max(0, i.total - o), mine: d, myPaid: f, guests: b };
}
function Fe(t, n) {
  let s = n.split === "mine" ? t.mine - t.myPaid : n.split === "equal" ? t.bill.total / t.guests - t.myPaid : n.custom || 0, e = Math.max(0, Math.min(t.remaining, Math.round(s)));
  if (e <= 0) throw new g(400, "nothing_to_pay", "There is nothing to pay for this split.");
  return { amount: e, tip: Math.round(e * n.tipPct / 100) };
}
var Ge = (t) => !!(t.razorpay_key_id && t.razorpay_key_secret);
async function pt(t, n, s, e) {
  let i = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(`${t.razorpay_key_id}:${t.razorpay_key_secret}`) },
    body: JSON.stringify({ amount: n, currency: "INR", receipt: s, notes: e })
  }), a = await i.json().catch(() => ({}));
  if (!i.ok || !a.id)
    throw console.error("razorpay order failed", i.status, a.error?.description), new g(502, "gateway_error", "Online payment is not available right now. Please pay at the counter.");
  return a.id;
}
async function ft(t, n) {
  let s = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(n)}/payments`, {
    headers: { Authorization: "Basic " + btoa(`${t.razorpay_key_id}:${t.razorpay_key_secret}`) }
  }), e = await s.json().catch(() => ({}));
  if (!s.ok || !Array.isArray(e.items))
    throw console.error("razorpay order check failed", s.status), new g(502, "gateway_error", "We could not check your earlier online payment. Please wait a minute and try again, or pay at the counter.");
  return { paid: e.items.find((i) => i.status === "captured")?.id, processing: e.items.some((i) => i.status === "authorized") };
}
var _t = (t, n) => {
  let s = Buffer.from(t), e = Buffer.from(n);
  return s.length === e.length && ta(s, e);
}, wt = (t, n) => ea("sha256", t).update(n).digest("hex"), ht = (t, n, s, e) => _t(wt(t, `${n}|${s}`), e), bt = (t, n, s) => _t(wt(t, n), s);
async function pe(t, n) {
  let s = u(await l().from("payments").update({ status: "paid", gateway_ref: n, collected_by: "Online" }).eq("gateway_order", t).eq("status", "pending").select("id, session_id, restaurant_id").maybeSingle());
  return s && await l().rpc("rm_points_for_payment", { p_payment: s.id }), s;
}
function Ue(t, n, s, e) {
  return {
    restaurant: { name: t.name, address: t.address, phone: t.phone, gstin: t.gstin, note: t.receipt_note },
    table: n,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    items: s.bill.items.map((i) => ({ name: i.name, qty: i.qty, price: i.unit_price, portion: i.portion, guest: i.guest_name })),
    gst: s.bill.gst,
    total: s.bill.total,
    paid: s.paid,
    remaining: s.remaining,
    payments: s.live.map((i) => ({ amount: i.amount, tip: i.tip, method: i.method, status: i.status })),
    member: e ? { phone: ae(e.phone), points: e.points } : null
  };
}
var re = (t) => t.replace(/[&<>"']/g, (n) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[n]), de = (t) => "\u20B9" + t.toLocaleString("en-IN", { maximumFractionDigits: 2 });
function aa(t) {
  let n = (s, e, i = !1) => `<tr><td style="padding:4px 0;${i ? "font-weight:700" : ""}">${s}</td><td style="padding:4px 0;text-align:right;${i ? "font-weight:700" : ""}">${e}</td></tr>`;
  return `<!DOCTYPE html><html><body style="margin:0;background:#F5F6F8;font-family:Inter,Arial,sans-serif;color:#15181D">
<div style="max-width:480px;margin:0 auto;background:#fff;padding:28px">
<h1 style="font-size:22px;margin:0 0 4px">${re(t.restaurant.name)}</h1>
<p style="margin:0;color:#5F6672;font-size:13px">${re(t.restaurant.address)}${t.restaurant.phone ? " \xB7 " + re(t.restaurant.phone) : ""}</p>
${t.restaurant.gstin ? `<p style="margin:4px 0 0;color:#5F6672;font-size:13px">GSTIN ${re(t.restaurant.gstin)}</p>` : ""}
<p style="margin:16px 0;font-size:14px">Table ${t.table} \xB7 ${new Date(t.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${t.items.map((s) => n(`${re(s.name)}${s.qty > 1 ? " \xD7 " + s.qty : ""}`, de(s.price * s.qty))).join("")}
<tr><td colspan="2" style="border-top:1px dashed #C9CDD4;padding-top:6px"></td></tr>
${n(t.gst.included ? "Taxable amount" : "Subtotal", de(t.gst.subtotal))}
${n(`CGST ${t.gst.rate / 2}%`, de(t.gst.cgst))}${n(`SGST ${t.gst.rate / 2}%`, de(t.gst.sgst))}
${n("Total", de(t.total), !0)}
${t.payments.map((s) => n(`Paid \xB7 ${re(s.method)}${s.status === "pending" ? " (being checked)" : ""}`, de(s.amount + s.tip))).join("")}
</table>
<p style="margin:20px 0 0;color:#5F6672;font-size:13px">${re(t.restaurant.note)}</p>
</div></body></html>`;
}
async function yt(t, n, s, e) {
  let i = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
    body: JSON.stringify({ from: n, to: [s], subject: `Your receipt from ${e.restaurant.name}`, html: aa(e) })
  });
  if (!i.ok)
    throw console.error("receipt email failed", i.status), new g(502, "email_error", "The receipt could not be emailed right now. You can download it instead.");
}

// src/lib/games.ts
import { randomInt as fe } from "node:crypto";
var Y = () => Date.now();
function kt(t, n) {
  let s = [...t];
  for (let e = s.length - 1; e > 0; e--) {
    let i = fe(0, e + 1);
    [s[e], s[i]] = [s[i], s[e]];
  }
  return s.slice(0, n);
}
var qt = (t) => ({ q: G[t][0], options: G[t][1] });
async function we(t, n, s = !1) {
  let e = u(await l().from("table_sessions").select("team").eq("id", n).single());
  if (e.team && !s) return e.team;
  let i = u(await l().from("table_sessions").select("team").eq("restaurant_id", t.id).is("closed_at", null)), a = new Set(i.map((c) => c.team)), r = ye.filter((c) => !a.has(c) && c !== e.team), o = r.length ? r[fe(0, r.length)] : ye[fe(0, ye.length)];
  return u(await l().from("table_sessions").update({ team: o }).eq("id", n)), o;
}
function _e(t) {
  if (!t) return null;
  let n = !!t.finished_at || t.idx >= t.questions.length;
  return {
    id: t.id,
    idx: t.idx,
    total: t.questions.length,
    points: t.points,
    streak: t.streak,
    correct: t.correct,
    done: n,
    shownAt: Date.parse(t.shown_at),
    seconds: ge.seconds,
    question: n ? null : qt(t.questions[t.idx])
  };
}
async function St(t) {
  return u(await l().from("quiz_runs").select("*").eq("guest_id", t).order("created_at", { ascending: !1 }).limit(1))[0] || null;
}
async function xt(t, n, s) {
  if (!t.games_on || !t.games.includes("quiz")) throw new g(403, "games_off", "The quiz is switched off right now.");
  let e = new Date(Y() - 30 * 6e4).toISOString();
  if (u(await l().from("quiz_runs").select("id").eq("guest_id", s).gte("created_at", e).limit(E.quizStartsPerGuest30m)).length >= E.quizStartsPerGuest30m) throw new g(429, "quiz_rest", "That is a lot of quizzes! Take a short break and try again soon.");
  let a = kt([...G.keys()], ge.questions), r = u(await l().from("quiz_runs").insert({ restaurant_id: t.id, session_id: n, guest_id: s, questions: a, shown_at: new Date(Y() + 600).toISOString() }).select("*").single());
  return _e(r);
}
async function vt(t, n, s, e, i) {
  let a = u(await l().from("quiz_runs").select("*").eq("id", e).eq("guest_id", s).maybeSingle());
  if (!a) throw new g(404, "no_run");
  if (a.finished_at || a.idx >= a.questions.length) return { run: _e(a), right: !1, correct: -1, fact: "", gained: 0 };
  let r = a.questions[a.idx], o = Y() - Date.parse(a.shown_at), d = o <= (ge.seconds + 2) * 1e3 && i === G[r][2], f = d ? je(Math.max(0, o), ge.seconds) : 0, b = a.idx + 1, h = b >= a.questions.length, q = u(await l().from("quiz_runs").update({
    idx: b,
    points: a.points + f,
    streak: d ? a.streak + 1 : 0,
    correct: a.correct + (d ? 1 : 0),
    shown_at: new Date(Y() + 1800).toISOString(),
    finished_at: h ? (/* @__PURE__ */ new Date()).toISOString() : null
  }).eq("id", a.id).eq("idx", a.idx).select("*").maybeSingle());
  return h && await C(k.staff(t.id), k.session(n)), { run: _e(q || a), right: d, correct: G[r][2], fact: G[r][3], gained: f };
}
async function le(t, n) {
  let s = new Date(mt()).toISOString(), e = u(await l().from("quiz_runs").select("session_id, points").eq("restaurant_id", t.id).gte("created_at", s).not("finished_at", "is", null)), i = u(await l().from("challenges").select("from_session, to_session, winner").eq("restaurant_id", t.id).eq("status", "done").gte("created_at", s)), a = {}, r = {};
  e.forEach((d) => {
    a[d.session_id] = Math.max(a[d.session_id] || 0, d.points);
  }), i.forEach((d) => {
    let f = d.winner === "from" ? d.from_session : d.winner === "to" ? d.to_session : null;
    f && (r[f] = (r[f] || 0) + 1);
  });
  let o = [.../* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(r)])];
  return o.length ? u(await l().from("table_sessions").select("id, team, closed_at, dining_tables(number)").in("id", o)).map((d) => ({ table: d.dining_tables.number, team: d.team, points: a[d.id] || 0, wins: r[d.id] || 0, you: d.id === n, left: !!d.closed_at })).sort((d, f) => f.points - d.points || f.wins - d.wins).slice(0, 8) : [];
}
function Rt(t) {
  let n = Y();
  return t === "quiz" ? { qs: kt([...G.keys()], j.quizQuestions), cur: 0, shownAt: n + 2500, ans: { from: [], to: [] }, score: { from: 0, to: 0 } } : t === "ttt" ? { board: Array(9).fill(""), turn: "X", round: 1, wins: { X: 0, O: 0 }, deadline: n + j.tttSeconds * 1e3, starts: "X", last: -1, nextAt: null, roundResult: null } : { seed: fe(1, 2 ** 30), startedAt: n + 3e3, done: { from: null, to: null } };
}
function ke(t) {
  let n = Y(), s = JSON.parse(JSON.stringify(t.state)), e = t.status, i = t.winner, a = !1;
  if (e === "pending" && n - Date.parse(t.created_at) > j.inviteSeconds * 1e3 && (e = "expired", a = !0), e === "active" && t.game === "quiz") {
    let r = s;
    if (r.cur < r.qs.length) {
      let o = r.ans.from[r.cur] && r.ans.to[r.cur], c = r.shownAt + (j.quizSeconds + 1) * 1e3;
      if (o || n > c) {
        for (let d of ["from", "to"]) r.ans[d][r.cur] || (r.ans[d][r.cur] = { a: -1, ms: j.quizSeconds * 1e3, pts: 0 });
        r.cur += 1, r.shownAt = n + 2500, a = !0;
      }
    }
    r.cur >= r.qs.length && (e = "done", i = r.score.from > r.score.to ? "from" : r.score.to > r.score.from ? "to" : "draw", a = !0);
  }
  if (e === "active" && t.game === "ttt") {
    let r = s;
    if (r.roundResult && (r.wins.X >= 2 || r.wins.O >= 2 || r.round >= 3))
      e = "done", i = r.wins.X > r.wins.O ? "from" : r.wins.O > r.wins.X ? "to" : "draw", a = !0;
    else if (r.nextAt && n >= r.nextAt)
      r.board = Array(9).fill(""), r.round += 1, r.starts = r.starts === "X" ? "O" : "X", r.turn = r.starts, r.last = -1, r.nextAt = null, r.roundResult = null, r.deadline = n + j.tttSeconds * 1e3, a = !0;
    else if (!r.nextAt && n > r.deadline) {
      let o = r.board.map((c, d) => c ? -1 : d).filter((c) => c >= 0);
      o.length && (Tt(r, o[fe(0, o.length)], n), a = !0), r.roundResult && (r.wins.X >= 2 || r.wins.O >= 2 || r.round >= 3) && (e = "done", i = r.wins.X > r.wins.O ? "from" : r.wins.O > r.wins.X ? "to" : "draw");
    }
  }
  if (e === "active" && t.game === "race") {
    let r = s;
    if (r.done.from !== null && r.done.to !== null || n > r.startedAt + j.raceMaxMs) {
      let c = r.done.from ?? 1 / 0, d = r.done.to ?? 1 / 0;
      e = "done", i = c < d ? "from" : d < c ? "to" : "draw", a = !0;
    }
  }
  return a ? { ...t, status: e, winner: i, state: s } : null;
}
function Tt(t, n, s) {
  t.board[n] = t.turn, t.last = n;
  let e = ct(t.board);
  e ? (e !== "draw" && (t.wins[e] += 1), t.roundResult = e, t.nextAt = s + 2500) : (t.turn = t.turn === "X" ? "O" : "X", t.deadline = s + j.tttSeconds * 1e3);
}
async function na(t, n) {
  let s = u(await l().from("challenges").update({ status: t.status, winner: t.winner, state: t.state, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", t.id).eq("updated_at", n).select("id").maybeSingle());
  return s && await C(k.session(t.from_session), k.session(t.to_session)), !!s;
}
async function W(t, n, s) {
  for (let e = 0; e < 4; e++) {
    let i = u(await l().from("challenges").select("*").eq("id", t).maybeSingle());
    if (!i || i.from_session !== n && i.to_session !== n) throw new g(404, "no_challenge", "That challenge has ended.");
    let a = i.from_session === n ? "from" : "to", r = ke(i) || i;
    if (s) {
      let o = s(JSON.parse(JSON.stringify(r)), a);
      o && (r = o);
    }
    if (r === i) return i;
    if (await na(r, i.updated_at)) return r;
  }
  throw new g(409, "busy", "Try that again.");
}
function Pt(t, n, s) {
  if (t.status !== "active" || t.game !== "quiz") return t;
  let e = t.state, i = Y();
  if (i < e.shownAt || e.cur >= e.qs.length || e.ans[n][e.cur]) return t;
  let a = i - e.shownAt, r = e.qs[e.cur], c = a <= (j.quizSeconds + 1) * 1e3 && s === G[r][2] ? je(a, j.quizSeconds) : 0;
  return e.ans[n][e.cur] = { a: s, ms: a, pts: c }, e.score[n] += c, ke(t) || t;
}
function Ct(t, n, s) {
  if (t.status !== "active" || t.game !== "ttt") return t;
  let e = t.state, i = n === "from" ? "X" : "O";
  return e.nextAt || e.turn !== i || e.board[s] ? t : (Tt(e, s, Y()), ke(t) || t);
}
function It(t, n, s) {
  if (t.status !== "active" || t.game !== "race") return t;
  let e = t.state, i = Y() - e.startedAt;
  if (e.done[n] !== null) return t;
  if (s < j.raceMinMs || s > i + 3e3) throw new g(400, "bad_time", "That time does not look right.");
  return e.done[n] = s, ke(t) || t;
}
function zt(t, n, s) {
  let e = n === "from" ? "to" : "from", i = t.state, a = {
    id: t.id,
    game: t.game,
    status: t.status,
    side: n,
    winner: t.winner,
    createdAt: Date.parse(t.created_at),
    expiresAt: Date.parse(t.created_at) + j.inviteSeconds * 1e3,
    me: s[n],
    them: s[e],
    reaction: i.reactions?.[e] || null,
    seen: !!i.seen?.[n]
  };
  if (t.status === "pending" || t.status === "declined" || t.status === "expired" || t.status === "cancelled") return a;
  if (t.game === "quiz") {
    let o = i, c = Math.min(o.cur, o.qs.length - 1), d = o.cur - 1;
    return { ...a, quiz: {
      cur: o.cur,
      total: o.qs.length,
      shownAt: o.shownAt,
      seconds: j.quizSeconds,
      score: { me: o.score[n], them: o.score[e] },
      question: o.cur < o.qs.length ? qt(o.qs[c]) : null,
      myAnswer: o.ans[n][o.cur]?.a ?? null,
      theyAnswered: !!o.ans[e][o.cur],
      reveal: d >= 0 ? { index: d, q: G[o.qs[d]][0], options: G[o.qs[d]][1], correct: G[o.qs[d]][2], fact: G[o.qs[d]][3], mine: o.ans[n][d], theirs: o.ans[e][d] } : null,
      history: t.status === "done" ? o.qs.map((f, b) => ({ q: G[f][0], me: (o.ans[n][b]?.pts || 0) > 0, them: (o.ans[e][b]?.pts || 0) > 0 })) : null
    } };
  }
  if (t.game === "ttt") {
    let o = i, c = n === "from" ? "X" : "O";
    return { ...a, ttt: { board: o.board, turn: o.turn, myMark: c, round: o.round, wins: { me: o.wins[c], them: o.wins[c === "X" ? "O" : "X"] }, deadline: o.deadline, last: o.last, nextAt: o.nextAt, roundResult: o.roundResult } };
  }
  let r = i;
  return { ...a, race: { seed: r.seed, startedAt: r.startedAt, myMs: r.done[n], theirMs: r.done[e], maxMs: j.raceMaxMs } };
}

// src/app/api/r/[slug]/guest/route.ts
async function Dt(t, n) {
  let s = u(await l().from("dining_tables").select("id, number, qr_token").eq("restaurant_id", t.id).eq("number", n).eq("active", !0).maybeSingle());
  if (!s) throw new g(404, "no_table", "This table does not exist. Please scan the QR code on your table again.");
  return s;
}
async function At(t) {
  return u(await l().from("table_sessions").select("id, join_code, failed_attempts, locked, bill_requested").eq("table_id", t).is("closed_at", null).maybeSingle());
}
var Et = (t, n) => {
  let s = Buffer.from(t), e = Buffer.from(n);
  return s.length === e.length && sa(s, e);
};
async function Mt(t, n, s) {
  await l().from("attempts").insert({ restaurant_id: t.id, kind: "bad_qr", ip: ce(s) });
  let e = new Date(Date.now() - 10 * 6e4).toISOString();
  u(await l().from("alerts").select("id").eq("restaurant_id", t.id).eq("table_id", n.id).eq("kind", "security").gte("created_at", e).limit(1)).length || (await l().from("alerts").insert({ restaurant_id: t.id, table_id: n.id, kind: "security", message: `An old QR code for Table ${n.number} was scanned. Someone may be using a photo of it.` }), await C(k.staff(t.id)));
}
function qe(t, n, s) {
  let e = t.deal_on && t.deal_item_id ? n.find((i) => i.id === t.deal_item_id && !i.sold_out) : void 0;
  return {
    name: t.name,
    tagline: t.tagline,
    address: t.address,
    wifi: s && t.wifi_ssid ? { ssid: t.wifi_ssid, pass: t.wifi_pass } : null,
    deal: e ? { name: e.name, price: t.deal_price, usual: e.price_full } : null,
    games: t.games_on ? t.games : [],
    challenges: t.games_on && t.challenges_on,
    prize: t.prize,
    prizeTime: t.prize_time,
    pauseOnFood: t.pause_on_food,
    googleReview: t.google_review_url
  };
}
function ia(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await ne(e.id), a = await Ae(t, e), r = Number(t.nextUrl.searchParams.get("table")), o = t.nextUrl.searchParams.get("k") || "";
    if (a && a.open) {
      let f = a.claims.sid, b = u(await l().from("table_sessions").select("id, bill_requested, confirm_all, dining_tables(number)").eq("id", f).single());
      if (!(Number.isFinite(r) && r > 0 && r !== b.dining_tables.number)) {
        let h = u(await l().from("guests").select("id, name, color").eq("session_id", f).eq("removed", !1).order("joined_at")), q = await oe(e, f, a.guest.id), { orders: I, bill: x, paid: M } = q, D = await J(e.id), P = await Se(a.guest.id), R = u(await l().from("service_calls").select("id, reason, note, ack_by, created_at").eq("session_id", f).is("done_at", null).order("created_at", { ascending: !1 }).limit(1)), _ = I.some((m) => m.status === "confirmed");
        return y({
          mode: "joined",
          restaurant: qe(e, i, !0),
          menu: i,
          table: { number: b.dining_tables.number },
          me: { id: a.guest.id, name: a.guest.name, color: a.guest.color },
          guests: h,
          orders: I,
          bill: { items: x.items, total: x.total, gst: x.gst, paid: M, remaining: q.remaining, mine: q.mine, myPaid: q.myPaid, guestCount: q.guests, billRequested: b.bill_requested, pending: q.live.some((m) => m.guest_id === a.guest.id && m.status === "pending") },
          rewards: e.rewards_on ? { perTen: e.points_per_10, need: e.reward_points, value: e.reward_value, member: P ? { phone: ae(P.phone), points: P.points } : null } : null,
          online: Ge(D),
          emailReceipts: !!(D.resend_api_key && D.receipt_from),
          receiptInfo: { address: e.address, phone: e.phone, gstin: e.gstin, note: e.receipt_note },
          call: R[0] || null,
          staffChecks: e.confirm_every || b.confirm_all || !_,
          topics: [k.session(f)],
          now: Date.now(),
          ...await ya(e, f, a.guest.id, t.nextUrl.searchParams.get("games") === "1")
        });
      }
    }
    if (!Number.isFinite(r) || r <= 0)
      return y({ mode: a ? a.removed ? "removed" : "ended" : "no_table", restaurant: qe(e, i, !1) });
    let c = await Dt(e, r);
    if (!Et(c.qr_token, o))
      return await Mt(e, c, t), y({ mode: "bad_qr", restaurant: qe(e, i, !1), table: { number: c.number } });
    let d = await At(c.id);
    return y({ mode: "browse", restaurant: qe(e, i, !1), menu: i, table: { number: c.number }, tableOpen: !!d, locked: !!d?.locked, ended: a ? a.removed ? "removed" : a.closed ? "closed" : null : null, topics: [] });
  });
}
var ra = p.object({ action: p.literal("join"), table: p.number().int().positive(), k: p.string().max(64), code: p.string().regex(/^\d{4}$/), name: p.string().trim().min(1).max(20) }), oa = p.object({ action: p.literal("order"), items: p.array(p.object({ id: p.string().uuid(), portion: p.enum(["full", "half"]), qty: p.number().int().min(1).max(20), spice: p.enum(["", "Mild", "Regular", "Extra hot"]), note: p.string().max(60), deal: p.boolean() })).min(1).max(30) }), la = p.object({ action: p.literal("call"), reason: p.string(), note: p.string().max(80).optional() }), da = p.object({ action: p.literal("pay"), split: p.enum(["mine", "equal", "custom"]), custom: p.number().int().min(0).max(1e7).optional(), tipPct: p.union([p.literal(0), p.literal(5), p.literal(10), p.literal(15)]), method: p.string() }), ua = p.object({ action: p.literal("payOnline"), split: p.enum(["mine", "equal", "custom"]), custom: p.number().int().min(0).max(1e7).optional(), tipPct: p.union([p.literal(0), p.literal(5), p.literal(10), p.literal(15)]) }), ca = p.object({ action: p.literal("payVerify"), orderId: p.string().min(6).max(60), paymentId: p.string().min(6).max(60), signature: p.string().regex(/^[a-f0-9]{64}$/) }), ma = p.object({ action: p.literal("member"), phone: p.string().regex(/^\d{10}$/) }), ga = p.object({ action: p.literal("emailReceipt"), email: p.string().trim().email().max(120) }), pa = p.object({ action: p.literal("review"), stars: p.number().int().min(1).max(5), tags: p.array(p.string()).max(6), comment: p.string().max(300), dishes: p.record(p.string().max(60), p.union([p.literal(1), p.literal(-1)])).optional() }), X = p.string().uuid(), fa = p.discriminatedUnion("action", [
  p.object({ action: p.literal("quizStart") }),
  p.object({ action: p.literal("quizAnswer"), runId: X, answer: p.number().int().min(-1).max(5) }),
  p.object({ action: p.literal("team"), shuffle: p.boolean() }),
  p.object({ action: p.literal("look") }),
  p.object({ action: p.literal("noChallenges"), off: p.boolean() }),
  p.object({ action: p.literal("challenge"), to: X, game: p.enum(["quiz", "ttt", "race"]) }),
  p.object({ action: p.literal("respond"), id: X, accept: p.boolean() }),
  p.object({ action: p.literal("cancel"), id: X }),
  p.object({ action: p.literal("duelAnswer"), id: X, answer: p.number().int().min(0).max(5) }),
  p.object({ action: p.literal("tttMove"), id: X, cell: p.number().int().min(0).max(8) }),
  p.object({ action: p.literal("raceDone"), id: X, ms: p.number().int().min(0).max(36e5) }),
  p.object({ action: p.literal("react"), id: X, text: p.string() }),
  p.object({ action: p.literal("seen"), id: X })
]), _a = /* @__PURE__ */ new Set(["quizStart", "quizAnswer", "team", "look", "noChallenges", "challenge", "respond", "cancel", "duelAnswer", "tttMove", "raceDone", "react", "seen"]);
function wa(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await t.json().catch(() => ({})), a = typeof i?.action == "string" ? i.action : "";
    if (a === "join") return ha(t, e, ra.parse(i));
    let r = await Ae(t, e);
    if (!r || !r.open) throw new g(401, "not_joined", r?.removed ? "You were removed from this table." : "This table session has ended.");
    let o = r.claims.sid, c = r.guest.id;
    if (_a.has(a)) return qa(e, o, c, fa.parse(i));
    switch (a) {
      case "order": {
        let d = oa.parse(i);
        if (u(await l().from("orders").select("id").eq("session_id", o).eq("status", "pending").limit(E.pendingOrdersPerSession)).length >= E.pendingOrdersPerSession) throw new g(429, "too_many_waiting", "Your table has several orders waiting for the staff. Please wait for them to be confirmed.");
        let b = [...new Set(d.items.map((_) => _.id))], h = u(await l().from("menu_items").select("id, name, price_full, price_half, station, sold_out, hidden, deal_eligible").eq("restaurant_id", e.id).is("deleted_at", null).in("id", b)), q = new Map(h.map((_) => [_.id, _])), I = d.items.filter((_) => {
          let m = q.get(_.id);
          return !m || m.hidden || m.sold_out;
        }).map((_) => q.get(_.id)?.name || "An item");
        if (I.length) throw new g(409, "unavailable", `${[...new Set(I)].join(", ")} is no longer available. Please remove it.`);
        let x = d.items.map((_) => {
          let m = q.get(_.id), v = _.portion === "half" && m.price_half;
          return { menu_item_id: m.id, name: m.name, portion: v ? "half" : "full", qty: _.qty, unit_price: v ? m.price_half : m.price_full, spice_pref: _.spice === "Regular" ? "" : _.spice, note: _.note.trim(), station: m.station, is_deal: !1 };
        });
        if (e.deal_on && e.deal_item_id) {
          let _ = d.items.filter((m) => m.deal && q.get(m.id)?.deal_eligible).length;
          if (_) {
            let m = u(await l().from("menu_items").select("id, name, station, sold_out, hidden").eq("id", e.deal_item_id).is("deleted_at", null).maybeSingle());
            m && !m.sold_out && !m.hidden && x.push({ menu_item_id: m.id, name: m.name + " (deal)", portion: "full", qty: _, unit_price: e.deal_price, spice_pref: "", note: "", station: m.station, is_deal: !0 });
          }
        }
        let M = u(await l().from("orders").select("id").eq("session_id", o).eq("status", "confirmed").limit(1)), D = u(await l().from("table_sessions").select("confirm_all").eq("id", o).single()), P = !e.confirm_every && !D.confirm_all && M.length > 0, R = u(await l().from("orders").insert({ restaurant_id: e.id, session_id: o, guest_id: c, status: P ? "confirmed" : "pending", confirmed_at: P ? (/* @__PURE__ */ new Date()).toISOString() : null, confirmed_by: P ? "auto" : null }).select("id").single());
        return u(await l().from("order_items").insert(x.map((_) => ({ ..._, restaurant_id: e.id, order_id: R.id })))), await C(k.staff(e.id), k.session(o)), y({ ok: !0, orderId: R.id, status: P ? "confirmed" : "pending" });
      }
      case "call": {
        let d = la.parse(i);
        if (!it.includes(d.reason)) throw new g(400, "bad_reason");
        return u(await l().from("service_calls").select("id").eq("session_id", o).is("done_at", null).limit(1)).length || u(await l().from("service_calls").insert({ restaurant_id: e.id, session_id: o, guest_id: c, reason: d.reason, note: (d.note || "").trim() })), d.reason === "Bring the bill" && u(await l().from("table_sessions").update({ bill_requested: !0 }).eq("id", o)), await C(k.staff(e.id), k.session(o)), y();
      }
      case "bill":
        return u(await l().from("table_sessions").update({ bill_requested: !0 }).eq("id", o)), await C(k.staff(e.id), k.session(o)), y();
      case "pay": {
        let d = da.parse(i);
        if (!ot.includes(d.method)) throw new g(400, "bad_method");
        let f = await oe(e, o, c);
        if (f.live.some((q) => q.guest_id === c && q.status === "pending")) throw new g(409, "payment_waiting", "Your last payment is still waiting for staff to confirm it.");
        let { amount: b, tip: h } = Fe(f, d);
        return u(await l().from("payments").insert({ restaurant_id: e.id, session_id: o, guest_id: c, amount: b, tip: h, method: d.method, status: "pending" })), await C(k.staff(e.id), k.session(o)), y({ ok: !0, amount: b, tip: h, method: d.method });
      }
      case "payOnline": {
        let d = ua.parse(i), f = await J(e.id);
        if (!Ge(f)) throw new g(409, "online_off", "Online payment is not switched on here. Please pay at the counter.");
        let b = u(await l().from("payments").select("id, gateway_order").eq("session_id", o).eq("guest_id", c).eq("status", "pending").not("gateway_order", "is", null).order("created_at", { ascending: !1 }));
        if (b.length >= 5) throw new g(429, "too_many_tries", "Too many online payment tries. Please pay at the counter.");
        for (let D of b) {
          if (D.gateway_order.startsWith("new_")) {
            await l().from("payments").delete().eq("id", D.id).eq("status", "pending");
            continue;
          }
          let P = await ft(f, D.gateway_order);
          if (P.paid)
            throw await pe(D.gateway_order, P.paid), await C(k.staff(e.id), k.session(o)), new g(409, "already_paid", "Your earlier online payment went through, so your bill is updated. No need to pay again.");
          if (P.processing) throw new g(409, "payment_waiting", "Your earlier online payment is still being processed. Please wait a minute before trying again.");
        }
        let h = await oe(e, o, c);
        if (h.live.some((D) => D.guest_id === c && D.status === "pending")) throw new g(409, "payment_waiting", "Your last payment is still waiting for staff to confirm it.");
        let { amount: q, tip: I } = Fe(h, d), x = u(await l().from("payments").insert({ restaurant_id: e.id, session_id: o, guest_id: c, amount: q, tip: I, method: "Online", status: "pending", gateway_order: "new_" + crypto.randomUUID() }).select("id").single()), M = await pt(f, (q + I) * 100, x.id.slice(0, 40), { restaurant: e.slug, table_session: o });
        return u(await l().from("payments").update({ gateway_order: M }).eq("id", x.id)), y({ orderId: M, keyId: f.razorpay_key_id, amount: q + I, name: e.name, guest: r.guest.name });
      }
      case "payVerify": {
        let d = ca.parse(i), f = await J(e.id);
        if (!f.razorpay_key_secret || !ht(f.razorpay_key_secret, d.orderId, d.paymentId, d.signature)) throw new g(400, "bad_signature", "We could not confirm this payment. If money left your account, show this screen to staff.");
        if (!u(await l().from("payments").select("id").eq("gateway_order", d.orderId).eq("guest_id", c).maybeSingle())) throw new g(404, "no_payment");
        return await pe(d.orderId, d.paymentId), await C(k.staff(e.id), k.session(o)), y({ ok: !0 });
      }
      case "member": {
        let d = ma.parse(i);
        if (!e.rewards_on) throw new g(409, "rewards_off", "Reward points are switched off.");
        if (!dt.test(d.phone)) throw new g(400, "bad_phone", "Please enter a 10-digit mobile number.");
        if (u(await l().from("guests").select("member_id").eq("id", c).single()).member_id) throw new g(409, "already_saved", "Your points are already being saved to a number.");
        let b = u(await l().from("members").select("id").eq("restaurant_id", e.id).eq("phone", d.phone).maybeSingle());
        b || (b = (await l().from("members").insert({ restaurant_id: e.id, phone: d.phone, name: r.guest.name }).select("id").single()).data, b || (b = u(await l().from("members").select("id").eq("restaurant_id", e.id).eq("phone", d.phone).single()))), u(await l().from("guests").update({ member_id: b.id }).eq("id", c));
        let h = u(await l().from("payments").select("id").eq("session_id", o).eq("guest_id", c).eq("status", "paid").neq("method", "Reward"));
        for (let I of h) await l().rpc("rm_points_for_payment", { p_payment: I.id });
        let q = await Se(c);
        return y({ member: q ? { phone: ae(q.phone), points: q.points } : null });
      }
      case "redeem": {
        if (!e.rewards_on) throw new g(409, "rewards_off", "Reward points are switched off.");
        let d = await Se(c);
        if (!d || d.points < e.reward_points) throw new g(409, "not_enough", `You need ${e.reward_points} points for \u20B9${e.reward_value} off.`);
        let f = await oe(e, o, c);
        if (f.live.some((h) => h.status === "pending" && (h.guest_id === c || h.method === "Reward" && h.member_id === d.id))) throw new g(409, "payment_waiting", "Your last payment is still waiting for staff to confirm it.");
        let b = Math.min(e.reward_value, f.remaining);
        if (b <= 0) throw new g(400, "nothing_to_pay", "There is nothing left to pay.");
        return u(await l().from("payments").insert({ restaurant_id: e.id, session_id: o, guest_id: c, amount: b, tip: 0, method: "Reward", status: "pending", member_id: d.id })), await C(k.staff(e.id), k.session(o)), y({ ok: !0, amount: b });
      }
      case "receipt": {
        let d = await oe(e, o, c);
        return y({ receipt: Ue(e, await Ot(o), d, await Se(c)) });
      }
      case "emailReceipt": {
        let d = ga.parse(i), f = await J(e.id);
        if (!f.resend_api_key || !f.receipt_from) throw new g(409, "email_off", "Emailed receipts are not switched on here. You can download it instead.");
        if (u(await l().from("receipt_emails").select("id").eq("session_id", o).eq("guest_id", c).limit(E.receiptEmailsPerGuest)).length >= E.receiptEmailsPerGuest) throw new g(429, "email_limit", "We have already emailed this receipt. You can download it instead.");
        let h = await oe(e, o, c);
        return u(await l().from("receipt_emails").insert({ restaurant_id: e.id, session_id: o, guest_id: c })), await yt(f.resend_api_key, f.receipt_from, d.email, Ue(e, await Ot(o), h, null)), y({ ok: !0 });
      }
      case "review": {
        let d = pa.parse(i);
        if (u(await l().from("reviews").select("id").eq("session_id", o).eq("guest_id", c).limit(1)).length) throw new g(409, "already_reviewed", "Thanks, we already have your review.");
        let b = d.tags.filter((h) => rt.includes(h));
        if (u(await l().from("reviews").insert({ restaurant_id: e.id, session_id: o, guest_id: c, stars: d.stars, tags: b, comment: d.comment.trim(), dish_votes: d.dishes || {} })), d.stars <= 3) {
          let h = u(await l().from("table_sessions").select("table_id, dining_tables(number)").eq("id", o).single());
          u(await l().from("alerts").insert({ restaurant_id: e.id, table_id: h.table_id, kind: "review", message: `${r.guest.name} at Table ${h.dining_tables.number} rated ${d.stars}\u2605${b.length ? " (" + b.join(", ") + ")" : ""}${d.comment.trim() ? ': "' + d.comment.trim().slice(0, 80) + '"' : ""}. They may still be at the table.` })), await C(k.staff(e.id));
        }
        return y();
      }
      default:
        throw new g(400, "unknown_action");
    }
  });
}
async function Se(t) {
  let n = u(await l().from("guests").select("member_id").eq("id", t).maybeSingle());
  return n?.member_id ? u(await l().from("members").select("id, phone, points").eq("id", n.member_id).maybeSingle()) : null;
}
async function ha(t, n, s) {
  let e = ce(t), i = at(t), a = await Dt(n, s.table);
  if (!Et(a.qr_token, s.k))
    throw await Mt(n, a, t), new g(403, "bad_qr", "This QR code no longer works. Please scan the code on your table.");
  let r = await At(a.id);
  if (!r) throw new g(409, "not_open", "This table is not open yet. Your waiter opens it when they seat you.");
  if (r.locked) throw new g(423, "locked", "Joining this table is paused. Please ask your waiter.");
  let o = u(await l().rpc("rm_join_attempt", { p_session: r.id, p_code: s.code, p_ip: e, p_device: i.id, p_max_device: E.codeTriesPerDevice, p_max_table: E.codeTriesPerTable, p_max_ip: E.codeTriesPerIp15m }));
  if (o.result === "not_open") throw new g(409, "not_open", "This table is not open yet. Your waiter opens it when they seat you.");
  if (o.result === "locked") throw new g(423, "locked", "Joining this table is paused. Please ask your waiter.");
  if (o.result === "ip_limit") throw new g(429, "slow_down", "Too many wrong codes from this network. Please ask your waiter.");
  if (o.result === "device_limit") throw new g(429, "device_blocked", "Too many wrong codes on this phone. Please ask your waiter.");
  if (o.result === "wrong") {
    o.locked && await l().from("alerts").insert({ restaurant_id: n.id, table_id: a.id, kind: "security", message: `${o.failed} wrong table codes were tried on Table ${a.number}. Joining is locked until staff unlock it.` }), await C(k.staff(n.id));
    let h = o.left || 0, q = F.json({ error: "wrong_code", message: h > 0 ? `That code is not right. ${h} ${h === 1 ? "try" : "tries"} left on this phone.` : "Too many wrong codes on this phone. Please ask your waiter.", triesLeft: Math.max(0, h) }, { status: 400 });
    return i.isNew && V(q, be, i.id, 60 * 60 * 24 * 365), q;
  }
  let c = Ne[Math.floor(Math.random() * Ne.length)], d = u(await l().from("guests").insert({ restaurant_id: n.id, session_id: r.id, name: s.name, color: c, device_id: i.id }).select("id").single()), f = await ee({ typ: "guest", gid: d.id, sid: r.id, rid: n.id, tid: a.id }, 8 * 3600);
  await C(k.staff(n.id), k.session(r.id));
  let b = y({ ok: !0 });
  return V(b, Oe(n.slug), f, 8 * 3600), i.isNew && V(b, be, i.id, 60 * 60 * 24 * 365), b;
}
async function ba(t) {
  let n = u(await l().from("table_sessions").select("id, team, dining_tables(number)").in("id", [t.from_session, t.to_session])), s = n.find((i) => i.id === t.from_session), e = n.find((i) => i.id === t.to_session);
  return { from: { team: s?.team || "Team", table: s?.dining_tables.number || 0, session: t.from_session }, to: { team: e?.team || "Team", table: e?.dining_tables.number || 0, session: t.to_session } };
}
async function Le(t) {
  let n = new Date(Date.now() - 12e5).toISOString(), s = u(await l().from("challenges").select("*").or(`from_session.eq.${t},to_session.eq.${t}`).gte("created_at", n).order("created_at", { ascending: !1 }).limit(5));
  for (let e of s) {
    let i = e;
    (i.status === "pending" || i.status === "active") && (i = await W(i.id, t));
    let a = i.from_session === t ? "from" : "to";
    if (i.status === "pending" || i.status === "active" || i.status === "done" && !i.state.seen?.[a] || (i.status === "declined" || i.status === "expired") && a === "from" && !i.state.seen?.from && Date.now() - Date.parse(i.updated_at) < 6e4) return i;
  }
  return null;
}
async function ya(t, n, s, e) {
  if (!t.games_on) return { games: null };
  let [i, a] = await Promise.all([St(s), t.challenges_on ? Le(n) : Promise.resolve(null)]), r = a ? zt(a, a.from_session === n ? "from" : "to", await ba(a)) : null, o = { quiz: _e(i), challenge: r };
  if (e) {
    o.board = await le(t, n), o.team = await we(t, n), t.challenges_on && (o.rivals = await ka(t, n));
    let c = u(await l().from("table_sessions").select("no_challenges").eq("id", n).single());
    o.noChallenges = c.no_challenges;
  }
  return { games: o };
}
async function ka(t, n) {
  let s = u(await l().from("table_sessions").select("id, team, no_challenges, looking_until, dining_tables(number)").eq("restaurant_id", t.id).is("closed_at", null).neq("id", n));
  if (!s.length) return [];
  let e = s.map((o) => o.id), i = u(await l().from("challenges").select("from_session, to_session").in("status", ["pending", "active"]).or(`from_session.in.(${e.join(",")}),to_session.in.(${e.join(",")})`)), a = await B(e), r = await le(t, null);
  return s.map((o) => {
    let c = a.filter((h) => h.session_id === o.id && h.status === "confirmed").flatMap((h) => h.items), d = c.length > 0 && c.every((h) => h.status === "served"), f = i.some((h) => h.from_session === o.id || h.to_session === o.id), b = o.no_challenges ? "off" : f ? "busy" : d ? "eating" : "waiting";
    return { id: o.id, table: o.dining_tables.number, team: o.team || `Table ${o.dining_tables.number}`, state: b, looking: !!o.looking_until && Date.parse(o.looking_until) > Date.now(), wins: r.find((h) => h.table === o.dining_tables.number)?.wins || 0 };
  }).sort((o, c) => (o.state === "waiting" ? 0 : 1) - (c.state === "waiting" ? 0 : 1) || Number(c.looking) - Number(o.looking) || o.table - c.table);
}
async function qa(t, n, s, e) {
  if (!t.games_on) throw new g(403, "games_off", "Games are switched off right now.");
  let i = () => {
    if (!t.challenges_on) throw new g(403, "challenges_off", "Table challenges are switched off right now.");
  };
  switch (e.action) {
    case "quizStart":
      return y({ quiz: await xt(t, n, s) });
    case "quizAnswer":
      return y(await vt(t, n, s, e.runId, e.answer));
    case "team": {
      let a = await we(t, n, e.shuffle);
      return await C(k.session(n)), y({ team: a });
    }
    case "look":
      return u(await l().from("table_sessions").update({ looking_until: new Date(Date.now() + 5 * 6e4).toISOString() }).eq("id", n)), y();
    case "noChallenges":
      return u(await l().from("table_sessions").update({ no_challenges: e.off }).eq("id", n)), await C(k.session(n)), y();
    case "challenge": {
      i();
      let a = u(await l().from("table_sessions").select("id, no_challenges, closed_at").eq("id", e.to).eq("restaurant_id", t.id).maybeSingle());
      if (!a || a.closed_at || a.id === n) throw new g(404, "no_table", "That table has left.");
      if (a.no_challenges) throw new g(409, "not_playing", "That table is not taking challenges right now.");
      if (await Le(n).then((o) => o && (o.status === "pending" || o.status === "active"))) throw new g(409, "busy", "Finish your current challenge first.");
      if (await Le(e.to).then((o) => o && (o.status === "pending" || o.status === "active"))) throw new g(409, "busy_them", "That table is already playing. Try another table.");
      await we(t, n), await we(t, e.to);
      let r = u(await l().from("challenges").insert({ restaurant_id: t.id, from_session: n, to_session: e.to, game: e.game }).select("id").single());
      return await C(k.session(n), k.session(e.to)), y({ id: r.id });
    }
    case "respond":
      return i(), await W(e.id, n, (a, r) => {
        if (!(r !== "to" || a.status !== "pending"))
          return { ...a, status: e.accept ? "active" : "declined", state: e.accept ? { ...Rt(a.game) } : a.state };
      }), y();
    case "cancel":
      return await W(e.id, n, (a) => a.status === "pending" || a.status === "active" ? { ...a, status: "cancelled" } : void 0), y();
    case "duelAnswer":
      return await W(e.id, n, (a, r) => Pt(a, r, e.answer)), y();
    case "tttMove":
      return await W(e.id, n, (a, r) => Ct(a, r, e.cell)), y();
    case "raceDone":
      return await W(e.id, n, (a, r) => It(a, r, e.ms)), y();
    case "react": {
      if (!ut.includes(e.text)) throw new g(400, "bad_reaction");
      return await W(e.id, n, (a, r) => ({ ...a, state: { ...a.state, reactions: { ...a.state.reactions || {}, [r]: { t: e.text, at: Date.now() } } } })), y();
    }
    case "seen":
      return await W(e.id, n, (a, r) => a.status === "pending" || a.status === "active" ? void 0 : { ...a, state: { ...a.state, seen: { ...a.state.seen || {}, [r]: !0 } } }), y();
  }
}
async function Ot(t) {
  return u(await l().from("table_sessions").select("dining_tables(number)").eq("id", t).single()).dining_tables.number;
}

// src/app/api/r/[slug]/staff/route.ts
var Ve = {};
Q(Ve, {
  GET: () => Sa,
  POST: () => va
});
import { z as S } from "npm:zod@3.25.76";
function Sa(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["waiter", "manager"]), a = u(await l().from("dining_tables").select("id, number, seats").eq("restaurant_id", e.id).eq("active", !0).order("number")), r = u(await l().from("table_sessions").select("id, table_id, party, join_code, failed_attempts, locked, bill_requested, opened_at, label, confirm_all, opened_by").eq("restaurant_id", e.id).is("closed_at", null)), o = u(await l().from("staff").select("id, name").eq("restaurant_id", e.id)), c = r.map((_) => _.id), [d, f] = await Promise.all([B(c), se(c)]), b = f.filter(ie), h = c.length ? u(await l().from("guests").select("id, name, color, session_id").in("session_id", c).eq("removed", !1).order("joined_at")) : [], q = u(await l().from("service_calls").select("id, session_id, reason, note, created_at, ack_by, guests(name)").eq("restaurant_id", e.id).is("done_at", null).order("created_at")), I = u(await l().from("alerts").select("id, kind, message, created_at, table_id").eq("restaurant_id", e.id).is("dismissed_at", null).order("created_at", { ascending: !1 }).limit(30)), x = [...new Set(b.map((_) => _.member_id).filter(Boolean))], M = x.length ? u(await l().from("members").select("id, phone").in("id", x)) : [], D = (_) => a.find((m) => m.id === _)?.number ?? 0, P = (_) => D(r.find((m) => m.id === _)?.table_id || null), R = a.map((_) => {
      let m = r.find((T) => T.table_id === _.id);
      if (!m) return { ..._, state: "free", session: null };
      let v = d.filter((T) => T.session_id === m.id), N = Z(v, e), K = b.filter((T) => T.session_id === m.id).reduce((T, $) => T + $.amount, 0), Te = q.some((T) => T.session_id === m.id) ? "help" : N.total > 0 && K >= N.total ? "paid" : m.bill_requested || K > 0 ? "bill" : v.some((T) => T.status === "pending") ? "ordering" : N.items.some((T) => T.status !== "served") ? "waiting" : N.items.length ? "eating" : "seated", Pe = b.filter((T) => T.session_id === m.id);
      return { ..._, state: Te, session: {
        id: m.id,
        party: m.party,
        code: m.join_code,
        failed: m.failed_attempts,
        locked: m.locked,
        openedAt: m.opened_at,
        label: m.label,
        confirmAll: m.confirm_all,
        billRequested: m.bill_requested,
        openedBy: o.find((T) => T.id === m.opened_by)?.name || "",
        total: N.total,
        paid: K,
        tips: Pe.reduce((T, $) => T + $.tip, 0),
        guests: h.filter((T) => T.session_id === m.id).map((T) => ({ ...T, paid: Pe.filter(($) => $.guest_id === T.id).reduce(($, Kt) => $ + Kt.amount, 0) })),
        orders: v.map((T) => ({ id: T.id, status: T.status, created_at: T.created_at, guest: T.guest_name, items: T.items.map(($) => ({ name: $.name, qty: $.qty, status: $.status, portion: $.portion })) })),
        payments: Pe.map((T) => ({ amount: T.amount, tip: T.tip, method: T.method, status: T.status, created_at: T.created_at, name: h.find(($) => $.id === T.guest_id)?.name || "Staff" }))
      } };
    });
    return y({
      me: i,
      restaurant: { name: e.name },
      topics: [k.staff(e.id)],
      tables: R,
      alerts: I.map((_) => ({ ..._, table: D(_.table_id), locked: !!r.find((m) => m.table_id === _.table_id)?.locked })),
      calls: q.map((_) => ({ id: _.id, table: P(_.session_id), reason: _.reason, note: _.note, created_at: _.created_at, ack_by: _.ack_by, name: _.guests?.name || "Guest" })),
      pending: d.filter((_) => _.status === "pending").map((_) => ({ ..._, table_number: P(_.session_id) })),
      ready: d.filter((_) => _.status === "confirmed" && _.items.some((m) => m.status === "ready")).map((_) => ({ ..._, table_number: P(_.session_id) })),
      cash: b.filter((_) => _.status === "pending").map((_) => ({ ..._, table: P(_.session_id), name: h.find((m) => m.id === _.guest_id)?.name || "Guest", phone: _.member_id ? ae(M.find((m) => m.id === _.member_id)?.phone || "") : null })),
      stock: (await ne(e.id)).map((_) => ({ id: _.id, name: _.name, category: _.category, station: _.station, sold_out: _.sold_out, price: _.price_full, veg: _.veg }))
    });
  });
}
var xa = S.discriminatedUnion("action", [
  S.object({ action: S.literal("seat"), tableId: S.string().uuid(), party: S.number().int().min(1).max(30), label: S.string().trim().max(30).optional(), confirmAll: S.boolean().optional() }),
  S.object({ action: S.literal("cashFull"), sessionId: S.string().uuid() }),
  S.object({ action: S.literal("newCode"), sessionId: S.string().uuid() }),
  S.object({ action: S.literal("unlock"), sessionId: S.string().uuid() }),
  S.object({ action: S.literal("kick"), guestId: S.string().uuid() }),
  S.object({ action: S.literal("close"), sessionId: S.string().uuid() }),
  S.object({ action: S.literal("confirm"), orderId: S.string().uuid() }),
  S.object({ action: S.literal("reject"), orderId: S.string().uuid() }),
  S.object({ action: S.literal("served"), orderId: S.string().uuid() }),
  S.object({ action: S.literal("callAck"), callId: S.string().uuid() }),
  S.object({ action: S.literal("callDone"), callId: S.string().uuid() }),
  S.object({ action: S.literal("dismiss"), alertId: S.string().uuid() }),
  S.object({ action: S.literal("cashOk"), paymentId: S.string().uuid() }),
  S.object({ action: S.literal("payNo"), paymentId: S.string().uuid() }),
  S.object({ action: S.literal("stock"), itemId: S.string().uuid(), soldOut: S.boolean() })
]);
function va(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["waiter", "manager"]), a = xa.parse(await t.json().catch(() => ({}))), r = (/* @__PURE__ */ new Date()).toISOString(), o = async (d) => {
      let f = u(await l().from("table_sessions").select("id, closed_at").eq("id", d).eq("restaurant_id", e.id).maybeSingle());
      if (!f) throw new g(404, "not_found");
      return f;
    }, c = [];
    switch (a.action) {
      case "seat": {
        if (!u(await l().from("dining_tables").select("id").eq("id", a.tableId).eq("restaurant_id", e.id).maybeSingle())) throw new g(404, "not_found");
        let { data: f, error: b } = await l().from("table_sessions").insert({ restaurant_id: e.id, table_id: a.tableId, party: a.party, label: a.label || "", confirm_all: !!a.confirmAll, join_code: Ee(), opened_by: i.stid }).select("id, join_code").single();
        if (b) throw new g(409, "already_open", "This table is already open.");
        return await C(k.staff(e.id)), y({ ok: !0, sessionId: f.id, code: f.join_code });
        break;
      }
      case "newCode":
        await o(a.sessionId), u(await l().from("table_sessions").update({ join_code: Ee(), failed_attempts: 0, locked: !1 }).eq("id", a.sessionId));
        break;
      case "unlock": {
        await o(a.sessionId);
        let d = u(await l().from("table_sessions").update({ failed_attempts: 0, locked: !1 }).eq("id", a.sessionId).select("table_id").single());
        u(await l().from("alerts").update({ dismissed_at: r }).eq("restaurant_id", e.id).eq("table_id", d.table_id).eq("kind", "security").is("dismissed_at", null));
        break;
      }
      case "kick": {
        let d = u(await l().from("guests").update({ removed: !0 }).eq("id", a.guestId).eq("restaurant_id", e.id).select("session_id").maybeSingle());
        d && c.push(d.session_id);
        break;
      }
      case "close": {
        await o(a.sessionId), u(await l().from("table_sessions").update({ closed_at: r }).eq("id", a.sessionId)), u(await l().from("service_calls").update({ done_at: r }).eq("session_id", a.sessionId).is("done_at", null)), c.push(a.sessionId);
        break;
      }
      case "confirm":
      case "reject": {
        let d = u(await l().from("orders").update(a.action === "confirm" ? { status: "confirmed", confirmed_at: r, confirmed_by: i.name } : { status: "rejected", reject_reason: "A waiter will come to your table to help with this order." }).eq("id", a.orderId).eq("restaurant_id", e.id).eq("status", "pending").select("session_id").maybeSingle());
        d && c.push(d.session_id);
        break;
      }
      case "served": {
        let d = u(await l().from("orders").select("session_id").eq("id", a.orderId).eq("restaurant_id", e.id).maybeSingle());
        if (!d) throw new g(404, "not_found");
        u(await l().from("order_items").update({ status: "served", served_at: r }).eq("order_id", a.orderId).eq("status", "ready")), c.push(d.session_id);
        break;
      }
      case "callAck":
      case "callDone": {
        let d = u(await l().from("service_calls").update(a.action === "callAck" ? { ack_by: i.name, ack_at: r } : { done_at: r }).eq("id", a.callId).eq("restaurant_id", e.id).select("session_id").maybeSingle());
        d && c.push(d.session_id);
        break;
      }
      case "dismiss":
        u(await l().from("alerts").update({ dismissed_at: r }).eq("id", a.alertId).eq("restaurant_id", e.id));
        break;
      case "cashOk": {
        let d = u(await l().from("payments").update({ status: "paid", collected_by: i.name }).eq("id", a.paymentId).eq("restaurant_id", e.id).eq("status", "pending").is("gateway_order", null).select("id, session_id, method").maybeSingle());
        if (d) {
          c.push(d.session_id);
          let f = u(await l().rpc("rm_points_for_payment", { p_payment: d.id }));
          if (d.method === "Reward" && f.result !== "redeemed")
            throw await l().from("payments").delete().eq("id", d.id), new g(409, "not_enough", "This guest no longer has enough reward points, so the reward was removed.");
        }
        break;
      }
      case "payNo": {
        let d = u(await l().from("payments").delete().eq("id", a.paymentId).eq("restaurant_id", e.id).eq("status", "pending").select("session_id").maybeSingle());
        d && c.push(d.session_id);
        break;
      }
      case "cashFull": {
        await o(a.sessionId);
        let d = u(await l().from("payments").select("id").eq("session_id", a.sessionId).eq("restaurant_id", e.id).eq("status", "pending").is("gateway_order", null));
        for (let q of d) {
          let I = u(await l().from("payments").update({ status: "paid", collected_by: i.name }).eq("id", q.id).eq("status", "pending").select("id, method").maybeSingle());
          if (!I) continue;
          let x = u(await l().rpc("rm_points_for_payment", { p_payment: I.id }));
          I.method === "Reward" && x.result !== "redeemed" && await l().from("payments").delete().eq("id", I.id);
        }
        let [f, b] = await Promise.all([B([a.sessionId]), se([a.sessionId])]), h = Z(f, e).total - b.filter(ie).reduce((q, I) => q + I.amount, 0);
        h > 0 && u(await l().from("payments").insert({ restaurant_id: e.id, session_id: a.sessionId, guest_id: null, amount: h, tip: 0, method: "Cash", status: "paid", collected_by: i.name })), c.push(a.sessionId);
        break;
      }
      case "stock":
        u(await l().from("menu_items").update({ sold_out: a.soldOut }).eq("id", a.itemId).eq("restaurant_id", e.id));
        break;
    }
    return await C(k.staff(e.id), ...c.map(k.session)), y();
  });
}

// src/app/api/r/[slug]/kitchen/route.ts
var He = {};
Q(He, {
  GET: () => Ra,
  POST: () => Pa
});
import { z as xe } from "npm:zod@3.25.76";
function Ra(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["kitchen", "manager"]), a = u(await l().from("table_sessions").select("id, dining_tables(number)").eq("restaurant_id", e.id).is("closed_at", null)), r = (await B(a.map((o) => o.id))).filter((o) => o.status === "confirmed" && o.items.some((c) => c.status !== "served")).map((o) => ({ ...o, table_number: a.find((c) => c.id === o.session_id)?.dining_tables.number ?? 0 })).sort((o, c) => (o.confirmed_at || "").localeCompare(c.confirmed_at || ""));
    return y({ me: i, restaurant: { name: e.name }, topics: [k.staff(e.id)], orders: r });
  });
}
var Ta = xe.object({ action: xe.enum(["start", "ready"]), orderId: xe.string().uuid(), station: xe.string().max(20) });
function Pa(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s);
    await L(t, e, ["kitchen", "manager"]);
    let i = Ta.parse(await t.json().catch(() => ({}))), a = (/* @__PURE__ */ new Date()).toISOString(), r = u(await l().from("orders").select("session_id").eq("id", i.orderId).eq("restaurant_id", e.id).eq("status", "confirmed").maybeSingle());
    return r ? (i.action === "start" ? u(await l().from("order_items").update({ status: "cooking", started_at: a }).eq("order_id", i.orderId).eq("station", i.station).eq("status", "new")) : u(await l().from("order_items").update({ status: "ready", ready_at: a }).eq("order_id", i.orderId).eq("station", i.station).in("status", ["new", "cooking"])), await C(k.staff(e.id), k.session(r.session_id)), y()) : y();
  });
}

// src/app/api/r/[slug]/owner/route.ts
var Je = {};
Q(Je, {
  GET: () => Ca,
  POST: () => Da
});
import Re from "npm:bcryptjs@2.4.3";
import { z as w } from "npm:zod@3.25.76";
var ve = 864e5;
function Ca(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["manager"]), a = t.nextUrl.searchParams, r = a.get("section") || "today", o = Math.max(-840, Math.min(840, Number(a.get("tz")) || 0)), c = { me: i, restaurant: { name: e.name }, topics: [k.staff(e.id)] };
    if (r === "menu") return y({ ...c, menu: await ne(e.id, !0) });
    if (r === "settings") return y({ ...c, settings: { name: e.name, tagline: e.tagline, address: e.address, wifi_ssid: e.wifi_ssid, wifi_pass: e.wifi_pass, confirm_every: e.confirm_every, deal_on: e.deal_on, deal_item_id: e.deal_item_id, deal_price: e.deal_price, games_on: e.games_on, games: e.games, challenges_on: e.challenges_on, prize: e.prize, prize_time: e.prize_time, pause_on_food: e.pause_on_food, google_review_url: e.google_review_url, gstin: e.gstin, gst_rate: Number(e.gst_rate), gst_included: e.gst_included, receipt_note: e.receipt_note, phone: e.phone, rewards_on: e.rewards_on, points_per_10: e.points_per_10, reward_points: e.reward_points, reward_value: e.reward_value, display_on: e.display_on }, keys: await Bt(e.id), webhookUrl: `${U.url}/functions/v1/api/razorpay/${e.slug}`, members: await Aa(e.id), openTables: u(await l().from("table_sessions").select("id").eq("restaurant_id", e.id).is("closed_at", null)).length, menu: (await ne(e.id, !0)).map((P) => ({ id: P.id, name: P.name })) });
    if (r === "staff") {
      let P = u(await l().from("staff").select("id, name, role").eq("restaurant_id", e.id).eq("active", !0).order("name")), R = u(await l().from("table_sessions").select("opened_by, opened_at").eq("restaurant_id", e.id).order("opened_at", { ascending: !1 }).limit(300));
      return y({ ...c, staff: P.map((_) => ({ ..._, lastSeat: R.find((m) => m.opened_by === _.id)?.opened_at || null })) });
    }
    if (r === "tables") {
      let P = u(await l().from("dining_tables").select("id, number, seats, qr_token").eq("restaurant_id", e.id).eq("active", !0).order("number")), R = u(await l().from("table_sessions").select("table_id").eq("restaurant_id", e.id).is("closed_at", null));
      return y({ ...c, tables: await Promise.all(P.map(async (_) => {
        let m = nt(e.slug, _.number, _.qr_token);
        return { id: _.id, number: _.number, seats: _.seats, url: m, seated: R.some((v) => v.table_id === _.id) };
      })) });
    }
    let d = (P) => {
      let R = P - o * 6e4;
      return R - R % ve + o * 6e4;
    }, f = d(Date.now()), b = { today: [f, Date.now() + 1], yesterday: [f - ve, f], week: [f - 6 * ve, Date.now() + 1], month: [f - 29 * ve, Date.now() + 1], all: [0, Date.now() + 1] }, [h, q] = b[r === "today" ? "today" : a.get("range") || "today"] || b.today, I = await Ia(e, h, q, d), x = u(await l().from("table_sessions").select("id").eq("restaurant_id", e.id).is("closed_at", null)), M = u(await l().from("service_calls").select("id").eq("restaurant_id", e.id).is("done_at", null)), D = u(await l().from("alerts").select("id, kind, message, created_at").eq("restaurant_id", e.id).is("dismissed_at", null).order("created_at", { ascending: !1 }).limit(10));
    return y({ ...c, report: I, alerts: D, live: { openTables: x.length, calls: M.length }, board: await le(e, null), prize: e.games_on && e.prize ? { prize: e.prize, time: e.prize_time } : null });
  });
}
async function Ia(t, n, s, e) {
  let i = new Date(n).toISOString(), a = new Date(s).toISOString(), r = u(await l().from("table_sessions").select("id, party, opened_at, closed_at, dining_tables(number)").eq("restaurant_id", t.id).gte("opened_at", i).lt("opened_at", a).order("opened_at", { ascending: !1 }).limit(500)), o = r.map((m) => m.id), [c, d] = await Promise.all([B(o), se(o)]), f = o.length ? u(await l().from("reviews").select("session_id, stars, tags, comment, created_at, dish_votes, guests(name)").in("session_id", o)) : [], b = d.filter((m) => m.status === "paid"), h = b.filter((m) => m.method !== "Reward"), q = b.filter((m) => m.method === "Reward").reduce((m, v) => m + v.amount, 0), I = c.filter((m) => m.status === "confirmed"), x = I.flatMap((m) => m.items.filter((v) => v.ready_at && m.confirmed_at).map((v) => Date.parse(v.ready_at) - Date.parse(m.confirmed_at))), M = {};
  I.forEach((m) => m.items.forEach((v) => {
    let N = M[v.name] ||= { qty: 0, revenue: 0 };
    N.qty += v.qty, N.revenue += v.qty * v.unit_price;
  }));
  let D = {};
  h.forEach((m) => {
    D[m.method] = (D[m.method] || 0) + m.amount + m.tip;
  });
  let P = {}, R = {};
  h.forEach((m) => {
    let v = Date.parse(m.created_at), N = String(e(v));
    P[N] = (P[N] || 0) + m.amount;
    let K = String(Math.floor((v - e(v)) / 36e5));
    R[K] = (R[K] || 0) + m.amount;
  });
  let _ = h.reduce((m, v) => m + v.amount, 0);
  return {
    from: n,
    to: s,
    sales: _,
    rewards: q,
    gst: Math.round(r.reduce((m, v) => m + Z(c.filter((N) => N.session_id === v.id), t).gst.tax, 0) * 100) / 100,
    tips: h.reduce((m, v) => m + v.tip, 0),
    visits: r.length,
    guests: r.reduce((m, v) => m + v.party, 0),
    orders: I.length,
    avgBill: r.length ? _ / r.length : 0,
    avgKitchenMs: x.length ? x.reduce((m, v) => m + v, 0) / x.length : 0,
    avgRating: f.length ? f.reduce((m, v) => m + v.stars, 0) / f.length : null,
    byDay: P,
    byHour: R,
    dishes: M,
    methods: D,
    splitTables: r.filter((m) => d.filter((v) => v.session_id === m.id).length > 1).length,
    likes: f.reduce((m, v) => {
      for (let [N, K] of Object.entries(v.dish_votes || {})) {
        let z = m[N] ||= { up: 0, down: 0 };
        K > 0 ? z.up++ : z.down++;
      }
      return m;
    }, {}),
    history: r.slice(0, 60).map((m) => {
      let v = c.filter((z) => z.session_id === m.id), N = Z(v, t), K = d.filter((z) => z.session_id === m.id && ie(z));
      return {
        id: m.id,
        table: m.dining_tables.number,
        party: m.party,
        opened_at: m.opened_at,
        closed_at: m.closed_at,
        total: N.total,
        paid: K.reduce((z, Te) => z + Te.amount, 0),
        items: N.items.map((z) => ({ name: z.name, qty: z.qty, price: z.unit_price, guest: z.guest_name })),
        payments: K.map((z) => ({ amount: z.amount, tip: z.tip, method: z.method, status: z.status })),
        reviews: f.filter((z) => z.session_id === m.id).map((z) => ({ stars: z.stars, tags: z.tags, comment: z.comment, name: z.guests?.name || "Guest" }))
      };
    })
  };
}
var za = w.object({
  action: w.literal("saveItem"),
  id: w.string().uuid().nullable(),
  name: w.string().trim().min(1).max(40),
  description: w.string().trim().max(120),
  category: w.string().trim().min(1).max(24),
  price_full: w.number().int().positive().max(1e6),
  price_half: w.number().int().positive().nullable(),
  veg: w.boolean(),
  spice: w.number().int().min(0).max(3),
  allergens: w.array(w.string()).max(Me.length),
  station: w.string(),
  deal_eligible: w.boolean(),
  hidden: w.boolean(),
  photo_url: w.string().url().nullable(),
  label: w.string().trim().max(20),
  sold_out: w.boolean().optional()
}), Oa = w.discriminatedUnion("action", [
  za,
  w.object({ action: w.literal("deleteItem"), id: w.string().uuid() }),
  w.object({ action: w.literal("addTable") }),
  w.object({ action: w.literal("seats"), id: w.string().uuid(), seats: w.number().int().min(1).max(30) }),
  w.object({ action: w.literal("replaceQr"), id: w.string().uuid() }),
  w.object({ action: w.literal("deleteTable"), id: w.string().uuid() }),
  w.object({ action: w.literal("addStaff"), name: w.string().trim().min(1).max(24), role: w.enum(["manager", "waiter", "kitchen"]), pin: w.string().regex(/^\d{4,6}$/) }),
  w.object({ action: w.literal("setPin"), id: w.string().uuid(), pin: w.string().regex(/^\d{4,6}$/) }),
  w.object({ action: w.literal("removeStaff"), id: w.string().uuid() }),
  w.object({
    action: w.literal("settings"),
    name: w.string().trim().min(1).max(40),
    tagline: w.string().trim().max(60),
    address: w.string().trim().max(120),
    wifi_ssid: w.string().trim().max(32),
    wifi_pass: w.string().max(63),
    confirm_every: w.boolean(),
    deal_on: w.boolean(),
    deal_item_id: w.string().uuid().nullable(),
    deal_price: w.number().int().min(0).max(1e5),
    games_on: w.boolean(),
    games: w.array(w.enum(["quiz", "memory", "ttt"])),
    challenges_on: w.boolean(),
    prize: w.string().trim().max(40),
    prize_time: w.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
    pause_on_food: w.boolean(),
    google_review_url: w.string().trim().max(300).refine((t) => t === "" || /^https:\/\//.test(t), "Use a link that starts with https://")
  }),
  w.object({ action: w.literal("closeAll") }),
  w.object({ action: w.literal("billing"), gstin: w.string().trim().toUpperCase().regex(/^$|^[0-9]{2}[A-Z0-9]{13}$/, "A GSTIN has 15 letters and numbers"), gst_rate: w.number().min(0).max(28), gst_included: w.boolean(), receipt_note: w.string().trim().max(140), phone: w.string().trim().max(20) }),
  w.object({ action: w.literal("rewards"), rewards_on: w.boolean(), points_per_10: w.number().int().min(0).max(10), reward_points: w.number().int().min(10).max(1e5), reward_value: w.number().int().min(1).max(1e5) }),
  w.object({ action: w.literal("display"), display_on: w.boolean() }),
  w.object({ action: w.literal("secret"), key: w.enum(["razorpay_key_id", "razorpay_key_secret", "razorpay_webhook_secret", "resend_api_key", "receipt_from"]), value: w.string().trim().max(200).nullable(), pin: w.string().regex(/^\d{4,6}$/) })
]);
function Nt(t, n) {
  if (t === "manager" && n.length < E.managerPinDigits) throw new g(400, "pin_short", `A manager needs a ${E.managerPinDigits}-digit PIN.`);
}
async function jt(t, n, s) {
  let e = u(await l().from("staff").select("id, pin_hash").eq("restaurant_id", t).eq("active", !0));
  for (let i of e) if (i.id !== s && await Re.compare(n, i.pin_hash)) return !0;
  return !1;
}
function Da(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["manager"]), a = Oa.parse(await t.json().catch(() => ({})));
    switch (a.action) {
      case "saveItem": {
        if (!st[a.station]) throw new g(400, "bad_station");
        if (a.price_half && a.price_half >= a.price_full) throw new g(400, "bad_price", "The half price must be less than the full price.");
        if (a.photo_url && !a.photo_url.startsWith(U.url + "/storage/")) throw new g(400, "bad_photo");
        let r = { restaurant_id: e.id, name: a.name, description: a.description, category: a.category, price_full: a.price_full, price_half: a.price_half, veg: a.veg, spice: a.spice, allergens: a.allergens.filter((o) => Me.includes(o)), station: a.station, deal_eligible: a.deal_eligible, hidden: a.hidden, photo_url: a.photo_url, label: a.label, ...a.sold_out === void 0 ? {} : { sold_out: a.sold_out } };
        a.id ? u(await l().from("menu_items").update(r).eq("id", a.id).eq("restaurant_id", e.id)) : u(await l().from("menu_items").insert({ ...r, sort: Math.floor(Date.now() / 1e3) }));
        break;
      }
      case "deleteItem":
        u(await l().from("menu_items").update({ deleted_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", a.id).eq("restaurant_id", e.id));
        break;
      case "addTable": {
        let r = u(await l().from("dining_tables").select("number").eq("restaurant_id", e.id).order("number", { ascending: !1 }).limit(1));
        u(await l().from("dining_tables").insert({ restaurant_id: e.id, number: (r[0]?.number || 0) + 1, seats: 4, qr_token: me() }));
        break;
      }
      case "seats":
        u(await l().from("dining_tables").update({ seats: a.seats }).eq("id", a.id).eq("restaurant_id", e.id));
        break;
      case "replaceQr":
        u(await l().from("dining_tables").update({ qr_token: me() }).eq("id", a.id).eq("restaurant_id", e.id));
        break;
      case "deleteTable": {
        if (u(await l().from("table_sessions").select("id").eq("table_id", a.id).is("closed_at", null).limit(1)).length) throw new g(409, "table_open", "Close the table before deleting it.");
        u(await l().from("dining_tables").update({ active: !1, number: 1e5 + Math.floor(Math.random() * 899999) }).eq("id", a.id).eq("restaurant_id", e.id));
        break;
      }
      case "addStaff": {
        if (Nt(a.role, a.pin), await jt(e.id, a.pin)) throw new g(409, "pin_taken", "Someone already uses that PIN. Pick another.");
        u(await l().from("staff").insert({ restaurant_id: e.id, name: a.name, role: a.role, pin_hash: await Re.hash(a.pin, 10) }));
        break;
      }
      case "setPin": {
        let r = u(await l().from("staff").select("role").eq("id", a.id).eq("restaurant_id", e.id).maybeSingle());
        if (!r) throw new g(404, "not_found");
        if (Nt(r.role, a.pin), await jt(e.id, a.pin, a.id)) throw new g(409, "pin_taken", "Someone already uses that PIN. Pick another.");
        let o = new Date(Math.floor(Date.now() / 1e3) * 1e3).toISOString();
        if (u(await l().from("staff").update({ pin_hash: await Re.hash(a.pin, 10), tokens_valid_after: o }).eq("id", a.id).eq("restaurant_id", e.id)), a.id === i.stid) {
          let c = y();
          return V(c, te(s), await ee({ typ: "staff", stid: i.stid, rid: e.id, role: i.role, name: i.name }, 12 * 3600), 12 * 3600), c;
        }
        break;
      }
      case "removeStaff": {
        if (a.id === i.stid) throw new g(400, "self", "You cannot remove yourself.");
        if (!u(await l().from("staff").select("role").eq("id", a.id).eq("restaurant_id", e.id).maybeSingle())) throw new g(404, "not_found");
        u(await l().from("staff").update({ active: !1, tokens_valid_after: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", a.id).eq("restaurant_id", e.id));
        break;
      }
      case "billing":
        u(await l().from("restaurants").update({ gstin: a.gstin, gst_rate: a.gst_rate, gst_included: a.gst_included, receipt_note: a.receipt_note, phone: a.phone }).eq("id", e.id));
        break;
      case "rewards":
        u(await l().from("restaurants").update({ rewards_on: a.rewards_on, points_per_10: a.points_per_10, reward_points: a.reward_points, reward_value: a.reward_value }).eq("id", e.id));
        break;
      case "display":
        u(await l().from("restaurants").update({ display_on: a.display_on }).eq("id", e.id));
        break;
      case "secret": {
        let r = u(await l().from("staff").select("pin_hash").eq("id", i.stid).maybeSingle());
        if (!r || !await Re.compare(a.pin, r.pin_hash))
          throw await l().from("alerts").insert({ restaurant_id: e.id, kind: "security", message: `${i.name} tried to change a payment or email key with a wrong PIN.` }), await C(k.staff(e.id)), new g(403, "wrong_pin", "That PIN is not right. Type your own PIN to change keys.");
        if (a.key === "razorpay_key_id" && a.value && !/^rzp_(test|live)_[A-Za-z0-9]{8,}$/.test(a.value)) throw new g(400, "bad_key", "A Razorpay key id starts with rzp_test_ or rzp_live_.");
        if (a.key === "receipt_from" && a.value && !/^[^<>]{0,60}<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(a.value)) throw new g(400, "bad_from", "Use an address like Sudama Kuti <receipts@yourdomain.in>.");
        a.value ? u(await l().from("restaurant_secrets").upsert({ restaurant_id: e.id, key: a.key, value: a.value, updated_at: (/* @__PURE__ */ new Date()).toISOString() })) : u(await l().from("restaurant_secrets").delete().eq("restaurant_id", e.id).eq("key", a.key));
        let o = { razorpay_key_id: "Razorpay key id", razorpay_key_secret: "Razorpay key secret", razorpay_webhook_secret: "Razorpay webhook secret", resend_api_key: "Resend API key", receipt_from: "receipt sender address" };
        return await l().from("alerts").insert({ restaurant_id: e.id, kind: "security", message: `${i.name} ${a.value ? "changed" : "removed"} the ${o[a.key]}.` }), await C(k.staff(e.id)), y({ ok: !0, keys: await Bt(e.id) });
      }
      case "settings": {
        if (a.deal_item_id && !u(await l().from("menu_items").select("id").eq("id", a.deal_item_id).eq("restaurant_id", e.id).maybeSingle()))
          throw new g(400, "bad_item");
        u(await l().from("restaurants").update({ name: a.name, tagline: a.tagline, address: a.address, wifi_ssid: a.wifi_ssid, wifi_pass: a.wifi_pass, confirm_every: a.confirm_every, deal_on: a.deal_on, deal_item_id: a.deal_item_id, deal_price: a.deal_price, games_on: a.games_on, games: a.games, challenges_on: a.challenges_on, prize: a.prize, prize_time: a.prize_time, pause_on_food: a.pause_on_food, google_review_url: a.google_review_url }).eq("id", e.id));
        break;
      }
      case "closeAll": {
        let r = (/* @__PURE__ */ new Date()).toISOString(), o = u(await l().from("table_sessions").update({ closed_at: r }).eq("restaurant_id", e.id).is("closed_at", null).select("id"));
        u(await l().from("service_calls").update({ done_at: r }).eq("restaurant_id", e.id).is("done_at", null)), await C(...o.map((c) => k.session(c.id)));
        break;
      }
    }
    return await C(k.staff(e.id)), y();
  });
}
async function Bt(t) {
  let n = await J(t);
  return { razorpay: !!(n.razorpay_key_id && n.razorpay_key_secret), razorpayWebhook: !!n.razorpay_webhook_secret, keyId: n.razorpay_key_id ? n.razorpay_key_id.slice(0, 9) + "\u2026" : "", email: !!(n.resend_api_key && n.receipt_from), from: n.receipt_from || "" };
}
async function Aa(t) {
  let { count: n } = await l().from("members").select("id", { count: "exact", head: !0 }).eq("restaurant_id", t);
  return n || 0;
}

// src/app/api/r/[slug]/owner/photo/route.ts
var Ye = {};
Q(Ye, {
  POST: () => Na
});
import { randomBytes as Ea } from "node:crypto";
var Ma = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
function Na(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s);
    await L(t, e, ["manager"]);
    let a = (await t.formData()).get("file");
    if (!(a instanceof Blob)) throw new g(400, "no_file");
    let r = Ma[a.type];
    if (!r) throw new g(400, "bad_type", "Use a JPEG, PNG or WebP image.");
    if (a.size > 15e5) throw new g(413, "too_large", "That photo is too large.");
    let o = `${e.id}/${Ea(12).toString("hex")}.${r}`, { error: c } = await l().storage.from("menu-photos").upload(o, Buffer.from(await a.arrayBuffer()), { contentType: a.type, upsert: !1 });
    if (c) throw new g(500, "upload_failed", c.message);
    return y({ url: l().storage.from("menu-photos").getPublicUrl(o).data.publicUrl });
  });
}

// src/app/api/r/[slug]/auth/route.ts
var We = {};
Q(We, {
  DELETE: () => Ga,
  GET: () => $a,
  POST: () => Fa
});
import ja from "npm:bcryptjs@2.4.3";
import { z as $t } from "npm:zod@3.25.76";
import { randomBytes as Ba } from "node:crypto";
function $a(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await ue(t.cookies.get(te(s))?.value), a = { name: e.name, tagline: e.tagline, address: e.address };
    if (!i || i.rid !== e.id) return y({ staff: null, restaurant: a });
    let r = u(await l().from("staff").select("id, name, role, active, tokens_valid_after").eq("id", i.stid).maybeSingle()), o = !!r && r.active && !(r.tokens_valid_after && (i.iat || 0) * 1e3 < Date.parse(r.tokens_valid_after));
    return y({ staff: o ? { id: r.id, name: r.name, role: r.role } : null, restaurant: a });
  });
}
function Fa(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), { pin: i } = $t.object({ pin: $t.string().regex(/^\d{4,6}$/) }).parse(await t.json().catch(() => ({}))), a = ce(t), r = await ue(t.cookies.get(De(s))?.value), o = r && r.typ === "tdev" && r.rid === e.id && /^[a-f0-9]{32}$/.test(r.did) ? r.did : "", c = u(await l().rpc("rm_login_gate2", { p_restaurant: e.id, p_ip: a, p_device: o, p_max_device: E.pinTriesPerDevice15m, p_max_ip: E.pinTriesPerIp15m, p_max_unknown_hour: E.pinTriesUnknownPerHour, p_max_unknown_day: E.pinTriesUnknownPerDay }));
    if (c.result === "device_limit" || c.result === "ip_limit") throw new g(429, "slow_down", "Too many wrong PINs. Wait 15 minutes and try again.");
    if (c.result === "restaurant_limit")
      throw c.first && (await l().from("alerts").insert({ restaurant_id: e.id, kind: "security", message: "Many wrong staff PINs were tried from phones that never signed in here. New phones can sign in again in about an hour; your usual tablets still work." }), await C(k.staff(e.id))), new g(429, "slow_down", "Sign-in from new phones is paused for a while. Please use a tablet that has signed in here before, or try again later.");
    let d = u(await l().from("staff").select("id, name, role, pin_hash").eq("restaurant_id", e.id).eq("active", !0)), f;
    for (let q of d)
      if (await ja.compare(i, q.pin_hash)) {
        f = q;
        break;
      }
    if (f && await l().from("attempts").update({ success: !0 }).eq("id", c.attempt), !f) throw new g(401, "wrong_pin", "That PIN is not right.");
    let b = await ee({ typ: "staff", stid: f.id, rid: e.id, role: f.role, name: f.name }, 12 * 3600), h = y({ staff: { id: f.id, name: f.name, role: f.role } });
    return V(h, te(s), b, 12 * 3600), o || V(h, De(s), await ee({ typ: "tdev", rid: e.id, did: Ba(16).toString("hex") }, 180 * 86400), 180 * 86400), h;
  });
}
function Ga(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = y();
    return V(e, te(s), "", 0), e;
  });
}

// src/app/api/r/[slug]/orders/route.ts
var Qe = {};
Q(Qe, {
  GET: () => Ua
});
var Xe = 864e5;
function Ua(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await L(t, e, ["waiter", "manager", "kitchen"]), a = t.nextUrl.searchParams, r = Math.max(-840, Math.min(840, Number(a.get("tz")) || 0)), o = Date.now() - r * 6e4, c = o - o % Xe + r * 6e4, d = i.role === "manager" && { today: 1, yesterday: 2, week: 7, month: 30 }[a.get("range") || "today"] || 1, f = new Date(c - (d - 1) * Xe).toISOString(), b = a.get("range") === "yesterday" && i.role === "manager" ? new Date(c).toISOString() : new Date(Date.now() + 6e4).toISOString(), h = u(await l().from("table_sessions").select("id, closed_at, dining_tables(number)").eq("restaurant_id", e.id).gte("opened_at", new Date(Date.parse(f) - Xe).toISOString()).limit(1e3)), I = (await B(h.map((x) => x.id))).filter((x) => x.created_at >= f && x.created_at < b).sort((x, M) => M.created_at.localeCompare(x.created_at)).slice(0, 400);
    return y({
      me: i,
      restaurant: { name: e.name },
      topics: [k.staff(e.id)],
      from: f,
      to: b,
      orders: I.map((x) => {
        let M = h.find((R) => R.id === x.session_id), D = x.items.reduce((R, _) => R + _.unit_price * _.qty, 0), P = x.status !== "confirmed" ? x.status : x.items.every((R) => R.status === "served") ? "served" : x.items.some((R) => R.status === "ready") ? "ready" : x.items.some((R) => R.status === "cooking") ? "cooking" : "queued";
        return {
          id: x.id,
          number: x.number,
          table: M.dining_tables.number,
          open: !M.closed_at,
          session_id: x.session_id,
          guest: x.guest_name,
          status: x.status,
          stage: P,
          reject_reason: x.reject_reason,
          created_at: x.created_at,
          confirmed_at: x.confirmed_at,
          total: D,
          items: x.items.map((R) => ({ id: R.id, name: R.name, qty: R.qty, portion: R.portion, spice: R.spice_pref, note: R.note, station: R.station, status: R.status, price: R.unit_price }))
        };
      })
    });
  });
}

// src/app/api/r/[slug]/display/route.ts
var Ze = {};
Q(Ze, {
  GET: () => La
});
function La(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s);
    if (!e.display_on) throw new g(403, "display_off", "The waiting display is switched off.");
    let i = u(await l().from("table_sessions").select("id, dining_tables(number)").eq("restaurant_id", e.id).is("closed_at", null)), a = (await B(i.map((d) => d.id))).filter((d) => d.status === "confirmed" && d.items.some((f) => f.status !== "served")), r = (d) => i.find((f) => f.id === d)?.dining_tables.number || 0, o = a.map((d) => {
      let f = d.items.filter((h) => h.status !== "served"), b = f.every((h) => h.status === "ready") ? "ready" : f.some((h) => h.status === "cooking" || h.status === "ready") ? "cooking" : "queued";
      return { number: d.number, table: r(d.session_id), stage: b, items: f.reduce((h, q) => h + q.qty, 0), since: d.confirmed_at || d.created_at };
    }).sort((d, f) => d.since.localeCompare(f.since)), c = e.games_on ? (await le(e, null)).slice(0, 6).map((d) => ({ table: d.table, team: d.team, points: d.points, wins: d.wins })) : [];
    return y({
      restaurant: { name: e.name, tagline: e.tagline },
      topics: [k.display(e.id)],
      orders: o,
      board: c,
      prize: e.games_on && e.prize ? { prize: e.prize, time: e.prize_time } : null,
      seated: i.length,
      now: Date.now()
    });
  });
}

// src/app/api/razorpay/[slug]/route.ts
function Ft(t, n) {
  return O(async () => {
    let { slug: s } = await n.params, e = await A(s), i = await t.text(), a = await J(e.id), r = t.headers.get("x-razorpay-signature") || "";
    if (!a.razorpay_webhook_secret || !bt(a.razorpay_webhook_secret, i, r)) return y({ ok: !1 });
    let o = JSON.parse(i), c = o.payload?.payment?.entity;
    if ((o.event === "payment.captured" || o.event === "order.paid") && c?.order_id) {
      let d = await pe(c.order_id, c.id);
      d && await C(k.staff(e.id), k.session(d.session_id), k.display(e.id));
    }
    return y({ ok: !0 });
  });
}

// src/app/api/setup/route.ts
import Va from "npm:bcryptjs@2.4.3";
import { timingSafeEqual as Ha } from "node:crypto";
import { z as H } from "npm:zod@3.25.76";
var Ja = H.object({
  token: H.string().min(1),
  name: H.string().trim().min(1).max(40),
  slug: H.string().regex(/^[a-z0-9-]{3,40}$/),
  managerName: H.string().trim().min(1).max(24),
  pin: H.string().regex(/^\d{4,6}$/),
  tables: H.number().int().min(1).max(100),
  sampleMenu: H.boolean(),
  tagline: H.string().trim().max(60).optional(),
  address: H.string().trim().max(120).optional()
});
function Gt(t) {
  return O(async () => {
    let n = Ja.parse(await t.json().catch(() => ({}))), s = Buffer.from(U.setupToken), e = Buffer.from(n.token);
    if (!U.setupToken || s.length !== e.length || !Ha(s, e)) throw new g(403, "bad_token", "The setup token is not right.");
    if (u(await l().from("restaurants").select("id").eq("slug", n.slug).maybeSingle())) throw new g(409, "slug_taken", "That web address is already used.");
    if (!u(await l().rpc("rm_take_setup_token", { p_token: n.token }))) throw new g(403, "bad_token", "This setup link has already been used.");
    try {
      return await Ya(n);
    } catch (r) {
      throw await l().from("app_config").upsert({ key: "setup_token", value: n.token }), r;
    }
  });
}
async function Ya(t) {
  {
    let n = u(await l().from("restaurants").insert({ name: t.name, slug: t.slug, tagline: t.tagline || "Dine-in", address: t.address || "", prize: "Free Gulab Jamun" }).select("id").single());
    if (u(await l().from("staff").insert({ restaurant_id: n.id, name: t.managerName, role: "manager", pin_hash: await Va.hash(t.pin, 10) })), u(await l().from("dining_tables").insert(Array.from({ length: t.tables }, (s, e) => ({ restaurant_id: n.id, number: e + 1, seats: 4, qr_token: me() })))), t.sampleMenu) {
      let e = u(await l().from("menu_items").insert(gt.map((i) => ({ ...i, restaurant_id: n.id }))).select("id, name")).find((i) => i.name === $e.item);
      e && u(await l().from("restaurants").update({ deal_on: !0, deal_item_id: e.id, deal_price: $e.price }).eq("id", n.id));
    }
    return y({ ok: !0, slug: t.slug });
  }
}

// edge/index.ts
var Xa = { guest: Ke, staff: Ve, kitchen: He, owner: Je, auth: We, orders: Qe, display: Ze }, Ut = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-zaika-tokens",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "x-zaika-set-tokens",
  "Access-Control-Max-Age": "86400"
}, Lt = 0;
async function Qa() {
  if (Date.now() - Lt < 3e5) return;
  let { data: t, error: n } = await l().from("app_config").select("key, value");
  if (n) throw new Error("config: " + n.message);
  let s = globalThis.__ZENV;
  for (let e of t)
    e.key === "app_secret" && (s.APP_SECRET = e.value), e.key === "setup_token" && (s.SETUP_TOKEN = e.value), e.key === "app_url" && (s.NEXT_PUBLIC_APP_URL = e.value);
  Lt = Date.now();
}
Deno.serve(async (t) => {
  if (t.method === "OPTIONS") return new Response("ok", { headers: Ut });
  let n;
  try {
    await Qa();
    let e = new URL(t.url).pathname, i = e.match(/\/r\/([a-z0-9-]{3,40})\/(guest|staff|kitchen|owner|auth|orders|display)(\/photo)?\/?$/), a = e.match(/\/razorpay\/([a-z0-9-]{3,40})\/?$/), r = new he(t);
    if (i) {
      let o = i[3] ? Ye[t.method] : Xa[i[2]][t.method];
      n = o ? await o(r, { params: Promise.resolve({ slug: i[1] }) }) : F.json({ error: "method_not_allowed" }, { status: 405 });
    } else a && t.method === "POST" ? n = await Ft(r, { params: Promise.resolve({ slug: a[1] }) }) : /\/setup\/?$/.test(e) && t.method === "POST" ? n = await Gt(r) : /\/health\/?$/.test(e) ? n = F.json({ ok: !0 }) : n = F.json({ error: "not_found" }, { status: 404 });
  } catch (e) {
    console.error(e), n = F.json({ error: "server_error", message: "Something went wrong." }, { status: 500 });
  }
  let s = new Headers(n.headers);
  for (let [e, i] of Object.entries(Ut)) s.set(e, i);
  return new Response(n.body, { status: n.status, headers: s });
});
