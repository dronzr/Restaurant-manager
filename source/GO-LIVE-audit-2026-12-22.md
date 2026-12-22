# Going live: audit fixes of 22 Dec 2026 (branch audit-fixes-2026-12-22)

What changes:
- **Staff sign-in:** a phone or tablet that signed in before is remembered (180 days) and keeps its own limit (5 wrong PINs per 15 minutes). All other devices share 8 wrong PINs per hour and 30 per day. Someone guessing from the internet now needs months, not a day, and can no longer lock the restaurant's own tablets out.
- **Manager PINs:** new or changed manager PINs need 6 digits. Existing PINs keep working; change a 4-digit manager PIN in Owner → Staff.
- **Payment and email keys:** changing or removing a Razorpay or Resend key needs the manager's own PIN again, and every change shows an alert on the staff screens.
- **Pay online again:** before a new online payment, the server asks Razorpay about the guest's earlier tries. A payment that went through is recorded and the guest is not asked to pay twice. Unfinished tries are kept, so a late Razorpay message still records the money.
- **Paid in full:** settles counter payments and rewards the same way as confirming them one by one (points are spent), and leaves unfinished online payments alone.

Steps (each can be undone):
1. Run `supabase/migrations/0005_audit_fixes.sql` on the live project. It only adds a function and an index; the current live code keeps working.
2. `npm run build`, then deploy `out/edge/index.js` as the `api` Edge Function (JWT check off, as before).
3. Copy `out/site/` to the repository root on `main`.

After going live, every staff tablet signs in once more as usual; from then on it is remembered.

Undo: redeploy the previous `api` function and put back the previous site files on `main`. The new function and index can stay.
