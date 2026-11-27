// Needful Speed — game flow, driving, AI, cameras, UI.
import * as THREE from 'three';
import { buildWorld, Stars, HALF_W, makeEnvironment, makeSky } from './world.js';
import { VEHICLES, buildVehicle } from './vehicles.js';
import { makeFx, RainbowTrail } from './particles.js';
import { Sound } from './audio.js';
import * as TX from './textures.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rnd, storage, smoothstep, isTouch, easeOutBack } from './util.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- tuning
const BASE_SPEED = 30, BOOST_SPEED = 47, ACCEL = 15, GRAV = 32, TURN = 2.1, LAT_ACC = 46;
const WALL = HALF_W - 1.15;
const BOOST_COOLDOWN = 6;

// ---------------------------------------------------------------- globals
let renderer, scene, camera, world, track, stars, fx, trail;
const sound = new Sound();
const mobile = isTouch() && Math.min(screen.width, screen.height) < 900;
const quality = { shadowSize: mobile ? 1024 : 2048 };
let pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
const models = new Map();
const getModel = (def) => { if (!models.has(def.id)) models.set(def.id, buildVehicle(def)); return models.get(def.id); };

const state = { mode: 'loading', t: 0, countT: 0, finishT: 0 };
let racers = [], player = null, finishCount = 0, starCount = 0, boostCD = 0;
let laps = storage.get('laps', 3);
let selIdx = clamp(storage.get('car', 0), 0, VEHICLES.length - 1);
let T = 0, last = performance.now(), paused = false;
const tmpP = {}, proj = {};
const tmpV = new THREE.Vector3();

// ---------------------------------------------------------------- loading
function setLoad(pct, msg) {
  $('loadBar').style.width = pct + '%';
  if (msg) $('loadMsg').textContent = msg;
}

function initRenderer() {
  const canvas = $('game');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 4000);
  camera.position.set(0, 20, 40);
  addEventListener('resize', onResize);
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  for (const c of [camera, show.cam]) { if (!c) continue; c.aspect = w / h; c.updateProjectionMatrix(); }
}
const baseFov = () => (innerWidth / innerHeight < 1 ? 78 : 60);

// ---------------------------------------------------------------- racer
class Racer {
  constructor(def, isPlayer) {
    this.def = def; this.isPlayer = isPlayer;
    this.model = getModel(def);
    this.cars = this.model.carriages || [];
    scene.add(this.model.root);
    for (const c of this.cars) scene.add(c.root);
    this.model.root.scale.setScalar(1);
    this.crumbs = [];
    this.laneBase = 0; this.skill = 1;
  }
  place(s, lat) {
    const p = track.pointAt(s, lat, {});
    Object.assign(this, {
      x: p.x, y: p.y, z: p.z, heading: p.ang, speed: 0, vy: 0, airborne: false, s: track.wrapS(s), lat, lap: 0,
      boostT: 0, honk: 0, honkCD: 0, steer: 0, steerVis: 0, pitch: 0, finished: false, order: 0, bumpCD: 0,
      puffT: Math.random() * 0.3, rampH: 0, groundY: p.y, lanePhase: rnd(0, 6), combo: 0, comboT: 0, lastHeading: p.ang,
    });
    this.idx = track.nearest(this.x, this.z);
    this.crumbs.length = 0;
    for (let d = 24; d >= 0; d -= 0.5) { const q = track.pointAt(s - d, lat, {}); this.crumbs.push({ x: q.x, y: q.y, z: q.z }); }
    this.sync(0);
  }
  get progress() { return this.lap * track.length + this.s; }
  hop(v = 5.5) { if (!this.airborne) { this.airborne = true; this.vy = v; } }

