// Ping-pong rules and ball physics, no drawing. Metres, seconds, real table size.
// Side 0 plays from the +z end, side 1 from the -z end; the net is at z = 0.
// Players only send motions ({ power, spinX, spinY }); footwork is automatic and the launch is assisted,
// so any real swing in time clears the net, and spin bends where it lands.

export const SPIN_MULTIPLIER = 1;  // tune all spin effects at once

export const L = 2.74, W = 1.525, H = 0.76, NET_H = 0.1525, R = 0.02, G = 9.81;
export const TOPSPIN_ACCEL = 6;    // m/s² extra pull down at spin 1 (backspin: the same as lift)
export const MIN_GRAVITY = 0.35 * G; // backspin can't float the ball more than this
export const SIDE_ACCEL = 1.2;     // m/s² sideways at side spin 1
export const RESTITUTION = 0.88;   // table bounce
export const BOUNCE_SPIN = 0.3;    // after a bounce, topspin 1 speeds the ball up 30%, backspin 1 slows it 30%
export const SPIN_KEEP = 0.5;      // spin left after a bounce
export const CURVE_KEEP = 0.7;     // side spin left after a bounce
export const FLICK_MIN = 5;        // m/s² motion that tosses the ball when you are serving
export const SWING_MIN = 10;       // m/s² motion that counts as a swing
export const POWER_MAX = 35;       // m/s² swing for full power
export const SWING_BUFFER = 0.2;   // s: a swing this early still hits when the ball arrives (phone lag)
export const TOSS_V = 3.2;         // m/s upward toss
export const WIN_NEAR = -0.35;     // hit window, metres past your end of the table (negative = over the table)…
export const WIN_FAR = 1.5;        // …to this far behind it
export const SWEET = 0.35;         // perfect timing point inside the window
export const POINT_PAUSE = 1.6;    // s between a point and the next serve
export const RALLY_LIMIT = 6;      // s without a hit and the last hitter loses the point (stuck ball)
export const CPU = -1;             // slot of the computer opponent
export const AI = {
  easy:   { miss: 0.22, err: 0.35, power: [0.1, 0.45], spin: 0.3, curve: 0.15, delay: 1.6 },
  medium: { miss: 0.1,  err: 0.25, power: [0.3, 0.7],  spin: 0.6, curve: 0.35, delay: 1.2 },
  hard:   { miss: 0.04, err: 0.15, power: [0.55, 0.95], spin: 0.9, curve: 0.6, delay: 0.9 },
};

const STEP = 1 / 240;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const dirOf = (side) => (side === 0 ? 1 : -1);
const netTop = H + NET_H + R;
export const gravity = (spin) => Math.max(MIN_GRAVITY, G + TOPSPIN_ACCEL * spin);
// How far the ball is past side's end of the table (negative = over the table).
export const pastEnd = (b, side) => dirOf(side) * b.z - L / 2;

const newBall = () => ({ x: 0, y: H + 0.2, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, sy: 0, curve: 0, hitter: null, serve: false, netted: false, bounces: [] });

// target: points to win (6 or 11). ai: null for 2 players, or 'easy' | 'medium' | 'hard' (side 1 is the computer).
export function newGame({ target = 11, ai = null, rng = Math.random } = {}) {
  const g = { target, ai, rng, score: [0, 0], server: 0, served: 0, phase: 'serve', t: 0, phaseT: 0,
              ball: newBall(), pending: [null, null], shot: 0, lastHitT: 0, winner: null, point: null, msg: '',
              events: [], aiPlan: null };
  holdBall(g);
  return g;
}

function holdBall(g) {
  const d = dirOf(g.server);
  Object.assign(g.ball, newBall(), { x: 0.15 * d, y: H + 0.2, z: d * (L / 2 + 0.15) });
}

function setPhase(g, phase) { g.phase = phase; g.phaseT = 0; }

