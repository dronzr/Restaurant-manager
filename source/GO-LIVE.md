# Going live (branch restaurant-manager-v2)

Do these in order. Each step can be undone, and the live site keeps working between steps.

1. **Back up the database.** Supabase dashboard → Database → Backups (or download a copy).
2. **Database changes.** Run these on the live project, in order, in the SQL editor or with `supabase db push`:
   - `supabase/migrations/0003_security_hardening.sql`: race-proof join and PIN limits, one-time setup link, sign-out on PIN change.
   - `supabase/migrations/0004_restaurant_manager.sql`: GST, order numbers, reward points, payment and email keys, receipt log.
   Both only add columns, tables and functions, so the current live code keeps working after them.
3. **Server.** Run `npm run build`, then deploy `out/edge/index.js` as the `api` Edge Function (JWT check off, as before).
   It needs step 2, because the new code uses the new functions.
4. **Website.** Copy everything in `out/site/` (index.html, app.js, app.css, manifest.webmanifest, sw.js, icons, .nojekyll) to the repository root on `main`. GitHub Pages publishes it within a minute.
5. **Optional, in Owner → Settings:** GST number and rate, reward points, Razorpay keys (and the webhook address shown there), Resend key for emailed receipts, waiting display.

## Undo

Redeploy the previous `api` function and put back the previous `app.js`, `app.css` and `index.html` on `main`. The database additions can stay; the old code ignores them.

## What changes for staff

- Online (UPI or card) payments that a guest marks at the counter wait in the waiter's list as "Check UPI received", with **Received** and **Not received**. With Razorpay connected, online payments complete by themselves.
- A reward discount also waits for staff; they ask for the last four digits of the guest's phone.
- Changing someone's PIN signs them out on their other phones.
- Orders have numbers (#1, #2, … each day), shown on the floor, kitchen tickets and the waiting display.

## Apps

- **Android:** the GitHub checks build a debug APK (artifact `restaurant-manager-android`). For the Play Store, make a signing key, then build a release bundle with `./gradlew bundleRelease`.
- **iPhone:** on a Mac with Xcode, run `npx cap sync ios && npx cap open ios` in `source/mobile`, choose your Apple developer team under Signing, and run it on a phone or upload it to TestFlight.
