// Ping-pong: phones are paddles. 1 player vs the computer (one camera), or 2 players split screen.
// Rules and ball physics live in pingpong-logic.js; phone tilt maths in motion-logic.js.
import * as THREE from 'three';
import { newGame, step, motion, hittable, ranking, pastEnd, L, W, H, NET_H, CPU } from './pingpong-logic.js';
import { spinFromRot } from './motion-logic.js';
import { createStage, makeParticles, CONFETTI, flat, box } from './stadium.js';

const BALL_R = 0.03;          // drawn a bit bigger than a real ball (2 cm) so it reads on a TV
const TRAIL = 28;
const CPU_PLAYER = { slot: CPU, name: 'CPU', color: '#5a6b7d' };
const dirOf = (side) => (side === 0 ? 1 : -1);

// Trail colour from the ball's spin: orange/red topspin, blue backspin, purple/green heavy side curve.
function spinColor(b, c) {
  if (Math.abs(b.sy) > 0.45 && Math.abs(b.sy) >= Math.abs(b.spin)) return c.set(b.sy > 0 ? '#3ddc84' : '#a259ff');
  if (b.spin > 0.2) return c.set('#ff9f1c').lerp(new THREE.Color('#ff2d2d'), Math.min(1, (b.spin - 0.2) / 0.8));
  if (b.spin < -0.2) return c.set('#2f7bff');
  return c.set('#ffffff');
}

// Synthesised paddle and table sounds (Web Audio, no files). Browsers only allow sound after a click on this page.
function makeSound() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wake = () => ctx.resume();
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);
  function knock(freq, vol, len) {
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime, out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);
    out.connect(ctx.destination);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + len);
    o.connect(out); o.start(t); o.stop(t + len);
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = freq * 3; bp.Q.value = 2;
    ng.gain.value = 0.6;
    n.connect(bp).connect(ng).connect(out); n.start(t);
  }
  return {
    get on() { return ctx.state === 'running'; },
    // Fast topspin rings higher, backspin slices are softer.
    hit: (power, spin) => knock(900 + power * 500 + Math.max(0, spin) * 400, spin < -0.2 ? 0.25 : 0.5 + power * 0.3, spin < -0.2 ? 0.07 : 0.09),
    bounce: () => knock(620, 0.3, 0.06),
    net: () => knock(180, 0.35, 0.12),
    stop() { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); if (ctx.state !== 'closed') ctx.close(); },
  };
}

function makeTable(scene) {
  const top = flat('#1f6fe0'), white = flat('#ffffff'), dark = flat('#1b2a3a');
  scene.add(box(W, 0.04, L, top, 0, H - 0.02, 0));
  for (const x of [-W / 2 + 0.01, W / 2 - 0.01]) scene.add(box(0.02, 0.041, L, white, x, H - 0.02, 0));
  for (const z of [-L / 2 + 0.01, L / 2 - 0.01]) scene.add(box(W, 0.041, 0.02, white, 0, H - 0.02, z));
  scene.add(box(0.006, 0.041, L, white, 0, H - 0.02, 0));
  for (const x of [-W / 2 + 0.15, W / 2 - 0.15]) for (const z of [-L / 2 + 0.2, L / 2 - 0.2]) scene.add(box(0.06, H - 0.04, 0.06, dark, x, (H - 0.04) / 2, z));
  const net = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.3, NET_H),
    new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  net.position.set(0, H + NET_H / 2, 0);
  scene.add(net, box(W + 0.3, 0.02, 0.012, white, 0, H + NET_H, 0));
  for (const x of [-(W / 2 + 0.15), W / 2 + 0.15]) scene.add(box(0.025, NET_H + 0.02, 0.025, dark, x, H + NET_H / 2, 0));
}