  update(dt, ctl) {
    this.honk = Math.max(0, this.honk - dt * 2.2);
    this.honkCD -= dt; this.bumpCD -= dt;
    if (ctl.frozen) { this.speed = 0; this.sync(dt); return; }
    track.project(this.x, this.z, this.idx, proj);
    this.idx = proj.idx;
    const prevS = this.s;
    this.s = proj.s; this.lat = proj.lat;
    const dS = this.s - prevS;
    if (dS < -track.length / 2) this.lap++; else if (dS > track.length / 2) this.lap--;

    // --- speed
    const curveLim = Math.sqrt(LAT_ACC / Math.max(track.curvAhead(this.s, 16 + this.speed * 0.6), 0.004));
    // every vehicle is equally quick in the player's hands, so any favourite can win
    let vmax = BASE_SPEED * (this.isPlayer ? 1.02 : this.def.speed) * (ctl.speedMul ?? 1);
    if (this.boostT > 0) { this.boostT -= dt; vmax = Math.min(BOOST_SPEED, curveLim * 1.5); } else vmax = Math.min(vmax, curveLim);
    if (!this.airborne) {
      if (this.speed < vmax) this.speed = Math.min(vmax, this.speed + (this.boostT > 0 ? 45 : ACCEL) * dt);
      else this.speed = damp(this.speed, vmax, 1.6, dt);
    }

    // --- steering
    const la = track.angAtS(this.s + 5 + this.speed * 0.22);
    if (ctl.auto) {
      this.lanePhase += dt * 0.23;
      const lane = clamp(this.laneBase + Math.sin(this.lanePhase) * 2.6, -5.2, 5.2);
      const tp = track.pointAt(this.s + 9 + this.speed * 0.3, lane, tmpP);
      const desired = Math.atan2(tp.x - this.x, tp.z - this.z);
      this.heading = dampAngle(this.heading, desired, 5, dt);
    } else {
      this.steer = damp(this.steer, ctl.steer, 9, dt);
      this.heading -= this.steer * TURN * Math.min(1, this.speed / 8) * dt;
      const steering = Math.abs(ctl.steer) > 0.05;
      const desired = steering ? la : la + clamp(this.lat * 0.045, -0.35, 0.35);
      this.heading = dampAngle(this.heading, desired, steering ? 2.4 : 3.2, dt);
      const off = wrapAngle(this.heading - la);
      if (Math.abs(off) > 0.8) this.heading = la + Math.sign(off) * 0.8;
    }
    const yaw = wrapAngle(this.heading - this.lastHeading) / Math.max(dt, 1e-3);
    this.lastHeading = this.heading;
    this.steerVis = damp(this.steerVis, clamp(-yaw / 1.3, -1, 1), 10, dt);

    // --- move + bouncy walls
    const fx_ = Math.sin(this.heading), fz_ = Math.cos(this.heading);
    const step = this.speed * dt;
    this.x += fx_ * step; this.z += fz_ * step;
    const rx = -Math.cos(proj.ang), rz = Math.sin(proj.ang);
    const latN = this.lat + (fx_ * rx + fz_ * rz) * step;
    if (Math.abs(latN) > WALL) {
      const over = latN - Math.sign(latN) * WALL;
      this.x -= rx * over; this.z -= rz * over;
      const off = wrapAngle(this.heading - proj.ang);
      const into = -Math.sign(off) === Math.sign(latN);
      if (into) {
        this.heading = proj.ang + Math.sign(latN) * 0.1; // nudge back towards the road
        this.speed *= 0.997; // sliding along the bumper barely slows you
        if (this.bumpCD <= 0 && Math.abs(off) > 0.1) {
          this.bumpCD = 0.6; this.model.kick(2.2);
          this.speed *= 0.9;
          if (this.isPlayer) { sound.bump(); camShake(0.25); fx.burst(this.x + rx * Math.sign(latN), this.y + 1, this.z + rz * Math.sign(latN), 8, 5); }
        }
      }
      this.lat = Math.sign(latN) * WALL;
    } else this.lat = latN;

    // --- ramps, jumps and landing
    const rh = track.rampHeight(this.s);
    const ground = proj.y + rh;
    if (!this.airborne) {
      if (this.rampH > 1.0 && rh === 0 && this.speed > 5) {
        this.airborne = true; this.vy = this.speed * (1.7 / 9) + 4.5;
        this.y = this.groundY;
        if (this.isPlayer) { sound.jump(); toast(pickOne(['WHEEE!', 'JUMP!', 'WOOHOO!'])); sound.say('Wheee!', { pitch: 1.6 }); }
      } else this.y = ground;
    }
    if (this.airborne) {
      this.vy -= GRAV * dt; this.y += this.vy * dt;
      if (this.y <= ground && this.vy < 0) {
        this.y = ground; this.airborne = false;
        if (this.vy < -7) {
          this.model.kick(-3.2);
          fx.dust(this.x, ground, this.z, 12);
          if (this.isPlayer) { sound.land(); camShake(0.4); }
        } else this.model.kick(-1);
        this.vy = 0;
      }
    }
    this.rampH = rh; this.groundY = ground;

    // --- boost pads
    for (const b of track.boosts) {
      const d = track.sDelta(b.s, this.s);
      if (Math.abs(d) < b.len / 2 && Math.abs(this.lat - b.lat) < b.halfW && this.boostT < 1.0) {
        this.boostT = 1.7;
        if (this.isPlayer) { sound.boost(); toast('ZOOM!'); camShake(0.2); }
      }
    }

    // --- pitch follows hills and flight
    const slope = proj.slope + (rh > 0 ? 1.7 / 9 : 0);
    const tp = this.airborne ? -Math.atan2(this.vy, Math.max(this.speed, 6)) * 0.6 : -Math.atan(slope);
    this.pitch = damp(this.pitch, tp, this.airborne ? 4 : 14, dt);

    // breadcrumbs for train carriages
    if (this.cars.length) {
      const lc = this.crumbs[this.crumbs.length - 1];
      if ((this.x - lc.x) ** 2 + (this.z - lc.z) ** 2 > 0.25) {
        this.crumbs.push({ x: this.x, y: this.y, z: this.z });
        if (this.crumbs.length > 80) this.crumbs.shift();
      }
    }
    this.sync(dt);
    this.emit(dt);
  }

  sync(dt) {
    const m = this.model;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.set(0, this.heading, 0);
    m.tilt.rotation.x = this.pitch;
    m.update(dt, T, { speed: this.speed, steer: this.steerVis, boost: this.boostT > 0, honk: this.honk, look: this.steerVis });
    m.root.updateMatrixWorld(true);
    if (this.cars.length) this.placeCarriages(dt);
  }

  placeCarriages(dt) {
    const pts = this.crumbs;
    const at = (dist) => {
      let acc = 0, px = this.x, py = this.y, pz = this.z;
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        const seg = Math.hypot(p.x - px, p.z - pz);
        if (acc + seg >= dist && seg > 1e-5) {
          const f = (dist - acc) / seg;
          return { x: lerp(px, p.x, f), y: lerp(py, p.y, f), z: lerp(pz, p.z, f) };
        }
        acc += seg; px = p.x; py = p.y; pz = p.z;
      }
      return { x: px, y: py, z: pz };
    };
    this.cars.forEach((c, i) => {
      const D = 4.75 + i * 4.4;
      const f = at(D - 1.3), r = at(D + 1.3);
      c.root.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
      c.root.rotation.set(0, Math.atan2(f.x - r.x, f.z - r.z), 0);
      c.tilt.rotation.x = -Math.atan2(f.y - r.y, Math.hypot(f.x - r.x, f.z - r.z));
      c.update(dt, T, { speed: this.speed, steer: 0, boost: false, honk: 0 });
    });
  }

  emit(dt) {
    const m = this.model;
    this.puffT -= dt;
    if (this.puffT > 0) return;
    const id = this.def.id;
    const boosting = this.boostT > 0;
    if (m.exhausts.length) {
      const train = id === 'chugga';
      this.puffT = train ? Math.max(0.07, 0.2 - this.speed * 0.004) : boosting ? 0.08 : 0.3;
      const keep = this.speed * 0.8;
      const bvx = Math.sin(this.heading) * keep, bvz = Math.cos(this.heading) * keep;
      for (const e of m.exhausts) {
        tmpV.copy(e); m.body.localToWorld(tmpV);
        fx.puff(tmpV.x, tmpV.y, tmpV.z, train ? '#ffffff' : '#e4e8ef', train ? 0.7 : 0.28, train ? 3.2 : 3, bvx, bvz);
      }
    } else this.puffT = boosting ? 0.06 : 0.5;
    if (boosting) {
      for (const f of m.flames) {
        tmpV.copy(f.position); tmpV.z -= 0.6; m.body.localToWorld(tmpV);
        fx.burst(tmpV.x, tmpV.y, tmpV.z, 2, 3, ['#ffd23f', '#ff7a1c', '#ffffff'], 0.16, 0.4);
      }
    }
  }
}

