'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, useNow } from './client';
import { Badge, Icon, Modal, TBadge } from './ui';
import type { Rest } from './GuestApp';
import { DUEL_NAMES, REACTIONS, SPICES, seededDeck, tttWinner, TTT_LINES } from '@/lib/shared';

/* ---------- shapes from the API ---------- */
type Q = { q: string; options: string[] };
export type RunView = { id: string; idx: number; total: number; points: number; streak: number; correct: number; done: boolean; shownAt: number; seconds: number; question: Q | null };
type TeamRef = { team: string; table: number; session: string };
type Ans = { a: number; ms: number; pts: number } | null;
export type ChallengeView = {
  id: string; game: 'quiz' | 'ttt' | 'race'; status: string; side: 'from' | 'to'; winner: 'from' | 'to' | 'draw' | null; createdAt: number; expiresAt: number;
  me: TeamRef; them: TeamRef; reaction: { t: string; at: number } | null; seen: boolean;
  quiz?: { cur: number; total: number; shownAt: number; seconds: number; score: { me: number; them: number }; question: Q | null; myAnswer: number | null; theyAnswered: boolean;
    reveal: { index: number; q: string; options: string[]; correct: number; fact: string; mine: Ans; theirs: Ans } | null; history: { q: string; me: boolean; them: boolean }[] | null };
  ttt?: { board: string[]; turn: 'X' | 'O'; myMark: 'X' | 'O'; round: number; wins: { me: number; them: number }; deadline: number; last: number; nextAt: number | null; roundResult: string | null };
  race?: { seed: number; startedAt: number; myMs: number | null; theirMs: number | null; maxMs: number };
};
type BoardRow = { table: number; team: string; points: number; wins: number; you: boolean; left: boolean };
type Rival = { id: string; table: number; team: string; state: 'waiting' | 'eating' | 'busy' | 'off'; looking: boolean; wins: number };
export type GamesData = { quiz: RunView | null; challenge: ChallengeView | null; board?: BoardRow[]; team?: string; rivals?: Rival[]; noChallenges?: boolean } | null;

