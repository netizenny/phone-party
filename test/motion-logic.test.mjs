import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotationMatrix, relativeRotation, spinFromRot, createSwingDetector, COOLDOWN_MS, TILT_FULL } from '../public/motion-logic.js';

const mul = (a, b) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return r; };
const Rx = (t) => [1, 0, 0, 0, Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t)];
const Ry = (t) => [Math.cos(t), 0, Math.sin(t), 0, 1, 0, -Math.sin(t), 0, Math.cos(t)];

test('no rotation since recenter reads zero, even upright (beta 90)', () => {
  const m = rotationMatrix(30, 90, 0);
  const r = relativeRotation(m, m);
  for (const v of Object.values(r)) assert.ok(Math.abs(v) < 1e-9);
});

test('turning the phone around its own axes shows up on the right axis, near gimbal lock', () => {
  const zero = rotationMatrix(10, 89.5, 3);
  const rx = relativeRotation(zero, mul(zero, Rx(0.3)));
  assert.ok(Math.abs(rx.rx - 0.3) < 1e-6 && Math.abs(rx.ry) < 1e-6);
  const ry = relativeRotation(zero, mul(zero, Ry(-0.2)));
  assert.ok(Math.abs(ry.ry + 0.2) < 1e-6 && Math.abs(ry.rx) < 1e-6);
});

test('spin is tilt over TILT_FULL, clamped', () => {
  assert.deepEqual(spinFromRot({ rx: TILT_FULL / 2, ry: -5 }), { spinX: 0.5, spinY: -1 });
});

test('one swing per spike, reports the peak, then a cooldown', () => {
  const d = createSwingDetector();
  const feed = (samples, t0) => samples.map((a, i) => d(a, t0 + i * 16)).filter(v => v !== null);
  assert.deepEqual(feed([1, 2, 8, 20, 31, 12, 4, 1], 0), [31]);
  // A second spike inside the cooldown is ignored…
  assert.deepEqual(feed([20, 1], 7 * 16 + 50), []);
  // …and counts again after it.
  assert.deepEqual(feed([15, 1], 7 * 16 + COOLDOWN_MS + 10), [15]);
});

test('a long shake still reports', () => {
  const d = createSwingDetector();
  const out = [];
  for (let i = 0; i < 30; i++) { const v = d(20, i * 16); if (v !== null) out.push(v); }
  assert.ok(out.length >= 1);
});