// ---------------------------------------------------------------- race setup
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function clearRacers() {
  for (const r of racers) { scene.remove(r.model.root); for (const c of r.cars) scene.remove(c.root); }
  racers = []; player = null;
}

function setupRace(playerDef) {
  clearRacers();
  const L = track.length;
  const others = shuffle(VEHICLES.filter((v) => v !== playerDef)).slice(0, playerDef ? 5 : 6);
  // trains go to the back row so their carriages do not overlap other cars
  others.sort((a, b) => (a.id === 'chugga') - (b.id === 'chugga'));
  const front = [[L - 6, -3.4], [L - 6, 3.4], [L - 14, -3.4], [L - 14, 3.4]];
  const back = [[L - 23, 3.4], [L - 23, -3.4]];
  if (playerDef) {
    player = new Racer(playerDef, true);
    player.place(...back[0]);
    racers.push(player);
  }
  const slots = playerDef ? [...front, back[1]] : [...front, ...back];
  const lanes = shuffle([-4.6, -2.2, 0, 2.2, 4.6, 1]);
  others.forEach((def, i) => {
    const r = new Racer(def, false);
    r.place(...slots[i]);
    r.laneBase = lanes[i % lanes.length];
    r.skill = rnd(0.88, 0.97);
    racers.push(r);
  });
  finishCount = 0; starCount = 0; boostCD = 0;
  stars.reset(); fx.clear();
  world.startLights.set(0);
  buildProgressDots();
}

// ---------------------------------------------------------------- race loop
function readSteer() {
  let s = 0;
  if (input.btnL || input.keyL) s -= 1;
  if (input.btnR || input.keyR) s += 1;
  for (const v of input.touch.values()) s += v;
  return clamp(s, -1, 1);
}

function updateRacers(dt) {
  const finalLap = player && player.lap >= laps;
  for (const r of racers) {
    let ctl;
    if (state.mode === 'countdown') ctl = { frozen: true };
    else if (r.isPlayer && !r.finished) ctl = { steer: readSteer(), auto: false };
    else {
      let mul = r.skill;
      if (player && !r.isPlayer) {
        if (!player.finished) {
          const gap = r.progress - player.progress;
          if (gap > 0) mul *= 1 - clamp(gap / 70, 0, 0.32) - (finalLap ? clamp(gap / 25, 0, 0.35) : 0);
          else mul *= 1 + clamp(-gap / 100, 0, 0.1);
          // home stretch: little drivers get to zoom past for an exciting finish
          if (finalLap && player.s > track.length * 0.5 && gap > -14) mul *= 0.7;
        }
      } else if (!player) mul *= 1 + Math.sin(T * 0.3 + r.lanePhase) * 0.05;
      if (r.finished) mul = Math.min(mul, 0.6);
      ctl = { auto: true, speedMul: mul };
    }
    r.update(dt, ctl);
  }
  collide();
  if (state.mode === 'race' || state.mode === 'finish') {
    for (const r of racers) {
      if (!r.finished && r.lap > laps) {
        r.finished = true; r.order = ++finishCount;
        if (r.isPlayer) onPlayerFinish();
      }
    }
  }
}

function collide() {
  const R = 2.3;
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
    const a = racers[i], b = racers[j];
    if (Math.abs(a.y - b.y) > 2) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
    if (d2 >= R * R || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, push = (R - d) / 2;
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
    const aBehind = Math.sin(a.heading) * nx + Math.cos(a.heading) * nz > 0;
    if (aBehind) { a.speed *= 0.985; b.speed = Math.min(b.speed + 0.4, BOOST_SPEED); } else { b.speed *= 0.985; a.speed = Math.min(a.speed + 0.4, BOOST_SPEED); }
    if ((a.isPlayer || b.isPlayer) && a.bumpCD <= 0 && b.bumpCD <= 0) {
      a.bumpCD = b.bumpCD = 0.7;
      a.model.kick(2); b.model.kick(2);
      sound.bump();
      const o = a.isPlayer ? b : a;
      o.honk = 1;
      fx.burst((a.x + b.x) / 2, (a.y + b.y) / 2 + 1.2, (a.z + b.z) / 2, 10, 5, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.2);
      if (Math.random() < 0.5) toast(pickOne(['BOING!', 'BONK!', 'BUMP!']));
    }
  }
}

function collectStars(dt) {
  if (!player || player.finished) return;
  player.comboT -= dt;
  if (player.comboT < 0) player.combo = 0;
  const got = stars.collect(player.x, player.y + 1.1, player.z, player.s, 3.0);
  for (const st of got) {
    starCount++; player.combo++; player.comboT = 1.4;
    sound.star(player.combo);
    fx.burst(st.x, st.y, st.z, 12, 6);
    const el = $('starCount');
    el.textContent = '⭐ ' + starCount;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    if (starCount % 10 === 0) { toast(`${starCount} STARS!`); sound.say(`${starCount} stars!`, { interrupt: false }); }
  }
}

let lastLap = 0;
function checkLaps() {
  if (!player) return;
  if (player.lap !== lastLap) {
    if (player.lap > lastLap && player.lap >= 2 && player.lap <= laps) {
      const last_ = player.lap === laps;
      toast(last_ ? 'LAST LAP!' : `LAP ${player.lap}!`);
      sound.lap();
      sound.say(last_ ? 'Last lap! Go go go!' : `Lap ${player.lap}!`);
      stars.reset();
    }
    lastLap = player.lap;
  }
}

