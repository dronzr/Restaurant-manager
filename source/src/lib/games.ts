// Server-side game logic: the solo quiz, the scoreboard and table-vs-table challenges.
// The server keeps answers, timers and scores so nobody can fake a win from their phone.
import { randomInt } from 'crypto';
import { ApiError, db, must, notify, topics, type Restaurant } from './server';
import { DUEL, LIMITS, QUIZ, QUIZ_ROUND, TEAM_NAMES, answerPoints, istMidnight, tttWinner } from './shared';

const now = () => Date.now();
function pick<T>(arr: T[], n: number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
const questionView = (qi: number) => ({ q: QUIZ[qi][0], options: QUIZ[qi][1] });

/* ---------------- team names ---------------- */
export async function ensureTeam(r: Restaurant, sid: string, shuffle = false): Promise<string> {
  const s = must(await db().from('table_sessions').select('team').eq('id', sid).single()) as { team: string };
  if (s.team && !shuffle) return s.team;
  const open = must(await db().from('table_sessions').select('team').eq('restaurant_id', r.id).is('closed_at', null)) as { team: string }[];
  const used = new Set(open.map(o => o.team));
  const free = TEAM_NAMES.filter(t => !used.has(t) && t !== s.team);
  const team = free.length ? free[randomInt(0, free.length)] : TEAM_NAMES[randomInt(0, TEAM_NAMES.length)];
  must(await db().from('table_sessions').update({ team }).eq('id', sid));
  return team;
}

/* ---------------- solo quiz ---------------- */
type Run = { id: string; guest_id: string; session_id: string; questions: number[]; idx: number; shown_at: string; points: number; streak: number; correct: number; finished_at: string | null };
export function runView(run: Run | null) {
  if (!run) return null;
  const done = !!run.finished_at || run.idx >= run.questions.length;
  return {
    id: run.id, idx: run.idx, total: run.questions.length, points: run.points, streak: run.streak, correct: run.correct, done,
    shownAt: Date.parse(run.shown_at), seconds: QUIZ_ROUND.seconds, question: done ? null : questionView(run.questions[run.idx]),
  };
}
export async function myRun(gid: string): Promise<Run | null> {
  const rows = must(await db().from('quiz_runs').select('*').eq('guest_id', gid).order('created_at', { ascending: false }).limit(1)) as Run[];
  return rows[0] || null;
}
export async function quizStart(r: Restaurant, sid: string, gid: string) {
  if (!r.games_on || !r.games.includes('quiz')) throw new ApiError(403, 'games_off', 'The quiz is switched off right now.');
  const since = new Date(now() - 30 * 60000).toISOString();
  const recent = must(await db().from('quiz_runs').select('id').eq('guest_id', gid).gte('created_at', since).limit(LIMITS.quizStartsPerGuest30m)) as unknown[];
  if (recent.length >= LIMITS.quizStartsPerGuest30m) throw new ApiError(429, 'quiz_rest', 'That is a lot of quizzes! Take a short break and try again soon.');
  const qs = pick([...QUIZ.keys()], QUIZ_ROUND.questions);
  const run = must(await db().from('quiz_runs').insert({ restaurant_id: r.id, session_id: sid, guest_id: gid, questions: qs, shown_at: new Date(now() + 600).toISOString() }).select('*').single()) as Run;
  return runView(run);
}
export async function quizAnswer(r: Restaurant, sid: string, gid: string, runId: string, answer: number) {
  const run = must(await db().from('quiz_runs').select('*').eq('id', runId).eq('guest_id', gid).maybeSingle()) as Run | null;
  if (!run) throw new ApiError(404, 'no_run');
  if (run.finished_at || run.idx >= run.questions.length) return { run: runView(run), right: false, correct: -1, fact: '', gained: 0 };
  const qi = run.questions[run.idx];
  const ms = now() - Date.parse(run.shown_at);
  const inTime = ms <= (QUIZ_ROUND.seconds + 2) * 1000;
  const right = inTime && answer === QUIZ[qi][2];
  const gained = right ? answerPoints(Math.max(0, ms), QUIZ_ROUND.seconds) : 0;
  const idx = run.idx + 1, finished = idx >= run.questions.length;
  // only advance if nobody else moved this run on meanwhile (double taps)
  const upd = must(await db().from('quiz_runs').update({
    idx, points: run.points + gained, streak: right ? run.streak + 1 : 0, correct: run.correct + (right ? 1 : 0),
    shown_at: new Date(now() + 1800).toISOString(), finished_at: finished ? new Date().toISOString() : null,
  }).eq('id', run.id).eq('idx', run.idx).select('*').maybeSingle()) as Run | null;
  if (finished) await notify(topics.staff(r.id), topics.session(sid));
  return { run: runView(upd || run), right, correct: QUIZ[qi][2], fact: QUIZ[qi][3], gained };
}

/* ---------------- scoreboard: tonight's best quiz score and challenge wins per table ---------------- */
export async function scoreboard(r: Restaurant, mySid: string | null) {
  const since = new Date(istMidnight()).toISOString();
  const runs = must(await db().from('quiz_runs').select('session_id, points').eq('restaurant_id', r.id).gte('created_at', since).not('finished_at', 'is', null)) as { session_id: string; points: number }[];
  const duels = must(await db().from('challenges').select('from_session, to_session, winner').eq('restaurant_id', r.id).eq('status', 'done').gte('created_at', since)) as { from_session: string; to_session: string; winner: string | null }[];
  const best: Record<string, number> = {}, wins: Record<string, number> = {};
  runs.forEach(x => { best[x.session_id] = Math.max(best[x.session_id] || 0, x.points); });
  duels.forEach(d => { const w = d.winner === 'from' ? d.from_session : d.winner === 'to' ? d.to_session : null; if (w) wins[w] = (wins[w] || 0) + 1; });
  const ids = [...new Set([...Object.keys(best), ...Object.keys(wins)])];
  if (!ids.length) return [];
  const sess = must(await db().from('table_sessions').select('id, team, closed_at, dining_tables(number)').in('id', ids)) as unknown as { id: string; team: string; closed_at: string | null; dining_tables: { number: number } }[];
  return sess.map(s => ({ table: s.dining_tables.number, team: s.team, points: best[s.id] || 0, wins: wins[s.id] || 0, you: s.id === mySid, left: !!s.closed_at }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, 8);
}

/* ---------------- challenges ---------------- */
type Side = 'from' | 'to';
type Ans = { a: number; ms: number; pts: number } | null;
type QuizState = { qs: number[]; cur: number; shownAt: number; ans: { from: Ans[]; to: Ans[] }; score: { from: number; to: number } };
type TttState = { board: string[]; turn: 'X' | 'O'; round: number; wins: { X: number; O: number }; deadline: number; starts: 'X' | 'O'; last: number; nextAt: number | null; roundResult: string | null };
type RaceState = { seed: number; startedAt: number; done: { from: number | null; to: number | null } };
type Common = { reactions?: { from?: { t: string; at: number }; to?: { t: string; at: number } }; seen?: { from?: boolean; to?: boolean } };
export type Challenge = { id: string; restaurant_id: string; from_session: string; to_session: string; game: 'quiz' | 'ttt' | 'race'; status: string; state: Common & Partial<QuizState & TttState & RaceState>; winner: 'from' | 'to' | 'draw' | null; created_at: string; updated_at: string };

export function initState(game: string): Record<string, unknown> {
  const t = now();
  if (game === 'quiz') return { qs: pick([...QUIZ.keys()], DUEL.quizQuestions), cur: 0, shownAt: t + 2500, ans: { from: [], to: [] }, score: { from: 0, to: 0 } };
  if (game === 'ttt') return { board: Array(9).fill(''), turn: 'X', round: 1, wins: { X: 0, O: 0 }, deadline: t + DUEL.tttSeconds * 1000, starts: 'X', last: -1, nextAt: null, roundResult: null };
  return { seed: randomInt(1, 2 ** 30), startedAt: t + 3000, done: { from: null, to: null } };
}

// Brings a challenge up to date: expiry, timeouts and finished games. Returns the new row if it changed.
export function advance(c: Challenge): Challenge | null {
  const t = now();
  const st = JSON.parse(JSON.stringify(c.state)) as Challenge['state'];
  let status = c.status, winner = c.winner, changed = false;
  if (status === 'pending' && t - Date.parse(c.created_at) > DUEL.inviteSeconds * 1000) { status = 'expired'; changed = true; }
  if (status === 'active' && c.game === 'quiz') {
    const q = st as QuizState;
    if (q.cur < q.qs.length) {
      const both = q.ans.from[q.cur] && q.ans.to[q.cur];
      const deadline = q.shownAt + (DUEL.quizSeconds + 1) * 1000;
      if (both || t > deadline) {
        for (const s of ['from', 'to'] as Side[]) if (!q.ans[s][q.cur]) q.ans[s][q.cur] = { a: -1, ms: DUEL.quizSeconds * 1000, pts: 0 };
        q.cur += 1; q.shownAt = t + 2500; changed = true;
      }
    }
    if (q.cur >= q.qs.length) { status = 'done'; winner = q.score.from > q.score.to ? 'from' : q.score.to > q.score.from ? 'to' : 'draw'; changed = true; }
  }
  if (status === 'active' && c.game === 'ttt') {
    const g = st as TttState;
    if (g.roundResult && (g.wins.X >= 2 || g.wins.O >= 2 || g.round >= 3)) {
      status = 'done'; winner = g.wins.X > g.wins.O ? 'from' : g.wins.O > g.wins.X ? 'to' : 'draw'; changed = true;
    } else if (g.nextAt && t >= g.nextAt) {
      g.board = Array(9).fill(''); g.round += 1; g.starts = g.starts === 'X' ? 'O' : 'X'; g.turn = g.starts; g.last = -1; g.nextAt = null; g.roundResult = null; g.deadline = t + DUEL.tttSeconds * 1000; changed = true;
    } else if (!g.nextAt && t > g.deadline) {
      const empty = g.board.map((v, i) => v ? -1 : i).filter(i => i >= 0);
      if (empty.length) { tttPlace(g, empty[randomInt(0, empty.length)], t); changed = true; }
      if (g.roundResult && (g.wins.X >= 2 || g.wins.O >= 2 || g.round >= 3)) { status = 'done'; winner = g.wins.X > g.wins.O ? 'from' : g.wins.O > g.wins.X ? 'to' : 'draw'; }
    }
  }
  if (status === 'active' && c.game === 'race') {
    const g = st as RaceState;
    const both = g.done.from !== null && g.done.to !== null;
    if (both || t > g.startedAt + DUEL.raceMaxMs) {
      const f = g.done.from ?? Infinity, o = g.done.to ?? Infinity;
      status = 'done'; winner = f < o ? 'from' : o < f ? 'to' : 'draw'; changed = true;
    }
  }
  return changed ? { ...c, status, winner, state: st } : null;
}
function tttPlace(g: TttState, cell: number, t: number) {
  g.board[cell] = g.turn; g.last = cell;
  const w = tttWinner(g.board);
  if (w) {
    if (w !== 'draw') g.wins[w] += 1;
    g.roundResult = w; g.nextAt = t + 2500;
  } else { g.turn = g.turn === 'X' ? 'O' : 'X'; g.deadline = t + DUEL.tttSeconds * 1000; }
}

async function save(c: Challenge, prevUpdated: string): Promise<boolean> {
  const row = must(await db().from('challenges').update({ status: c.status, winner: c.winner, state: c.state, updated_at: new Date().toISOString() }).eq('id', c.id).eq('updated_at', prevUpdated).select('id').maybeSingle());
  if (row) await notify(topics.session(c.from_session), topics.session(c.to_session));
  return !!row;
}
// Load, advance and save, retrying if both tables write at the same moment.
export async function withChallenge(id: string, sid: string, fn?: (c: Challenge, side: Side) => Challenge | void): Promise<Challenge> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const c = must(await db().from('challenges').select('*').eq('id', id).maybeSingle()) as Challenge | null;
    if (!c || (c.from_session !== sid && c.to_session !== sid)) throw new ApiError(404, 'no_challenge', 'That challenge has ended.');
    const side: Side = c.from_session === sid ? 'from' : 'to';
    let next = advance(c) || c;
    if (fn) { const out = fn(JSON.parse(JSON.stringify(next)), side); if (out) next = out; }
    if (next === c) return c;
    if (await save(next, c.updated_at)) return next;
  }
  throw new ApiError(409, 'busy', 'Try that again.');
}

