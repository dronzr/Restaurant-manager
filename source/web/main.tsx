import { createRoot } from 'react-dom/client';
import GuestApp from '@/components/GuestApp';
import StaffApp from '@/components/StaffApp';
import KitchenApp from '@/components/KitchenApp';
import OwnerApp from '@/components/OwnerApp';
import Setup from '@/app/setup/page';

declare const __DEFAULT_SLUG__: string;
const p = new URLSearchParams(location.search);
const slug = (p.get('r') || __DEFAULT_SLUG__).toLowerCase();
const v = p.get('v') || '';
const t = Number(p.get('t'));

function Home() {
  return (
    <div className="login"><div className="lbox">
      <h1 style={{ fontSize: 22 }}>Restaurant OS</h1>
      <span className="dm">Guests: scan the QR code on your table to see the menu and order.</span>
      <a className="dbtn pri" style={{ textDecoration: 'none' }} href={`?r=${slug}&v=staff`}>Staff: floor</a>
      <a className="dbtn ln" style={{ textDecoration: 'none' }} href={`?r=${slug}&v=kitchen`}>Kitchen display</a>
      <a className="dbtn ln" style={{ textDecoration: 'none' }} href={`?r=${slug}&v=owner`}>Owner</a>
    </div></div>
  );
}

const el = t > 0 ? <GuestApp slug={slug} table={t} k={p.get('k') || ''} />
  : v === 'staff' ? <StaffApp slug={slug} />
  : v === 'kitchen' ? <KitchenApp slug={slug} />
  : v === 'owner' ? <OwnerApp slug={slug} />
  : v === 'setup' ? <Setup />
  : <Home />;
document.title = t > 0 ? 'Menu' : v === 'kitchen' ? 'Kitchen' : v === 'owner' ? 'Owner' : v === 'staff' ? 'Floor' : 'Restaurant OS';
createRoot(document.getElementById('root')!).render(el);