function onPlayerFinish() {
  state.mode = 'finish'; state.finishT = 0;
  const place = player.order;
  sound.fanfare();
  world.crowd.setExcite(1);
  const words = ['', 'You win! Hooray!', 'Second place! Great driving!', 'Third place! Well done!', 'Fourth place! Super job!', 'Fifth place! Good racing!', 'You finished! Hooray!'];
  setTimeout(() => sound.say(words[place] || words[6]), 600);
  bigText(place === 1 ? 'WIN!' : 'FINISH!', 'go');
  $('trophy').textContent = place === 1 ? '🏆' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🎖️';
  $('finishText').textContent = place === 1 ? 'YOU WIN!' : `${place}${ord(place)} PLACE!`;
  $('finishStars').textContent = `⭐ × ${starCount}`;
  fx.confettiPop(player.x, player.y + 2, player.z, 80);
  setTimeout(() => { if (state.mode === 'finish') showScreen('finish'); }, 1800);
  releaseWake();
}

const ord = (n) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

// ---------------------------------------------------------------- cameras
const cam = { heading: 0, shake: 0, dir: { t: 0, shot: 0, target: null, h: 0 }, orbit: 0, look: new THREE.Vector3() };
function camShake(v) { cam.shake = Math.max(cam.shake, v); }

function setCam(px, py, pz, lx, ly, lz, dt, k = 0) {
  const minY = world.heightAt(px, pz) + 1.2;
  py = Math.max(py, minY);
  if (k > 0) {
    camera.position.set(damp(camera.position.x, px, k, dt), damp(camera.position.y, py, k, dt), damp(camera.position.z, pz, k, dt));
    cam.look.set(damp(cam.look.x, lx, k, dt), damp(cam.look.y, ly, k, dt), damp(cam.look.z, lz, k, dt));
  } else { camera.position.set(px, py, pz); cam.look.set(lx, ly, lz); }
  if (cam.shake > 0) {
    const s = cam.shake * 0.6;
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s;
    cam.shake = Math.max(0, cam.shake - dt * 1.5);
  }
  camera.lookAt(cam.look);
}

function chaseCam(dt, r, k = 0) {
  let dist = (r.def.camDist || 9.8) * (innerWidth / innerHeight < 1 ? 1.25 : 1);
  let h = (r.def.id === 'stompy' ? 5.2 : 4.4);
  cam.heading = dampAngle(cam.heading, r.heading, 4.5, dt);
  const fx_ = Math.sin(cam.heading), fz_ = Math.cos(cam.heading);
  let block = 0;
  const test = (x, z) => {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * fx_ + dz * fz_;
    if (along > -1.5 || along < -(dist + 2.5)) return;
    const side = Math.abs(-dx * fz_ + dz * fx_);
    if (side < 3.2) block = Math.max(block, 1 - side / 3.2);
  };
  for (const o of racers) {
    if (o === r) continue;
    test(o.x, o.z);
    for (const c of o.cars) test(c.root.position.x, c.root.position.z);
  }
  cam.lift = damp(cam.lift || 0, Math.min(1, block * 1.6), 2.5, dt);
  h += cam.lift * 3.2; dist -= cam.lift * 1.5;
  const baseY = r.airborne ? lerp(r.groundY, r.y, 0.55) : r.y;
  cam.y = damp(cam.y ?? baseY, baseY, r.airborne ? 5 : 12, dt);
  setCam(r.x - fx_ * dist, cam.y + h, r.z - fz_ * dist, r.x + fx_ * 5, cam.y + 0.5, r.z + fz_ * 5, dt, k);
  const targetFov = baseFov() + Math.min(r.speed, 50) * 0.22 + (r.boostT > 0 ? 9 : 0);
  camera.fov = damp(camera.fov, targetFov, 3, dt);
  camera.updateProjectionMatrix();
}

function attractCam(dt) {
  const d = cam.dir;
  d.t -= dt;
  if (d.t <= 0 || !d.target) {
    d.t = 4.8; d.shot = (d.shot + 1) % 4;
    d.target = pickOne(racers); d.h = d.target.heading;
  }
  const r = d.target;
  d.h = dampAngle(d.h, r.heading, 3, dt);
  const fx_ = Math.sin(d.h), fz_ = Math.cos(d.h), rx = -Math.cos(d.h), rz = Math.sin(d.h);
  camera.fov = baseFov(); camera.updateProjectionMatrix();
  if (d.shot === 0) { cam.heading = d.h; chaseCam(dt, r); return; }
  if (d.shot === 1) setCam(r.x + fx_ * 7.5 + rx * 1.8, r.y + 2.0, r.z + fz_ * 7.5 + rz * 1.8, r.x, r.y + 1.3, r.z, dt);
  else if (d.shot === 2) setCam(r.x + rx * 8 + fx_ * 3, r.y + 1.9, r.z + rz * 8 + fz_ * 3, r.x + fx_, r.y + 1.1, r.z + fz_, dt);
  else setCam(r.x - fx_ * 18 - rx * 6, r.y + 13, r.z - fz_ * 18 - rz * 6, r.x + fx_ * 10, r.y, r.z + fz_ * 10, dt);
}

function countdownCam(dt) {
  const r = player;
  const e = smoothstep(0, 1, clamp((state.countT - 0.2) / 3.4, 0, 1));
  const fx_ = Math.sin(r.heading), fz_ = Math.cos(r.heading), rx = -Math.cos(r.heading), rz = Math.sin(r.heading);
  const dist = (r.def.camDist || 9.8) * (innerWidth / innerHeight < 1 ? 1.25 : 1);
  const arc = Math.sin(e * Math.PI);
  const a = { x: r.x + fx_ * 7.5, y: r.y + 1.8, z: r.z + fz_ * 7.5 };
  const b = { x: r.x - fx_ * dist, y: r.y + 4.4, z: r.z - fz_ * dist };
  setCam(lerp(a.x, b.x, e) + rx * arc * 9, lerp(a.y, b.y, e) + arc * 2.5, lerp(a.z, b.z, e) + rz * arc * 9,
    lerp(r.x, r.x + fx_ * 5, e), r.y + lerp(1.2, 0.5, e), lerp(r.z, r.z + fz_ * 5, e), dt);
  cam.heading = r.heading; cam.y = r.y;
  camera.fov = baseFov(); camera.updateProjectionMatrix();
}

