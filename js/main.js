// Needful Speed — game flow, driving, AI, power-ups, cameras, UI.
import * as THREE from 'three';
import { buildWorld, HALF_W } from './world.js';
import { TIERS, TIMES, WEATHERS, U, atmosphere, makeEnvironment, makeSkyDome } from './gfx.js';
import { THEMES as BASE_THEMES } from './themes.js';
import { MORE_THEMES } from './themes2.js';
import { COURSES, loopPoints, randomCourse, drawMap } from './courses.js';
import { Stars, Gifts, Blocks, Balls, BalloonGates, CarWash, propSlots } from './props.js';
import { VEHICLES, buildVehicle } from './vehicles.js';
import { makeFx, RainbowTrail, Skids } from './particles.js';
import { Post } from './post.js';
import { Sound } from './audio.js';
import { beamTexture } from './ambient.js';
import { O, onOption, setOption, renderOptions, syncOptions } from './options.js';
import { PAINTS, FINISHES, HATS, TRAILS, applyPaint, setHat, buildWorkshop } from './garage.js';
import * as TX from './textures.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rnd, storage, smoothstep, isTouch, easeOutBack } from './util.js';

const THEMES = ['meadow', 'beach', 'dino', 'candy', 'toys', 'sea', 'snow', 'space'].map((id) => [...BASE_THEMES, ...MORE_THEMES].find((t) => t.id === id));
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- tuning
const BASE_SPEED = 30, BOOST_SPEED = 47, ACCEL = 15, GRAV = 32, TURN = 2.1, LAT_ACC = 46;
const WALL = HALF_W - 1.15;
const BOOST_COOLDOWN = 6;
// steering help: how strongly the car lines itself up with the road
const HELP = {
  lots: { centre: 1, turn: 2.4, idle: 3.2, max: 0.8 },
  some: { centre: 0.4, turn: 1.1, idle: 1.4, max: 1.0 },
  off: { centre: 0, turn: 0, idle: 0, max: 1.25 },
};
const REACH = 1.6; // how far a car "touches" things around it

const POWERS = {
  giant: { icon: '💪', name: 'SUPER BIG!', say: 'Super big!', dur: 7 },
  fly: { icon: '🎈', name: 'FLY!', say: 'Up, up and away!', dur: 5.5 },
  turbo: { icon: '🌈', name: 'RAINBOW TURBO!', say: 'Rainbow turbo!', dur: 3.5 },
  magnet: { icon: '🧲', name: 'STAR MAGNET!', say: 'Star magnet!', dur: 8 },
};

// ---------------------------------------------------------------- globals
let renderer, post, scene, camera, world, track, props, fx, trail, skids, blobTex;
const sound = new Sound();
const mobile = isTouch() && Math.min(screen.width, screen.height) < 900;
// graphics quality: 'auto' picks a tier and steps down if frames get slow
let gfxPick = params.get('q') || O.gfx;
let tier = TIERS[gfxPick] || TIERS[mobile ? 'medium' : 'high'];
let pixelRatio = Math.min(window.devicePixelRatio || 1, tier.pr);
for (const k of ['time', 'weather', 'camera', 'help', 'speed', 'level', 'controls']) if (params.get(k)) O[k] = params.get(k);
for (const k of ['rivals', 'laps']) if (params.has(k)) O[k] = +params.get(k);
if (params.has('mirror')) O.mirror = true;
const SPEEDS = { gentle: 0.7, zippy: 1, turbo: 1.24 };
let SPD = SPEEDS[O.speed] || 1;
// how each car has been decorated in the garage
const looks = storage.get('looks', {});
let trailId = storage.get('trail', 'rainbow');
const trailDef = () => TRAILS.find((t) => t.id === trailId) || TRAILS[0];
function dress(def) {
  const l = looks[def.id] || {};
  applyPaint(getModel(def), l.c || '', l.f || 'shiny');
  setHat(getModel(def), l.h || '');
}
const models = new Map();
const getModel = (def) => { if (!models.has(def.id)) models.set(def.id, buildVehicle(def)); return models.get(def.id); };

const state = { mode: 'loading', countT: 0, finishT: 0, raceT: 0 };
let racers = [], player = null, finishCount = 0, starCount = 0, boostCD = 0, power = null, tunnelSaid = false;
let laps = O.laps;
let selIdx = clamp(storage.get('car', 0), 0, VEHICLES.length - 1);
let worldIdx = Math.max(0, THEMES.findIndex((t) => t.id === storage.get('worldId', 'meadow')));
let courseIdx = Math.max(0, COURSES.findIndex((c) => c.id === (params.get('course') || storage.get('course', 'home'))));
let surpriseSeed = +(params.get('seed') || 0) || Math.floor(Math.random() * 1e6);
const coursePoints = (c, theme) => (c.loop ? loopPoints(c.loop) : c.id === 'surprise' ? randomCourse(surpriseSeed) : theme.track);
let loadedTheme = null, headlamp = null;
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
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !tier.post, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  post = new Post(renderer, tier);
  post.setSize(innerWidth, innerHeight, pixelRatio);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 4000);
  camera.position.set(0, 20, 40);
  addEventListener('resize', onResize);
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  post.setSize(w, h, pixelRatio);
  for (const c of [camera, show.cam]) { if (!c) continue; c.aspect = w / h; c.updateProjectionMatrix(); }
}
// pick a graphics quality ('auto' starts from a guess); scenery changes next time a world loads
function setGraphics(name) {
  gfxPick = name;
  applyTier(TIERS[name] || TIERS[mobile ? 'medium' : 'high']);
}
function applyTier(t) {
  tier = t;
  pixelRatio = Math.min(window.devicePixelRatio || 1, t.pr);
  post.setTier(t);
  onResize();
}
// frames too slow: shed the most expensive extras first
function stepDown() {
  if (post.aoOn || post.raysOn) { applyTier({ ...tier, ao: false, rays: false, samples: Math.min(2, tier.samples) }); return; }
  if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); onResize(); return; }
  if (post.enabled) { applyTier({ ...TIERS.low, pr: pixelRatio }); return; }
  if (pixelRatio > 0.7) { pixelRatio -= 0.15; onResize(); }
}
const baseFov = () => (innerWidth / innerHeight < 1 ? 78 : 60);

// ---------------------------------------------------------------- worlds
async function loadWorld(i, withScreen = true) {
  const theme = THEMES[i];
  worldIdx = i; storage.set('worldId', theme.id);
  const course = COURSES[courseIdx];
  const key = `${theme.id}|${course.id}${course.id === 'surprise' ? surpriseSeed : ''}|${O.time}|${O.weather}|${O.mirror}|${gfxPick === 'auto' ? 'auto' : tier.name}`;
  if (loadedTheme === key) return;
  if (withScreen) {
    showScreen('loading');
    setLoad(40, `Off to ${theme.name}! ${theme.emoji}`);
    await nextFrame(); await nextFrame();
  }
  clearRacers();
  if (world) world.dispose();
  scene.environment?.dispose();
  world = buildWorld(renderer, scene, theme, tier, { ...O, points: course.id === 'home' ? null : coursePoints(course, theme) });
  post.setLook(world.atm);
  // a real light for the player's headlamps, only where it is dark
  if (headlamp) { scene.remove(headlamp, headlamp.target); headlamp.dispose(); headlamp = null; }
  if (world.night && !theme.space) { headlamp = new THREE.SpotLight('#ffe8c0', 0, 70, 0.62, 0.7, 1.1); scene.add(headlamp, headlamp.target); }
  track = world.track;
  const slots = propSlots(track);
  const of = (k) => slots.filter((s) => s.kind === k);
  props = {
    stars: new Stars(world), gifts: new Gifts(world, of('gift')), blocks: new Blocks(world, of('blocks')),
    balls: new Balls(world, of('balls')), gates: new BalloonGates(world, of('balloons')), wash: new CarWash(world, of('wash')),
  };
  sound.setTune(theme.id);
  skids.clear(); fx.clear();
  loadedTheme = key;
  warmup(scene, camera);
  if (withScreen) { setLoad(90, `Off to ${theme.name}! ${theme.emoji}`); await nextFrame(); }
}

// compile shaders up front, for the HDR target the post-processing renders into
function warmup(sc, cm) {
  try {
    if (post.enabled) renderer.setRenderTarget(post.rt);
    renderer.compile(sc, cm);
  } catch { /* ignore */ }
  renderer.setRenderTarget(null);
}