export function duelAnswer(c: Challenge, side: Side, answer: number): Challenge {
  if (c.status !== 'active' || c.game !== 'quiz') return c;
  const q = c.state as QuizState, t = now();
  if (t < q.shownAt || q.cur >= q.qs.length || q.ans[side][q.cur]) return c;
  const ms = t - q.shownAt, qi = q.qs[q.cur];
  const right = ms <= (DUEL.quizSeconds + 1) * 1000 && answer === QUIZ[qi][2];
  const pts = right ? answerPoints(ms, DUEL.quizSeconds) : 0;
  q.ans[side][q.cur] = { a: answer, ms, pts }; q.score[side] += pts;
  return advance(c) || c;
}
export function tttMove(c: Challenge, side: Side, cell: number): Challenge {
  if (c.status !== 'active' || c.game !== 'ttt') return c;
  const g = c.state as TttState, mark = side === 'from' ? 'X' : 'O';
  if (g.nextAt || g.turn !== mark || g.board[cell]) return c;
  tttPlace(g, cell, now());
  return advance(c) || c;
}
export function raceDone(c: Challenge, side: Side, ms: number): Challenge {
  if (c.status !== 'active' || c.game !== 'race') return c;
  const g = c.state as RaceState, elapsed = now() - g.startedAt;
  if (g.done[side] !== null) return c;
  if (ms < DUEL.raceMinMs || ms > elapsed + 3000) throw new ApiError(400, 'bad_time', 'That time does not look right.');
  g.done[side] = ms;
  return advance(c) || c;
}