function makeRoom(scene) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), flat('#2b3a67'));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(6, 11), flat('#e2574c'));
  court.rotation.x = -Math.PI / 2; court.position.y = 0.005; court.receiveShadow = true; scene.add(court);
  // Low barriers around the court, in the party colours.
  const colors = ['#ffd249', '#f53fd6', '#a4f6f8', '#f9a21f'];
  for (let i = 0; i < 10; i++) {
    const m = flat(colors[i % 4]);
    scene.add(box(1.1, 0.6, 0.06, m, -2.75 + i * 0.6 + (i > 4 ? 0.5 : 0), 0.3, -5.8));
    scene.add(box(1.1, 0.6, 0.06, m, -2.75 + i * 0.6 + (i > 4 ? 0.5 : 0), 0.3, 5.8));
  }
  for (const x of [-3.3, 3.3]) for (let i = 0; i < 9; i++) scene.add(box(0.06, 0.6, 1.1, flat(colors[(i + 1) % 4]), x, 0.3, -4.8 + i * 1.2));
}

// Blade faces +z with red rubber; a band of the player's colour on the handle.
function makePaddle(color) {
  const g = new THREE.Group(), tilt = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.016, 32),
    [flat('#c9a46b'), flat('#e63946'), flat('#1b1b1b')]);
  blade.rotation.x = Math.PI / 2; blade.castShadow = true;
  tilt.add(blade, box(0.035, 0.12, 0.028, flat('#b07a3e'), 0, -0.155, 0), box(0.04, 0.03, 0.032, flat(color), 0, -0.2, 0));
  g.add(tilt);
  return { g, tilt, x: 0, y: H + 0.25, z: 0, swingT: 0, spinX: 0, spinY: 0, lean: 0 };
}

