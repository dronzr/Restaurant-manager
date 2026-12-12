# Going live with the security fixes (branch security-review-2026-12)

Do these in order. Each step can be undone.

1. Database: run `supabase/migrations/0003_security_hardening.sql` on the live project (SQL editor or `supabase db push`).
   It only adds one column, three functions and an index, and switches off the used setup link.
   The current live code keeps working after it, so this step is safe on its own.
2. Server: build and deploy the `api` Edge Function from `source/edge` (same way as before).
   Needs step 1 first, because the new code calls the new functions.
3. Website: rebuild `app.js` with `build.mjs` and push `app.js` to `main` (GitHub Pages).
   Only wording and the new "Not received" button change. The old site still works with the new server.

To undo: redeploy the previous `api` function and the previous `app.js`. The database additions can stay; the old code ignores them.

What changes for staff: online (UPI/Card) payments now wait in the waiter's list as "Check UPI received" with
"Received" and "Not received" buttons, because there is no payment gateway yet and a guest could otherwise mark
themselves as paid. Changing someone's PIN signs them out on their other phones.