const BEAM_ROWS = 7, BEAM_LEN = 17;
// ---------------------------------------------------------------- racer
class Racer {
  constructor(def, isPlayer) {
    this.def = def; this.isPlayer = isPlayer;
    this.model = getModel(def);
    this.cars = this.model.carriages || [];
    scene.add(this.model.root);
    for (const c of this.cars) scene.add(c.root);
    this.model.root.scale.setScalar(1);
    for (const c of this.cars) c.root.scale.setScalar(1);
    if (this.model._balloons) this.model._balloons.visible = false;
    this.crumbs = [];
    this.laneBase = 0; this.skill = 1;
    // soft contact shadows
    const mk = (w, l) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ map: blobTex, color: '#000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.geometry.rotateX(-Math.PI / 2);
      m.renderOrder = 1;
      scene.add(m);
      return m;
    };
    this.blob = mk(3.2, def.len + 1.0);
    this.carBlobs = this.cars.map(() => mk(3.0, 4.6));
    // headlight beams that lie on the road, after dark and in tunnels
    if (!world.theme.space) {
      const g = this.beamGeo = new THREE.PlaneGeometry(1, 1, 1, BEAM_ROWS);
      g.attributes.position.setUsage(THREE.DynamicDrawUsage);
      this.beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: beamTexture(), color: '#000', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, side: THREE.DoubleSide }));
      this.beam.frustumCulled = false; this.beam.renderOrder = 2; this.beamK = 0;
      scene.add(this.beam);
    }
  }
  dispose() {
    scene.remove(this.model.root);
    for (const c of this.cars) scene.remove(c.root);
    for (const b of [this.blob, ...this.carBlobs, ...(this.beam ? [this.beam] : [])]) { scene.remove(b); b.geometry.dispose(); b.material.dispose(); }
  }
  place(s, lat) {
    const p = track.pointAt(s, lat, {});
    Object.assign(this, {
      x: p.x, y: p.y, z: p.z, heading: p.ang, speed: 0, vy: 0, airborne: false, s: track.wrapS(s), lat, lap: 0,
      boostT: 0, honk: 0, honkCD: 0, steer: 0, steerVis: 0, pitch: 0, finished: false, order: 0, bumpCD: 0,
      puffT: Math.random() * 0.3, skidT: 0, rampH: 0, groundY: p.y, lanePhase: rnd(0, 6), combo: 0, comboT: 0, lastHeading: p.ang,
      giantT: 0, scale: 1, radius: REACH, flyT: 0, flyDur: 1, spin: 0, spinV: 0, honkAI: rnd(4, 12),
    });
    this.idx = track.nearest(this.x, this.z);
    this.crumbs.length = 0;
    for (let d = 24; d >= 0; d -= 0.5) { const q = track.pointAt(s - d, lat, {}); this.crumbs.push({ x: q.x, y: q.y, z: q.z }); }
    this.sync(0);
  }
  get progress() { return this.lap * track.length + this.s; }
  get flying() { return this.flyT > 0; }
  hop(v = 5.5) { if (!this.airborne && !this.flying) { this.airborne = true; this.vy = v; } }

  update(dt, ctl) {
    this.honk = Math.max(0, this.honk - dt * 2.2);
    this.honkCD -= dt; this.bumpCD -= dt;
    // power-up scaling and spin-outs
    this.giantT = Math.max(0, this.giantT - dt);
    this.scale = damp(this.scale, this.giantT > 0 ? 1.75 : 1, 6, dt);
    this.radius = REACH * this.scale;
    if (this.spinV > 0) { this.spin += this.spinV * dt; this.spinV = Math.max(0, this.spinV - dt * 14); }
    else this.spin = dampAngle(this.spin, 0, 8, dt);
    if (ctl.frozen) { this.speed = 0; this.sync(dt); return; }
    track.project(this.x, this.z, this.idx, proj);
    this.idx = proj.idx;
    const prevS = this.s;
    this.s = proj.s; this.lat = proj.lat;
    const dS = this.s - prevS;
    if (dS < -track.length / 2) this.lap++; else if (dS > track.length / 2) this.lap--;

    // --- speed
    const curveLim = Math.max(1, SPD) * Math.sqrt(LAT_ACC / Math.max(track.curvAhead(this.s, 16 + this.speed * 0.6), 0.004));
    // every vehicle is equally quick in the player's hands, so any favourite can win
    let vmax = SPD * BASE_SPEED * (this.isPlayer ? 1.02 : this.def.speed) * (ctl.speedMul ?? 1);
    if (this.boostT > 0) { this.boostT -= dt; vmax = Math.min(SPD * BOOST_SPEED * (this.isPlayer ? 1 : Math.min(1, ctl.speedMul ?? 1)), curveLim * 1.5); } else vmax = Math.min(vmax, curveLim);
    if (this.giantT > 0) vmax = Math.max(vmax, SPD * BASE_SPEED * 1.08);
    if (!this.airborne) {
      if (this.speed < vmax) this.speed = Math.min(vmax, this.speed + (this.boostT > 0 ? 45 : ACCEL) * dt);
      else this.speed = damp(this.speed, vmax, 1.6, dt);
    }

    // --- steering
    const la = track.angAtS(this.s + 5 + this.speed * 0.22);
    if (ctl.auto) {
      this.lanePhase += dt * 0.23;
      const lane = ctl.lane ?? clamp(this.laneBase + Math.sin(this.lanePhase) * 2.6, -5.2, 5.2);
      const tp = track.pointAt(this.s + 9 + this.speed * 0.3, lane, tmpP);
      this.heading = dampAngle(this.heading, Math.atan2(tp.x - this.x, tp.z - this.z), 5, dt);
    } else {
      this.steer = damp(this.steer, ctl.steer, 9, dt);
      this.heading -= this.steer * TURN * Math.min(1, this.speed / 8) * dt;
      const steering = Math.abs(ctl.steer) > 0.05;
      const h = HELP[O.help] || HELP.lots;
      const desired = steering ? la : la + clamp(this.lat * 0.045 * h.centre, -0.35, 0.35);
      if (h.idle) this.heading = dampAngle(this.heading, desired, steering ? h.turn : h.idle, dt);
      const off = wrapAngle(this.heading - la);
      if (Math.abs(off) > h.max) this.heading = la + Math.sign(off) * h.max;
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
    const wall = WALL - (this.scale - 1) * 1.2;
    if (Math.abs(latN) > wall) {
      const over = latN - Math.sign(latN) * wall;
      this.x -= rx * over; this.z -= rz * over;
      const off = wrapAngle(this.heading - proj.ang);
      if (-Math.sign(off) === Math.sign(latN)) {
        this.heading = proj.ang + Math.sign(latN) * 0.1; // nudge back towards the road
        this.speed *= 0.997;
        if (this.bumpCD <= 0 && Math.abs(off) > 0.1 && !this.flying) {
          this.bumpCD = 0.6; this.model.kick(2.2);
          this.speed *= 0.9;
          if (this.isPlayer) { sound.bump(); camShake(0.25); fx.burst(this.x + rx * Math.sign(latN), this.y + 1, this.z + rz * Math.sign(latN), 8, 5); }
        }
      }
      this.lat = Math.sign(latN) * wall;
    } else this.lat = latN;

    // --- ramps, jumps, balloon flights and landing
    const rh = track.rampHeight(this.s);
    const ground = proj.y + rh;
    if (this.flyT > 0) {
      this.flyT -= dt;
      const el = this.flyDur - this.flyT;
      const h = 7 * smoothstep(0, 1.1, el) * smoothstep(0, 1.2, this.flyT);
      this.y = ground + h; this.vy = 0; this.airborne = false;
      if (this.flyT <= 0) { this.model._balloons && (this.model._balloons.visible = false); this.model.kick(-2); fx.dust(this.x, ground, this.z, 10); }
    } else {
      if (!this.airborne) {
        if (this.rampH > 1.0 && rh === 0 && this.speed > 5) {
          this.airborne = true; this.vy = this.speed * (1.7 / 9) + 4.5;
          this.y = this.groundY;
          if (this.isPlayer) { sound.jump(); toast(pickOne(['WHEEE!', 'JUMP!', 'WOOHOO!'])); sound.say('Wheee!', { pitch: 1.6 }); }
        } else this.y = ground;
      }
      if (this.airborne) {
        this.vy -= (world.theme.gravity || GRAV) * dt; this.y += this.vy * dt;
        if (this.y <= ground && this.vy < 0) {
          this.y = ground; this.airborne = false;
          if (this.vy < -7) {
            this.model.kick(-3.2);
            fx.dust(this.x, ground, this.z, 12);
            this.skidMarks(0.9, true);
            if (this.isPlayer) { sound.land(); camShake(0.4); }
          } else this.model.kick(-1);
          this.vy = 0;
        }
      }
    }
    this.rampH = rh; this.groundY = ground;

    // --- boost pads
    if (!this.flying) for (const b of track.boosts) {
      const d = track.sDelta(b.s, this.s);
      if (Math.abs(d) < b.len / 2 && Math.abs(this.lat - b.lat) < b.halfW && this.boostT < 1.0) {
        this.boostT = 1.7;
        if (this.isPlayer) { sound.boost(); toast('ZOOM!'); camShake(0.2); }
      }
    }

    // --- pitch follows hills and flight
    const slope = proj.slope + (rh > 0 ? 1.7 / 9 : 0);
    const tp = this.airborne ? -Math.atan2(this.vy, Math.max(this.speed, 6)) * 0.6 : this.flying ? Math.sin(T * 2) * 0.05 : -Math.atan(slope);
    this.pitch = damp(this.pitch, tp, this.airborne ? 4 : 14, dt);

    if (this.cars.length) {
      const lc = this.crumbs[this.crumbs.length - 1];
      if ((this.x - lc.x) ** 2 + (this.z - lc.z) ** 2 > 0.25) {
        this.crumbs.push({ x: this.x, y: this.y, z: this.z });
        if (this.crumbs.length > 120) this.crumbs.shift();
      }
    }
    // AI cars honk now and then, just for fun
    if (!this.isPlayer) {
      this.honkAI -= dt;
      if (this.honkAI < 0) {
        this.honkAI = rnd(6, 16);
        this.honk = 1; this.hop(3.5);
        if (player && Math.hypot(this.x - player.x, this.z - player.z) < 30) sound.horn(this.def.horn, 0.3);
      }
    }
    this.sync(dt);
    this.emit(dt);
  }

  sync(dt) {
    const m = this.model;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.set(0, this.heading + this.spin, 0);
    m.root.scale.setScalar(this.scale);
    m.tilt.rotation.x = this.pitch;
    m.update(dt, T, { speed: this.speed, steer: this.steerVis, boost: this.boostT > 0, honk: Math.max(this.honk, this.flying ? 0.6 : 0), look: this.steerVis });
    if (m._balloons && m._balloons.visible) {
      for (const [k, b] of m._balloons.children.entries()) if (b.geometry.type === 'SphereGeometry') b.position.x += Math.sin(T * 2 + k) * 0.003;
    }
    m.root.updateMatrixWorld(true);
    if (this.cars.length) this.placeCarriages(dt);
    // contact shadow, fading as the car leaves the ground
    const lift = Math.max(0, this.y - this.groundY);
    const op = 0.55 * clamp(1 - lift / 9, 0.15, 1);
    this.blob.position.set(this.x, this.groundY + 0.06, this.z);
    this.blob.rotation.y = this.heading + this.spin;
    this.blob.scale.setScalar(this.scale * (1 + lift * 0.04));
    this.blob.material.opacity = op;
    if (this.beam) this.updateBeam(dt, lift);
  }

  updateBeam(dt, lift) {
    const want = world.night ? 1 : track.inTunnel(this.s, 0) ? 0.95 : 0;
    this.beamK = damp(this.beamK, want, 5, dt || 1);
    const k = this.beamK * clamp(1 - lift / 7, 0, 1);
    this.beam.visible = k > 0.02;
    if (!this.beam.visible) return;
    this.beam.material.color.set('#ffe9bd').multiplyScalar(k * (this.isPlayer && world.night ? 0.5 : 0.75));
    const p = this.beamGeo.attributes.position, h = this.heading + this.spin, fx_ = Math.sin(h), fz_ = Math.cos(h), nose = this.def.len * 0.42 * this.scale;
    for (let r = 0; r <= BEAM_ROWS; r++) {
      const d = nose + (1 - r / BEAM_ROWS) * BEAM_LEN, y = track.heightAtS(this.s + d) + track.rampHeight(track.wrapS(this.s + d)) + 0.09;
      for (let e = 0; e < 2; e++) { const w = (e ? 1 : -1) * 5.6 * this.scale; p.setXYZ(r * 2 + e, this.x + fx_ * d - fz_ * w, y, this.z + fz_ * d + fx_ * w); }
    }
    p.needsUpdate = true;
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
      const D = (4.75 + i * 4.4) * this.scale;
      const f = at(D - 1.3 * this.scale), r = at(D + 1.3 * this.scale);
      c.root.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
      c.root.rotation.set(0, Math.atan2(f.x - r.x, f.z - r.z), 0);
      c.root.scale.setScalar(this.scale);
      c.tilt.rotation.x = -Math.atan2(f.y - r.y, Math.hypot(f.x - r.x, f.z - r.z));
      c.update(dt, T, { speed: this.speed, steer: 0, boost: false, honk: 0 });
      const b = this.carBlobs[i];
      b.position.set(c.root.position.x, c.root.position.y + 0.06, c.root.position.z);
      b.rotation.y = c.root.rotation.y;
      b.scale.setScalar(this.scale);
      b.material.opacity = this.flying ? 0.2 : 0.5;
    });
  }

  skidMarks(len, both = false) {
    if (this.flying || this.airborne) return;
    const rear = -(this.def.len * 0.32);
    for (const sx of [-1, 1]) {
      if (!both && Math.random() < 0.15) continue;
      tmpV.set(sx * 0.95, 0, rear);
      this.model.root.localToWorld(tmpV);
      skids.add(tmpV.x, this.groundY, tmpV.z, this.heading, len);
    }
  }

  emit(dt) {
    const m = this.model;
    // skid marks and tyre smoke when turning hard
    this.skidT -= dt;
    if (Math.abs(this.steerVis) > 0.5 && this.speed > 16 && !this.airborne && !this.flying && this.skidT <= 0) {
      this.skidT = 0.035;
      this.skidMarks(this.speed * 0.04 + 0.3);
      if (Math.random() < 0.3) {
        tmpV.set(0, 0.3, -(this.def.len * 0.35)); m.root.localToWorld(tmpV);
        fx.puff(tmpV.x, tmpV.y, tmpV.z, '#d8d8de', 0.35, 0.8);
      }
    }
    this.puffT -= dt;
    if (this.puffT > 0) return;
    const boosting = this.boostT > 0;
    if (m.exhausts.length) {
      const train = this.def.id === 'chugga';
      this.puffT = train ? Math.max(0.07, 0.2 - this.speed * 0.004) : boosting ? 0.08 : 0.3;
      const keep = this.speed * 0.8;
      const bvx = Math.sin(this.heading) * keep, bvz = Math.cos(this.heading) * keep;
      for (const e of m.exhausts) {
        tmpV.copy(e); m.body.localToWorld(tmpV);
        fx.puff(tmpV.x, tmpV.y, tmpV.z, train ? '#ffffff' : '#e4e8ef', (train ? 0.7 : 0.28) * this.scale, train ? 3.2 : 3, bvx, bvz);
      }
    } else this.puffT = boosting ? 0.06 : 0.5;
    if (boosting) {
      for (const f of m.flames) {
        tmpV.copy(f.position); tmpV.z -= 0.6; m.body.localToWorld(tmpV);
        fx.burst(tmpV.x, tmpV.y, tmpV.z, this.isPlayer ? 3 : 2, 3, this.isPlayer ? trailDef().spark : ['#ffd23f', '#ff7a1c', '#ffffff'], this.isPlayer ? 0.22 : 0.16, this.isPlayer ? 0.7 : 0.4);
      }
    }
  }
}

