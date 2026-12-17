import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, motion, hittable, moveBall, gravity, pastEnd, L, W, H, R, NET_H, SWING_MIN, POWER_MAX, FLICK_MIN, SWEET, WIN_NEAR, WIN_FAR }
  from '../public/pingpong-logic.js';

const swing = (k, spinX = 0, spinY = 0) => ({ power: SWING_MIN + k * (POWER_MAX - SWING_MIN), spinX, spinY });
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// Runs until a 'bounce' or 'point' event (or time out); returns the events.
function runUntil(g, type, seconds = 4) {
  const seen = [];
  for (let i = 0; i < seconds * 60; i++) {
    step(g, 1 / 60);
    seen.push(...g.events.splice(0));
    if (seen.some(e => e.type === type)) break;
  }
  return seen;
}
// Puts a rally ball in front of side 0 at the sweet spot, as if side 1 had just hit it there.
function ballAtSide0(g) {
  g.phase = 'rally';
  Object.assign(g.ball, { x: 0.1, y: H + 0.25, z: L / 2 + SWEET, vx: 0, vy: 0.5, vz: 3, spin: 0, sy: 0, curve: 0,
                          hitter: 1, serve: false, netted: false, bounces: [0] });
  g.lastHitT = g.t;
}

test('every reasonable rally swing clears the net and lands on the other half', () => {
  for (const k of [0, 0.25, 0.5, 0.75, 1]) for (const spinX of [-1, -0.5, 0, 0.5, 1]) for (const spinY of [-1, 0, 1]) {
    const g = newGame();
    ballAtSide0(g);
    motion(g, 0, swing(k, spinX, spinY));
    assert.equal(g.ball.hitter, 0, 'the swing hit');
    const ev = runUntil(g, 'bounce');
    assert.ok(!ev.some(e => e.type === 'net'), `net at power ${k} spin ${spinX}`);
    const b = ev.find(e => e.type === 'bounce');
    assert.equal(b?.side, 1, `landed on side 1 at power ${k} spin ${spinX}/${spinY}`);
    assert.ok(Math.abs(g.ball.x) <= W / 2);
  }
});

test('early, late, low, high and heavy side spin swings still land in', () => {
  for (const past of [WIN_NEAR + 0.01, SWEET, WIN_FAR - 0.01]) for (const y of [H - 0.1, H + 0.25, H + 0.8])
    for (const k of [0, 0.5, 1]) for (const spinX of [-1.5, 0, 1.5]) for (const spinY of [-1.5, 1.5]) {
      const g = newGame({ target: 11 });
      ballAtSide0(g);
      Object.assign(g.ball, { z: L / 2 + past, y });
      motion(g, 0, swing(k, spinX / 1.5, spinY / 1.5));
      const ev = runUntil(g, 'bounce');
      const label = `past ${past} y ${y} power ${k} spin ${spinX}/${spinY}`;
      assert.ok(!ev.some(e => e.type === 'net'), 'net: ' + label);
      assert.equal(ev.find(e => e.type === 'bounce')?.side, 1, 'missed the table: ' + label);
    }
});

test('serve: flick tosses, swing serves, bounces own half then theirs', () => {
  for (const k of [0, 0.5, 1]) for (const spinX of [-1, 0, 1]) for (const spinY of [-1, 0, 1]) {
    const g = newGame();
    motion(g, 0, { power: FLICK_MIN });
    assert.equal(g.phase, 'toss');
    for (let i = 0; i < 15; i++) step(g, 1 / 60);
    motion(g, 0, swing(k, spinX, spinY));
    assert.equal(g.phase, 'rally');
    const seen = [];
    for (let i = 0; i < 240 && seen.length < 2; i++) { step(g, 1 / 60); seen.push(...g.events.splice(0).filter(e => e.type === 'bounce' || e.type === 'net')); }
    assert.deepEqual(seen.map(e => e.side), [0, 1], `serve power ${k} spin ${spinX}`);
  }
});

test('a toss nobody hits drops back to serve', () => {
  const g = newGame();
  motion(g, 0, { power: FLICK_MIN });
  for (let i = 0; i < 90; i++) step(g, 1 / 60);
  assert.equal(g.phase, 'serve');
  assert.equal(g.msg, 'Toss again');
});

test('topspin dives, backspin floats; topspin speeds up after the bounce', () => {
  const fly = (spin) => {
    const b = { x: 0, y: H + 0.3, z: 1.4, vx: 0, vy: 1, vz: -6, spin, sy: 0, curve: 0, netted: false };
    let t = 0; while (moveBall(b, 1 / 240) !== 'table' && t < 3) t += 1 / 240;
    return { z: b.z, vz: b.vz };
  };
  const top = fly(1), flat = fly(0), back = fly(-1);
  assert.ok(top.z > flat.z && flat.z > back.z, 'topspin lands shortest');
  assert.ok(Math.abs(top.vz) / 6 > Math.abs(back.vz) / 6);
  assert.ok(gravity(-5) > 0, 'backspin never beats gravity');
});

test('side spin curves the ball sideways', () => {
  const b = { x: 0, y: H + 0.4, z: 1.4, vx: 0, vy: 1, vz: -5, spin: 0, sy: 1, curve: 1.2, netted: false };
  for (let i = 0; i < 60; i++) moveBall(b, 1 / 240);
  assert.ok(b.x > 0.02);
});

