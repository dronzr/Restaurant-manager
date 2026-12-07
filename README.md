# Restaurant Manager

QR ordering, staff floor, kitchen display and owner dashboard for dine-in restaurants.

- **Website** (this folder's `index.html`, `app.js`, `app.css`) is served by GitHub Pages.
- **Backend** runs on Supabase (project `zaika-restaurant-os`, Mumbai): Postgres database plus the `api` Edge Function.
- **Source code** is in `source/`. `node source/build.mjs` rebuilds `app.js` and the Edge Function bundle.

| Screen | Address |
|---|---|
| Guest menu | opened from each table's QR code |
| Staff floor | `?r=<restaurant>&v=staff` |
| Kitchen display | `?r=<restaurant>&v=kitchen` |
| Owner | `?r=<restaurant>&v=owner` |

Payments are simulated until a payment gateway (Razorpay or Stripe) is connected.
