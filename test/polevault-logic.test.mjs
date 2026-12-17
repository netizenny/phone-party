import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newVaulter, input, update, vaultPos, rankVault, BOX, BAR_X, SWEET, MAT_TOP, BODY_HALF } from '../public/polevault-logic.js';

// Tap A/B at 8/s until x reaches plantAt, press ▲, then press ▲ again once theta reaches releaseAt degrees.
function attempt(barH, plantAt, releaseAt) {
  const r = newVaulter(0, barH), dt = 1 / 60;
  let t = 0, n = 0;
  while (r.result === null && t < 30) {
    t += dt;
    if (!r.planted && r.x < plantAt && Math.floor(t * 8) > n) input(r, n++ % 2 ? 'A' : 'B', true, t);
    if (!r.planted && r.x >= plantAt) input(r, 'U', true, t);
    if (r.planted && !r.vault && r.theta >= releaseAt) input(r, 'U', true, t);
    update(r, dt, t);
  }
  return r;
}

test('a clean vault clears a normal height', () => {
  assert.equal(attempt(3, BOX - SWEET, 150).result, 'clear');
});

test('a clean vault cannot clear an impossible height', () => {
  assert.equal(attempt(9, BOX - SWEET, 150).result, 'miss');
});

test('better timing jumps higher', () => {
  assert.ok(attempt(3, BOX - SWEET, 150).vault.peak > attempt(3, BOX - 4, 100).vault.peak);
});

test('running through the box without planting is a miss', () => {
  assert.equal(attempt(3, 999, 0).result, 'miss');
});

test('never releasing still ends the attempt', () => {
  assert.notEqual(attempt(3, BOX - SWEET, 999).result, null);
});

// Closest the drawn body's centre line ever gets to the bar, over the whole flight.
function closest(v, barH) {
  let best = Infinity;
  for (let tf = 0; tf <= v.total; tf += 0.005) {
    const p = vaultPos(v, tf);
    for (let s = -BODY_HALF; s <= BODY_HALF; s += 0.05)
      best = Math.min(best, Math.hypot(p.x - s * Math.sin(p.rot) - BAR_X, p.y + s * Math.cos(p.rot) - barH));
  }
  return best;
}

test('a cleared jump never draws the body through the bar', () => {
  for (const plantAt of [BOX - 3, BOX - 2, BOX - SWEET, BOX - 0.3])
    for (const rel of [90, 120, 135, 150, 165, 179, 999]) {
      const peak = attempt(3, plantAt, rel).vault.peak;
      for (const barH of [peak, peak - 0.2]) {
        if (barH < 3) continue;
        const r = attempt(barH, plantAt, rel);
        assert.equal(r.result, 'clear');
        assert.ok(closest(r.vault, barH) > 0.28, `${plantAt} ${rel} ${barH}`);
      }
    }
});

test('a missed jump is drawn hitting the bar', () => {
  const peak = attempt(3, BOX - SWEET, 150).vault.peak;
  for (const by of [0.01, 0.2, 0.6]) {
    const r = attempt(peak + by, BOX - SWEET, 150);
    assert.equal(r.result, 'miss');
    assert.ok(closest(r.vault, peak + by) < 0.26);
    assert.ok(r.vault.hitsBar);
  }
  assert.ok(!attempt(peak + 1.5, BOX - SWEET, 150).vault.hitsBar, 'far short: the bar stays up');
});

test('the jump lands on the mat', () => {
  const v = attempt(3, BOX - SWEET, 150).vault;
  assert.ok(Math.abs(vaultPos(v, v.total).y - MAT_TOP - 0.3) < 1e-6);
  assert.ok(vaultPos(v, v.total).landed);
});

test('rankVault: highest wins, later knock-out breaks ties, no height last', () => {
  const rows = [{ slot: 0, best: null, outRound: 1 }, { slot: 1, best: 4, outRound: 3 }, { slot: 2, best: 4, outRound: 5 }];
  assert.deepEqual(rankVault(rows).map(r => r.slot), [2, 1, 0]);
});