function orbitCam(dt, r) {
  cam.orbit += dt * 0.35;
  const a = r.heading + Math.PI * 0.75 + cam.orbit;
  setCam(r.x + Math.sin(a) * 11, r.y + 4.2, r.z + Math.cos(a) * 11, r.x, r.y + 1.4, r.z, dt, 3);
  camera.fov = damp(camera.fov, baseFov(), 2, dt); camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- showroom (vehicle picker)
const show = { scene: null, cam: null, slot: null, table: null, model: null, popT: 1, hopY: 0, hopV: 0, bulbs: null };
function buildShowroom() {
  const s = new THREE.Scene();
  s.add(makeSky(300, { top: '#5ab4ff', mid: '#c4e9ff', bottom: '#ffe8a8', sun: '#fff1c4' }));
  s.environment = scene.environment;
  s.environmentIntensity = 0.8;
  s.add(new THREE.HemisphereLight('#ffffff', '#ffcf9a', 1.1));
  const key = new THREE.DirectionalLight('#fff3df', 2.6);
  key.position.set(5, 11, 8); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
  s.add(key);
  const rim = new THREE.DirectionalLight('#cfe6ff', 1.3); rim.position.set(-7, 5, -9); s.add(rim);
  const floorTex = TX.decal(512, 512, (g) => {
    const grd = g.createRadialGradient(256, 256, 40, 256, 256, 256);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.5, '#ffe6f4'); grd.addColorStop(1, '#ffd88a');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 160;
      TX.star(g, 256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 7, 3);
      g.fillStyle = ['#ffd23f', '#ff7ad9', '#3fb8ff', '#59d65a'][i % 4]; g.fill();
    }
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  s.add(floor);
  const table = new THREE.Group();
  const top = TX.turntableTexture();
  const tm = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.45, 64), [
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ map: top, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: '#ffffff' }),
  ]);
  tm.position.y = 0.225; tm.receiveShadow = true; tm.castShadow = true;
  table.add(tm);
  s.add(table);
  const slot = new THREE.Group(); slot.position.y = 0.45; table.add(slot);
  // chasing bulbs around the turntable
  const n = 32;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    o.position.set(Math.cos(a) * 4.45, 0.3, Math.sin(a) * 4.45); o.updateMatrix();
    bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color('#fff'));
  }
  s.add(bulbs);
  // floating balloons
  const bal = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshStandardMaterial({ roughness: 0.15 }), 12);
  const bcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff'];
  const balls = [];
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI * 0.95 + (i / 11) * Math.PI * 0.9;
    balls.push({ x: Math.cos(a) * rnd(11, 16), y: rnd(2, 7), z: Math.sin(a) * rnd(9, 14) - 2, ph: rnd(0, 6) });
    bal.setColorAt(i, new THREE.Color(bcols[i % bcols.length]));
  }
  s.add(bal);
  const cam_ = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 800);
  Object.assign(show, { scene: s, cam: cam_, slot, table, bulbs, balloons: bal, balls });
}

function placeShowModel(def, animate = true) {
  const m = getModel(def);
  if (show.model && show.model !== m) show.slot.remove(show.model.root);
  m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0); m.tilt.rotation.set(0, 0, 0);
  const sc = def.len > 5 ? 4.6 / def.len : 1;
  m.root.scale.setScalar(sc);
  show.slot.add(m.root);
  show.model = m;
  if (animate) { show.popT = 0; show.hopV = 6; m.kick(2.5); }
}

function showroomCam() {
  const portrait = innerWidth / innerHeight < 1;
  const d = portrait ? 17 : 12.5;
  show.cam.position.set(0, portrait ? 5.5 : 3.6, d);
  show.cam.lookAt(0, portrait ? 0.2 : 0.9, 0);
  show.cam.fov = portrait ? 44 : 36;
  show.cam.updateProjectionMatrix();
}

function updateShowroom(dt) {
  show.table.rotation.y += dt * 0.45;
  show.popT = Math.min(1, show.popT + dt * 2.4);
  const s = 0.3 + 0.7 * easeOutBack(show.popT);
  show.hopV -= 30 * dt; show.hopY = Math.max(0, show.hopY + show.hopV * dt);
  if (show.hopY === 0 && show.hopV < 0) show.hopV = 0;
  show.slot.scale.setScalar(s);
  show.slot.position.y = 0.45 + show.hopY;
  if (show.model) {
    show.honk = Math.max(0, (show.honk || 0) - dt * 2);
    show.model.update(dt, T, { speed: 0, steer: Math.sin(T * 0.8) * 0.3, look: Math.sin(T * 0.6) * 0.5, honk: show.honk });
  }
  const n = show.bulbs.count, c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.setHSL(((i / n) + T * 0.25) % 1, 0.9, (Math.floor(T * 8) + i) % 3 === 0 ? 0.85 : 0.55);
    show.bulbs.setColorAt(i, c);
  }
  show.bulbs.instanceColor.needsUpdate = true;
  const o = new THREE.Object3D();
  show.balls.forEach((b, i) => {
    o.position.set(b.x, b.y + Math.sin(T + b.ph) * 0.5, b.z);
    o.scale.set(0.9, 1.1, 0.9); o.updateMatrix(); show.balloons.setMatrixAt(i, o.matrix);
  });
  show.balloons.instanceMatrix.needsUpdate = true;
}

