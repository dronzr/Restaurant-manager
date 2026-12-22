# Restaurant Manager

QR table ordering, a live floor for staff, a kitchen display, a waiting display, games for waiting guests and an owner dashboard. On the web, Android and iPhone.

Running live for **Sudama Kuti Restaurant** (pure veg, Kandeli, Narsinghpur): <https://dronzr.github.io/Restaurant-manager/>

## What it does

| For | Screen | What happens there |
|---|---|---|
| Guests | Menu | Scan the table QR, browse dishes with photos, allergens, spice and half portions, and order. No app to install. |
| Guests | Status and games | Track each dish from queued to served, call a waiter, play the Food Quiz, Spice Match, tic-tac-toe or challenge another table. |
| Guests | Bill | Split by items, equally or any amount, tip, pay online (Razorpay) or at the counter, use reward points, and get a GST receipt to save, share or email. |
| Waiters | Floor | One to-do list: new orders, waiter calls, food to serve, payments to check. Chimes and notifications. Seat tables and give out table codes. |
| Everyone | All orders | Every order with its number and stage, searchable, with actions. |
| Kitchen | Kitchen display | Tickets by station with timers that turn amber then red, start and ready buttons, and ticket printing. |
| Dining room | Waiting display | A TV screen showing which tables' food is being prepared or on its way, plus tonight's quiz scoreboard. No names or prices. |
| Owner | Dashboard | Takings, sales by hour and day, best sellers, kitchen times, ratings, every visit with its receipt, the menu editor, tables and QR codes, staff and PINs, GST, rewards, payments and every setting. |

Screen addresses: `?v=staff`, `?v=orders`, `?v=stock`, `?v=kitchen`, `?v=display`, `?v=owner`, `?v=product`. A guest's address comes from the table's QR code.

## Stopping fake orders

A photo of a table's QR code is not enough to order from home:

1. A table takes orders only after a waiter seats it, which makes a new 4-digit table code.
2. Wrong codes are limited per phone (3), per table (5, then the table locks and staff are alerted) and per network. Every guess is checked inside the database one at a time, so a burst of guesses can't get round the limits.
3. Staff confirm a table's first order (or every order, if the owner prefers).
4. Old QR codes can be replaced in a tap, and scanning an old one alerts staff.
5. Prices, scores, timers and payments are all decided on the server.

## How it's built

- **Website:** React, bundled with esbuild and served by GitHub Pages. Installable as a web app.
- **Server:** one Supabase Edge Function (`source/edge`) running the route handlers in `source/src/app/api`, with Postgres in Mumbai. Row-level security is on with no policies, so the browser can't touch the database directly.
- **Live updates:** data-free "something changed" pings over Supabase Realtime. Screens refetch through the API, which checks access.
- **Apps:** Capacitor 7 (`source/mobile`) wraps the same screens for Android and iPhone, with native notifications and keep-awake.
- **Payments:** Razorpay orders and signed webhooks. Keys are stored per restaurant and can't be read back.

## Working on it

```bash
cd source
npm install
npm test             # 49 end-to-end tests against a local Postgres (PGHOST, PGPORT, PGUSER)
npm run test:browser # opens every screen in Chromium and saves screenshots (needs Playwright's Chromium)
npm run build        # writes out/site (website) and out/app (for the mobile apps)
```

Database changes are in `source/supabase/migrations` and are applied in order.

### Mobile apps

```bash
cd source/mobile
npm install
npx cap sync android && cd android && ./gradlew assembleDebug   # Android APK
npx cap sync ios && npx cap open ios                          # iPhone: build and sign in Xcode on a Mac
```

Every push builds an Android APK and an iPhone simulator build in GitHub Actions.

## Going live

See [`source/GO-LIVE.md`](source/GO-LIVE.md).