// What one table's phone sees. Never includes answers for the current question.
export function challengeView(c: Challenge, side: Side, teams: { from: { team: string; table: number; session: string }; to: { team: string; table: number; session: string } }) {
  const other: Side = side === 'from' ? 'to' : 'from', st = c.state;
  const base = {
    id: c.id, game: c.game, status: c.status, side, winner: c.winner, createdAt: Date.parse(c.created_at), expiresAt: Date.parse(c.created_at) + DUEL.inviteSeconds * 1000,
    me: teams[side], them: teams[other], reaction: st.reactions?.[other] || null, seen: !!st.seen?.[side],
  };
  if (c.status === 'pending' || c.status === 'declined' || c.status === 'expired' || c.status === 'cancelled') return base;
  if (c.game === 'quiz') {
    const q = st as QuizState, cur = Math.min(q.cur, q.qs.length - 1);
    const prev = q.cur - 1;
    return { ...base, quiz: {
      cur: q.cur, total: q.qs.length, shownAt: q.shownAt, seconds: DUEL.quizSeconds, score: { me: q.score[side], them: q.score[other] },
      question: q.cur < q.qs.length ? questionView(q.qs[cur]) : null, myAnswer: q.ans[side][q.cur]?.a ?? null, theyAnswered: !!q.ans[other][q.cur],
      reveal: prev >= 0 ? { index: prev, q: QUIZ[q.qs[prev]][0], options: QUIZ[q.qs[prev]][1], correct: QUIZ[q.qs[prev]][2], fact: QUIZ[q.qs[prev]][3], mine: q.ans[side][prev], theirs: q.ans[other][prev] } : null,
      history: c.status === 'done' ? q.qs.map((qi, i) => ({ q: QUIZ[qi][0], me: (q.ans[side][i]?.pts || 0) > 0, them: (q.ans[other][i]?.pts || 0) > 0 })) : null,
    } };
  }
  if (c.game === 'ttt') {
    const g = st as TttState, myMark = side === 'from' ? 'X' : 'O';
    return { ...base, ttt: { board: g.board, turn: g.turn, myMark, round: g.round, wins: { me: g.wins[myMark], them: g.wins[myMark === 'X' ? 'O' : 'X'] }, deadline: g.deadline, last: g.last, nextAt: g.nextAt, roundResult: g.roundResult } };
  }
  const g = st as RaceState;
  return { ...base, race: { seed: g.seed, startedAt: g.startedAt, myMs: g.done[side], theirMs: g.done[other], maxMs: DUEL.raceMaxMs } };
}