type Props = {
  slug: string; R: Rest; g: GamesData; me: { id: string; name: string; color: string }; guests: { id: string; name: string }[]; table: number;
  now: number; skew: number; reload: () => Promise<void>; toast: (m: string) => void; etaText: string; onBack: () => void; onOrder: () => void;
};
type Screen = 'hub' | 'quiz' | 'memory' | 'ttt' | 'challenge' | 'board';
const BLUE = '#2F6FDB', RED = '#D93F3F';
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function Top({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return <div className="ptop"><button className="ibtn" aria-label="Back" onClick={onBack}><Icon n="back" /></button><h1 className="h2 grow ell">{title}</h1>{right}</div>;
}
const fmt = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export default function GuestGames(p: Props) {
  const [screen, setScreen] = useState<Screen>('hub');
  const post = <T = Record<string, unknown>,>(body: Record<string, unknown>) => api<T>(`/api/r/${p.slug}/guest`, body);
  const ch = p.g?.challenge || null;
  if (!p.g) return <><Top title="Games" onBack={p.onBack} /><div className="pbody"><div className="card mut">Games are switched off right now.</div></div></>;

  // A live or finished challenge takes over the games screen.
  if (ch && !(ch.status === 'pending' && ch.side === 'to')) return <Duel {...p} ch={ch} post={post} onLeave={() => setScreen('hub')} />;

  let body: ReactNode;
  if (screen === 'quiz') body = <SoloQuiz {...p} post={post} onExit={() => setScreen('hub')} />;
  else if (screen === 'memory') body = <><Top title="Spice Match" onBack={() => setScreen('hub')} /><Memory seed={0} onDone={() => {}} skew={p.skew} who={p.me.name} /></>;
  else if (screen === 'ttt') body = <LocalTtt me={p.me.name} other={p.guests.find(g => g.id !== p.me.id)?.name || 'Player 2'} onBack={() => setScreen('hub')} />;
  else if (screen === 'challenge') body = <ChallengePick {...p} post={post} onBack={() => setScreen('hub')} />;
  else if (screen === 'board') body = <><Top title="Tonight's scoreboard" onBack={() => setScreen('hub')} /><div className="pbody"><Board rows={p.g.board || []} R={p.R} /></div></>;
  else body = <Hub {...p} go={setScreen} />;
  return <>{body}{ch && ch.status === 'pending' && ch.side === 'to' && <ChallengeInvite ch={ch} skew={p.skew} now={p.now} onAnswer={async (accept, off) => { try { if (off) await post({ action: 'noChallenges', off: true }); await post({ action: 'respond', id: ch.id, accept }); await p.reload(); } catch (e) { p.toast(e instanceof Error ? e.message : 'Could not reply.'); } }} />}</>;
}

/* ---------------- hub ---------------- */
function Hub(p: Props & { go: (s: Screen) => void }) {
  const card = (s: Screen, title: string, sub: string, meta: string, art: ReactNode) => <button className="card row" style={{ padding: 14, gap: 14, textAlign: 'left' }} onClick={() => p.go(s)}>{art}<span className="col grow" style={{ gap: 3 }}><b>{title}</b><span className="sm mut" style={{ lineHeight: '18px' }}>{sub}</span>{meta && <span className="xs b" style={{ color: 'var(--gd)' }}>{meta}</span>}</span><Icon n="chev" c="#5F6672" /></button>;
  const memBest = (() => { try { return Number(localStorage.getItem('mem-best')) || 0; } catch { return 0; } })();
  const looking = (p.g?.rivals || []).find(r => r.looking && r.state === 'waiting');
  const myRank = (p.g?.board || []).findIndex(b => b.you);
  return <>
    <div className="ptop"><button className="ibtn" aria-label="Back" onClick={p.onBack}><Icon n="back" /></button><span className="col"><h1 className="h2">Play while you wait</h1><span className="sm mut">Table {p.table} · free, no sign-up</span></span></div>
    <div style={{ padding: '0 20px' }}><button className="note g" style={{ width: '100%', alignItems: 'center' }} onClick={p.onOrder}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--g)', boxShadow: '0 0 0 4px var(--gt)' }} /><span className="grow" style={{ textAlign: 'left' }}><b>{p.etaText ? 'Kitchen is cooking' : 'Your order'}</b>{p.etaText ? ` · ${p.etaText.replace('Ready in ', '')}` : ''}</span><b style={{ textDecoration: 'underline' }}>Order</b></button></div>
    <div className="pbody" style={{ gap: 12 }}>
      {p.R.games.includes('quiz') && <button style={{ borderRadius: 20, background: 'var(--k)', color: '#fff', padding: 18, display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }} onClick={() => p.go('quiz')}>
        <span className="row between"><span className="xs b" style={{ letterSpacing: 1, color: '#F5A524' }}>TONIGHT&apos;S CHALLENGE</span><span className="xs" style={{ color: '#B9BEC7' }}>{(p.g?.board || []).length} table{(p.g?.board || []).length === 1 ? '' : 's'} on the board</span></span>
        <span className="hf" style={{ fontSize: 24, fontWeight: 800 }}>Food Quiz</span>
        <span className="sm" style={{ color: '#B9BEC7', lineHeight: '20px' }}>10 quick questions about Indian food. Answer fast for more points and beat the other tables.</span>
        {p.R.prize && <span className="row sm" style={{ padding: '10px 12px', borderRadius: 12, background: '#262A31' }}><Icon n="gift" s={18} c="#F5A524" /><span>Top table at {to12(p.R.prizeTime)} wins <b>{p.R.prize}</b></span></span>}
        <span className="btn pri md" style={{ width: '100%' }}>{p.g?.quiz && !p.g.quiz.done ? 'Continue quiz' : 'Start quiz'}</span></button>}
      {p.R.games.includes('memory') && card('memory', 'Spice Match', 'Flip cards and find the pairs. Beat your best time.', memBest ? `Your best · ${fmt(memBest)}` : '', <span style={{ width: 64, height: 64, borderRadius: 14, background: '#FFF4DE', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 8, flexShrink: 0 }}>{['#F5A524', '#0E7A5A', '#0E7A5A', '#D93F3F'].map((c, i) => <span key={i} style={{ borderRadius: 5, background: c }} />)}</span>)}
      {p.R.games.includes('ttt') && card('ttt', 'Tic-tac-toe', 'Two players on one phone, or play against the phone.', '', <span className="hf" style={{ width: 64, height: 64, borderRadius: 14, background: '#EEF3FC', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, fontSize: 22 }}><span style={{ color: BLUE }}>X</span><span style={{ color: RED }}>O</span></span>)}
      {p.R.challenges && card('challenge', 'Challenge a table', 'Play a live quiz, tic-tac-toe or Spice Race against another table', looking ? `● Table ${looking.table} wants to play` : '', <span style={{ width: 64, height: 64, borderRadius: 14, background: '#FDECEC', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, flexShrink: 0 }}><span style={{ width: 22, height: 22, borderRadius: 7, background: BLUE }} /><span className="hf" style={{ fontSize: 10, fontWeight: 800, color: '#8A2F2F' }}>VS</span><span style={{ width: 22, height: 22, borderRadius: 7, background: RED }} /></span>)}
      {card('board', "Tonight's scoreboard", 'See how your table ranks against the others', myRank >= 0 ? `Table ${p.table} is #${myRank + 1}` : '', <span style={{ width: 64, height: 64, borderRadius: 14, background: 'var(--surf)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 5, padding: 12, flexShrink: 0 }}>{[24, 38, 16].map((h, i) => <span key={i} style={{ width: 10, height: h, borderRadius: 3, background: i === 1 ? '#F5A524' : '#C9CDD4' }} />)}</span>)}
      <span className="xs mut center" style={{ marginTop: 6 }}>{p.R.pauseOnFood ? "We'll pause the game and tell you when your food arrives" : 'Games are free for everyone at the table'}</span>
    </div>
  </>;
}
const to12 = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h >= 12 ? 'pm' : 'am'}`; };

function Board({ rows, R }: { rows: BoardRow[]; R: Rest }) {
  if (!rows.length) return <div className="card mut">No scores yet tonight. Play the Food Quiz to get on the board!</div>;
  return <div className="col" style={{ gap: 8 }}>
    {rows.map((r, i) => <div key={i} className="row" style={{ height: 56, borderRadius: 14, padding: '0 14px', background: r.you ? 'var(--gl)' : '#fff', border: r.you ? '1.5px solid var(--g)' : '1.5px solid var(--line2)', opacity: r.left ? 0.6 : 1 }}>
      <span style={{ width: 28, height: 28, borderRadius: '50%', background: i === 0 ? '#F5A524' : r.you ? 'var(--k)' : 'var(--surf)', color: i === 0 ? 'var(--k)' : r.you ? '#fff' : 'var(--mut)', fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
      <span className="col grow" style={{ gap: 0 }}><b className="ell">Table {r.table}{r.you ? ' · you' : ''}</b><span className="xs mut ell">{r.team}{r.wins ? ` · ${r.wins} challenge win${r.wins > 1 ? 's' : ''}` : ''}{r.left ? ' · left' : ''}</span></span>
      <span className="hf b" style={{ fontSize: 16 }}>{r.points}</span></div>)}
    {R.prize && <div className="note s"><Icon n="gift" s={18} c="#B7791F" /><span>Top table at {to12(R.prizeTime)} wins {R.prize}. Each table&apos;s best quiz score counts.</span></div>}
  </div>;
}

/* ---------------- solo quiz ---------------- */
function SoloQuiz(p: Props & { post: <T>(b: Record<string, unknown>) => Promise<T>; onExit: () => void }) {
  const now = useNow(200) + p.skew;
  const [run, setRun] = useState<RunView | null>(p.g?.quiz && !p.g.quiz.done ? p.g.quiz : null);
  const [fb, setFb] = useState<{ chosen: number; right: boolean; correct: number; fact: string; gained: number } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const next = useRef<RunView | null>(null);
  useEffect(() => { if (!run) { setBusy(true); p.post<{ quiz: RunView }>({ action: 'quizStart' }).then(r => setRun(r.quiz)).catch(e => setErr(e.message)).finally(() => setBusy(false)); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = async (i: number) => {
    if (!run || fb || busy || run.done) return;
    setBusy(true);
    try {
      const r = await p.post<{ run: RunView; right: boolean; correct: number; fact: string; gained: number }>({ action: 'quizAnswer', runId: run.id, answer: i });
      next.current = r.run; setFb({ chosen: i, right: r.right, correct: r.correct, fact: r.fact, gained: r.gained });
      setRun(x => x ? { ...x, points: r.run.points, streak: r.run.streak, correct: r.run.correct } : x);
      setTimeout(() => { setFb(null); setRun(next.current); if (next.current?.done) p.reload(); }, r.right ? 1700 : 2600);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };
  const left = run && !run.done ? run.shownAt + run.seconds * 1000 - now : 0;
  useEffect(() => { if (run && !run.done && !fb && !busy && left < -300) answer(-1); }, [left < -300]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <><Top title="Food Quiz" onBack={p.onExit} /><div className="pbody"><div className="note r">{err}</div></div></>;
  if (!run) return <><Top title="Food Quiz" onBack={p.onExit} /><div className="pbody center"><span className="spin" /></div></>;
  if (run.done) {
    const rows = p.g?.board || [], rank = rows.findIndex(b => b.you);
    return <><Top title="Food Quiz" onBack={p.onExit} /><div className="pbody">
      <div style={{ borderRadius: 22, background: 'var(--k)', color: '#fff', padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
        <span className="sm" style={{ color: '#B9BEC7' }}>You got {run.correct} of {run.total} right</span><span className="hf" style={{ fontSize: 44, fontWeight: 800, lineHeight: '50px' }}>{run.points}</span>
        {rank >= 0 && <span className="sm b" style={{ color: '#F5A524' }}>#{rank + 1} tonight{rank > 0 ? ` · ${rows[rank - 1].points - rows[rank].points} points behind Table ${rows[rank - 1].table}` : ''}</span>}</div>
      <span className="h3">Tonight&apos;s scoreboard</span><Board rows={rows} R={p.R} />
      <div className="row" style={{ marginTop: 'auto', gap: 10 }}><button className="btn ghost" style={{ width: 120 }} onClick={p.onExit}>Games</button><button className="btn pri grow" onClick={() => { setRun(null); setBusy(true); p.post<{ quiz: RunView }>({ action: 'quizStart' }).then(r => setRun(r.quiz)).catch(e => setErr(e.message)).finally(() => setBusy(false)); }}>Play again</button></div>
    </div></>;
  }
  const q = run.question!;
  const waiting = now < run.shownAt;
  return <>
    <Top title="Food Quiz" onBack={p.onExit} right={<span className="pill s" style={{ height: 34, padding: '0 12px', fontSize: 14 }}>{run.points} pts</span>} />
    <div className="col" style={{ padding: '0 20px', gap: 8 }}><div className="row" style={{ gap: 4 }}>{Array.from({ length: run.total }, (_, i) => <span key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: i < run.idx ? 'var(--g)' : i === run.idx ? '#F5A524' : 'var(--line)' }} />)}</div>
      <div className="row between sm mut"><span>Question {run.idx + 1} of {run.total}</span>{run.streak >= 2 && <span className="row b" style={{ color: 'var(--sd)', gap: 4 }}><Icon n="fire" s={15} c="#F5A524" />{run.streak} in a row</span>}</div></div>
    <div className="pbody" style={{ gap: 14 }}>
      <div className="row between"><span className="pill">{waiting ? 'Get ready…' : 'Faster answers score more'}</span><span className="row b" style={{ gap: 6, color: left < 5000 ? 'var(--rd)' : 'var(--ink)' }}><Icon n="clock" s={16} c={left < 5000 ? '#D93F3F' : '#5F6672'} />0:{String(Math.max(0, Math.ceil(Math.min(left, run.seconds * 1000) / 1000))).padStart(2, '0')}</span></div>
      <div className="bar"><span style={{ width: `${Math.max(0, Math.min(100, left / (run.seconds * 10)))}%`, background: left < 5000 ? '#D93F3F' : '#F5A524' }} /></div>
      <h2 className="hf" style={{ fontSize: 22, lineHeight: '29px', fontWeight: 800 }}>{q.q}</h2>
      <div className="col" style={{ gap: 10 }}>{q.options.map((o, i) => { const cls = fb ? (i === fb.correct ? 'right' : i === fb.chosen ? 'wrong' : 'dim') : ''; return <button key={i} className={`opt ${cls}`} disabled={!!fb || busy || waiting} onClick={() => answer(i)}><span className="ltr">{LETTERS[i]}</span><span className="grow b">{o}</span>{fb && i === fb.correct && <Icon n="check" c="#0E7A5A" w={3} />}</button>; })}</div>
      {fb && <div className={`note ${fb.right ? 'g' : 'r'}`}><span><b>{fb.right ? `Correct! +${fb.gained} points.` : fb.chosen < 0 ? "Time's up." : 'Not quite.'}</b> <span style={{ color: 'var(--ink)' }}>{fb.fact}</span></span></div>}
    </div>
  </>;
}

/* ---------------- Spice Match (also used for Spice Race) ---------------- */
function Memory({ seed, onDone, startAt, who, skew }: { seed: number; onDone: (ms: number) => void; startAt?: number; who: string; skew: number }) {
  const [deck, setDeck] = useState(() => seededDeck(seed || Math.floor(Math.random() * 1e9)));
  const [up, setUp] = useState<number[]>([]), [got, setGot] = useState<Set<number>>(new Set()), [moves, setMoves] = useState(0);
  const [t0, setT0] = useState<number | null>(null), [doneMs, setDoneMs] = useState<number | null>(null), [msg, setMsg] = useState('');
  const now = useNow(250) + skew;
  const locked = startAt ? now < startAt : false;
  const best = (() => { try { return Number(localStorage.getItem('mem-best')) || 0; } catch { return 0; } })();
  const flip = (i: number) => {
    if (locked || doneMs !== null || up.length >= 2 || up.includes(i) || got.has(i)) return;
    const start = t0 ?? (startAt || Date.now());
    if (t0 === null) setT0(start);
    const nu = [...up, i]; setUp(nu);
    if (nu.length === 2) {
      setMoves(m => m + 1);
      if (deck[nu[0]] === deck[nu[1]]) {
        const g2 = new Set(got); g2.add(nu[0]); g2.add(nu[1]); setGot(g2); setUp([]);
        const sp = SPICES[deck[nu[0]]]; setMsg(`${sp[0]} pair! ${sp[2]}`);
        if (g2.size === deck.length) {
          const ms = (startAt ? Date.now() + skew : Date.now()) - start; setDoneMs(ms);
          if (!seed) { try { if (!best || ms < best) localStorage.setItem('mem-best', String(ms)); } catch { /* ignore */ } }
          onDone(ms);
        }
      } else setTimeout(() => setUp([]), 800);
    }
  };
  const elapsed = doneMs ?? (t0 !== null ? (startAt ? now : Date.now()) - t0 : 0);
  const stat = (l: string, v: string) => <span className="col center" style={{ flex: 1, borderRadius: 14, background: 'var(--surf)', padding: 10, gap: 2 }}><span className="xs mut">{l}</span><b className="hf" style={{ fontSize: 18 }}>{v}</b></span>;
  return <div className="pbody" style={{ gap: 14 }}>
    <div className="row" style={{ gap: 8 }}>{stat('Time', fmt(elapsed))}{stat('Moves', String(moves))}{stat('Pairs', `${got.size / 2} / 8`)}</div>
    {locked && <div className="note k" style={{ justifyContent: 'center' }}><b>Starts in {Math.ceil((startAt! - now) / 1000)}…</b></div>}
    <div className="mem">{deck.map((d, i) => { const st = got.has(i) ? 'got' : up.includes(i) ? 'up' : 'down'; const sp = SPICES[d]; return <button key={i} className={st} onClick={() => flip(i)} aria-label={st === 'down' ? 'Hidden card' : sp[0]} disabled={locked}>{st !== 'down' && <><span className="dot" style={{ background: sp[1] }} /><span>{sp[0]}</span></>}</button>; })}</div>
    {msg && !doneMs && <div className="note g" style={{ alignItems: 'center' }}><Icon n="check" s={18} c="#0E7A5A" w={3} /><span>{msg}</span></div>}
    {doneMs !== null && !seed && <div className="note g col" style={{ alignItems: 'stretch' }}><b>All pairs found in {fmt(doneMs)} and {moves} moves!</b><span className="sm" style={{ color: 'var(--ink)' }}>{best && best < doneMs ? `Your best is ${fmt(best)}.` : `New best time, ${who}!`}</span><button className="btn pri md" onClick={() => { setDeck(seededDeck(Math.floor(Math.random() * 1e9))); setUp([]); setGot(new Set()); setMoves(0); setT0(null); setDoneMs(null); setMsg(''); }}>Play again</button></div>}
  </div>;
}

/* ---------------- local tic-tac-toe ---------------- */
function cpuMove(b: string[]): number {
  const empty = b.map((v, i) => v ? -1 : i).filter(i => i >= 0);
  for (const mark of ['O', 'X']) for (const [a, c, d] of TTT_LINES) { const line = [b[a], b[c], b[d]]; if (line.filter(v => v === mark).length === 2 && line.includes('')) return [a, c, d][line.indexOf('')]; }
  if (!b[4]) return 4;
  const corners = [0, 2, 6, 8].filter(i => !b[i]); if (corners.length && Math.random() < 0.7) return corners[Math.floor(Math.random() * corners.length)];
  return empty[Math.floor(Math.random() * empty.length)];
}
function LocalTtt({ me, other, onBack }: { me: string; other: string; onBack: () => void }) {
  const [vsCpu, setVsCpu] = useState(false);
  const [b, setB] = useState<string[]>(Array(9).fill('')), [turn, setTurn] = useState<'X' | 'O'>('X'), [score, setScore] = useState({ X: 0, O: 0 });
  const [starter, setStarter] = useState<'X' | 'O'>('X');
  const names = { X: me, O: vsCpu ? 'Phone' : other };
  const w = tttWinner(b);
  const line = w && w !== 'draw' ? TTT_LINES.find(([a, c, d]) => b[a] && b[a] === b[c] && b[a] === b[d]) : null;
  const play = (i: number) => { if (b[i] || w || (vsCpu && turn === 'O')) return; const nb = [...b]; nb[i] = turn; setB(nb); const nw = tttWinner(nb); if (nw && nw !== 'draw') setScore(s => ({ ...s, [nw]: s[nw] + 1 })); setTurn(turn === 'X' ? 'O' : 'X'); };
  useEffect(() => { if (vsCpu && turn === 'O' && !tttWinner(b)) { const t = setTimeout(() => { const nb = [...b]; nb[cpuMove(b)] = 'O'; setB(nb); const nw = tttWinner(nb); if (nw && nw !== 'draw') setScore(s => ({ ...s, [nw]: s[nw] + 1 })); setTurn('X'); }, 550); return () => clearTimeout(t); } }, [vsCpu, turn, b]);
  const reset = () => { const s = starter === 'X' ? 'O' : 'X'; setStarter(s); setB(Array(9).fill('')); setTurn(s); };
  const player = (m: 'X' | 'O') => <span className="row grow" style={{ borderRadius: 16, padding: 12, gap: 10, background: turn === m && !w ? '#fff' : 'var(--surf)', border: `2px solid ${turn === m && !w ? (m === 'X' ? BLUE : RED) : 'transparent'}` }}><TBadge n={m} c={m === 'X' ? BLUE : RED} s={36} /><span className="col" style={{ gap: 0 }}><b className="ell">{names[m]}</b><span className="xs mut">{score[m]} win{score[m] === 1 ? '' : 's'}</span></span></span>;
  return <>
    <Top title="Tic-tac-toe" onBack={onBack} right={<button className="btn ghost sm" onClick={() => { setVsCpu(!vsCpu); setB(Array(9).fill('')); setTurn('X'); setScore({ X: 0, O: 0 }); }}>{vsCpu ? '2 players' : 'Play vs phone'}</button>} />
    <div className="row" style={{ padding: '0 20px', gap: 10 }}>{player('X')}{player('O')}</div>
    <div className="pbody" style={{ gap: 16 }}>
      <div className="col center" style={{ gap: 4 }}><span className="hf" style={{ fontSize: 22, fontWeight: 800, color: w ? 'var(--ink)' : turn === 'X' ? BLUE : RED }}>{w === 'draw' ? "It's a draw!" : w ? `${names[w as 'X' | 'O']} wins!` : `${names[turn]}'s turn`}</span><span className="sm mut">{w ? 'Tap New round to play again' : vsCpu ? 'You are X. The phone is O.' : 'Pass the phone after each move'}</span></div>
      <div className="ttt">{b.map((v, i) => <button key={i} className={line?.includes(i) ? 'win' : ''} onClick={() => play(i)} aria-label={`Square ${i + 1}${v ? ', ' + v : ''}`}><span className={v === 'X' ? 'x' : 'o'}>{v}</span></button>)}</div>
      <button className="btn ghost full" style={{ marginTop: 'auto' }} onClick={reset}>New round</button>
    </div>
  </>;
}

/* ---------------- pick a table to challenge ---------------- */
function ChallengePick(p: Props & { post: <T>(b: Record<string, unknown>) => Promise<T>; onBack: () => void }) {
  const [game, setGame] = useState<'quiz' | 'ttt' | 'race'>('quiz'), [sel, setSel] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { p.post({ action: 'look' }).then(() => p.reload()).catch(() => null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rivals = p.g?.rivals || [];
  const pick = rivals.find(r => r.id === sel && r.state === 'waiting') || null;
  const gopt = (k: 'quiz' | 'ttt' | 'race', l: string, s: string) => <button className={`opt ${game === k ? 'right' : ''}`} style={{ flexDirection: 'column', justifyContent: 'center', gap: 2, minHeight: 70, padding: 6, textAlign: 'center' }} onClick={() => setGame(k)}><b className="sm">{l}</b><span className="xs mut">{s}</span></button>;
  return <>
    <Top title="Challenge a table" onBack={p.onBack} />
    <div className="pbody" style={{ gap: 14, paddingTop: 0 }}>
      <div className="row" style={{ borderRadius: 16, background: 'var(--k)', color: '#fff', padding: '12px 14px', gap: 12 }}><TBadge n={p.table} c="#0E7A5A" s={40} /><span className="col grow" style={{ gap: 1 }}><span className="xs" style={{ color: '#B9BEC7' }}>Your team name</span><b className="ell">{p.g?.team || '…'}</b></span><button className="btn sm" style={{ border: '1.5px solid #3A3F47', color: '#fff', height: 36 }} onClick={() => p.post({ action: 'team', shuffle: true }).then(() => p.reload())}>Shuffle</button></div>
      <div className="col" style={{ gap: 8 }}><b className="sm">Pick a game</b><div className="row" style={{ gap: 8 }}>{gopt('quiz', 'Quiz Duel', '5 questions')}{gopt('ttt', 'Tic-tac-toe', 'Best of 3')}{gopt('race', 'Spice Race', 'Fastest wins')}</div></div>
      <div className="col" style={{ gap: 8 }}>
        <div className="row between"><b className="sm">Tables here right now</b><span className="xs mut">Only seated tables show</span></div>
        {!rivals.length && <div className="card mut sm">No other tables are seated right now. Try again in a bit!</div>}
        {rivals.map(r => { const ok = r.state === 'waiting'; const on = sel === r.id && ok; return <button key={r.id} disabled={!ok} onClick={() => setSel(r.id)} className="row" style={{ minHeight: 66, borderRadius: 16, padding: '10px 14px', gap: 12, textAlign: 'left', border: on ? '2px solid var(--g)' : '1.5px solid var(--line)', background: on ? 'var(--gl)' : ok ? '#fff' : '#FAFAFB', opacity: ok ? 1 : 0.6 }}>
          <TBadge n={r.table} c={ok ? '#15181D' : '#C9CDD4'} s={40} />
          <span className="col grow" style={{ gap: 2 }}><b className="ell">{r.team}</b><span className="xs mut row" style={{ gap: 6 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: ok ? 'var(--g)' : '#C9CDD4' }} />{{ waiting: 'Waiting for food', eating: 'Eating · not taking challenges', busy: 'Playing another table', off: 'Not taking challenges' }[r.state]}{r.wins ? ` · ${r.wins} win${r.wins > 1 ? 's' : ''} tonight` : ''}</span></span>
          {r.looking && ok && <span className="pill s">Wants to play</span>}{on && <Icon n="check" c="#0E7A5A" w={3} />}</button>; })}
      </div>
      {err && <div className="note r">{err}</div>}
      <button className="row sm" style={{ gap: 10, color: 'var(--mut)' }} onClick={() => p.post({ action: 'noChallenges', off: !p.g?.noChallenges }).then(() => p.reload())}><span className={`tog ${p.g?.noChallenges ? 'on' : ''}`} style={{ transform: 'scale(.8)' }} />Don&apos;t send me challenges tonight</button>
    </div>
    <div className="pfoot"><button className="btn pri lg full" disabled={!pick || busy} onClick={async () => { if (!pick) return; setBusy(true); setErr(''); try { await p.post({ action: 'challenge', to: pick.id, game }); await p.reload(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send.'); await p.reload(); } finally { setBusy(false); } }}>{pick ? `Challenge ${pick.team}` : 'Pick a table'}</button><span className="xs mut center">Tables only see your team name and table number. No chat, just quick reactions.</span></div>
  </>;
}

/* ---------------- invite (on the challenged table's phone) ---------------- */
export function ChallengeInvite({ ch, now, skew, onAnswer }: { ch: ChallengeView; now: number; skew: number; onAnswer: (accept: boolean, off?: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const left = ch.expiresAt - (now + skew), total = ch.expiresAt - ch.createdAt;
  const act = async (a: boolean, off?: boolean) => { setBusy(true); await onAnswer(a, off); setBusy(false); };
  if (left < -2000) return null;
  return <Modal label="New challenge">
    <span className="xs b center" style={{ letterSpacing: 1, color: 'var(--sd)', alignSelf: 'center' }}>NEW CHALLENGE</span>
    <div className="row" style={{ justifyContent: 'center', gap: 16 }}><span className="col center" style={{ gap: 6 }}><TBadge n={ch.them.table} c={BLUE} s={64} /><b className="sm">{ch.them.team}</b></span><span className="hf" style={{ fontSize: 22, fontWeight: 800, color: '#C9CDD4' }}>VS</span><span className="col center" style={{ gap: 6 }}><TBadge n={ch.me.table} c={RED} s={64} /><b className="sm">{ch.me.team}</b></span></div>
    <div className="col center" style={{ gap: 6 }}><h2 className="h2" style={{ fontSize: 22 }}>Table {ch.them.table} challenges you to {ch.game === 'ttt' ? 'Tic-tac-toe' : `a ${DUEL_NAMES[ch.game]}`}</h2><span className="sm mut">{ch.game === 'quiz' ? '5 questions at the same time. Fastest right answer scores most.' : ch.game === 'ttt' ? 'Best of 3. Anyone at your table can make the move.' : 'Same cards for both tables. Fastest to find all pairs wins.'}</span></div>
    <div className="bar"><span style={{ width: `${Math.max(0, Math.min(100, (left / total) * 100))}%`, background: '#F5A524' }} /></div>
    <span className="xs mut center" style={{ marginTop: -8 }}>Invite expires in 0:{String(Math.max(0, Math.ceil(left / 1000))).padStart(2, '0')}</span>
    <div className="row" style={{ gap: 10 }}><button className="btn ghost" style={{ width: 120 }} disabled={busy} onClick={() => act(false)}>Not now</button><button className="btn pri grow" disabled={busy} onClick={() => act(true)}>Accept</button></div>
    <button className="sm b mut" style={{ textDecoration: 'underline' }} disabled={busy} onClick={() => act(false, true)}>Don&apos;t send me challenges tonight</button>
  </Modal>;
}

/* ---------------- a live challenge ---------------- */
function Duel(p: Props & { ch: ChallengeView; post: <T>(b: Record<string, unknown>) => Promise<T>; onLeave: () => void }) {
  const { ch } = p;
  const now = useNow(250) + p.skew;
  const act = async (body: Record<string, unknown>) => { try { await p.post({ ...body, id: ch.id }); await p.reload(); } catch (e) { p.toast(e instanceof Error ? e.message : 'Something went wrong.'); } };
  const seen = () => act({ action: 'seen' });
  const title = DUEL_NAMES[ch.game];
  const recent = ch.reaction && now - ch.reaction.at < 10000 ? ch.reaction : null;
  const reacts = <div className="col" style={{ gap: 8 }}>{recent && <div className="row sm mut" style={{ gap: 8 }}><TBadge n={ch.them.table} c={RED} s={22} /><span><b style={{ color: 'var(--ink)' }}>{ch.them.team}</b> sent “{recent.t}”</span></div>}<div className="row wrap" style={{ gap: 8 }}>{REACTIONS.slice(0, 3).map(r => <button key={r} className="chip" onClick={() => act({ action: 'react', text: r })}>{r}</button>)}</div></div>;
  const side = (who: 'me' | 'them', score: number | string, note: string, hi: boolean) => { const t = ch[who]; const c = who === 'me' ? BLUE : RED; return <span className="col grow" style={{ borderRadius: 16, padding: '10px 12px', gap: 4, background: hi ? '#fff' : 'var(--surf)', border: `2px solid ${hi ? c : 'transparent'}` }}><span className="row" style={{ gap: 8 }}><TBadge n={t.table} c={c} s={28} /><b className="sm ell">{t.team}</b></span><span className="row between" style={{ alignItems: 'baseline' }}><span className="hf" style={{ fontSize: 26, fontWeight: 800 }}>{score}</span><span className="xs b nowrap" style={{ color: note.startsWith('✓') ? 'var(--g)' : 'var(--mut)' }}>{note}</span></span></span>; };
  const leave = <button className="btn ghost sm" onClick={() => { if (confirmLeave()) act({ action: 'cancel' }); }}>Leave</button>;

  // waiting for the other table to accept
  if (ch.status === 'pending') {
    const left = ch.expiresAt - now;
    return <><Top title={title} onBack={p.onLeave} /><div className="pbody center" style={{ gap: 16, justifyContent: 'center' }}>
      <div className="row" style={{ justifyContent: 'center', gap: 16 }}><TBadge n={ch.me.table} c={BLUE} s={64} /><span className="hf" style={{ fontSize: 22, fontWeight: 800, color: '#C9CDD4' }}>VS</span><TBadge n={ch.them.table} c={RED} s={64} /></div>
      <h2 className="h2">Waiting for {ch.them.team}…</h2><span className="mut sm">They have {Math.max(0, Math.ceil(left / 1000))} seconds to accept</span><span className="spin" />
      <button className="btn ghost" onClick={() => act({ action: 'cancel' })}>Cancel challenge</button></div></>;
  }
  if (ch.status === 'declined' || ch.status === 'expired' || ch.status === 'cancelled') {
    return <><Top title={title} onBack={seen} /><div className="pbody center" style={{ gap: 14, justifyContent: 'center' }}><Badge n="clock" bg="#FFF4DE" c="#B7791F" s={64} r={32} />
      <h2 className="h2">{ch.status === 'declined' ? `${ch.them.team} said not now` : ch.status === 'expired' ? `No answer from ${ch.them.team}` : 'The game was stopped'}</h2><span className="mut">Try another table, or play on your own.</span><button className="btn pri" onClick={seen}>OK</button></div></>;
  }
  if (ch.status === 'done') {
    const won = ch.winner === ch.side, draw = ch.winner === 'draw';
    const myScore = ch.quiz ? ch.quiz.score.me : ch.ttt ? ch.ttt.wins.me : ch.race?.myMs != null ? fmt(ch.race.myMs) : '—';
    const theirScore = ch.quiz ? ch.quiz.score.them : ch.ttt ? ch.ttt.wins.them : ch.race?.theirMs != null ? fmt(ch.race.theirMs) : '—';
    return <><Top title={title} onBack={seen} /><div className="pbody" style={{ gap: 14, paddingTop: 0 }}>
      <div style={{ borderRadius: 22, background: 'var(--k)', color: '#fff', padding: '20px 18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <span className="xs b" style={{ letterSpacing: 1, color: '#F5A524' }}>{draw ? "IT'S A DRAW" : won ? 'YOUR TABLE WINS!' : `${ch.them.team.toUpperCase()} WINS`}</span>
        <div className="row" style={{ gap: 18 }}>{(['me', 'them'] as const).map((w, i) => <span key={w} className="col center" style={{ gap: 6, opacity: !draw && ((w === 'me') !== won) ? 0.7 : 1 }}>{i === 1 && null}<TBadge n={ch[w].table} c={w === 'me' ? BLUE : RED} s={56} /><b className="sm">{ch[w].team}</b><span className="hf" style={{ fontSize: 30, fontWeight: 800 }}>{w === 'me' ? myScore : theirScore}</span></span>)}</div></div>
      {ch.quiz?.history && <div className="col" style={{ gap: 0 }}><div className="row xs b mut" style={{ paddingBottom: 6 }}><span className="grow">Question</span><span style={{ width: 30, textAlign: 'center' }}>T{ch.me.table}</span><span style={{ width: 30, textAlign: 'center' }}>T{ch.them.table}</span></div>
        {ch.quiz.history.map((h, i) => <div key={i} className="row sm" style={{ padding: '7px 0', borderBottom: '1px solid var(--line2)' }}><span className="grow mut ell">{h.q}</span>{[h.me, h.them].map((ok, j) => <span key={j} style={{ width: 26, height: 26, margin: '0 2px', borderRadius: 8, background: ok ? 'var(--gl)' : 'var(--rl)', color: ok ? 'var(--gd)' : 'var(--rd)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{ok ? '✓' : '✕'}</span>)}</div>)}</div>}
      {ch.game === 'ttt' && <span className="mut sm center">Rounds won: {ch.ttt?.wins.me} – {ch.ttt?.wins.them}</span>}
      {ch.game === 'race' && <span className="mut sm center">Time to find all 8 pairs. Lower is better.</span>}
      <div className="note s"><Icon n="gift" s={18} c="#B7791F" /><span>Head-to-head wins count on <b>tonight&apos;s scoreboard</b>.</span></div>
      {recent && <div className="row sm mut" style={{ gap: 8 }}><TBadge n={ch.them.table} c={RED} s={22} /><span><b style={{ color: 'var(--ink)' }}>{ch.them.team}</b> sent “{recent.t}”</span></div>}
      <div className="row" style={{ marginTop: 'auto', gap: 10 }}><button className="btn ghost" style={{ width: 110 }} onClick={seen}>Games</button><button className="btn pri grow" onClick={async () => { await act({ action: 'seen' }); try { await p.post({ action: 'challenge', to: ch.them.session, game: ch.game }); await p.reload(); } catch (e) { p.toast(e instanceof Error ? e.message : 'Could not send a rematch.'); } }}>Rematch</button></div>
    </div></>;
  }

  /* active games */
  if (ch.game === 'quiz' && ch.quiz) {
    const q = ch.quiz, reveal = now < q.shownAt && q.reveal;
    const left = q.shownAt + q.seconds * 1000 - now;
    return <>
      <Top title="Quiz Duel" onBack={p.onLeave} right={<span className="row" style={{ gap: 8 }}><span className="pill r" style={{ height: 30 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: '#D93F3F' }} />LIVE</span>{leave}</span>} />
      <div className="row" style={{ padding: '0 20px', gap: 8 }}>{side('me', q.score.me, q.myAnswer !== null ? '✓ answered' : 'thinking…', true)}{side('them', q.score.them, q.theyAnswered ? '✓ answered' : 'thinking…', false)}</div>
      <div className="pbody" style={{ gap: 14 }}>
        {reveal ? <>
          <div className="row between sm mut"><span>Question {reveal.index + 1} of {q.total}</span><span>Next in {Math.max(0, Math.ceil((q.shownAt - now) / 1000))}…</span></div>
          <h2 className="hf" style={{ fontSize: 20, lineHeight: '27px', fontWeight: 800 }}>{reveal.q}</h2>
          <div className="col" style={{ gap: 8 }}>{reveal.options.map((o, i) => <div key={i} className={`opt ${i === reveal.correct ? 'right' : reveal.mine?.a === i ? 'wrong' : 'dim'}`}><span className="ltr">{LETTERS[i]}</span><span className="grow b">{o}</span>{reveal.mine?.a === i && <span className="pill b">You</span>}{reveal.theirs?.a === i && <span className="pill r">T{ch.them.table}</span>}</div>)}</div>
          <div className="note g"><span><b>{(reveal.mine?.pts || 0) > 0 ? `+${reveal.mine!.pts} for you.` : 'No points for you this time.'}</b> <span style={{ color: 'var(--ink)' }}>{reveal.fact}</span></span></div>
        </> : q.question ? <>
          <div className="row between sm mut"><span>Question {q.cur + 1} of {q.total}</span><span className="row b" style={{ gap: 6, color: 'var(--rd)' }}><Icon n="clock" s={16} c="#D93F3F" />0:{String(Math.max(0, Math.ceil(Math.min(left, q.seconds * 1000) / 1000))).padStart(2, '0')}</span></div>
          <div className="bar"><span style={{ width: `${Math.max(0, Math.min(100, left / (q.seconds * 10)))}%`, background: '#D93F3F' }} /></div>
          <h2 className="hf" style={{ fontSize: 22, lineHeight: '29px', fontWeight: 800 }}>{q.question.q}</h2>
          <div className="col" style={{ gap: 10 }}>{q.question.options.map((o, i) => <button key={i} className={`opt ${q.myAnswer === i ? 'mine' : q.myAnswer !== null ? 'dim' : ''}`} disabled={q.myAnswer !== null || now < q.shownAt} onClick={() => act({ action: 'duelAnswer', answer: i })}><span className="ltr">{LETTERS[i]}</span><span className="grow b">{o}</span>{q.myAnswer === i && <span className="xs b" style={{ color: BLUE }}>Locked in</span>}</button>)}</div>
        </> : <div className="center"><span className="spin" /></div>}
        <div style={{ marginTop: 'auto' }}>{reacts}</div>
      </div>
    </>;
  }
  if (ch.game === 'ttt' && ch.ttt) {
    const t = ch.ttt, mine = t.turn === t.myMark && !t.nextAt, theirMark = t.myMark === 'X' ? 'O' : 'X';
    const left = t.deadline - now;
    return <>
      <Top title="Tic-tac-toe" onBack={p.onLeave} right={<span className="row" style={{ gap: 8 }}><span className="sm b mut nowrap">Round {t.round} of 3</span>{leave}</span>} />
      <div className="row" style={{ padding: '0 20px', gap: 8 }}>{side('me', t.wins.me, mine ? 'your move' : '', mine)}{side('them', t.wins.them, !mine && !t.nextAt ? 'their move' : '', !mine && !t.nextAt)}</div>
      <div className="pbody" style={{ gap: 14 }}>
        <div className="col center" style={{ gap: 4 }}><span className="hf" style={{ fontSize: 22, fontWeight: 800, color: t.nextAt ? 'var(--ink)' : mine ? BLUE : RED }}>{t.nextAt ? (t.roundResult === 'draw' ? 'Round drawn' : t.roundResult === t.myMark ? 'You won the round!' : `${ch.them.team} won the round`) : mine ? "Your table's turn" : `${ch.them.team} is thinking…`}</span>
          <span className="sm mut">You are {t.myMark}. {mine ? 'Anyone at your table can tap.' : t.nextAt ? 'Next round starts in a moment.' : `They play ${theirMark}.`}</span></div>
        <div className="ttt">{t.board.map((v, i) => <button key={i} className={i === t.last ? 'last' : ''} disabled={!mine || !!v} onClick={() => act({ action: 'tttMove', cell: i })} aria-label={`Square ${i + 1}${v ? ', ' + v : ''}`}><span className={v === 'X' ? 'x' : 'o'}>{v}</span></button>)}</div>
        {!t.nextAt && <><div className="bar"><span style={{ width: `${Math.max(0, Math.min(100, left / 210))}%`, background: mine ? BLUE : RED }} /></div><span className="xs mut center" style={{ marginTop: -8 }}>{Math.max(0, Math.ceil(left / 1000))} seconds to move, or a random square is picked</span></>}
        <div style={{ marginTop: 'auto' }}>{reacts}</div>
      </div>
    </>;
  }
  if (ch.game === 'race' && ch.race) {
    const r = ch.race;
    return <>
      <Top title="Spice Race" onBack={p.onLeave} right={leave} />
      <div className="row" style={{ padding: '0 20px', gap: 8 }}>{side('me', r.myMs != null ? fmt(r.myMs) : '…', r.myMs != null ? '✓ done' : 'racing', r.myMs == null)}{side('them', r.theirMs != null ? fmt(r.theirMs) : '…', r.theirMs != null ? '✓ done' : 'racing', false)}</div>
      {r.myMs == null ? <Memory seed={r.seed} startAt={r.startedAt} skew={p.skew} who={p.me.name} onDone={ms => act({ action: 'raceDone', ms })} />
        : <div className="pbody center" style={{ justifyContent: 'center', gap: 12 }}><Badge n="check" bg="#E7F4EF" c="#0E7A5A" s={64} r={32} /><h2 className="h2">You finished in {fmt(r.myMs)}</h2><span className="mut">Waiting for {ch.them.team} to finish…</span><span className="spin" /></div>}
      <div style={{ padding: '0 20px 20px' }}>{reacts}</div>
    </>;
  }
  return <><Top title={title} onBack={p.onLeave} /><div className="pbody center"><span className="spin" /></div></>;
}
function confirmLeave() { try { return window.confirm('Leave this game? It ends for both tables.'); } catch { return true; } }