// Velocity that lands at (tx, ty, tz) after T seconds under gravity gEff (side curve not compensated: spin places it).
function launch(b, tx, ty, tz, T, gEff) {
  b.vx = (tx - b.x) / T;
  b.vz = (tz - b.z) / T;
  b.vy = (ty - b.y + 0.5 * gEff * T * T) / T;
}
// Height above the net top when the ball crosses z = 0 (Infinity if it never crosses in time T).
function netMargin(z, y, vy, vz, gEff, T = Infinity) {
  const tn = -z / vz;
  if (!(tn > 0 && tn < T)) return Infinity;
  return y + vy * tn - 0.5 * gEff * tn * tn - netTop;
}

const powerOf = (m) => clamp((m.power - SWING_MIN) / (POWER_MAX - SWING_MIN), 0, 1);
function applySpin(b, side, m) {
  b.spin = clamp((m.spinX || 0) * SPIN_MULTIPLIER, -1.5, 1.5);
  b.sy = clamp((m.spinY || 0) * SPIN_MULTIPLIER, -1.5, 1.5);
  b.curve = b.sy * SIDE_ACCEL * dirOf(side); // spinY > 0 curves to the hitter's right
}
function startShot(g, side, serve) {
  const b = g.ball;
  b.hitter = side; b.serve = serve; b.bounces = []; b.netted = false;
  g.pending = [null, null];
  g.shot++;
  g.lastHitT = g.t;
  g.msg = '';
  setPhase(g, 'rally');
}

// A rally hit. Timing inside the window picks the side of the table: early goes to your left, late to your right.
function hit(g, side, m) {
  const b = g.ball, d = dirOf(side), p = powerOf(m);
  const timing = clamp((pastEnd(b, side) - SWEET) / 0.6, -1, 1);
  applySpin(b, side, m);
  const gEff = gravity(b.spin);
  const tx = clamp(d * timing * 0.4, -(W / 2 - 0.15), W / 2 - 0.15);
  const tz = -d * lerp(0.5, 1.22, p);
  let T = lerp(0.95, 0.45, p) * (b.y > H + 0.5 ? 0.85 : 1);
  for (; T < 1.6; T += 0.04) {
    // Side spin still moves the landing spot, but never off the table: aim against the curve if needed.
    const drift = 0.5 * b.curve * T * T, edge = W / 2 - 0.1;
    launch(b, clamp(tx + drift, -edge, edge) - drift, H + R, tz, T, gEff);
    if (netMargin(b.z, b.y, b.vy, b.vz, gEff, T) > 0.04) break;
  }
  startShot(g, side, false);
  g.events.push({ type: 'hit', side, power: p, spin: b.spin, sy: b.sy });
}

// A serve: first bounce on your own half, then over the net into theirs. Power picks how fast.
function serveShot(g, side, m) {
  const b = g.ball, d = dirOf(side), p = powerOf(m);
  applySpin(b, side, m);
  const gEff = gravity(b.spin), gEff2 = gravity(b.spin * SPIN_KEEP);
  const zb = d * L / 4, xb = clamp(b.x * 0.5, -0.4, 0.4), want = lerp(0.42, 0.24, p), edge = W / 2 - 0.1;
  const x0 = b.x, c = b.curve, kb = 1 + BOUNCE_SPIN * clamp(b.spin, -1, 1);
  // Sets the launch for a first bounce after T1 s; true if the serve then clears the net and lands in.
  const tryServe = (T1) => {
    launch(b, xb, H + R, zb, T1, gEff);
    const vyUp = -(b.vy - gEff * T1) * RESTITUTION;
    if (vyUp <= 0) return false;
    const vz2 = b.vz * kb, T2 = 2 * vyUp / gEff2, land = zb + vz2 * T2;
    // Side spin bends both arcs; keep the second bounce on the table (x2 is linear in vx).
    const A = x0 + 0.5 * c * T1 * T1 + c * T1 * kb * T2 + 0.5 * c * CURVE_KEEP * T2 * T2, span = T1 + kb * T2;
    b.vx = (clamp(A + b.vx * span, -edge, edge) - A) / span;
    const x1 = x0 + b.vx * T1 + 0.5 * c * T1 * T1;
    return Math.abs(x1) < edge && netMargin(zb, H + R, vyUp, vz2, gEff2, T2) > 0.03 && -d * land > 0.15 && -d * land < L / 2 - 0.1;
  };
  let best = null;
  for (let T1 = 0.2; T1 <= 0.7; T1 += 0.01)
    if (tryServe(T1) && (best === null || Math.abs(T1 - want) < Math.abs(best - want))) best = T1;
  tryServe(best ?? want);
  startShot(g, side, true);
  g.events.push({ type: 'hit', side, power: p, spin: b.spin, sy: b.sy, serve: true });
}