// players: who joined. options.ai: 'easy' | 'medium' | 'hard' (1 player vs computer) or null (first 2 players play).
export function startPingPong({ players, container, isPaused, onDone, options = {}, toPhones = () => {} }) {
  const stage = createStage(container, { stadium: false });
  const { scene } = stage;
  scene.background = new THREE.Color('#ffd249');
  scene.fog = new THREE.Fog('#ffd249', 14, 40);
  makeRoom(scene);
  makeTable(scene);
  const fx = makeParticles(scene);
  const sound = makeSound();

  const ai = options.ai || (players.length < 2 ? 'medium' : null); // shortcut: 2-player picked with 1 phone falls back to medium CPU
  const sides = ai ? [players[0], CPU_PLAYER] : [players[0], players[1]];
  const slotsBySide = sides.map(p => p.slot);
  const g = newGame({ target: options.target || 11, ai });
  const tilt = new Map();   // slot -> latest { rx, ry, rz }; a slot appears once its phone sends motion

  const paddles = sides.map((p, side) => {
    const pad = makePaddle(p.color);
    pad.z = dirOf(side) * (L / 2 + 0.45);
    if (side === 1) pad.g.rotation.y = Math.PI;
    scene.add(pad.g);
    return pad;
  });

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), flat('#ffffff'));
  ball.castShadow = true;
  scene.add(ball);
  const trail = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R * 0.8, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), TRAIL);
  trail.frustumCulled = false;
  trail.setColorAt(0, new THREE.Color());
  scene.add(trail);
  const history = [], tmp = new THREE.Matrix4(), col = new THREE.Color();

  // One camera behind each human player; 1 player gets the full screen.
  const humans = ai ? 1 : 2;
  const views = Array.from({ length: humans }, (_, side) => ({
    side, camera: new THREE.PerspectiveCamera(50, 1, 0.05, 100), rect: humans === 1 ? [0, 0, 1, 1] : [side * 0.5, 0, 0.5, 1], x: null,
  }));
  if (humans === 2) for (const v of views) {
    const el = document.createElement('div');
    el.className = 'ski-view';
    Object.assign(el.style, { left: v.rect[0] * 100 + '%', top: 0, width: '50%', height: '100%' });
    container.appendChild(el);
  }

  const board = document.createElement('div');
  board.className = 'pp-board';
  container.appendChild(board);
  stage.hint.innerHTML = 'Hold your phone like a paddle handle · <b>flick up</b> to toss · <b>swing</b> to hit · tilt for spin';
  const soundHint = document.createElement('div');
  soundHint.className = 'pp-sound';
  soundHint.textContent = 'Click this screen to turn on sound';
  container.appendChild(soundHint);

  const human = (side) => sides[side].slot !== CPU;
  const ready = (side) => !human(side) || tilt.has(sides[side].slot);
  let overT = 0, sent = '', resultsShown = false;

  function cueFor(side) {
    if (g.winner !== null) return g.winner === side ? 'You win!' : `${sides[g.winner].name} wins`;
    if (g.phase === 'point') return g.point.side === side ? 'Your point!' : `${g.point.why}`;
    if (g.phase === 'serve' && g.server === side) return g.msg || 'Your serve: flick up to toss';
    if (g.phase === 'toss' && g.server === side) return 'Swing!';
    if (g.phase === 'serve' || g.phase === 'toss') return `${sides[g.server].name} serves`;
    return hittable(g, side) ? 'Swing!' : '';
  }
  function syncPhones() {
    const state = { slots: slotsBySide, names: sides.map(p => p.name), score: g.score, server: g.server,
                    phase: g.winner !== null ? 'over' : g.phase, cue: [cueFor(0), cueFor(1)] };
    const key = JSON.stringify(state);
    if (key !== sent) { sent = key; toPhones(state); }
  }

  function placePaddle(pad, side, dt) {
    const b = g.ball, d = dirOf(side);
    const live = g.phase === 'rally' || g.phase === 'toss';
    const coming = live && b.hitter === 1 - side && d * b.vz > 0;
    const serving = (g.phase === 'serve' || g.phase === 'toss') && g.server === side;
    // Auto-footwork: slide to the ball's line, and meet it in the hitting zone.
    let tx = live || serving ? b.x - d * 0.04 : 0, ty = H + 0.25, tz = d * (L / 2 + 0.45);
    if (serving) { tx = b.x - 0.12 * d; ty = g.phase === 'toss' ? Math.max(H + 0.2, b.y - 0.1) : H + 0.2; tz = d * (L / 2 + 0.25); }
    else if (coming) {
      const past = pastEnd(b, side);
      if (past > -1.2) { tz = d * (L / 2 + Math.min(1.3, Math.max(0.1, past + 0.1))); ty = Math.min(H + 0.9, Math.max(H + 0.08, b.y)); }
    }
    const k = Math.min(1, dt * 12);
    pad.x += (tx - pad.x) * k;
    pad.y += (ty - pad.y) * k;
    pad.z += (tz - pad.z) * k;
    // Swing: a quick push towards the net.
    pad.swingT = Math.max(0, pad.swingT - dt);
    const s = Math.sin(Math.PI * (pad.swingT / 0.25));
    pad.g.position.set(pad.x, pad.y + s * 0.05, pad.z - d * s * 0.3);
    // Mirror the phone tilt (humans) or the shot's spin (computer).
    let want = { spinX: pad.spinX, spinY: pad.spinY, lean: 0 };
    const t = tilt.get(sides[side].slot);
    if (t) want = { ...spinFromRot(t), lean: t.rz };
    const kk = Math.min(1, dt * 15);
    pad.spinX += (want.spinX - pad.spinX) * kk; pad.spinY += (want.spinY - pad.spinY) * kk; pad.lean += (want.lean - pad.lean) * kk;
    // Face towards the opponent is local -z: negative x rotation closes it (topspin).
    pad.tilt.rotation.set(-pad.spinX * 0.6 - s * 0.4, -pad.spinY * 0.5, pad.lean * 0.5);
  }

  function placeCamera(v) {
    const d = dirOf(v.side), pad = paddles[v.side];
    v.x = v.x === null ? pad.x * 0.4 : v.x + (pad.x * 0.4 - v.x) * 0.08;
    v.camera.position.set(v.x, H + 0.85, d * (L / 2 + 2.1));
    v.camera.lookAt(v.x * 0.3, H + 0.05, -d * 0.6);
    v.camera.updateMatrixWorld();
  }

  function renderBoard() {
    const names = sides.map((p, i) => `<div style="--c:${p.color}"><i>${g.server === i && g.winner === null ? '●' : ''}</i><span>${p.name}</span><b>${g.score[i]}</b></div>`);
    board.innerHTML = names.join('') + `<small>to ${g.target}</small>`;
  }

  function message() {
    if (g.winner !== null) return `${sides[g.winner].name} wins!`;
    const waiting = [0, 1].filter(s => !ready(s));
    if (waiting.length) return `${waiting.map(s => sides[s].name).join(' & ')}: enable motion on your phone`;
    if (g.phase === 'point') return `${g.point.why}! Point ${sides[g.point.side].name}`;
    if (g.phase === 'serve') {
      if (!human(g.server)) return '';
      return g.msg ? `${g.msg}, ${sides[g.server].name}` : `${sides[g.server].name}: flick up to toss`;
    }
    return '';
  }

  stage.loop((dt) => {
    const allReady = ready(0) && ready(1);
    if (!isPaused() && allReady) step(g, dt);
    for (const e of g.events.splice(0)) {
      if (e.type === 'hit') { sound.hit(e.power, e.spin); paddles[e.side].swingT = 0.25; }
      if (e.type === 'swing' && paddles[e.side].swingT === 0) paddles[e.side].swingT = 0.25;
      if (e.type === 'bounce') sound.bounce();
      if (e.type === 'net') sound.net();
      if (e.type === 'point') fx.burst(0, H + 0.5, dirOf(1 - e.side) * L / 4, CONFETTI, { n: 40, speed: 1.5, up: 3, life: 1.2, gravity: 6 });
      if (e.type === 'hit' && sides[e.side].slot === CPU) { paddles[e.side].spinX = e.spin; paddles[e.side].spinY = e.sy; }
    }
    fx.update(dt);

    const b = g.ball;
    ball.position.set(b.x, b.y, b.z);
    // Trail: recent positions, coloured by spin, shrinking towards the tail. Hidden while the ball is held.
    if (g.phase === 'serve') history.length = 0;
    else { history.unshift({ x: b.x, y: b.y, z: b.z, c: spinColor(b, col).getHex() }); history.length = Math.min(history.length, TRAIL); }
    for (let i = 0; i < TRAIL; i++) {
      const p = history[i], s = p ? 1 - i / TRAIL : 0;
      trail.setMatrixAt(i, tmp.makeScale(s, s, s).setPosition(p ? p.x : 0, p ? p.y : -5, p ? p.z : 0));
      trail.setColorAt(i, col.setHex(p ? p.c : 0xffffff));
    }
    trail.instanceMatrix.needsUpdate = trail.instanceColor.needsUpdate = true;

    paddles.forEach((pad, side) => placePaddle(pad, side, dt));
    views.forEach(placeCamera);
    renderBoard();
    syncPhones();
    soundHint.hidden = sound.on;

    stage.big.textContent = resultsShown ? '' : message();
    stage.big.classList.toggle('long', stage.big.textContent.length > 9);
    stage.hint.hidden = g.score[0] + g.score[1] > 0;

    if (g.winner !== null && !resultsShown && (overT += dt) > 3) { resultsShown = true; showResults(); }
    return { x: 0, views, cheer: g.winner !== null };
  });

  function showResults() {
    board.hidden = true;
    const rows = ranking(g).map(r => ({ ...r, p: sides[r.side] }));
    stage.showResults('Ping-pong', rows.map(r => ({ place: r.place, name: r.p.name, color: r.p.color, text: `${g.score[r.side]} pts` })),
      () => { sound.stop(); onDone(rows.filter(r => r.p.slot !== CPU).map(r => ({ slot: r.p.slot, place: r.place }))); });
  }

  return {
    input() {},  // ping-pong ignores the d-pad
    tilt(slot, t) { if (slotsBySide.includes(slot)) tilt.set(slot, t); },
    swing(slot, m) {
      const side = slotsBySide.indexOf(slot);
      if (side >= 0 && !isPaused()) motion(g, side, m);
    },
    stop() { sound.stop(); stage.dispose(); },
  };
}
