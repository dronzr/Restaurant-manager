export default function Home() {
  return (
    <div className="login"><div className="lbox">
      <h1 style={{ fontSize: 22 }}>Restaurant OS</h1>
      <span className="dm">Guests: scan the QR code on your table. Staff: open your restaurant&apos;s link, for example <b>/r/your-restaurant/staff</b>.</span>
      <a className="dbtn pri" href="/setup" style={{ textDecoration: 'none' }}>Set up a new restaurant</a>
    </div></div>
  );
}