// Can side hit the ball right now? It must come from the other side and have bounced once on yours.
export function hittable(g, side) {
  const b = g.ball;
  if (g.phase !== 'rally' || b.hitter !== 1 - side) return false;
  const need = b.serve ? 2 : 1;
  if (b.bounces.length !== need || b.bounces[need - 1] !== side) return false;
  const past = pastEnd(b, side);
  return past >= WIN_NEAR && past <= WIN_FAR && b.y >= H - 0.15 && b.y <= H + 1.3;
}

// A phone motion from side. Serving: any motion tosses, the next swing serves. Rally: swing to hit.
export function motion(g, side, m) {
  if (g.winner !== null || !m || !(m.power >= FLICK_MIN)) return;
  if (g.phase === 'serve' && side === g.server) {
    const d = dirOf(side);
    Object.assign(g.ball, { vy: TOSS_V, vx: 0, vz: 0, z: d * (L / 2 + 0.15) });
    g.msg = '';
    setPhase(g, 'toss');
    g.events.push({ type: 'toss', side });
    return;
  }
  if (m.power < SWING_MIN) return;
  g.events.push({ type: 'swing', side });
  if (g.phase === 'toss' && side === g.server) return serveShot(g, side, m);
  if (g.phase !== 'rally') return;
  if (hittable(g, side)) return hit(g, side, m);
  g.pending[side] = { t: g.t, m };
}

function award(g, side, why) {
  if (g.phase !== 'rally') return;
  g.score[side]++;
  g.point = { side, why };
  g.events.push({ type: 'point', side, why });
  const other = 1 - side;
  if (g.score[side] >= g.target && g.score[side] - g.score[other] >= 2) { g.winner = side; setPhase(g, 'over'); return; }
  const deuce = g.score[0] >= g.target - 1 && g.score[1] >= g.target - 1;
  if (deuce || ++g.served >= 2) { g.server = 1 - g.server; g.served = 0; }
  setPhase(g, 'point');
}

// Moves the ball h seconds. Returns 'table' | 'net' | 'floor' | null for what it touched.
export function moveBall(b, h) {
  const ax = b.curve, ay = -gravity(b.spin);
  const z0 = b.z;
  b.x += b.vx * h + 0.5 * ax * h * h;
  b.y += b.vy * h + 0.5 * ay * h * h;
  b.z += b.vz * h;
  b.vx += ax * h; b.vy += ay * h;
  if (!b.netted && Math.sign(z0) !== Math.sign(b.z) && z0 !== 0) {
    const k = z0 / (z0 - b.z), yc = b.y - b.vy * h * (1 - k); // height where it crossed (close enough)
    if (yc < netTop && Math.abs(b.x) < W / 2 + 0.15 && yc > H - R) {
      b.netted = true;
      b.z = Math.sign(z0) * 0.03;
      b.vz *= -0.15; b.vx *= 0.3; b.vy = Math.min(b.vy, 0) * 0.3;
      return 'net';
    }
  }
  if (b.vy < 0 && b.y - R <= H && b.y - R > H - 0.08 && Math.abs(b.x) <= W / 2 && Math.abs(b.z) <= L / 2) {
    b.y = H + R;
    b.vy = -b.vy * RESTITUTION;
    const k = 1 + BOUNCE_SPIN * clamp(b.spin, -1, 1);
    b.vx *= k; b.vz *= k;
    b.spin *= SPIN_KEEP; b.curve *= CURVE_KEEP; b.sy *= CURVE_KEEP;
    return 'table';
  }
  if (b.y <= R && b.vy < 0) {
    b.y = R;
    b.vy = -b.vy * 0.55; b.vx *= 0.7; b.vz *= 0.7; b.curve = 0;
    return 'floor';
  }
  return null;
}