function makeThumbs() {
  const W = 320, H = 240;
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  show.cam.aspect = W / H;
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const g = c2.getContext('2d');
  const box = $('thumbs');
  box.innerHTML = '';
  VEHICLES.forEach((def, i) => {
    placeShowModel(def, false);
    show.slot.scale.setScalar(1);
    show.table.rotation.y = -0.65;
    show.model.update(0.016, 1, { speed: 0, steer: 0, look: 0 });
    const tall = def.id === 'stompy' || def.id === 'sprinkles' ? 0.5 : 0;
    show.cam.position.set(0, 3.2 + tall, 9.8 + tall * 1.5);
    show.cam.fov = 34; show.cam.updateProjectionMatrix();
    show.cam.lookAt(0, 1.25 + tall, 0);
    renderer.render(show.scene, show.cam);
    g.clearRect(0, 0, W, H);
    g.drawImage(renderer.domElement, 0, 0, W, H);
    const b = document.createElement('button');
    b.innerHTML = `<img alt="${def.name}" src="${c2.toDataURL('image/jpeg', 0.86)}">`;
    b.addEventListener('click', () => { sound.init(); selectCar(i); });
    box.appendChild(b);
  });
  onResize();
}

function selectCar(i, speak = true) {
  selIdx = (i + VEHICLES.length) % VEHICLES.length;
  storage.set('car', selIdx);
  const def = VEHICLES[selIdx];
  placeShowModel(def);
  const nm = $('carName');
  nm.textContent = def.name;
  nm.style.setProperty('--c', def.color);
  nm.classList.remove('pop'); void nm.offsetWidth; nm.classList.add('pop');
  [...$('thumbs').children].forEach((b, k) => b.classList.toggle('sel', k === selIdx));
  $('thumbs').children[selIdx]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  if (speak) {
    sound.horn(def.horn, 0.8);
    show.honk = 1;
    setTimeout(() => sound.say(def.say), 250);
  }
}

// ---------------------------------------------------------------- UI helpers
function showScreen(id) {
  for (const s of ['loading', 'title', 'select', 'hud', 'finish']) $(s).classList.toggle('on', s === id);
}
function bigText(text, cls = '') {
  const el = $('big').firstElementChild;
  el.className = cls; el.textContent = text;
  void el.offsetWidth; el.classList.add('anim');
}
let toastTimer = 0;
function toast(text) {
  const el = $('toast').firstElementChild;
  el.className = ''; el.textContent = text; void el.offsetWidth; el.className = 'anim';
  clearTimeout(toastTimer);
}

function buildLogo() {
  const txt = 'NEEDFUL SPEED';
  const cols = ['#ff4f7b', '#ffd23f', '#4fd65a', '#3fb8ff', '#a066ff', '#ff9a3c'];
  let i = 0;
  $('logoText').innerHTML = txt.split(' ').map((w) => `<span class="word">${[...w].map((ch) => { const k = i++; return `<span style="--c:${cols[k % cols.length]};--i:${k}">${ch}</span>`; }).join('')}</span>`).join(' ');
}

function buildProgressDots() {
  const bar = $('progress');
  bar.querySelectorAll('.dot').forEach((d) => d.remove());
  for (const r of racers) {
    const d = document.createElement('span');
    d.className = 'dot' + (r.isPlayer ? ' me' : '');
    d.textContent = r.def.emoji;
    r.dot = d;
    bar.appendChild(d);
  }
}

