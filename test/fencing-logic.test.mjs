import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newBout, input, step, nextPair, ranking, END, WIN_AT, BOUT_LIMIT, PAUSE, CPU, STUN } from '../public/fencing-logic.js';

const run = (bout, seconds) => { for (let i = 0; i < seconds * 60; i++) step(bout, 1 / 60); };
const close = () => { const b = newBout(0, 1); b.f[0].x = -0.8; b.f[1].x = 0.8; return b; };

test('a lunge in reach scores', () => {
  const b = close();
  input(b, 0, 'A', true); run(b, 0.5);
  assert.deepEqual(b.f.map(f => f.score), [1, 0]);
});

test('a lunge out of reach does not', () => {
  const b = newBout(0, 1);
  b.f[0].x = -3; b.f[1].x = 3;
  input(b, 0, 'A', true); run(b, 1.2);
  assert.deepEqual(b.f.map(f => f.score), [0, 0]);
});

test('a parry blocks the touch and stuns the attacker', () => {
  const b = close();
  input(b, 0, 'A', true); run(b, 0.15);
  input(b, 1, 'B', true); run(b, 0.2);
  assert.equal(b.f[0].score, 0);
  assert.ok(b.f[0].stunUntil > b.t && b.f[0].stunUntil <= b.t + STUN);
});

test('lunging together scores for nobody', () => {
  const b = close();
  input(b, 0, 'A', true); input(b, 1, 'A', true); run(b, 0.5);
  assert.deepEqual(b.f.map(f => f.score), [0, 0]);
  assert.equal(b.msg, 'DOUBLE!');
});

test('walking off the back is a touch for the other fencer', () => {
  const b = newBout(0, 1);
  input(b, 0, 'L', true); run(b, (END) / 3);
  assert.equal(b.f[1].score, 1);
});

test('first to WIN_AT wins the bout', () => {
  const b = close();
  for (let i = 0; i < WIN_AT; i++) {
    input(b, 0, 'A', true); run(b, 0.5); run(b, PAUSE);
    b.f[0].x = -0.8; b.f[1].x = 0.8;
  }
  assert.equal(b.winner, 0);
});

test('time runs out to a winner', () => {
  const b = newBout(0, 1);
  run(b, BOUT_LIMIT + 1);
  assert.notEqual(b.winner, null);
});

test('the CPU finishes a bout against someone standing still', () => {
  const b = newBout(0, CPU);
  run(b, BOUT_LIMIT);
  assert.equal(b.winner, CPU);
});

test('every player count gets a full ranking', () => {
  for (const slots of [[0], [0, 1], [0, 2, 3], [0, 1, 2, 3]]) {
    const done = [];
    for (let p; (p = nextPair(slots, done));)
      done.push({ a: p[0], b: p[1], winner: Math.min(...p.filter(s => s !== CPU)), score: { [p[0]]: 3, [p[1]]: 1 } });
    const r = ranking(slots, done);
    assert.deepEqual(r.map(x => x.slot).sort(), [...slots].sort());
    assert.equal(r[0].slot, 0);
  }
});
