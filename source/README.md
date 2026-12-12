# Restaurant OS

QR ordering for dine-in restaurants: guests order from their phones, waiters run the floor from a tablet, the kitchen works from a display, and the owner manages the menu, tables, staff and reports. Built for many restaurants on one deployment.

**Stack:** Next.js 15 (App Router) · Supabase (Postgres, Realtime, Storage) · TypeScript. Deploys to Vercel.

## What's in it

| Screen | Address | Who |
|---|---|---|
| Guest app | `/r/<restaurant>/t/<table>?k=<qr-token>` (opened from the table's QR code) | Guests, no account |
| Floor | `/r/<restaurant>/staff` | Waiters and managers (PIN) |
| Kitchen display | `/r/<restaurant>/kitchen` | Kitchen staff and managers (PIN) |
| Owner | `/r/<restaurant>/owner` | Managers (PIN) |
| Setup | `/setup` | You, with the setup token |

## How ordering from outside the restaurant is stopped

All of these checks run **on the server**:

1. **A QR code alone can't place an order.** It opens the menu. To order, a guest must join the table with a 4-digit **table code**.
2. **The waiter seats the table first.** "Seat guests" opens a table session and creates a new random code. When the table closes, that code is dead.
3. **Guessing is capped.** A phone gets 3 wrong tries per table session, and one network gets 12 wrong tries in 15 minutes across all tables. After 5 wrong codes on one table, joining locks and staff get an alert.
4. **Staff see every phone on a table** ("3 phones, 2 guests seated") and can remove one.
5. **Staff check orders.** A waiter confirms each order with one tap before it reaches the kitchen. The owner can relax this so only a table's first order needs a tap.
6. **QR codes can be replaced.** If a code is leaked, the old one stops working, and anyone scanning it triggers an alert.
7. **Prices come from the database, never from the phone.** Every row is scoped to its restaurant.

The browser cannot read or write the database at all. Row-level security is on with no policies, so all access goes through the API routes, which check the signed guest or staff cookie.

## Set up (about 20 minutes)

1. **Create a Supabase project** at supabase.com.
2. **Run the database migration.** In Supabase, open *SQL Editor*, paste `supabase/migrations/0001_init.sql` and run it. Or use the Supabase CLI: `supabase db push`.
3. **Check Realtime.** In *Project Settings → Realtime*, make sure public channels are allowed. If you turn them off, screens still update, but only by polling every 6 to 30 seconds.
4. **Configure the app:**
   ```bash
   cp .env.example .env.local     # then fill in the values
   npm install
   npm run dev
   ```
   Make `APP_SECRET` a long random string (`openssl rand -base64 48`).
5. **Create your restaurant.** Open `http://localhost:3000/setup`, enter `SETUP_TOKEN` and fill in the form. You'll land on the Owner screen.
6. **Add staff and print QR codes.** Owner → Staff (one PIN per person), then Owner → Tables & QR → Download for each table.
7. **Deploy.** Push to GitHub and import the project in Vercel. Add the same environment variables, with `NEXT_PUBLIC_APP_URL` set to your real address, then reprint the QR codes. Remove `SETUP_TOKEN` once your restaurants are created.

To test on a phone before deploying, run `npm run dev -- -H 0.0.0.0` and set `NEXT_PUBLIC_APP_URL` to your computer's LAN address, such as `http://192.168.1.20:3000`.

## How live updates work

After any change, the server sends a data-free "changed" ping on a Supabase Realtime Broadcast topic: one per restaurant for staff screens, one per table session for guests. Screens then refetch through the API, which checks access. If a ping is missed, every screen also polls.

## Before going live

- **Payments are simulated.** In `src/app/api/r/[slug]/guest/route.ts` (`case 'pay'`), create a Razorpay or Stripe order, send the guest to checkout, and mark the payment `paid` only from the gateway's webhook.
- **Receipts by email** aren't sent yet. Add Resend (or similar) after a payment is confirmed.
- **Restaurant sign-up** is through `/setup` with a token. For self-serve SaaS sign-up and billing, add an owner account (Supabase Auth) and a subscription.
- **Install it on staff tablets** by adding the site to the home screen (Share → Add to Home Screen).
- **Run `npm run typecheck`** after `npm install`. This code was written without access to npm, so it has only been type-checked against stand-ins for the Next.js, Supabase and React types. The database migration was tested on Postgres 16.

## Project layout

```
supabase/migrations/0001_init.sql   tables, constraints, row-level security, photo bucket
src/lib/shared.ts                   constants and types used by server and browser
src/lib/server.ts                   database client, cookies, auth checks, rate limits, live pings
src/lib/queries.ts                  menu, orders and bill helpers
src/app/api/r/[slug]/guest          join (anti-fraud gate), order, call waiter, bill, pay, review, quiz
src/app/api/r/[slug]/auth           staff PIN login / logout
src/app/api/r/[slug]/staff          floor state and waiter actions
src/app/api/r/[slug]/kitchen        tickets, start / ready
src/app/api/r/[slug]/owner          menu, tables & QR, staff, settings, reports (+ /photo upload)
src/app/api/setup                   create a restaurant
src/components/*.tsx                guest, staff, kitchen and owner screens
```