// ---------------------------------------------------------------- race setup
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function clearRacers() {
  for (const r of racers) r.dispose();
  racers = []; player = null;
}

function setupRace(playerDef) {
  clearRacers();
  const L = track.length;
  const others = shuffle(VEHICLES.filter((v) => v !== playerDef)).slice(0, playerDef ? O.rivals : 6);
  others.sort((a, b) => (a.id === 'chugga') - (b.id === 'chugga'));
  const grid = [[L - 6, -3.4], [L - 6, 3.4], [L - 14, -3.4], [L - 14, 3.4], [L - 23, -3.4], [L - 23, 3.4], [L - 32, -3.4], [L - 32, 3.4]];
  if (playerDef) {
    player = new Racer(playerDef, true);
    // always a car or two to chase, never last on a big grid
    player.place(...grid.splice(Math.min(5, others.length), 1)[0]);
    racers.push(player);
  }
  const lanes = shuffle([-4.6, -2.2, 0, 2.2, 4.6, 1, -1]);
  others.forEach((def, i) => {
    const r = new Racer(def, false);
    r.place(...grid[i]);
    r.laneBase = lanes[i % lanes.length];
    r.skill = rnd(...(LEVELS[O.level] || LEVELS.easy).skill);
    racers.push(r);
  });
  $('pos').hidden = others.length === 0;
  finishCount = 0; starCount = 0; boostCD = 0; power = null; tunnelSaid = false;
  props.stars.reset(); props.gifts.reset(); props.blocks.reset(); props.balls.reset(); props.gates.reset(); props.wash.reset();
  fx.clear(); skids.clear();
  world.startLights.set(0);
  buildProgressDots();
  updatePowerHud();
}

// ---------------------------------------------------------------- race loop
// how kindly the other racers treat you: easing off when ahead, and at the finish
const LEVELS = {
  easy: { skill: [0.88, 0.97], ahead: [60, 0.34], last: 0.35, home: 0.62, behind: 0.1 },
  medium: { skill: [0.99, 1.06], ahead: [130, 0.12], last: 0, home: 1, behind: 0.1 },
  hard: { skill: [1.06, 1.13], ahead: [400, 0.05], last: 0, home: 1, behind: 0.12, boost: 0.07 },
};
function readSteer() {
  let s = 0;
  if (input.btnL || input.keyL) s -= 1;
  if (input.btnR || input.keyR) s += 1;
  for (const v of input.touch.values()) s += v;
  if (O.controls === 'tilt') s += input.tilt;
  return clamp(s + input.pad, -1, 1);
}

function updateRacers(dt) {
  const finalLap = laps > 0 && player && player.lap >= laps;
  const lv = LEVELS[O.level] || LEVELS.easy;
  for (const r of racers) {
    let ctl;
    if (state.mode === 'countdown') ctl = { frozen: true };
    else if (r.isPlayer && !r.finished) {
      if (O.help === 'auto') {
        // the car drives itself; left and right just choose where on the road
        r.wish = clamp((r.wish || 0) + readSteer() * dt * 11, -6.2, 6.2);
        ctl = { auto: true, lane: r.wish };
      } else ctl = { steer: readSteer(), auto: false };
    }
    else {
      let mul = r.skill;
      if (player && !r.isPlayer) {
        if (!player.finished) {
          const gap = r.progress - player.progress;
          if (gap > 0) mul *= 1 - clamp(gap / lv.ahead[0], 0, lv.ahead[1]) - (finalLap && lv.last ? clamp(gap / 25, 0, lv.last) : 0);
          else mul *= 1 + clamp(-gap / 100, 0, lv.behind);
          // home stretch: little drivers get to zoom past for an exciting finish
          if (finalLap && player.s > track.length * 0.45 && gap > -16) mul *= lv.home;
        }
      } else if (!player) mul *= 1 + Math.sin(T * 0.3 + r.lanePhase) * 0.05;
      if (lv.boost && !r.isPlayer && player && !r.finished && r.boostT <= 0 && Math.random() < dt * lv.boost) r.boostT = 1.6;
      if (r.finished) mul = Math.min(mul, 0.6);
      ctl = { auto: true, speedMul: mul };
      // don't sit between the player and the camera: hang back or pull out to one side
      if (player && !r.isPlayer) {
        const gap = r.progress - player.progress;
        if (gap < -2 && gap > -20) {
          const side = Math.abs(r.lat - player.lat) > 0.4 ? Math.sign(r.lat - player.lat) : -Math.sign(player.lat) || 1;
          const want = clamp(player.lat + side * 4.6, -5.8, 5.8);
          r.dodge = damp(r.dodge ?? r.lat, Math.abs(want - player.lat) < 3.4 ? clamp(player.lat - side * 4.6, -5.8, 5.8) : want, 1.6, dt);
          ctl.lane = r.dodge;
          if (Math.abs(r.lat - player.lat) < 2.6 && gap > -13) ctl.speedMul *= 0.93;
        } else r.dodge = undefined;
      }
    }
    r.update(dt, ctl);
  }
  collide();
  if (state.mode === 'race' || state.mode === 'finish') {
    for (const r of racers) {
      if (laps > 0 && !r.finished && r.lap > laps) {
        r.finished = true; r.order = ++finishCount;
        if (r.isPlayer) onPlayerFinish();
      }
    }
  }
}

