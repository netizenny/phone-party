// Fencing: one bout at a time, side-on camera. Pairings and rules live in fencing-logic.js.
import * as THREE from 'three';
import { newBout, input, step, nextPair, ranking, parrying, END, WIN_AT, WINDUP, LIVE, RECOVER, CPU } from './fencing-logic.js';
import { createStage, makeAthlete, poseAthlete, makeParticles, CONFETTI, SKIN, countdownText, flat, box } from './stadium.js';

const COUNTDOWN = 3;
const CPU_PLAYER = { slot: CPU, name: 'CPU', color: '#5a6b7d' };

function makeFencer(player, dir) {
  const a = makeAthlete(player.color, SKIN[Math.max(0, player.slot)]);
  const mask = new THREE.Mesh(new THREE.IcosahedronGeometry(0.29, 1), flat('#2b3442'));
  mask.position.set(0.06, 1.63, 0); mask.scale.set(0.95, 1, 0.95); mask.castShadow = true;
  a.g.add(mask);
  // The blade points out of the front hand, along the arm.
  const blade = box(0.03, 1.1, 0.03, flat('#e9eef3'), 0, -1.0, 0);
  a.arms[1].add(blade, box(0.16, 0.05, 0.16, flat('#f0b429'), 0, -0.48, 0));
  const holder = new THREE.Group();
  holder.add(a.g);
  holder.rotation.y = dir > 0 ? 0 : Math.PI;
  return { a, holder, player };
}

function poseFencer(m, f, t, dt, moving, won) {
  const { a } = m;
  m.holder.position.x = f.x;
  poseAthlete(a, 0, moving ? 4 : 0, dt);
  let arm = 1.25, lean = 0, reach = 0;
  if (f.lunge) {
    const age = t - f.lunge.t0;
    const k = age < WINDUP ? age / WINDUP : age < WINDUP + LIVE ? 1 : Math.max(0, 1 - (age - WINDUP - LIVE) / RECOVER);
    arm = 1.25 + 0.35 * k; lean = -0.35 * k; reach = 0.55 * k;
    a.legs[0].rotation.z = -0.5 * k; a.legs[1].rotation.z = 0.8 * k;
  } else if (parrying(f, t)) { arm = 2.5; lean = 0.12; }
  else if (t >= 0 && t < f.stunUntil) { arm = 0.3; lean = 0.3 + Math.sin(t * 18) * 0.06; }
  if (won) arm = Math.PI * 0.95;
  a.arms[1].rotation.z = arm;
  a.arms[0].rotation.z = -0.9;
  a.g.rotation.z = lean;
  a.g.position.x = reach;
}

export function startFencing({ players, container, isPaused, onDone }) {
  const stage = createStage(container);
  const { scene } = stage;
  scene.add(box(END * 2, 0.12, 1.8, flat('#c9d3dd'), 0, 0.06, 0));
  for (const x of [-END, -2, 0, 2, END]) scene.add(box(0.07, 0.14, 1.8, flat(Math.abs(x) === END ? '#e63946' : '#1b2a3a'), x, 0.07, 0));
  const fx = makeParticles(scene);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  stage.hint.innerHTML = 'Hold <b>◀</b> <b>▶</b> to move · <b>A</b> to lunge · <b>B</b> to parry · first to ' + WIN_AT;

  const slots = players.map(p => p.slot);
  const who = (slot) => players.find(p => p.slot === slot) || CPU_PLAYER;
  const done = [], tags = [stage.addTag('#000'), stage.addTag('#000')];
  let bout, models = [], over = false, endT = 0, touches = 0, camX = 0;

  function begin(pair) {
    models.forEach(m => scene.remove(m.holder));
    bout = newBout(...pair);
    bout.t = -COUNTDOWN;
    models = bout.f.map(f => makeFencer(who(f.slot), f.dir));
    models.forEach(m => scene.add(m.holder));
    tags.forEach((tag, i) => tag.style.setProperty('--c', models[i].player.color));
    endT = 0; touches = 0;
  }
  begin(nextPair(slots, done));

  stage.loop((dt) => {
    const before = bout.f.map(f => f.x);
    if (!isPaused() && !over) {
      step(bout, dt);
      if (bout.winner !== null && (endT += dt) > 3) {
        const [a, b] = bout.f;
        done.push({ a: a.slot, b: b.slot, winner: bout.winner, score: { [a.slot]: a.score, [b.slot]: b.score } });
        const pair = nextPair(slots, done);
        if (pair) begin(pair);
        else { over = true; showResults(); }
      }
    }
    fx.update(dt);
    const total = bout.f[0].score + bout.f[1].score;
    if (total > touches) {
      touches = total;
      fx.burst((bout.f[0].x + bout.f[1].x) / 2, 1.4, 0, CONFETTI, { n: 50, speed: 2.5, up: 4, life: 1.4, gravity: 6 });
    }

    const mid = (bout.f[0].x + bout.f[1].x) / 2, gap = bout.f[1].x - bout.f[0].x;
    camX += (mid - camX) * Math.min(1, dt * 3);
    const dist = 6 + Math.max(0, gap - 3) * 0.75;
    camera.position.set(camX, 2.7, dist);
    camera.lookAt(camX, 1.2, 0);
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const view = { camera, rect: [0, 0, 1, 1], x: camX };

    bout.f.forEach((f, i) => {
      poseFencer(models[i], f, bout.t, dt, Math.abs(f.x - before[i]) > 0.001 && !f.lunge, bout.winner === f.slot);
      if (!over) stage.placeTag(tags[i], f.x, 2.25, 0, `${models[i].player.name}  ${'●'.repeat(f.score)}${'○'.repeat(Math.max(0, WIN_AT - f.score))}`, view);
    });

    stage.big.textContent = bout.t < 0 ? (bout.t < -2 ? `${models[0].player.name} vs ${models[1].player.name}` : countdownText(bout.t))
      : bout.winner !== null ? `${who(bout.winner).name} wins!` : bout.msg || countdownText(bout.t);
    stage.big.classList.toggle('long', bout.t < -2 || bout.winner !== null || bout.msg.length > 9);
    stage.hint.hidden = done.length > 0 || bout.t > 4;
    return { x: camX, views: [view], cheer: bout.winner !== null };
  });

  function showResults() {
    const results = ranking(slots, done);
    stage.showResults('Fencing', results.map(res => {
      const p = who(res.slot), wins = done.filter(d => d.winner === res.slot).length;
      return { place: res.place, name: p.name, color: p.color, text: `${wins} ${wins === 1 ? 'win' : 'wins'}` };
    }), () => onDone(results));
  }

  return {
    input(slot, b, down) { input(bout, slot, b, down); },
    stop: stage.dispose,
  };
}