function rules(g, touched) {
  const b = g.ball, hitter = b.hitter, other = 1 - hitter;
  if (touched === 'net') g.events.push({ type: 'net' });
  if (touched === 'table') {
    const side = b.z > 0 ? 0 : 1;
    b.bounces.push(side);
    g.events.push({ type: 'bounce', side });
    const n = b.bounces.length;
    if (b.serve) {
      if (n === 1 && side !== hitter) return award(g, other, 'Fault');
      if (n === 2 && side === hitter) return award(g, other, b.netted ? 'Net' : 'Fault');
      if (n === 3) return award(g, hitter, 'Double bounce');
    } else {
      if (n === 1 && side === hitter) return award(g, other, b.netted ? 'Net' : 'Own side');
      if (n === 2) return award(g, hitter, 'Double bounce');
    }
  }
  if (touched === 'floor') {
    const landed = b.bounces.length === (b.serve ? 2 : 1) && b.bounces.at(-1) === other;
    return award(g, landed ? hitter : other, landed ? 'Missed' : b.netted ? 'Net' : 'Out');
  }
  const need = b.serve ? 2 : 1;
  if (b.bounces.length === need && b.bounces.at(-1) === other) {
    const past = pastEnd(b, other);
    if (past > WIN_FAR || (past > 0 && b.y < H - 0.15)) return award(g, hitter, 'Missed');
  }
  if (g.t - g.lastHitT > RALLY_LIMIT) award(g, other, 'Out');
}

function aiSwing(g, lvl) {
  const r = g.rng;
  return { power: SWING_MIN + lerp(lvl.power[0], lvl.power[1], r()) * (POWER_MAX - SWING_MIN),
           spinX: lvl.spin * (r() * 1.4 - 0.4), spinY: lvl.curve * (r() * 2 - 1) };
}

function aiStep(g) {
  const lvl = AI[g.ai], b = g.ball;
  if (!lvl) return;
  if (g.phase === 'serve' && g.server === 1 && g.phaseT > lvl.delay) return motion(g, 1, { power: FLICK_MIN });
  if (g.phase === 'toss' && g.server === 1 && b.vy < 0) return motion(g, 1, aiSwing(g, lvl));
  if (!hittable(g, 1)) return;
  if (g.aiPlan?.shot !== g.shot) g.aiPlan = { shot: g.shot, miss: g.rng() < lvl.miss, at: SWEET + (g.rng() * 2 - 1) * lvl.err };
  if (!g.aiPlan.miss && pastEnd(b, 1) >= g.aiPlan.at) motion(g, 1, aiSwing(g, lvl));
}

export function step(g, dt) {
  g.t += dt; g.phaseT += dt;
  if (g.ai && g.winner === null) aiStep(g);
  if (g.phase === 'serve') return holdBall(g);
  if (g.phase === 'point' && g.phaseT > POINT_PAUSE) { setPhase(g, 'serve'); g.point = null; return holdBall(g); }
  const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n, b = g.ball;
  for (let i = 0; i < n; i++) {
    const touched = moveBall(b, h);
    if (g.phase === 'toss') {
      b.x = 0.15 * dirOf(g.server); b.vx = b.vz = 0;
      if (b.vy < 0 && b.y < H + 0.05) { g.msg = 'Toss again'; setPhase(g, 'serve'); return holdBall(g); }
    } else if (g.phase === 'rally') {
      rules(g, touched);
      for (const side of [0, 1]) {
        const p = g.pending[side];
        if (!p) continue;
        if (g.t - p.t > SWING_BUFFER) g.pending[side] = null;
        else if (hittable(g, side)) hit(g, side, p.m);
      }
    }
  }
}

// [{ side, place }] once the game is over.
export const ranking = (g) => [{ side: g.winner, place: 1 }, { side: 1 - g.winner, place: 2 }];