function collide() {
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
    const a = racers[i], b = racers[j];
    if (Math.abs(a.y - b.y) > 2 * Math.max(a.scale, b.scale)) continue;
    const R = (a.radius + b.radius) * 0.72;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
    if (d2 >= R * R || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, overlap = R - d;
    const big = a.giantT > 0 && b.giantT <= 0 ? a : b.giantT > 0 && a.giantT <= 0 ? b : null;
    if (big) {
      // a giant car sends the little one bouncing and spinning
      const small = big === a ? b : a, sgn = small === b ? 1 : -1;
      small.x += nx * overlap * sgn; small.z += nz * overlap * sgn;
      if (small.bumpCD <= 0) {
        small.bumpCD = 1; small.airborne = true; small.vy = 9; small.spinV = 14; small.speed *= 0.6; small.honk = 1;
        sound.kick(); fx.burst((a.x + b.x) / 2, (a.y + b.y) / 2 + 2, (a.z + b.z) / 2, 14, 7, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.25);
        if (big.isPlayer && Math.random() < 0.5) toast(pickOne(['BOING!', 'WHOOPS!', 'BONK!']));
      }
      continue;
    }
    const push = overlap / 2;
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
    const aBehind = Math.sin(a.heading) * nx + Math.cos(a.heading) * nz > 0;
    if (aBehind) { a.speed *= 0.985; b.speed = Math.min(b.speed + 0.4, BOOST_SPEED); } else { b.speed *= 0.985; a.speed = Math.min(a.speed + 0.4, BOOST_SPEED); }
    if ((a.isPlayer || b.isPlayer) && a.bumpCD <= 0 && b.bumpCD <= 0) {
      a.bumpCD = b.bumpCD = 0.7;
      a.model.kick(2); b.model.kick(2);
      sound.bump();
      (a.isPlayer ? b : a).honk = 1;
      fx.burst((a.x + b.x) / 2, (a.y + b.y) / 2 + 1.2, (a.z + b.z) / 2, 10, 5, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.2);
      if (Math.random() < 0.5) toast(pickOne(['BOING!', 'BONK!', 'BUMP!']));
    }
  }
}

function addStars(n, x, y, z) {
  starCount += n;
  const el = $('starCount');
  el.textContent = '⭐ ' + starCount;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  if (Math.floor((starCount - n) / 10) !== Math.floor(starCount / 10) && starCount >= 10) {
    toast(`${Math.floor(starCount / 10) * 10} STARS!`);
    sound.say(`${Math.floor(starCount / 10) * 10} stars!`, { interrupt: false });
  }
  if (x !== undefined) fx.burst(x, y, z, 12, 6);
}

function collectStars(dt) {
  if (!player || player.finished) return;
  player.comboT -= dt;
  if (player.comboT < 0) player.combo = 0;
  if (power && power.kind === 'magnet') props.stars.magnet(player.x, player.y + 1.2, player.z, player.s, dt);
  const got = props.stars.collect(player.x, player.y + 1.1, player.z, player.s, 3.0 * player.scale);
  for (const st of got) {
    player.combo++; player.comboT = 1.4;
    sound.star(player.combo);
    addStars(1, st.x, st.y, st.z);
  }
}

// props: gifts give power-ups, blocks tumble, balls get kicked, balloons pop
const propHooks = {
  gift(r, b) {
    fx.confettiPop(b.x, b.y, b.z, 24);
    if (r.isPlayer) givePower();
    else { r.honk = 1; r.hop(3); }
    if (r.isPlayer || near(r, 40)) sound.balloonPop();
  },
  blocks(r, n, tower) {
    if (r.isPlayer || near(r, 45)) sound.clonk(n);
    if (r.isPlayer) {
      camShake(0.25);
      fx.dust(r.x, r.groundY, r.z, 8, '#fff4d6');
      if (Math.random() < 0.6) toast(pickOne(['CRASH!', 'KABOOM!', 'TUMBLE!']));
    }
  },
  ball(r) {
    if (r.isPlayer || near(r, 40)) sound.kick();
    if (r.isPlayer && Math.random() < 0.4) toast(pickOne(['KICK!', 'BOING!', 'GOAL!']));
  },
  wash(r) {
    if (r.isPlayer) {
      sound.squeaky();
      toast(pickOne(['SQUEAKY CLEAN!', 'BUBBLES!', 'SPARKLY!']));
      if (Math.random() < 0.5) sound.say(pickOne(['Squeaky clean!', 'Bubbles!', 'So shiny!']), { pitch: 1.5, interrupt: false });
      r.model.kick(1.4); r.honk = 1;
      for (let k = 0; k < 3; k++) setTimeout(() => fx.burst(r.x, r.y + 2, r.z, 10, 5, ['#ffffff', '#bff7ff', '#ffd6f5'], 0.2, 0.6), k * 180);
    } else if (near(r, 30)) sound.squeaky(0.4);
  },
  pop(r, b) {
    if (r.isPlayer || near(r, 40)) sound.balloonPop();
    fx.burst(b.x, b.y, b.z, 14, 6, ['#' + b.c.getHexString(), '#ffffff'], 0.22, 0.6);
    if (r.isPlayer) { addStars(1); fx.confettiPop(b.x, b.y, b.z, 10); }
  },
};
const near = (r, d) => player && Math.hypot(r.x - player.x, r.z - player.z) < d;

function updateProps(dt) {
  props.gifts.update(dt, T, racers, propHooks.gift);
  props.blocks.update(dt, racers, propHooks.blocks);
  props.balls.update(dt, racers, propHooks.ball);
  props.gates.update(dt, T, racers, propHooks.pop);
  props.wash.update(dt, T, racers, propHooks.wash);
  props.stars.update(dt, T);
}

// ---------------------------------------------------------------- power-ups
function givePower(kind) {
  if (!player || player.finished) return;
  const kinds = Object.keys(POWERS).filter((k) => !power || k !== power.kind);
  kind = kind || pickOne(kinds);
  endPower();
  const P = POWERS[kind];
  power = { kind, t: P.dur, dur: P.dur };
  sound.powerUp();
  toast(P.name);
  setTimeout(() => sound.say(P.say), 350);
  player.honk = 1;
  if (kind === 'giant') { player.giantT = P.dur; sound.giant(); camShake(0.3); }
  if (kind === 'turbo') { player.boostT = P.dur; sound.boost(); }
  if (kind === 'fly') {
    player.flyT = player.flyDur = P.dur; player.airborne = false;
    const b = player.model.balloons(); b.visible = true; b.scale.setScalar(0.01);
    props.stars.addSky(player.s + 22, 18, 7.2);
    sound.float();
  }
  updatePowerHud();
}
function endPower() {
  if (!power || !player) { power = null; return; }
  if (power.kind === 'giant') player.giantT = 0;
  power = null;
  updatePowerHud();
}
function tickPower(dt) {
  if (!power || !player) return;
  power.t -= dt;
  if (power.kind === 'fly' && player.model._balloons) {
    const b = player.model._balloons;
    const k = clamp((power.dur - power.t) / 0.5, 0, 1) * clamp(power.t / 0.4, 0, 1);
    b.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(1, k))));
  }
  if (power.kind === 'magnet' && Math.random() < dt * 20) fx.burst(player.x, player.y + 2, player.z, 2, 3, ['#ff4f7b', '#3fb8ff', '#ffffff'], 0.15, 0.5);
  $('powerBar').style.transform = `scaleX(${clamp(power.t / power.dur, 0, 1).toFixed(3)})`;
  if (power.t <= 0) endPower();
}
function updatePowerHud() {
  const el = $('power');
  if (!power) { el.hidden = true; return; }
  el.hidden = false;
  $('powerIcon').textContent = POWERS[power.kind].icon;
  $('powerName').textContent = POWERS[power.kind].name;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
}

// ---------------------------------------------------------------- laps and finish
let lastLap = 0;
function checkLaps() {
  if (!player) return;
  if (player.lap !== lastLap) {
    if (player.lap > lastLap && player.lap >= 2 && (laps === 0 || player.lap <= laps)) {
      const last_ = player.lap === laps;
      toast(last_ ? 'LAST LAP!' : `LAP ${player.lap}!`);
      sound.lap();
      sound.say(last_ ? 'Last lap! Go go go!' : `Lap ${player.lap}!`);
      props.stars.reset();
      props.blocks.reset(player.s); props.balls.reset(player.s); props.gates.reset(player.s);
    }
    lastLap = player.lap;
  }
  const inTun = track.inTunnel(player.s);
  if (inTun && !tunnelSaid && state.mode === 'race') { sound.say(pickOne(['Tunnel! Whooo!', 'Into the tunnel!', 'Ooh, sparkly lights!']), { pitch: 1.5 }); sound.whee(); toast('TUNNEL!'); }
  tunnelSaid = inTun;
}

