// Phone motion maths for ping-pong, no DOM. Used by phone.html (swing detection) and pingpong.js (paddle preview).
//
// Grip: the phone is held like a paddle handle (portrait, top up, screen facing sideways).
// Near beta = 90° the raw Euler angles jump around (gimbal lock), so we build the full rotation from
// alpha/beta/gamma and measure the rotation relative to the recentered pose, around the phone's own axes:
//   rx: around the phone's x axis (right edge) -> paddle face opens/closes -> topspin/backspin (spinX)
//   ry: around the phone's y axis (top edge)   -> paddle face turns left/right -> side spin (spinY)
//   rz: around the screen normal               -> blade leans; shown on the paddle, no effect on the ball

export const SWING_ON = 5;        // m/s²: a motion starts above this (a toss flick is enough)
export const SWING_OFF = 3;       // m/s²: …and ends when it drops back below this
export const SWING_MAX_MS = 180;  // a motion never lasts longer than this, so a long shake still reports
export const COOLDOWN_MS = 300;   // no new motion this soon after the last one ended
export const TILT_FULL = 0.7;     // radians (~40°) of tilt for full spin
// shortcut: signs picked by reasoning, not on a real phone yet; flip to -1 if spin feels backwards when tested.
export const SPIN_X_SIGN = 1;
export const SPIN_Y_SIGN = 1;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const D = Math.PI / 180;

// Device-to-earth rotation matrix for W3C deviceorientation angles in degrees (Z-X'-Y'' order), row-major.
export function rotationMatrix(alpha, beta, gamma) {
  const a = (alpha || 0) * D, b = (beta || 0) * D, g = (gamma || 0) * D;
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  return [
    cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG,
    cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB,
    -cB * sG, sB, cB * cG,
  ];
}

// Rotation of `now` relative to `zero`, in the phone's own axes: { rx, ry, rz } in radians.
export function relativeRotation(zero, now) {
  // rel = zeroᵀ · now
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    r[i * 3 + j] = zero[i] * now[j] + zero[3 + i] * now[3 + j] + zero[6 + i] * now[6 + j];
  return {
    rx: Math.atan2(r[7] - r[5], r[4] + r[8]),
    ry: Math.atan2(r[2] - r[6], r[0] + r[8]),
    rz: Math.atan2(r[3] - r[1], r[0] + r[4]),
  };
}

// Paddle tilt to spin, each -1..1.
export function spinFromRot({ rx = 0, ry = 0 } = {}) {
  return {
    spinX: clamp(SPIN_X_SIGN * rx / TILT_FULL, -1, 1),
    spinY: clamp(SPIN_Y_SIGN * ry / TILT_FULL, -1, 1),
  };
}

// Feed it acceleration magnitudes (m/s², gravity removed) with timestamps in ms.
// Returns the peak of a finished motion, or null. One motion per spike, then a cooldown.
export function createSwingDetector() {
  let start = null, peak = 0, coolUntil = -Infinity;
  return (accel, t) => {
    if (start === null) {
      if (t < coolUntil || accel < SWING_ON) return null;
      start = t; peak = accel;
      return null;
    }
    peak = Math.max(peak, accel);
    if (accel >= SWING_OFF && t - start < SWING_MAX_MS) return null;
    const p = peak;
    start = null; peak = 0; coolUntil = t + COOLDOWN_MS;
    return p;
  };
}
