'use client';
import { Icon } from './ui';

// The product page for Restaurant Manager itself: what it does, for whom, and a way to try each screen.
const FEATURES: [string, string, string][] = [
  ['qr', 'Order from the table', 'Guests scan the table QR, see the full menu with photos, allergens, spice and half portions, and order from their phone. No app to install.'],
  ['shield', 'No fake orders from home', 'A table only takes orders after a waiter seats it and gives a fresh 4-digit code. Old QR photos and wrong guesses are caught and locked.'],
  ['table', 'Live floor for staff', 'One "To do" list: new orders, waiter calls, food to serve and payments to check, with a chime even when the screen is in the background.'],
  ['cutlery', 'Kitchen display', 'Tickets split by station with timers that turn amber, then red. One tap to start, one to mark ready, and a ticket printer button.'],
  ['tv', 'Waiting display', 'A TV screen that shows which tables are being prepared and which are on their way, plus tonight\u2019s quiz scoreboard. No names or prices.'],
  ['game', 'Games while you wait', 'Food Quiz, Spice Match and tic-tac-toe, plus live challenges against other tables. Scores are kept on the server, so nobody can fake a win.'],
  ['receipt', 'Split, pay and get a GST bill', 'Split by items, equally or any amount, add a tip, pay online with Razorpay or at the counter, and download, share or email a GST receipt.'],
  ['gift', 'Reward points', 'Guests save points to their phone number and use them as a discount on a later visit. Staff confirm every reward.'],
  ['chart', 'Owner dashboard', 'Tonight\u2019s takings, sales by hour and day, best sellers, kitchen times, ratings, every visit with its receipt, and every setting in one place.'],
];

export default function Product({ slug }: { slug: string }) {
  const screen = (v: string, l: string, i: string) => <a className="card row" href={`?r=${slug}&v=${v}`} style={{ gap: 12, textDecoration: 'none', color: 'var(--ink)' }}><span style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--gl)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={i} c="#0E7A5A" /></span><b className="grow">{l}</b><Icon n="chevR" s={18} c="#5F6672" /></a>;
  return <div style={{ minHeight: '100dvh', background: '#fff' }}>
    <header style={{ background: 'linear-gradient(160deg,#0A5E45,#0E7A5A 60%,#13906B)', color: '#fff' }}>
      <div className="col" style={{ maxWidth: 1040, margin: '0 auto', padding: '56px 24px 52px', gap: 18 }}>
        <span className="row" style={{ gap: 10 }}><span style={{ width: 40, height: 40, borderRadius: 12, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="qr" c="#0E7A5A" /></span><b className="hf" style={{ fontSize: 20 }}>Restaurant Manager</b></span>
        <h1 className="hf" style={{ fontSize: 'clamp(34px,6vw,56px)', fontWeight: 800, lineHeight: 1.05, maxWidth: 760 }}>Your waiter can&apos;t be at every table. Your menu can.</h1>
        <p style={{ fontSize: 19, color: '#CDEBDF', maxWidth: 660, lineHeight: 1.5 }}>QR table ordering, a live floor for staff, a kitchen display, games for waiting guests and an owner dashboard. On the web, Android and iPhone.</p>
        <div className="row wrap" style={{ gap: 10 }}><a className="btn md" style={{ background: '#fff', color: '#0A5E45' }} href={`?r=${slug}`}>See it running at Sudama Kuti</a><a className="btn md" style={{ background: 'rgba(255,255,255,.14)', color: '#fff' }} href="https://github.com/dronzr/Restaurant-manager" target="_blank" rel="noopener">Source on GitHub</a></div>
      </div>
    </header>
    <main className="col" style={{ maxWidth: 1040, margin: '0 auto', padding: '44px 24px 60px', gap: 40 }}>
      <section className="col" style={{ gap: 18 }}><h2 className="h1">Everything a dine-in restaurant needs</h2>
        <div className="pgrid">{FEATURES.map(([i, h, t]) => <div key={h} className="card col" style={{ gap: 8 }}><span style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--gl)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={i} c="#0E7A5A" /></span><b className="h3">{h}</b><span className="sm mut" style={{ lineHeight: '21px' }}>{t}</span></div>)}</div></section>
      <section className="col" style={{ gap: 14 }}><h2 className="h1">Open a screen</h2><span className="mut">Staff screens ask for a staff PIN.</span>
        <div className="pgrid">{screen('staff', 'Staff floor', 'table')}{screen('orders', 'All orders', 'list')}{screen('kitchen', 'Kitchen display', 'cutlery')}{screen('display', 'Waiting display', 'tv')}{screen('owner', 'Owner dashboard', 'chart')}{screen('stock', 'Menu stock', 'menu')}</div></section>
      <section className="card col" style={{ gap: 10, background: 'var(--surf)' }}><b className="h3">How it&apos;s built</b>
        <span className="sm mut" style={{ lineHeight: '22px' }}>React on GitHub Pages, a Supabase Edge Function and Postgres in Mumbai, live updates over Supabase Realtime, and Capacitor for the Android and iPhone apps. Every security check runs on the server, and 49 automated tests play a guest, a waiter, a cook, the owner and an attacker on every change.</span></section>
    </main>
    <footer className="sm mut" style={{ maxWidth: 1040, margin: '0 auto', padding: '0 24px 40px', textAlign: 'center' }}>Designed and developed by <a href="https://deepakdohaiya.vercel.app" target="_blank" rel="noopener" style={{ color: 'var(--ink)', fontWeight: 700 }}>Deepak Dohaiya</a></footer>
  </div>;
}
