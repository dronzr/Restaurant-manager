# Sudama Kuti Restaurant · Restaurant Manager

QR table ordering, games for waiting guests, staff floor, kitchen display and owner dashboard for Sudama Kuti Restaurant (pure veg, Kandeli, Narsinghpur).

- **Website** (this folder's `index.html`, `app.js`, `app.css`) is served by GitHub Pages.
- **Backend** runs on Supabase (Mumbai): Postgres database plus the `api` Edge Function.
- **Source code** is in `source/`. `node source/build.mjs` rebuilds `app.js` and the Edge Function bundle. Database changes are in `source/supabase/migrations/`.

| Screen | Address |
|---|---|
| Restaurant home page | `/` |
| Guest menu, games, bill | opened from each table's QR code |
| Staff floor | `?v=staff` |
| Menu stock | `?v=stock` |
| Kitchen display | `?v=kitchen` |
| Owner | `?v=owner` |
| First-time setup | `?v=setup&token=…` |

Guests can play a food quiz, Spice Match, tic-tac-toe, and live challenges against other seated tables (quiz duel, tic-tac-toe, Spice Race). Scores and timers are kept on the server.

Payments are marked as paid in the app until a payment gateway (such as Razorpay) is connected.