let hudAcc = 0;
function updateHud(dt) {
  hudAcc += dt;
  if (hudAcc < 0.1 || !player) return;
  hudAcc = 0;
  const L = track.length;
  const order = [...racers].sort((a, b) => (a.finished && b.finished ? a.order - b.order : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
  const place = order.indexOf(player) + 1;
  $('pos').innerHTML = `${place}<small>${ord(place)}</small>`;
  $('lap').textContent = `🏁 ${clamp(player.lap, 1, laps)}/${laps}`;
  for (const r of racers) {
    const f = r.finished ? 1 : clamp((r.progress - L) / (laps * L), 0, 1);
    r.dot.style.left = (f * 100).toFixed(2) + '%';
  }
  const p = clamp(1 - boostCD / BOOST_COOLDOWN, 0, 1);
  $('boost').style.setProperty('--p', (p * 100).toFixed(0) + '%');
  $('boost').classList.toggle('cool', p < 1);
}

// ---------------------------------------------------------------- flow
function goTitle() {
  state.mode = 'title';
  setupRace(null);
  for (const r of racers) r.speed = 20;
  state.mode = 'title';
  cam.dir.t = 0;
  sound.engine(0, false, false);
  world.crowd.setExcite(0.3);
  showScreen('title');
}

function goSelect() {
  state.mode = 'select';
  clearRacers();
  showroomCam();
  selectCar(selIdx, false);
  sound.engine(0, false, false);
  showScreen('select');
  updateLapButtons();
}

function startRace() {
  const def = VEHICLES[selIdx];
  setupRace(def);
  sound.setEngineKind(def.horn);
  $('honk').textContent = def.emoji;
  state.mode = 'countdown'; state.countT = 0; state.lastCount = -1;
  lastLap = 0;
  camera.fov = baseFov();
  showScreen('hud');
  $('starCount').textContent = '⭐ 0';
  world.crowd.setExcite(0.8);
  keepAwake();
}

function updateCountdown(dt) {
  state.countT += dt;
  const steps = [[0.6, 'Ready?'], [1.5, '3'], [2.5, '2'], [3.5, '1'], [4.5, 'GO!']];
  let k = -1;
  for (let i = 0; i < steps.length; i++) if (state.countT >= steps[i][0]) k = i;
  if (k !== state.lastCount && k >= 0) {
    state.lastCount = k;
    const txt = steps[k][1];
    if (k === 0) { bigText('Ready?', ''); sound.say('Ready?'); }
    else if (k < 4) { bigText(txt); sound.beep(false); world.startLights.set(k); sound.say(txt, { rate: 1.1 }); }
    else {
      bigText('GO!', 'go'); sound.beep(true); world.startLights.set(4); sound.say('Go!', { pitch: 1.6 });
      state.mode = 'race'; state.raceT = 0;
    }
  }
}

// ---------------------------------------------------------------- input
const input = { btnL: false, btnR: false, keyL: false, keyR: false, touch: new Map() };
function holdButton(el, on, off) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add('down'); on(); });
  const end = () => { el.classList.remove('down'); off && off(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}

function playerHonk() {
  if (!player || player.honkCD > 0) return;
  player.honkCD = 0.7; player.honk = 1;
  sound.horn(player.def.horn);
  player.hop(5.2);
  player.model.kick(2);
  fx.burst(player.x, player.y + 3, player.z, 8, 4, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.18);
  const near = racers.filter((r) => !r.isPlayer && Math.hypot(r.x - player.x, r.z - player.z) < 45);
  if (near.length && Math.random() < 0.75) {
    setTimeout(() => {
      const r = pickOne(near);
      if (!r || !racers.includes(r)) return;
      r.honk = 1; r.hop(4); sound.horn(r.def.horn, 0.4);
    }, 750);
  }
}

function playerBoost() {
  if (!player || boostCD > 0 || state.mode !== 'race' || player.finished) return;
  player.boostT = 2.3; boostCD = BOOST_COOLDOWN;
  sound.boost(); toast('BOOST!'); camShake(0.3);
  player.model.kick(1.5);
}

function bindInput() {
  holdButton($('leftBtn'), () => (input.btnL = true), () => (input.btnL = false));
  holdButton($('rightBtn'), () => (input.btnR = true), () => (input.btnR = false));
  holdButton($('honk'), playerHonk);
  holdButton($('boost'), playerBoost);
  // touch anywhere on the road: left half steers left, right half steers right
  const cv = $('game');
  cv.addEventListener('pointerdown', (e) => {
    if (state.mode === 'select') {
      sound.init();
      show.honk = 1; show.hopV = 7; show.model?.kick(3);
      sound.horn(VEHICLES[selIdx].horn, 0.8);
      return;
    }
    if (state.mode !== 'race' && state.mode !== 'countdown') return;
    input.touch.set(e.pointerId, e.clientX < innerWidth / 2 ? -1 : 1);
  });
  const lift = (e) => input.touch.delete(e.pointerId);
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('pointerleave', lift);
  cv.addEventListener('pointermove', (e) => { if (input.touch.has(e.pointerId)) input.touch.set(e.pointerId, e.clientX < innerWidth / 2 ? -1 : 1); });

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') input.keyL = true;
    if (k === 'arrowright' || k === 'd') input.keyR = true;
    if (e.repeat) return;
    if (k === ' ' || k === 'h') { e.preventDefault(); if (state.mode === 'select') $('goBtn').click(); else playerHonk(); }
    if (k === 'arrowup' || k === 'w' || k === 'shift' || k === 'b') playerBoost();
    if (state.mode === 'select' && k === 'arrowleft') selectCar(selIdx - 1);
    if (state.mode === 'select' && k === 'arrowright') selectCar(selIdx + 1);
    if (k === 'enter') {
      if (state.mode === 'title') $('playBtn').click();
      else if (state.mode === 'select') $('goBtn').click();
    }
    if (k === 'escape' && (state.mode === 'race' || state.mode === 'countdown' || state.mode === 'finish')) goSelect();
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') input.keyL = false;
    if (k === 'arrowright' || k === 'd') input.keyR = false;
  });
  addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  $('playBtn').addEventListener('click', async () => {
    sound.init(); sound.pop();
    goFullscreen();
    goSelect();
    setTimeout(() => sound.say('Pick your car!'), 200);
  });
  $('prevBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx - 1); });
  $('nextBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx + 1); });
  $('goBtn').addEventListener('click', () => { sound.init(); sound.pop(); startRace(); });
  $('againBtn').addEventListener('click', () => { sound.pop(); startRace(); });
  $('carsBtn').addEventListener('click', () => { sound.pop(); goSelect(); });
  for (const id of ['musicBtn', 'musicBtn2', 'muteBtnHud']) $(id).addEventListener('click', () => { sound.init(); sound.setMusic(!sound.musicOn); syncToggles(); });
  $('voiceBtn').addEventListener('click', () => { sound.setVoice(!sound.voiceOn); syncToggles(); if (sound.voiceOn) sound.say('Hello!'); });
  document.querySelectorAll('.laps button').forEach((b) => b.addEventListener('click', () => { laps = +b.dataset.l; storage.set('laps', laps); updateLapButtons(); sound.pop(); }));

  // hold the home button for a second to leave the race (toddler-proof)
  const home = $('home'), ring = home.querySelector('circle');
  let holdStart = 0, holdRaf = 0;
  const tick = () => {
    const p = clamp((performance.now() - holdStart) / 1000, 0, 1);
    ring.style.strokeDashoffset = String(100 - p * 100);
    if (p >= 1) { cancel(); goSelect(); return; }
    holdRaf = requestAnimationFrame(tick);
  };
  const cancel = () => { cancelAnimationFrame(holdRaf); ring.style.strokeDashoffset = '100'; };
  home.addEventListener('pointerdown', (e) => {
    e.preventDefault(); holdStart = performance.now(); tick();
    $('holdHint').classList.add('on'); setTimeout(() => $('holdHint').classList.remove('on'), 1600);
  });
  home.addEventListener('pointerup', cancel); home.addEventListener('pointerleave', cancel); home.addEventListener('pointercancel', cancel);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { paused = true; sound.suspend(); }
    else { paused = false; last = performance.now(); sound.resume(); if (state.mode === 'race' || state.mode === 'countdown') keepAwake(); }
  });

  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('installBtn').style.display = 'grid'; });
  $('installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch { /* ignore */ } deferred = null; $('installBtn').style.display = 'none'; });
}

function syncToggles() {
  for (const id of ['musicBtn', 'musicBtn2', 'muteBtnHud']) $(id).style.opacity = sound.musicOn ? '1' : '0.45';
  $('voiceBtn').style.opacity = sound.voiceOn ? '1' : '0.45';
}
function updateLapButtons() { document.querySelectorAll('.laps button').forEach((b) => b.classList.toggle('sel', +b.dataset.l === laps)); }

async function goFullscreen() {
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  if (standalone || !mobile) return;
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* not supported */ }
}
let wakeLock = null;
async function keepAwake() { try { if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ignore */ } }
function releaseWake() { try { wakeLock?.release(); } catch { /* ignore */ } wakeLock = null; }