function rankedRacers() {
  return [...racers].sort((a, b) => (a.finished && b.finished ? a.order - b.order : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
}

function onPlayerFinish() {
  state.mode = 'finish'; state.finishT = 0;
  endPower();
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
  releaseWake();
}

const ord = (n) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

// ---------------------------------------------------------------- cameras
const cam = { heading: 0, shake: 0, dir: { t: 0, shot: 0, target: null, h: 0 }, orbit: 0, look: new THREE.Vector3(), lift: 0 };
function camShake(v) { if (!O.calm) cam.shake = Math.max(cam.shake, v); }

function setCam(px, py, pz, lx, ly, lz, dt, k = 0) {
  py = Math.max(py, world.heightAt(px, pz) + 1.2);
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

// the player's chosen view while racing
function raceCam(dt, r) {
  const view = O.camera, fx_ = Math.sin(r.heading), fz_ = Math.cos(r.heading);
  if (view === 'chase' || view === 'far' || r.flying) { chaseCam(dt, r); return; }
  cam.heading = dampAngle(cam.heading, r.heading, view === 'sky' ? 2.5 : 10, dt);
  const cx = Math.sin(cam.heading), cz = Math.cos(cam.heading);
  cam.y = damp(cam.y ?? r.y, r.y, 10, dt);
  if (view === 'sky' && !track.inTunnel(r.s, 8)) {
    const up = 27 * (0.7 + 0.3 * r.scale);
    setCam(r.x - cx * 13, cam.y + up, r.z - cz * 13, r.x + cx * 9, cam.y, r.z + cz * 9, dt);
    camera.fov = damp(camera.fov, baseFov() - 8, 3, dt);
  } else {
    const nose = r.def.len * 0.44 * r.scale, y = cam.y + 1.75 * r.scale + r.model.body.position.y;
    setCam(r.x + fx_ * nose, y, r.z + fz_ * nose, r.x + cx * (nose + 14), y - 1.6 - r.pitch * 9, r.z + cz * (nose + 14), dt);
    camera.fov = damp(camera.fov, baseFov() + 8 + (r.boostT > 0 && !O.calm ? 9 : 0), 3, dt);
  }
  camera.updateProjectionMatrix();
}

function chaseCam(dt, r, k = 0) {
  const far = O.camera === 'far' && r.isPlayer ? 1.45 : 1;
  let dist = far * (r.def.camDist || 9.8) * (innerWidth / innerHeight < 1 ? 1.25 : 1) * (0.55 + 0.45 * r.scale);
  let h = (far > 1 ? 1.3 : 1) * (r.def.id === 'stompy' ? 5.2 : 4.4) * (0.6 + 0.4 * r.scale);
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
  cam.lift = damp(cam.lift, Math.min(1, block * 1.6), 2.5, dt);
  h += cam.lift * 3.2; dist -= cam.lift * 1.5;
  cam.fly = damp(cam.fly || 0, r.flying ? 1 : 0, 2, dt);
  dist += cam.fly * 4; h += cam.fly * 1.5;
  // inside the tunnel keep the camera under the roof
  if (track.inTunnel(r.s, 6) && !world.theme.tunnelStyle.rings) h = Math.min(h, 5.6);
  const baseY = r.airborne ? lerp(r.groundY, r.y, 0.55) : r.flying ? lerp(r.groundY, r.y, 0.8) : r.y;
  cam.y = damp(cam.y ?? baseY, baseY, r.airborne ? 5 : 8, dt);
  setCam(r.x - fx_ * dist, cam.y + h, r.z - fz_ * dist, r.x + fx_ * 5, cam.y + 0.5 + (r.scale - 1) * 1.5 + cam.fly * 3, r.z + fz_ * 5, dt, k);
  const targetFov = baseFov() + Math.min(r.speed, 50) * 0.22 + (r.boostT > 0 && !O.calm ? 9 : 0);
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
  if (d.shot === 0 || track.inTunnel(r.s, 10)) { cam.heading = d.h; chaseCam(dt, r); return; }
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

// ---------------------------------------------------------------- showroom (vehicle picker) and podium
const show = { scene: null, cam: null, slot: null, table: null, model: null, popT: 1, hopY: 0, hopV: 0, bulbs: null, podium: null, winners: [] };
function buildShowroom() {
  const s = new THREE.Scene();
  const atm = show.atm = atmosphere(THEMES[0]);
  atm.grade = { ...atm.grade, vig: 0.42 };
  const stage = new THREE.Group(); s.add(stage); // outdoors, for the podium
  const room = buildWorkshop(); s.add(room); // the garage
  stage.add(makeSkyDome(300, atm));
  s.environment = makeEnvironment(renderer, atm, '#d9b98a');
  s.environmentIntensity = 0.85;
  s.add(new THREE.HemisphereLight('#ffffff', '#ffcf9a', 0.45));
  const key = new THREE.DirectionalLight('#fff3df', 2.9);
  key.position.set(5, 11, 8); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
  s.add(key);
  const rim = new THREE.DirectionalLight('#cfe6ff', 1.3); rim.position.set(-7, 5, -9); s.add(rim);
  const floorTex = TX.decal(512, 512, (g) => {
    const grd = g.createRadialGradient(256, 256, 40, 256, 256, 256);
    grd.addColorStop(0, '#ffd9ec'); grd.addColorStop(0.35, '#f7a8cf'); grd.addColorStop(1, '#8a6bd8');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 160;
      TX.star(g, 256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 7, 3);
      g.fillStyle = ['#ffd23f', '#ff7ad9', '#3fb8ff', '#59d65a'][i % 4]; g.fill();
    }
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  stage.add(floor);
  const table = new THREE.Group();
  const tm = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, 0.45, 64), [
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ map: TX.turntableTexture(), roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: '#ffffff' }),
  ]);
  tm.position.y = 0.225; tm.receiveShadow = true; tm.castShadow = true;
  table.add(tm);
  s.add(table);
  const slot = new THREE.Group(); slot.position.y = 0.45; table.add(slot);
  const n = 32;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    o.position.set(Math.cos(a) * 4.45, 0.3, Math.sin(a) * 4.45); o.updateMatrix();
    bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color('#fff'));
  }
  table.add(bulbs);
  const bal = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshStandardMaterial({ roughness: 0.15 }), 12);
  const bcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff'];
  const balls = [];
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI * 0.95 + (i / 11) * Math.PI * 0.9;
    balls.push({ x: Math.cos(a) * rnd(11, 16), y: rnd(2, 7), z: Math.sin(a) * rnd(9, 14) - 2, ph: rnd(0, 6) });
    bal.setColorAt(i, new THREE.Color(bcols[i % bcols.length]));
  }
  stage.add(bal);
  // podium for the winners
  const podium = new THREE.Group();
  const steps = [[0, 2.4, '#ffd23f', '1'], [-5.2, 1.6, '#d9e2ec', '2'], [5.2, 1.0, '#ff9a5a', '3']];
  for (const [x, h, col, label] of steps) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(5, h, 5), new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 }));
    m.position.set(x, h / 2, 0); m.castShadow = m.receiveShadow = true;
    podium.add(m);
    const tex = TX.decal(128, 128, (g) => TX.outlinedText(g, label, 64, 68, 96, '#ffffff', '#23204a', 12));
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    lab.position.set(x, h / 2, 2.51);
    podium.add(lab);
  }
  podium.visible = stage.visible = false;
  s.add(podium);
  const cam_ = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 800);
  Object.assign(show, { scene: s, cam: cam_, slot, table, bulbs, balloons: bal, balls, podium, stage, room, fx: makeFx(s) });
}

function placeShowModel(def, animate = true) {
  const m = getModel(def);
  if (show.model && show.model !== m) show.slot.remove(show.model.root);
  m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0); m.tilt.rotation.set(0, 0, 0);
  if (m._balloons) m._balloons.visible = false;
  m.root.scale.setScalar(def.len > 5 ? 4.6 / def.len : 1);
  show.slot.add(m.root);
  show.model = m;
  if (animate) { show.popT = 0; show.hopV = 6; m.kick(2.5); }
}

function showroomCam() {
  const portrait = innerWidth / innerHeight < 1;
  const d = portrait ? 17 : 12.5;
  show.cam.position.set(0, portrait ? 4.6 : 3.3, d);
  show.cam.lookAt(0, portrait ? 1.0 : 1.75, 0);
  show.cam.fov = portrait ? 44 : 36;
  show.cam.aspect = innerWidth / innerHeight;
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
  updateShowDeco(dt);
}

function updateShowDeco(dt) {
  const n = show.bulbs.count, c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.setHSL(((i / n) + T * 0.25) % 1, 0.9, (Math.floor(T * 8) + i) % 3 === 0 ? 0.85 : 0.55).multiplyScalar(2.5);
    show.bulbs.setColorAt(i, c);
  }
  show.bulbs.instanceColor.needsUpdate = true;
  const o = new THREE.Object3D();
  show.balls.forEach((b, i) => {
    o.position.set(b.x, b.y + Math.sin(T + b.ph) * 0.5, b.z);
    o.scale.set(0.9, 1.1, 0.9); o.updateMatrix(); show.balloons.setMatrixAt(i, o.matrix);
  });
  show.balloons.instanceMatrix.needsUpdate = true;
  if (show.room.visible) show.room.userData.anim(T);
  show.fx.update(dt);
}

// the top three line up on the podium, with fireworks
function showPodium() {
  state.mode = 'podium'; state.podT = 0;
  const order = rankedRacers();
  const top = order.slice(0, 3);
  show.winners = [];
  if (show.model) show.slot.remove(show.model.root);
  show.model = null;
  show.table.visible = show.room.visible = false; show.podium.visible = show.stage.visible = true;
  const spots = [[0, 2.4], [-5.2, 1.6], [5.2, 1.0]];
  top.forEach((r, i) => {
    const m = r.model;
    for (const c of r.cars) scene.remove(c.root);
    show.scene.add(m.root);
    m.root.position.set(spots[i][0], spots[i][1], 0);
    m.root.rotation.set(0, 0, 0); m.tilt.rotation.set(0, 0, 0);
    m.root.scale.setScalar(r.def.len > 5 ? 4.4 / r.def.len : 0.95);
    if (m._balloons) m._balloons.visible = false;
    show.winners.push({ m, base: spots[i][1], hop: 0, v: 0, me: r.isPlayer, place: i + 1 });
  });
  if (!top.includes(player)) {
    const m = player.model;
    show.scene.add(m.root);
    m.root.position.set(0, 0, 5.2); m.root.rotation.set(0, 0, 0); m.tilt.rotation.set(0, 0, 0);
    m.root.scale.setScalar(player.def.len > 5 ? 4.0 / player.def.len : 0.9);
    show.winners.push({ m, base: 0, hop: 0, v: 0, me: true, place: player.order });
  }
  // fit all three steps across the screen, whatever its shape
  const aspect = innerWidth / innerHeight, fov = 40;
  const fitD = 9.2 / (Math.tan((fov * Math.PI) / 360) * aspect);
  const d = Math.max(17.5, fitD);
  show.cam.position.set(0, 3.2 + d * 0.12, d);
  show.cam.fov = fov;
  show.cam.aspect = aspect;
  show.cam.updateProjectionMatrix();
  show.cam.lookAt(0, aspect < 1 ? 3.4 : 2.4, 0);
  show.fx.clear();
  showScreen('finish');
}