test('a low fast ball hits the net and the hitter loses the point', () => {
  const g = newGame();
  g.phase = 'rally';
  Object.assign(g.ball, { x: 0, y: H + 0.08, z: 1, vx: 0, vy: 0, vz: -12, spin: 0, curve: 0, hitter: 0, serve: false, netted: false, bounces: [] });
  g.lastHitT = 0;
  const ev = runUntil(g, 'point');
  assert.ok(ev.some(e => e.type === 'net'));
  assert.equal(ev.find(e => e.type === 'point').side, 1);
});

test('not returning the ball gives the point to the hitter', () => {
  const g = newGame();
  ballAtSide0(g);
  g.ball.hitter = 1;
  const ev = runUntil(g, 'point');
  assert.deepEqual(ev.find(e => e.type === 'point'), { type: 'point', side: 1, why: 'Missed' });
});

test('a swing slightly early still hits when the ball arrives', () => {
  const g = newGame();
  ballAtSide0(g);
  g.ball.z = L / 2 - 0.6; g.ball.vz = 4; // not in the window yet
  assert.equal(hittable(g, 0), false);
  motion(g, 0, swing(0.5));
  for (let i = 0; i < 9; i++) step(g, 1 / 60);
  assert.equal(g.ball.hitter, 0);
});

test('a swing far too early whiffs', () => {
  const g = newGame();
  ballAtSide0(g);
  g.ball.z = 0.2; g.ball.vz = 3; g.ball.bounces = [];
  motion(g, 0, swing(0.5));
  runUntil(g, 'point');
  assert.equal(g.ball.hitter, 1);
});

test('scoring: serve swaps every 2, game to 11 win by 2, deuce alternates every point', () => {
  const g = newGame({ target: 11 });
  const win = (side) => { g.phase = 'rally'; g.ball.hitter = side; g.ball.bounces = [1 - side]; g.ball.serve = false;
                          Object.assign(g.ball, { z: (side === 0 ? -1 : 1) * (L / 2 + 2), y: H }); step(g, 1 / 240); g.phase = 'serve'; };
  const servers = [];
  for (let i = 0; i < 4; i++) { servers.push(g.server); win(0); }
  assert.deepEqual(servers, [0, 0, 1, 1]);
  g.score = [9, 10]; g.served = 0;
  win(0); // 10-10
  assert.equal(g.winner, null);
  const s = g.server; win(1);
  assert.notEqual(g.server, s, 'deuce: server changes every point');
  assert.equal(g.winner, null);
  win(1);
  assert.equal(g.winner, 1);
  assert.deepEqual(g.score, [10, 12]);
});

test('game to 6 ends at 6-4 and goes to deuce at 5-5', () => {
  const g = newGame({ target: 6 });
  g.score = [4, 5];
  g.phase = 'rally'; g.ball.hitter = 1; g.ball.bounces = [0];
  Object.assign(g.ball, { z: L / 2 + 2, y: H });
  step(g, 1 / 240);
  assert.equal(g.winner, 1, 'the receiver failed to return, so the hitter (1) scores');
  const g2 = newGame({ target: 6 });
  g2.score = [5, 5];
  g2.phase = 'rally'; g2.ball.hitter = 0; g2.ball.bounces = [1];
  Object.assign(g2.ball, { z: -(L / 2 + 2), y: H });
  step(g2, 1 / 240);
  assert.equal(g2.winner, null, '6-5 is not a win');
});

test('the computer serves and rallies on its own', () => {
  for (const ai of ['easy', 'medium', 'hard']) {
    const g = newGame({ ai, rng: seeded(7) });
    g.server = 1;
    let aiHits = 0;
    for (let i = 0; i < 60 * 30 && g.winner === null; i++) {
      step(g, 1 / 60);
      for (const e of g.events.splice(0)) if (e.type === 'hit' && e.side === 1) aiHits++;
      if (hittable(g, 0) && pastEnd(g.ball, 0) > SWEET) motion(g, 0, swing(0.5)); // a perfect human
    }
    assert.ok(aiHits > 5, `${ai} computer hit ${aiHits} times`);
  }
});

test('hard computer misses less than easy', () => {
  const misses = (ai) => {
    const g = newGame({ ai, rng: seeded(3), target: 1000 });
    let n = 0, hits = 0;
    for (let i = 0; i < 60 * 200; i++) {
      step(g, 1 / 60);
      for (const e of g.events.splice(0)) {
        if (e.type === 'point' && e.side === 0) n++;
        if (e.type === 'hit' && e.side === 1) hits++;
      }
      if (g.phase === 'serve' && g.server === 0) motion(g, 0, { power: FLICK_MIN });
      if (g.phase === 'toss' && g.server === 0 && g.ball.vy < 0) motion(g, 0, swing(0.5));
      if (hittable(g, 0) && pastEnd(g.ball, 0) > SWEET) motion(g, 0, swing(0.5));
    }
    return n / (n + hits); // share of balls the computer failed to return
  };
  assert.ok(misses('hard') < misses('easy'));
});