// ---------------------------------------------------------------- main loop
let ftAcc = 0, ftN = 0, ftT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (paused) return;
  dt = Math.min(dt, 1 / 20);
  T += dt;
  // adaptive resolution for slower tablets
  ftAcc += dt; ftN++; ftT += dt;
  if (ftT > 4) {
    if (ftAcc / ftN > 0.027 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); onResize(); }
    ftAcc = ftN = ftT = 0;
  }

  update(dt);
  render();
}

function render() {
  if (state.mode === 'select') renderer.render(show.scene, show.cam);
  else if (state.mode !== 'loading') renderer.render(scene, camera);
}

function update(dt) {
  if (state.mode === 'select') { updateShowroom(dt); return; }
  if (state.mode === 'loading') return;

  if (state.mode === 'countdown') updateCountdown(dt);
  updateRacers(dt);
  if (state.mode === 'race' || state.mode === 'finish') {
    collectStars(dt);
    checkLaps();
    boostCD = Math.max(0, boostCD - dt);
    state.raceT += dt;
    if (state.raceT > 3.5 && state.raceT - dt <= 3.5) world.startLights.set(0);
  }
  stars.update(dt, T);
  fx.update(dt, camera.position);

  if (state.mode === 'title') attractCam(dt);
  else if (state.mode === 'countdown') countdownCam(dt);
  else if (state.mode === 'race') chaseCam(dt, player);
  else if (state.mode === 'finish') {
    state.finishT += dt;
    orbitCam(dt, player);
    if (state.finishT < 6 && Math.random() < dt * 3) {
      fx.firework(player.x + rnd(-25, 25), player.y + rnd(14, 26), player.z + rnd(-25, 25));
      if (Math.random() < 0.5) sound.thump();
    }
    if (state.finishT < 3 && Math.random() < dt * 4) fx.confettiRain(player.x, player.y + 10, player.z, 12, 16);
  }

  if (player) {
    const boosting = player.boostT > 0;
    const rear = player.model.flames[0];
    let rxp = player.x - Math.sin(player.heading) * 2.2, rzp = player.z - Math.cos(player.heading) * 2.2;
    if (rear) { tmpV.set(0, 0.1, rear.position.z); player.model.root.localToWorld(tmpV); rxp = tmpV.x; rzp = tmpV.z; }
    trail.update(dt, boosting && state.mode === 'race', rxp, player.y + 0.15, rzp, player.heading);
    if (boosting && state.mode === 'race') {
      const f = [Math.sin(player.heading), Math.cos(player.heading)];
      for (let i = 0; i < 2; i++) {
        const a = rnd(-1, 1) * 7, d = rnd(12, 30);
        fx.speedStreak(player.x + f[0] * d - f[1] * a, player.y + rnd(0.5, 5), player.z + f[1] * d + f[0] * a, -f[0] * 70, 0, -f[1] * 70);
      }
    }
    sound.engine(player.speed, boosting, state.mode === 'race' || state.mode === 'countdown');
    updateHud(dt);
  }

  const focus = player || cam.dir.target || racers[0];
  world.update(dt, T, camera, focus ? { x: focus.x, y: focus.y, z: focus.z } : null);
}

// ---------------------------------------------------------------- boot
async function boot() {
  buildLogo();
  setLoad(5, 'Pumping up the tyres…');
  try { await Promise.race([document.fonts.load('700 40px Fredoka'), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignore */ }
  await nextFrame();
  initRenderer();
  setLoad(18, 'Painting the sky…');
  await nextFrame();
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.85;
  setLoad(30, 'Growing trees and flowers…');
  await nextFrame();
  world = buildWorld(renderer, scene, quality);
  track = world.track;
  stars = new Stars(scene, track);
  fx = makeFx(scene);
  trail = new RainbowTrail(scene);
  setLoad(60, 'Washing the cars…');
  await nextFrame();
  for (const def of VEHICLES) getModel(def);
  buildShowroom();
  setLoad(75, 'Saying cheese…');
  await nextFrame();
  makeThumbs();
  setLoad(88, 'Warming up engines…');
  await nextFrame();
  bindInput();
  syncToggles();
  goTitle();
  try { renderer.compile(scene, camera); renderer.compile(show.scene, show.cam); } catch { /* ignore */ }
  setLoad(100, 'Ready!');
  await nextFrame();
  last = performance.now();
  requestAnimationFrame(frame);

  // quick-start hooks (handy for testing and for "play again" links)
  const car = params.get('car');
  if (car) { const i = VEHICLES.findIndex((v) => v.id === car); if (i >= 0) selIdx = i; }
  if (params.has('select')) goSelect();
  if (params.has('go')) startRace();
  if (params.has('laps')) laps = clamp(+params.get('laps') || 3, 1, 9);

  try {
    if (!window.NS_NO_SW && !params.has('nosw') && location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support unavailable */ });
    }
  } catch { /* sandboxed frames may refuse service workers entirely */ }
}

// expose a tiny handle for debugging / automated checks
window.NS = {
  get state() { return state; }, get racers() { return racers; }, get player() { return player; },
  get track() { return track; }, get stars() { return starCount; }, sound, VEHICLES,
  startRace: (id) => { const i = VEHICLES.findIndex((v) => v.id === id); if (i >= 0) selIdx = i; startRace(); },
  goSelect, goTitle, honk: playerHonk, boost: playerBoost, input,
  // fast-forward the simulation (used by automated tests on slow software GPUs)
  sim(seconds, step = 1 / 60, draw = true) { for (let t = 0; t < seconds; t += step) { T += step; update(step); } if (draw) render(); },
  setLaps(n) { laps = n; },
  get world() { return world; }, get show() { return show; }, selectCar, get camera() { return camera; }, get renderer() { return renderer; }, get scene() { return scene; }, pause(v) { paused = v; }, render,
};

boot().catch((err) => {
  console.error(err);
  const el = $('loadErr');
  el.style.display = 'block';
  el.textContent = 'Oops! This device could not start the 3D engine. ' + (err && err.message ? err.message : '');
});