function updatePodium(dt) {
  state.podT += dt;
  for (const w of show.winners) {
    w.v -= 30 * dt; w.hop = Math.max(0, w.hop + w.v * dt);
    if (w.hop === 0) {
      w.v = 0;
      if (Math.random() < dt * (w.place === 1 ? 1.4 : 0.6)) { w.v = w.place === 1 ? 8 : 5; w.m.kick(2); if (w.me) sound.horn(w.m.def.horn, 0.35); }
    }
    w.m.root.position.y = w.base + w.hop;
    w.m.root.rotation.y = Math.sin(T * 0.8 + w.place) * 0.35;
    w.m.update(dt, T, { speed: 0, steer: 0, look: Math.sin(T * 0.7 + w.place) * 0.6, honk: w.hop > 0.3 ? 0.8 : 0, boost: false });
  }
  if (Math.random() < dt * 2.5) show.fx.firework(rnd(-14, 14), rnd(9, 15), rnd(-12, -4));
  if (Math.random() < dt * 5) show.fx.confettiRain(0, 12, 0, 6, 18);
  updateShowDeco(dt);
}

function snapCar(def, c2, g) {
  placeShowModel(def, false);
  show.slot.scale.setScalar(1); show.slot.position.y = 0.45;
  show.table.rotation.y = -0.65;
  show.model.update(0.016, 1, { speed: 0, steer: 0, look: 0 });
  const tall = (def.id === 'stompy' || def.id === 'sprinkles' ? 0.5 : 0) + ((looks[def.id] || {}).h ? 0.5 : 0);
  show.cam.position.set(0, 3.2 + tall, 9.8 + tall * 1.5);
  show.cam.fov = 34; show.cam.updateProjectionMatrix();
  show.cam.lookAt(0, 1.25 + tall, 0);
  renderer.render(show.scene, show.cam);
  g.drawImage(renderer.domElement, 0, 0, c2.width, c2.height);
  return c2.toDataURL('image/jpeg', 0.86);
}
// a fresh photo of one car after it has been decorated
function resnap(i) {
  const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 240;
  renderer.setPixelRatio(1); renderer.setSize(320, 240, false);
  const rot = show.table.rotation.y, asp = show.cam.aspect;
  show.cam.aspect = 4 / 3;
  const src = snapCar(VEHICLES[i], c2, c2.getContext('2d'));
  const img = $('thumbs').children[i]?.querySelector('img'); if (img) img.src = src;
  show.table.rotation.y = rot; show.cam.aspect = asp;
  onResize(); showroomCam();
}

