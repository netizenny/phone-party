// Fencing rules, no drawing. Hold ◀ ▶ to move, A to lunge, B to parry.
// A lunge that reaches is a touch unless the other fencer is parrying; a parried fencer is stunned.

export const END = 7;            // piste runs from -END to +END; stepping off the back gives the other a touch
export const START_X = 2;        // fencers start at ±START_X
export const SPEED = 3.2;        // metres per second
export const MIN_GAP = 0.9;      // fencers can't walk through each other
export const REACH = 2.2;        // a lunge touches anyone this close
export const WINDUP = 0.25;      // seconds from pressing A until the blade is live…
export const LIVE = 0.15;        // …how long it stays live…
export const RECOVER = 0.55;     // …and how long you're stuck afterwards
export const PARRY = 0.35;       // seconds a parry protects you
export const PARRY_COOL = 0.6;   // seconds after a parry ends before you can parry again
export const STUN = 0.9;         // seconds an attacker is stunned after being parried
export const WIN_AT = 3;         // touches to win a bout
export const BOUT_LIMIT = 60;    // seconds; then the leader wins, or whoever has pushed further
export const PAUSE = 1.5;        // seconds to show a touch before both reset
export const CPU = -1;           // slot of the computer opponent in a 1-player bout

const newFencer = (slot, dir) => ({ slot, dir, x: -dir * START_X, score: 0, left: false, right: false,
                                    lunge: null, parry: -9, stunUntil: 0, brainAt: 0 });
export const newBout = (a, b) => ({ f: [newFencer(a, 1), newFencer(b, -1)], t: 0, pauseUntil: 0, winner: null, msg: '' });

export const parrying = (f, t) => t - f.parry < PARRY;
const busy = (f, t) => f.lunge !== null || t < f.stunUntil || parrying(f, t);

export function input(bout, slot, b, down) {
  const f = bout.f.find(f => f.slot === slot);
  if (!f) return;
  if (b === 'L') f.left = down;
  if (b === 'R') f.right = down;
  const t = bout.t;
  if (!down || t < 0 || t < bout.pauseUntil || bout.winner !== null || busy(f, t)) return;
  if (b === 'A') f.lunge = { t0: t, spent: false };
  if (b === 'B' && t - f.parry > PARRY + PARRY_COOL) f.parry = t;
}

function touch(bout, scorer, msg) {
  if (scorer) scorer.score++;
  bout.msg = msg;
  bout.pauseUntil = bout.t + PAUSE;
  for (const f of bout.f) f.reset = true;
  bout.winner = bout.f.find(f => f.score >= WIN_AT)?.slot ?? null;
}

// Advance one frame.
export function step(bout, dt) {
  bout.t += dt;
  const { t, f: [a, b] } = bout;
  if (t < 0 || t < bout.pauseUntil || bout.winner !== null) return;
  if (a.reset) for (const f of bout.f) Object.assign(f, { x: -f.dir * START_X, lunge: null, parry: -9, stunUntil: 0, reset: false });
  bout.msg = '';

  for (const f of bout.f) {
    if (f.slot === CPU) think(bout, f);
    if (!busy(f, t)) f.x += ((f.right ? 1 : 0) - (f.left ? 1 : 0)) * SPEED * dt;
  }
  if (b.x - a.x < MIN_GAP) { const mid = (a.x + b.x) / 2; a.x = mid - MIN_GAP / 2; b.x = mid + MIN_GAP / 2; }

  const hits = [];
  for (const [me, other] of [[a, b], [b, a]]) {
    const l = me.lunge;
    if (!l) continue;
    const age = t - l.t0;
    if (age > WINDUP + LIVE + RECOVER) { me.lunge = null; continue; }
    if (l.spent || age < WINDUP || age > WINDUP + LIVE || b.x - a.x > REACH) continue;
    l.spent = true;
    if (parrying(other, t)) { me.lunge = null; me.stunUntil = t + STUN; bout.msg = 'PARRY!'; }
    else hits.push(me);
  }
  if (hits.length === 2) return touch(bout, null, 'DOUBLE!');
  if (hits.length === 1) return touch(bout, hits[0], 'TOUCH!');
  if (a.x < -END) return touch(bout, b, 'OFF THE PISTE!');
  if (b.x > END) return touch(bout, a, 'OFF THE PISTE!');
  if (t > BOUT_LIMIT) {
    const lead = a.score !== b.score ? (a.score > b.score ? a : b) : (a.x + b.x >= 0 ? a : b);
    bout.winner = lead.slot;
    bout.msg = 'TIME!';
  }
}

function think(bout, f) {
  const t = bout.t, other = bout.f.find(o => o !== f), gap = Math.abs(other.x - f.x);
  f.left = gap > REACH - 0.2; f.right = false; // the CPU always stands on the right
  if (t < f.brainAt) return;
  f.brainAt = t + 0.45;
  if (gap <= REACH) input(bout, CPU, Math.random() < 0.3 ? 'B' : 'A', true);
}

// Who fences next, given finished bouts [{ a, b, winner, score: {slot: touches} }]. null = tournament over.
// 1 player: against the CPU. 2: one bout. 3: everyone meets everyone. 4: two semis, bronze, final.
export function nextPair(slots, done) {
  const s = slots, n = done.length;
  if (s.length === 1) return [[s[0], CPU]][n] ?? null;
  if (s.length === 2) return [[s[0], s[1]]][n] ?? null;
  if (s.length === 3) return [[s[0], s[1]], [s[1], s[2]], [s[0], s[2]]][n] ?? null;
  if (n < 2) return [[s[0], s[3]], [s[1], s[2]]][n];
  const loser = (d) => (d.winner === d.a ? d.b : d.a);
  if (n === 2) return [loser(done[0]), loser(done[1])];
  if (n === 3) return [done[0].winner, done[1].winner];
  return null;
}

export function ranking(slots, done) {
  let order;
  if (slots.length === 4) {
    const loser = (d) => (d.winner === d.a ? d.b : d.a);
    order = [done[3].winner, loser(done[3]), done[2].winner, loser(done[2])];
  } else {
    const wins = (p) => done.filter(d => d.winner === p).length;
    const diff = (p) => done.reduce((sum, d) => p !== d.a && p !== d.b ? sum : sum + 2 * d.score[p] - d.score[d.a] - d.score[d.b], 0);
    order = [...slots, ...(slots.length === 1 ? [CPU] : [])].sort((x, y) => wins(y) - wins(x) || diff(y) - diff(x));
  }
  return order.map((slot, i) => ({ slot, place: i + 1 })).filter(r => r.slot !== CPU);
}