// ---------------------------------------------------------------- garage tabs
const TABS = [['cars', '🚗', 'Cars'], ['paint', '🎨', 'Paint'], ['finish', '✨', 'Finish'], ['hat', '🎩', 'Hats'], ['trail', '🌈', 'Boost trails']];
let tab = 'cars', dirtyCar = -1;
function buildTabs() {
  $('tabs').innerHTML = '';
  for (const [id, em, name] of TABS) {
    const b = document.createElement('button');
    b.textContent = em; b.title = name; b.setAttribute('aria-label', name); b.setAttribute('role', 'tab'); b.dataset.tab = id;
    b.addEventListener('click', () => { sound.init(); sound.pop(); setTab(id); sound.say(name); });
    $('tabs').appendChild(b);
  }
}
function flushThumb() { if (dirtyCar >= 0) { const i = dirtyCar; dirtyCar = -1; resnap(i); if (state.mode === 'select') placeShowModel(VEHICLES[selIdx], false); } }
function setTab(id) {
  tab = id;
  if (id === 'cars') flushThumb();
  [...$('tabs').children].forEach((b) => { b.classList.toggle('sel', b.dataset.tab === id); b.setAttribute('aria-selected', b.dataset.tab === id); });
  $('thumbs').hidden = id !== 'cars'; $('strip').hidden = id === 'cars';
  if (id !== 'cars') buildStrip();
}
function buildStrip() {
  const box = $('strip'), def = VEHICLES[selIdx], l = looks[def.id] || {};
  box.innerHTML = '';
  const add = (label, on, fn, bg) => {
    const b = document.createElement('button');
    b.textContent = label.emoji || ''; b.title = label.name; b.setAttribute('aria-label', label.name);
    if (bg) b.style.setProperty('--c', bg);
    b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on);
    b.addEventListener('click', () => { sound.init(); fn(); [...box.children].forEach((x) => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', x === b); }); });
    box.appendChild(b);
  };
  const change = (k, v, say) => {
    looks[def.id] = { ...(looks[def.id] || {}), [k]: v }; storage.set('looks', looks);
    dress(def); dirtyCar = selIdx;
    show.hopV = 6; show.model?.kick(3); show.honk = 1; sound.pop(); sound.powerUp();
    show.fx.burst(0, 2.6, 1, 26, 7, k === 'c' && v ? [v, '#ffffff'] : undefined, 0.24, 0.8);
    if (say) sound.say(say);
  };
  if (tab === 'paint') for (const c of PAINTS) add({ name: c ? 'Paint colour' : 'Own colour', emoji: c ? '' : '↩️' }, (l.c || '') === c, () => change('c', c), c || def.color);
  if (tab === 'finish') for (const f of FINISHES) add(f, (l.f || 'shiny') === f.id, () => change('f', f.id, f.name + '!'));
  if (tab === 'hat') for (const h of HATS) add(h, (l.h || '') === h.id, () => change('h', h.id, h.id ? h.name + '!' : 'No hat!'));
  if (tab === 'trail') for (const t of TRAILS) add(t, trailId === t.id, () => { trailId = t.id; storage.set('trail', t.id); trail.setColors(t.cols); sound.boost(); sound.say(t.name + '!'); show.fx.burst(0, 2.2, 1.5, 60, 9, t.spark.concat(t.cols.slice(1, 5)), 0.3, 1.1); });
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
    dress(def);
    const b = document.createElement('button');
    b.innerHTML = `<img alt="${def.name}" src="${snapCar(def, c2, g)}">`;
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
  if (tab !== 'cars') buildStrip();
  nm.classList.remove('pop'); void nm.offsetWidth; nm.classList.add('pop');
  [...$('thumbs').children].forEach((b, k) => b.classList.toggle('sel', k === selIdx));
  $('thumbs').children[selIdx]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  if (speak) {
    sound.horn(def.horn, 0.8);
    show.honk = 1;
    show.fx.confettiPop(0, 2.5, 0, 30);
    setTimeout(() => sound.say(def.say), 250);
  }
}

// ---------------------------------------------------------------- UI helpers
function showScreen(id) {
  for (const s of ['loading', 'title', 'select', 'worlds', 'courses', 'hud', 'finish']) $(s).classList.toggle('on', s === id);
}
function bigText(text, cls = '') {
  const el = $('big').firstElementChild;
  el.className = cls; el.textContent = text;
  void el.offsetWidth; el.classList.add('anim');
}
function toast(text) {
  const el = $('toast').firstElementChild;
  el.className = ''; el.textContent = text; void el.offsetWidth; el.className = 'anim';
}

function buildLogo() {
  const txt = 'NEEDFUL SPEED';
  const cols = ['#ff4f7b', '#ffd23f', '#4fd65a', '#3fb8ff', '#a066ff', '#ff9a3c'];
  let i = 0;
  $('logoText').innerHTML = txt.split(' ').map((w) => `<span class="word">${[...w].map((ch) => { const k = i++; return `<span style="--c:${cols[k % cols.length]};--i:${k}">${ch}</span>`; }).join('')}</span>`).join(' ');
}

function buildWorldCards() {
  const box = $('worldCards');
  box.innerHTML = '';
  THEMES.forEach((t, i) => {
    const b = document.createElement('button');
    b.style.setProperty('--card', t.card);
    b.innerHTML = `<img alt="" src="img/${t.id}.jpg" loading="lazy"><span class="nm">${t.emoji} ${t.name}</span>`;
    b.querySelector('img').addEventListener('error', (e) => { e.target.style.display = 'none'; });
    b.addEventListener('click', () => pickWorld(i));
    box.appendChild(b);
  });
  COURSES.forEach((c, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<canvas width="240" height="180"></canvas><span class="nm">${c.name}</span>`;
    b.addEventListener('click', () => pickCourse(i));
    $('courseCards').appendChild(b);
  });
  const chips = (el, table, k, say) => {
    for (const [id, v] of Object.entries(table)) {
      const b = document.createElement('button');
      b.textContent = v.emoji; b.title = v.name; b.setAttribute('aria-label', v.name); b.dataset.v = id;
      b.addEventListener('click', () => { sound.init(); sound.pop(); setOption(k, id); syncSky(); sound.say(say[id] || v.name); });
      el.appendChild(b);
    }
  };
  chips($('timeChips'), TIMES, 'time', { day: 'Daytime!', sunset: 'Sunset!', night: 'Night time!' });
  chips($('weatherChips'), WEATHERS, 'weather', { clear: 'Sunny!', rain: 'Rain! Splish splash!', snow: 'Snow!' });
}
function syncSky() {
  for (const [el, k] of [['timeChips', 'time'], ['weatherChips', 'weather']]) for (const b of $(el).children) { b.classList.toggle('sel', b.dataset.v === O[k]); b.setAttribute('aria-pressed', b.dataset.v === O[k]); }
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
  const place = rankedRacers().indexOf(player) + 1;
  $('pos').innerHTML = `${place}<small>${ord(place)}</small>`;
  $('lap').textContent = laps ? `🏁 ${clamp(player.lap, 1, laps)}/${laps}` : `🏁 ${Math.max(1, player.lap)} ∞`;
  for (const r of racers) {
    const f = r.finished ? 1 : laps ? clamp((r.progress - L) / (laps * L), 0, 1) : r.s / L;
    r.dot.style.left = (f * 100).toFixed(2) + '%';
  }
  const p = clamp(1 - boostCD / BOOST_COOLDOWN, 0, 1);
  $('boost').style.setProperty('--p', (p * 100).toFixed(0) + '%');
  $('boost').classList.toggle('cool', p < 1);
}

// ---------------------------------------------------------------- flow
function goTitle() {
  setupRace(null);
  for (const r of racers) r.speed = 20;
  state.mode = 'title';
  cam.dir.t = 0;
  sound.engine(0, false, false);
  world.crowd.setExcite(0.3);
  showScreen('title');
}

function resetShowroom() {
  for (const w of show.winners) show.scene.remove(w.m.root);
  show.winners = [];
  show.table.visible = show.room.visible = true; show.podium.visible = show.stage.visible = false;
  show.fx.clear();
}

function goSelect() {
  endPower();
  clearRacers();
  resetShowroom();
  state.mode = 'select';
  showroomCam();
  while (show.slot.children.length) show.slot.remove(show.slot.children[0]);
  show.model = null;
  selectCar(selIdx, false);
  sound.engine(0, false, false);
  showScreen('select');
  setTab('cars');
}

function goWorlds() {
  state.mode = 'worlds';
  [...$('worldCards').children].forEach((b, k) => b.classList.toggle('sel', k === worldIdx));
  flushThumb();
  syncSky();
  showScreen('worlds');
  sound.say('Where shall we race?');
}

function pickWorld(i) {
  sound.init(); sound.pop();
  sound.say(THEMES[i].name + '!');
  worldIdx = i;
  goCourses();
}

function goCourses() {
  state.mode = 'courses';
  const t = THEMES[worldIdx];
  $('courses').style.setProperty('--card', t.card);
  $('courses').style.setProperty('--photo', `url("img/${t.id}.jpg")`);
  $('courseTitle').textContent = `${t.emoji} ${t.name}`;
  [...$('courseCards').children].forEach((b, k) => {
    const c = COURSES[k], cv = b.querySelector('canvas');
    b.classList.toggle('sel', k === courseIdx);
    if (c.id === 'surprise') { const g = cv.getContext('2d'); g.clearRect(0, 0, 240, 180); g.font = '110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🎁', 120, 98); }
    else drawMap(cv, coursePoints(c, t), { mirror: O.mirror });
  });
  showScreen('courses');
}

async function pickCourse(i) {
  sound.init(); sound.pop();
  courseIdx = i; storage.set('course', COURSES[i].id);
  if (COURSES[i].id === 'surprise') surpriseSeed = Math.floor(Math.random() * 1e6);
  sound.say(COURSES[i].name + '!');
  await loadWorld(worldIdx);
  startRace();
}

function startRace() {
  const def = VEHICLES[selIdx];
  closeOverlays();
  resetShowroom();
  trail.setColors(trailDef().cols);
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
    else if (k < 4) { bigText(txt); sound.beep(false); world.startLights.set(k); sound.say(txt, { rate: 1.1 }); player.model.kick(1.5); player.honk = 0.5; }
    else {
      bigText('GO!', 'go'); sound.beep(true); world.startLights.set(4); sound.say('Go!', { pitch: 1.6 });
      state.mode = 'race'; state.raceT = 0;
      // rocket start!
      player.boostT = 1.4; sound.boost(); camShake(0.3);
      setTimeout(() => toast('ROCKET START!'), 500);
    }
  }
}

// ---------------------------------------------------------------- input
const input = { btnL: false, btnR: false, keyL: false, keyR: false, touch: new Map(), tilt: 0, pad: 0 };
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
  fx.burst(player.x, player.y + 3 * player.scale, player.z, 8, 4, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.18);
  const nearby = racers.filter((r) => !r.isPlayer && Math.hypot(r.x - player.x, r.z - player.z) < 45);
  if (nearby.length && Math.random() < 0.75) {
    setTimeout(() => {
      const r = pickOne(nearby);
      if (!r || !racers.includes(r)) return;
      r.honk = 1; r.hop(4); sound.horn(r.def.horn, 0.4);
    }, 750);
  }
}

function playerBoost() {
  if (!player || boostCD > 0 || state.mode !== 'race' || player.finished) return;
  player.boostT = Math.max(player.boostT, 2.3); boostCD = BOOST_COOLDOWN;
  sound.boost(); toast('BOOST!'); camShake(0.3);
  player.model.kick(1.5);
}

function bindInput() {
  holdButton($('leftBtn'), () => (input.btnL = true), () => (input.btnL = false));
  holdButton($('rightBtn'), () => (input.btnR = true), () => (input.btnR = false));
  holdButton($('honk'), playerHonk);
  holdButton($('boost'), playerBoost);
  const cv = $('game');
  cv.addEventListener('pointerdown', (e) => {
    if (state.mode === 'select') {
      sound.init();
      show.honk = 1; show.hopV = 7; show.model?.kick(3);
      sound.horn(VEHICLES[selIdx].horn, 0.8);
      return;
    }
    if (state.mode === 'podium') {
      const w = show.winners.find((x) => x.me);
      if (w && w.hop === 0) { w.v = 9; sound.horn(w.m.def.horn, 0.7); }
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
    if (/^[1-8]$/.test(k)) { if (state.mode === 'worlds') { pickWorld(+k - 1); return; } if (state.mode === 'courses') { pickCourse(+k - 1); return; } }
    if (k === 'enter') {
      if (state.mode === 'title') $('playBtn').click();
      else if (state.mode === 'select') $('goBtn').click();
      else if (state.mode === 'worlds') pickWorld(worldIdx);
      else if (state.mode === 'courses') pickCourse(courseIdx);
    }
    if (k === 'escape' && !$('options').hidden) { closeOptions(); return; }
    if (k === 'escape' && state.mode === 'race') { setPitStop(!pitStop); return; }
    if (k === 'c' && state.mode === 'race') $('camBtn').click();
    if (k === 'escape' && ['race', 'countdown', 'finish', 'podium', 'worlds', 'courses'].includes(state.mode)) { if (state.mode === 'courses') goWorlds(); else goSelect(); }
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') input.keyL = false;
    if (k === 'arrowright' || k === 'd') input.keyR = false;
  });
  addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  $('playBtn').addEventListener('click', () => {
    sound.init(); sound.pop();
    goFullscreen();
    goSelect();
    setTimeout(() => sound.say('Pick your car!'), 200);
  });
  $('prevBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx - 1); });
  $('nextBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx + 1); });
  $('goBtn').addEventListener('click', () => { sound.init(); sound.pop(); goWorlds(); });
  $('worldsBack').addEventListener('click', () => { sound.pop(); goSelect(); });
  $('coursesBack').addEventListener('click', () => { sound.pop(); goWorlds(); });
  $('againBtn').addEventListener('click', async () => { sound.pop(); await loadWorld(worldIdx); startRace(); });
  $('carsBtn').addEventListener('click', () => { sound.pop(); goSelect(); });
  $('worldsBtn').addEventListener('click', () => { sound.pop(); goSelect(); goWorlds(); });
  document.querySelectorAll('.musicBtn').forEach((b) => b.addEventListener('click', () => { sound.init(); setOption('music', O.music ? 0 : storage.get('lastMusic', 3)); sound.pop(); }));
  document.querySelectorAll('.optBtn').forEach((b) => b.addEventListener('click', () => { sound.init(); sound.pop(); openOptions(); }));
  $('optClose').addEventListener('click', () => { sound.pop(); closeOptions(); });
  $('options').addEventListener('click', (e) => { if (e.target === $('options')) closeOptions(); });
  $('camBtn').addEventListener('click', () => { const v = ['chase', 'far', 'bonnet', 'sky']; setOption('camera', v[(v.indexOf(O.camera) + 1) % v.length]); sound.pop(); });
  $('resumeBtn').addEventListener('click', () => { sound.pop(); setPitStop(false); });
  $('restartBtn').addEventListener('click', async () => { sound.pop(); closeOverlays(); await loadWorld(worldIdx); startRace(); });
  $('quitBtn').addEventListener('click', () => { sound.pop(); closeOverlays(); goSelect(); });

  // hold the home button for a second to leave the race (toddler-proof)
  const home = $('home'), ring = home.querySelector('circle');
  let holdStart = 0, holdRaf = 0;
  const tick = () => {
    const p = clamp((performance.now() - holdStart) / 1000, 0, 1);
    ring.style.strokeDashoffset = String(100 - p * 100);
    if (p >= 1) { cancel(); setPitStop(true); return; }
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
  document.querySelectorAll('.musicBtn').forEach((b) => { b.style.opacity = O.music ? '1' : '0.45'; });
  document.body.classList.toggle('sides', O.controls !== 'buttons');
}

// ---------------------------------------------------------------- options and the pit stop menu
let pitStop = false;
function setPitStop(on) {
  pitStop = on; $('pause').hidden = !on;
  sound.engine(0, false, false);
  if (on) { input.touch.clear(); input.btnL = input.btnR = false; sound.say('Pit stop!'); }
}
function closeOverlays() { pitStop = false; $('pause').hidden = true; $('options').hidden = true; }
function openOptions() { syncOptions($('optBody')); $('options').hidden = false; $('optBody').scrollTop = 0; }
function closeOptions() { $('options').hidden = true; }
const VOL = [0, 0.3, 0.6, 1];
function applyOption(k, v) {
  if (k === 'laps') laps = v;
  if (k === 'speed') SPD = SPEEDS[v] || 1;
  if (k === 'gfx') setGraphics(v);
  if (k === 'music') { if (v) storage.set('lastMusic', v); sound.setVolume('music', VOL[v]); }
  if (k === 'sfx') sound.setVolume('sfx', VOL[v]);
  if (k === 'voice') sound.setVoice(v);
  if (k === 'camera' && state.mode === 'race') toast({ chase: 'BEHIND', far: 'FAR AWAY', bonnet: 'DRIVER', sky: 'SKY HIGH' }[v]);
  if (k === 'controls') askTilt();
  syncToggles();
}
onOption(applyOption);
for (const k of ['music', 'sfx']) sound.setVolume(k, VOL[O[k]] ?? 1);
sound.setVoice(O.voice);

// tilt steering: how far the device is turned like a steering wheel
let tiltOn = false;
async function askTilt() {
  if (O.controls !== 'tilt') { input.tilt = 0; return; }
  if (tiltOn) return;
  try { if (window.DeviceOrientationEvent?.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') { setOption('controls', 'buttons'); return; } } catch { return; }
  tiltOn = true;
  addEventListener('deviceorientation', (e) => {
    if (e.beta == null) return;
    const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180, a = screen.orientation?.angle ?? window.orientation ?? 0;
    const x = Math.cos(b) * Math.sin(g), y = Math.sin(b);
    const v = a === 90 ? y : a === 270 || a === -90 ? -y : a === 180 ? -x : x;
    input.tilt = Math.abs(v) < 0.05 ? 0 : clamp((v - Math.sign(v) * 0.05) / 0.32, -1, 1);
  });
}

// game controllers: stick or d-pad to steer, any face button to go, honk or boost
const padWas = {};
function pollPad() {
  input.pad = 0;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes[0] || 0, b = (i) => !!p.buttons[i]?.pressed;
    const st = clamp((Math.abs(ax) > 0.16 ? ax * 1.1 : 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), -1, 1);
    input.pad = clamp(input.pad + st, -1, 1);
    const now = { a: b(0) || b(7), x: b(1) || b(2) || b(3) || b(6), s: b(9), l: st < -0.6, r: st > 0.6 }, was = padWas[p.index] || {};
    const hit = (k) => now[k] && !was[k];
    padWas[p.index] = now;
    if (state.mode === 'race' || state.mode === 'countdown') {
      if (hit('s')) setPitStop(!pitStop);
      else if (pitStop) { if (hit('a')) setPitStop(false); } else { if (hit('a')) playerBoost(); if (hit('x')) playerHonk(); }
    } else if (state.mode === 'title') { if (hit('a') || hit('s')) $('playBtn').click(); }
    else if (state.mode === 'select') { if (hit('l')) selectCar(selIdx - 1); if (hit('r')) selectCar(selIdx + 1); if (hit('a') || hit('s')) goWorlds(); }
    else if (state.mode === 'worlds') { if (hit('l') || hit('r')) { worldIdx = (worldIdx + (now.r ? 1 : THEMES.length - 1)) % THEMES.length; goWorlds(); } if (hit('a')) pickWorld(worldIdx); if (hit('x')) goSelect(); }
    else if (state.mode === 'courses') { if (hit('l') || hit('r')) { courseIdx = (courseIdx + (now.r ? 1 : COURSES.length - 1)) % COURSES.length; goCourses(); } if (hit('a')) pickCourse(courseIdx); if (hit('x')) goWorlds(); }
    else if (state.mode === 'podium') { if (hit('a')) $('againBtn').click(); if (hit('x')) $('carsBtn').click(); }
  }
}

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
  // keep it smooth on slower tablets
  ftAcc += dt; ftN++; ftT += dt;
  if (ftT > 4) {
    if (ftAcc / ftN > 0.027 && gfxPick === 'auto' && state.mode !== 'loading') {
      stepDown();
    }
    ftAcc = ftN = ftT = 0;
  }
  pollPad();
  if (!pitStop) update(dt);
  render();
}

function render() {
  const indoors = state.mode === 'select' || state.mode === 'worlds' || state.mode === 'courses' || state.mode === 'podium';
  if (state.mode === 'loading') return;
  const atm = indoors ? show.atm : world.atm;
  if (post.atm !== atm) { post.atm = atm; post.setLook(atm); }
  U.time.value = T;
  post.look.speed = indoors || !player || O.calm ? 0 : damp(post.look.speed, player.boostT > 0 && state.mode === 'race' ? 1 : 0, 6, 1 / 60);
  if (indoors) post.render(show.scene, show.cam);
  else post.render(scene, camera);
}

function update(dt) {
  if (state.mode === 'select' || state.mode === 'worlds' || state.mode === 'courses') { updateShowroom(dt); return; }
  if (state.mode === 'podium') { updatePodium(dt); return; }
  if (state.mode === 'loading') return;

  if (state.mode === 'countdown') updateCountdown(dt);
  updateRacers(dt);
  if (state.mode === 'race' || state.mode === 'finish') {
    collectStars(dt);
    checkLaps();
    tickPower(dt);
    boostCD = Math.max(0, boostCD - dt);
    state.raceT += dt;
    if (state.raceT > 3.5 && state.raceT - dt <= 3.5) world.startLights.set(0);
  }
  updateProps(dt);
  fx.update(dt, camera.position);

  if (state.mode === 'title') attractCam(dt);
  else if (state.mode === 'countdown') countdownCam(dt);
  else if (state.mode === 'race') raceCam(dt, player);
  else if (state.mode === 'finish') {
    state.finishT += dt;
    orbitCam(dt, player);
    if (state.finishT < 6 && Math.random() < dt * 3) {
      fx.firework(player.x + rnd(-25, 25), player.y + rnd(14, 26), player.z + rnd(-25, 25));
      if (Math.random() < 0.5) sound.thump();
    }
    if (state.finishT < 3 && Math.random() < dt * 4) fx.confettiRain(player.x, player.y + 10, player.z, 12, 16);
    if (state.finishT > 3.2) showPodium();
  }

  if (player && state.mode !== 'podium') {
    const boosting = player.boostT > 0;
    const rear = player.model.flames[0];
    let rxp = player.x - Math.sin(player.heading) * 2.2, rzp = player.z - Math.cos(player.heading) * 2.2;
    if (rear) { tmpV.set(0, 0.1, rear.position.z); player.model.root.localToWorld(tmpV); rxp = tmpV.x; rzp = tmpV.z; }
    trail.update(dt, boosting && state.mode === 'race', rxp, (player.flying ? player.y : player.groundY) + 0.15, rzp, player.heading);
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
  if (headlamp && focus) {
    const fx_ = Math.sin(focus.heading), fz_ = Math.cos(focus.heading);
    headlamp.intensity = 95;
    headlamp.position.set(focus.x + fx_ * 1.5, focus.y + 2.2, focus.z + fz_ * 1.5);
    headlamp.target.position.set(focus.x + fx_ * 20, focus.y - 0.5, focus.z + fz_ * 20);
  }
  world.update(dt, T, camera, focus ? { x: focus.x, y: focus.y, z: focus.z } : null);
}

// ---------------------------------------------------------------- boot
async function boot() {
  buildLogo();
  setLoad(5, 'Pumping up the tyres…');
  try { await Promise.race([document.fonts.load('700 40px Fredoka'), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignore */ }
  await nextFrame();
  initRenderer();
  blobTex = TX.blobTexture();
  fx = makeFx(scene);
  trail = new RainbowTrail(scene);
  skids = new Skids(scene);
  setLoad(18, 'Painting the sky…');
  await nextFrame();
  const car = params.get('car');
  if (car) { const i = VEHICLES.findIndex((v) => v.id === car); if (i >= 0) selIdx = i; }
  const w = params.get('world');
  if (w) { const i = THEMES.findIndex((t) => t.id === w); if (i >= 0) worldIdx = i; }
  setLoad(30, 'Growing trees and flowers…');
  await nextFrame();
  await loadWorld(worldIdx, false);
  setLoad(60, 'Washing the cars…');
  await nextFrame();
  for (const def of VEHICLES) getModel(def);
  buildShowroom();
  setLoad(75, 'Saying cheese…');
  await nextFrame();
  makeThumbs();
  buildWorldCards();
  buildTabs();
  renderOptions($('optBody'), () => sound.pop());
  setLoad(88, 'Warming up engines…');
  await nextFrame();
  bindInput();
  askTilt();
  syncToggles();
  goTitle();
  warmup(scene, camera); warmup(show.scene, show.cam);
  setLoad(100, 'Ready!');
  await nextFrame();
  last = performance.now();
  requestAnimationFrame(frame);

  if (params.has('select')) goSelect();
  if (params.has('go')) startRace();

  try {
    if (!window.NS_NO_SW && !params.has('nosw') && location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support unavailable */ });
    }
  } catch { /* sandboxed frames may refuse service workers entirely */ }
}

// a tiny handle for debugging and automated checks
window.NS = {
  get state() { return state; }, get racers() { return racers; }, get player() { return player; },
  get track() { return track; }, get stars() { return starCount; }, get power() { return power; }, sound, VEHICLES, THEMES,
  startRace: (id) => { const i = VEHICLES.findIndex((v) => v.id === id); if (i >= 0) selIdx = i; startRace(); },
  loadWorld: (id, course) => { if (course) courseIdx = COURSES.findIndex((c) => c.id === course); return loadWorld(THEMES.findIndex((t) => t.id === id), false); }, COURSES, pickWorld,
  goSelect, goTitle, goWorlds, honk: playerHonk, boost: playerBoost, givePower, input, showPodium,
  sim(seconds, step = 1 / 60, draw = true) { for (let t = 0; t < seconds; t += step) { T += step; update(step); } if (draw) render(); },
  setLaps(n) { laps = n; }, O, setOption, setTab, looks, dress,
  get world() { return world; }, get show() { return show; }, selectCar, get camera() { return camera; },
  get renderer() { return renderer; }, get scene() { return scene; }, get post() { return post; }, get props() { return props; },
  pause(v) { paused = v; }, render,
};

boot().catch((err) => {
  console.error(err);
  const el = $('loadErr');
  el.style.display = 'block';
  el.textContent = 'Oops! This device could not start the 3D engine. ' + (err && err.message ? err.message : '');
});
