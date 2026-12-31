// Needful Speed — game flow, driving, AI, power-ups, cameras, UI.
import * as THREE from 'three';
import { buildWorld, HALF_W } from './world.js';
import { TIERS, TIMES, WEATHERS, U, atmosphere, makeEnvironment } from './gfx.js';
import { THEMES as BASE_THEMES } from './themes.js';
import { MORE_THEMES } from './themes2.js';
import { THEMES3 } from './themes3.js';
import { MODES, MEDALS, fmtTime, best, runs, record, STEP, Ghost, paceRun } from './modes.js';
import { COURSES, loopPoints, randomCourse, shapePoints, drawMap } from './courses.js';
import { tameLoop } from './drawn.js';
import { DrawPad } from './drawpad.js';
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
import { silly, readSilly, sillyLook, buildSilly, syncSilly, Disco, surprise, tickSize } from './silly.js';
import { Toys, CrazyShow } from './crazy.js';
import { buildStage, STEPS } from './podium.js';
import { wipe, wiping, flyStar } from './polish.js';
import { CUPS, CupRun, trophies, TROPHY, buildTrophy, buildShelf } from './cups.js';
import { WHEELS, HORNS, setWheels } from './dressup.js';
import { Stunts, guide, loopPoint, flightPoint, LOOP, CANNON } from './stunts.js';

const THEMES = ['meadow', 'beach', 'city', 'dino', 'candy', 'canyon', 'toys', 'sea', 'clouds', 'snow', 'spooky', 'space'].map((id) => [...BASE_THEMES, ...MORE_THEMES, ...THEMES3].find((t) => t.id === id));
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
  pie: { icon: '🥧', name: 'CUSTARD PIES!', say: 'Custard pies!', dur: 4 },
  ducks: { icon: '🦆', name: 'DUCK SQUAD!', say: 'Duck squad! Quack quack!', dur: 10 },
  whirl: { icon: '🌪️', name: 'WHIRLWIND!', say: 'Whirlwind! Whoosh!', dur: 6 },
};

// ---------------------------------------------------------------- globals
let renderer, post, scene, camera, world, track, props, fx, skids, blobTex, trails = [];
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
  setHat(getModel(def), l.h || ''); setWheels(getModel(def), l.w || '');
}
const hornOf = (def) => (looks[def.id] || {}).n || def.horn;
const models = new Map();
const getModel = (def) => { if (!models.has(def.id)) { const m = buildVehicle(def); models.set(def.id, m); sillyLook(m); } return models.get(def.id); };

const state = { mode: 'loading', countT: 0, finishT: 0, raceT: 0 };
let racers = [], finishCount = 0;
// the people playing: one, or two sharing the screen. player is always the first.
let players = [], player = null, playerCount = 1;
let mode = MODES[O.mode] || MODES.race, goal = O.laps, ghost = null;
const ghostCars = new Map(); // see-through copies, kept for next time
const split = () => players.length > 1;
let laps = O.laps;
let selIdx = clamp(storage.get('car', 0), 0, VEHICLES.length - 1);
let picking = 0, picks = [selIdx, clamp(storage.get('car2', 1), 0, VEHICLES.length - 1)];
let worldIdx = Math.max(0, THEMES.findIndex((t) => t.id === storage.get('worldId', 'meadow')));
let courseIdx = Math.max(0, COURSES.findIndex((c) => c.id === (params.get('course') || storage.get('course', 'home'))));
let surpriseSeed = +(params.get('seed') || 0) || Math.floor(Math.random() * 1e6);
// the track drawn by hand: its line is saved, the road is worked out from it
const mine = { line: storage.get('drawing', null), pts: null, for: null };
const myPoints = () => { if (!mine.line) return null; if (mine.for !== mine.line) { mine.pts = tameLoop(mine.line); mine.for = mine.line; } return mine.pts; };
if (COURSES[courseIdx].id === 'mine' && !mine.line) courseIdx = 0;
const courseTag = (c) => c.id + (c.id === 'surprise' ? surpriseSeed : c.id === 'mine' && mine.line ? hash(mine.line.join()) : '');
const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const coursePoints = (c, theme) => (c.loop ? loopPoints(c.loop) : c.shape ? shapePoints(c) : c.id === 'surprise' ? randomCourse(surpriseSeed) : (c.id === 'mine' && myPoints()) || theme.track);
let loadedTheme = null, headlamp = null;
let T = 0, last = performance.now(), paused = false, hidden = false; // hidden: the page is in the background
const tmpP = {}, proj = {}, rideP = {};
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
  camera2 = camera.clone(); eyes[0].camera = camera; eyes[1].camera = camera2;
  addEventListener('resize', onResize);
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  post.setSize(w, h, pixelRatio);
  for (const c of [eyes[0].camera, eyes[1].camera]) { c.aspect = viewAspect(); c.updateProjectionMatrix(); }
  if (show.cam) { show.cam.aspect = w / h; show.cam.updateProjectionMatrix(); }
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
  if (post.aoOn || post.raysOn || post.ssrOn) { applyTier({ ...tier, ao: false, rays: false, ssr: 0, samples: Math.min(2, tier.samples) }); return; }
  if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); onResize(); return; }
  if (post.enabled) { applyTier({ ...TIERS.low, pr: pixelRatio }); return; }
  if (pixelRatio > 0.7) { pixelRatio -= 0.15; onResize(); }
}
// two players sit side by side, or one above the other on a tall screen
const sideBySide = () => innerWidth >= innerHeight;
const viewAspect = () => (innerWidth / innerHeight) * (split() ? (sideBySide() ? 0.5 : 2) : 1);
const baseFov = () => clamp(60 + (1.2 - viewAspect()) * 45, 60, 78);
const backOff = () => lerp(1.25, 1, smoothstep(0.55, 1.05, viewAspect()));

// ---------------------------------------------------------------- worlds
// a cup in progress, or nothing
let cup = null;
const wipeTo = (fn) => wipe($('wipe'), VEHICLES[picks[0]].emoji, fn, paused);
async function loadWorld(i, withScreen = true) {
  const theme = THEMES[i], sky = { time: silly.disco ? 'night' : cup?.round.time || O.time, weather: O.weather };
  worldIdx = i; storage.set('worldId', theme.id);
  const course = COURSES[courseIdx];
  const key = `${theme.id}|${courseTag(course)}|${sky.time}|${sky.weather}|${O.mirror}|${O.stunts}|${gfxPick === 'auto' ? 'auto' : tier.name}`;
  if (loadedTheme === key) return;
  if (withScreen) {
    showScreen('loading');
    setLoad(40, `Off to ${theme.name}! ${theme.emoji}`);
    await nextFrame(); await nextFrame();
  }
  clearRacers(); calmDown(); endDisco(); wacky.roof = wacky.back = 0;
  if (world) world.dispose();
  scene.environment?.dispose();
  world = buildWorld(renderer, scene, theme, tier, { ...O, ...sky, points: course.id === 'home' ? null : coursePoints(course, theme) });
  post.setLook(world.atm);
  // a real light for the player's headlamps, only where it is dark
  if (headlamp) { scene.remove(headlamp, headlamp.target); headlamp.dispose(); headlamp = null; }
  if (world.night && !theme.space) { headlamp = new THREE.SpotLight('#ffe8c0', 0, 70, 0.62, 0.7, 1.1); scene.add(headlamp, headlamp.target); }
  track = world.track;
  const slots = propSlots(track);
  const of = (k) => slots.filter((s) => s.kind === k);
  props = {
    stars: new Stars(world), gifts: new Gifts(world, of('gift')), blocks: new Blocks(world, of('blocks')),
    balls: new Balls(world, of('balls')), gates: new BalloonGates(world, of('balloons')), wash: new CarWash(world, of('wash')), stunts: new Stunts(world), toys: new Toys(world, toyHooks), slots, kind: 'race',
  };
  ghost = null;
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
  constructor(def, isPlayer, pn = 0) {
    this.def = def; this.isPlayer = isPlayer; this.pn = pn;
    this.model = getModel(def);
    this.cars = this.model.carriages || [];
    scene.add(this.model.root);
    for (const c of this.cars) scene.add(c.root);
    this.model.root.scale.setScalar(1);
    for (const c of this.cars) c.root.scale.setScalar(1);
    this.hide(false);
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
      ride: null, trick: null, stars: 0, pops: 0, boostCD: 0, power: null, lastLap: 0, tunnelSaid: false, doneT: 0, wish: 0,
    });
    this.idx = track.nearest(this.x, this.z);
    this.crumbs.length = 0;
    for (let d = 24; d >= 0; d -= 0.5) { const q = track.pointAt(s - d, lat, {}); this.crumbs.push({ x: q.x, y: q.y, z: q.z }); }
    this.sync(0);
  }
  get progress() { return this.lap * track.length + this.s; }
  get flying() { return this.flyT > 0; }
  get height() { return this._h ??= (this.model.height || 2) * 0.45; }
  hop(v = 5.5) { if (!this.airborne && !this.flying) { this.airborne = true; this.vy = v; } }

  update(dt, ctl) {
    this.honk = Math.max(0, this.honk - dt * 2.2);
    this.honkCD -= dt; this.bumpCD -= dt;
    // power-up scaling and spin-outs
    this.giantT = Math.max(0, this.giantT - dt);
    this.scale = damp(this.scale, this.giantT > 0 ? 1.75 : 1, 6, dt);
    this.radius = REACH * this.scale * Math.max(1, silly.big);
    if (this.spinV > 0) { this.spin += this.spinV * dt; this.spinV = Math.max(0, this.spinV - dt * 14); }
    else this.spin = dampAngle(this.spin, 0, 8, dt);
    if (ctl.frozen) { this.speed = 0; this.sync(dt); return; }
    if (this.ride) { this.rideOn(dt); return; }
    track.project(this.x, this.z, this.idx, proj);
    this.idx = proj.idx;
    const prevS = this.s;
    this.s = proj.s; this.lat = proj.lat;
    const dS = this.s - prevS;
    if (dS < -track.length / 2) this.lap++; else if (dS > track.length / 2) this.lap--;

    if (dS > -20 && dS < 20 && this.board(prevS)) { this.rideOn(dt); return; }
    const hand = guide(track, this);
    if (hand) { const d = clamp((hand[0] - this.lat) * Math.min(1, hand[1] * dt), -14 * dt, 14 * dt); this.x -= Math.cos(proj.ang) * d; this.z += Math.sin(proj.ang) * d; this.lat += d; }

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
    const wall = WALL - (this.scale * silly.size[0] - 1) * 1.2;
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
          if (this.isPlayer) { sound.bump(); camShake(0.25, this); fx.burst(this.x + rx * Math.sign(latN), this.y + 1, this.z + rz * Math.sign(latN), 8, 5); }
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
      // duck down to pass under a tunnel roof
      this.duck = damp(this.duck || 0, hand || (track.inTunnel(this.s, 13) && !world.theme.tunnelStyle.rings) ? 1 : 0, 4, dt);
      const h = lerp(7, 1.5, this.duck) * smoothstep(0, 1.1, el) * smoothstep(0, 1.2, this.flyT);
      this.y = ground + h; this.vy = 0; this.airborne = false;
      if (this.flyT <= 0) { this.model._balloons && (this.model._balloons.visible = false); this.model.kick(-2); fx.dust(this.x, ground, this.z, 10); }
    } else {
      if (!this.airborne) {
        if (this.rampH > 1.0 && rh === 0 && this.speed > 5) {
          this.airborne = true; this.vy = this.speed * (1.7 / 9) + 4.5;
          this.y = this.groundY; this.flip(this.vy, 0.55);
          if (this.isPlayer) { sound.jump(); toast(pickOne(['WHEEE!', 'JUMP!', 'WOOHOO!']), this); sound.say('Wheee!', { pitch: 1.6 }); }
        } else this.y = ground;
      }
      if (this.airborne) {
        const g = world.theme.gravity || GRAV;
        this.vy -= (silly.moon ? Math.max(8.5, g * 0.42) : g) * dt; this.y += this.vy * dt;
        // big floaty jumps still have to fit under a tunnel roof
        this.duck = damp(this.duck || 0, track.inTunnel(this.s, 16) && !world.theme.tunnelStyle.rings ? 1 : 0, 4, dt);
        if (this.duck > 0.02) { const top = ground + lerp(12, 2.2, this.duck); if (this.y > top) { this.y = top; this.vy = Math.min(this.vy, 0); } }
        if (this.y <= ground && this.vy < 0) {
          this.y = ground; this.airborne = false;
          if (this.vy < -7) {
            this.model.kick(-3.2);
            fx.dust(this.x, ground, this.z, 12);
            this.skidMarks(0.9, true);
            if (this.isPlayer) { sound.land(); camShake(0.4, this); }
          } else this.model.kick(-1);
          this.vy = 0;
        }
      }
    }
    this.rampH = rh; this.groundY = ground;
    if (this.trick) {
      const k = this.trick; k.t += dt;
      if (k.t >= k.dur || !this.airborne) {
        this.trick = null;
        if (this.isPlayer && k.t > k.dur * 0.6) { toast(k.name, this); addStars(this, 3, this.x, this.y + 2, this.z); sound.powerUp(); }
      }
    }

    // --- boost pads
    if (!this.flying) for (const b of track.boosts) {
      const d = track.sDelta(b.s, this.s);
      if (Math.abs(d) < b.len / 2 && Math.abs(this.lat - b.lat) < b.halfW && this.boostT < 1.0) {
        this.boostT = 1.7;
        if (this.isPlayer) { sound.boost(); toast('ZOOM!', this); camShake(0.2, this); }
      }
    }

    // --- pitch follows hills and flight
    const slope = proj.slope + (rh > 0 ? 1.7 / 9 : 0);
    const tp = this.airborne ? -Math.atan2(this.vy, Math.max(this.speed, 6)) * 0.6 : this.flying ? Math.sin(T * 2) * 0.05 : -Math.atan(slope);
    this.pitch = damp(this.pitch, tp, this.airborne ? 4 : 14, dt);

    if (this.cars.length) {
      this.dropCrumb(0);
    }
    // AI cars honk now and then, just for fun
    if (!this.isPlayer) {
      this.honkAI -= dt;
      if (this.honkAI < 0) {
        this.honkAI = rnd(6, 16);
        this.honk = 1; this.hop(3.5);
        if (silly.confetti && near(this, 40)) fx.confettiPop(this.x, this.y + 2, this.z, 24);
        if (near(this, 30)) sound.horn(hornOf(this.def), 0.3);
      }
    }
    if (silly.boing && !this.airborne && !this.flying && this.speed > 4 && (this.boingT = (this.boingT ?? rnd(0, 0.6)) - dt) < 0) { this.boingT = rnd(0.28, 0.4); this.hop(silly.moon ? 4.2 : 6.4); this.model.kick(1.6); if (this.isPlayer) sound.boing(); }
    this.sync(dt);
    this.emit(dt);
  }

  dropCrumb(th) {
    const lc = this.crumbs[this.crumbs.length - 1];
    if ((this.x - lc.x) ** 2 + (this.y - lc.y) ** 2 + (this.z - lc.z) ** 2 < 0.25) return;
    this.crumbs.push({ x: this.x, y: this.y, z: this.z, th, h: this.heading });
    if (this.crumbs.length > 120) this.crumbs.shift();
  }

  // a somersault or a barrel roll, now and then, when there is enough air under the wheels
  flip(vy, chance) {
    if (O.calm || this.cars.length || Math.random() > chance) return;
    const air = (2 * vy) / (silly.moon ? 13 : world.theme.gravity || GRAV), roll = Math.random() < 0.5;
    this.trick = { t: 0, dur: Math.min(air * 0.86, 1.6), roll, dir: Math.random() < 0.5 ? 1 : -1, turns: air > 1.5 ? 2 : 1, name: roll ? 'BARREL ROLL!' : 'FLIP!' };
  }

  // has the car just rolled onto a loop, into a cannon or over a jelly?
  board(prevS) {
    for (const st of track.stunts) {
      const d = track.sDelta(st.s, this.s), was = track.sDelta(st.s, prevS);
      if (!(was < 0 && d >= 0)) continue;
      if (st.kind === 'jelly') {
        if (this.flying || this.y > this.groundY + 2) continue;
        this.airborne = true; this.vy = (world.theme.gravity || GRAV) < 25 ? 17 : 20; this.y = this.groundY + 1; st.hit = T;
        this.flip(this.vy, 0.8); this.model.kick(4); fx.burst(this.x, this.y + 0.5, this.z, 14, 6, ['#ff5fa2', '#59e06a', '#ffb52e', '#ffffff'], 0.24);
        if (this.isPlayer) { sound.horn('boing', 0.9); toast(pickOne(['WOBBLE!', 'BOINGGG!', 'JELLY!']), this); sound.say('Boing!', { pitch: 1.7 }); camShake(0.2, this); } else if (near(this, 40)) sound.boing(1.4);
        continue;
      }
      if (st.kind === 'cannon' && this.lat < 0.6) continue;
      const lift = Math.max(0, this.y - this.groundY), v = clamp(this.speed, 25, 36);
      this.ride = { st, kind: st.kind, t: 0, th: 0, v, lift, lat: this.lat, lane: 0 };
      if (this.flying) { this.flyT = 0; if (this.model._balloons) this.model._balloons.visible = false; }
      this.airborne = false; this.vy = 0; this.trick = null; this.boostT = 0;
      if (st.kind === 'loop') {
        this.ride.lane = clamp(this.lat + LOOP.side, -1.3, 1.3);
        const o = racers.find((q) => q !== this && q.ride?.st === st && Math.abs(q.ride.th - this.ride.th) < 0.7); if (o) this.ride.lane = o.ride.lane > 0 ? -1.35 : 1.35;
        if (this.isPlayer) { toast('LOOP THE LOOP!', this); sound.loop(); sound.say(pickOne(['Loop the loop!', 'Upside down!', 'Round we go!']), { pitch: 1.6 }); }
      } else {
        st.load = 1.25;
        if (this.isPlayer) { sound.fuse(); sound.say(pickOne(['Uh oh!', 'Three, two, one!', 'Hold on tight!']), { pitch: 1.5 }); }
      }
      return true;
    }
    return false;
  }

  // carried round a loop or fired out of a cannon
  rideOn(dt) {
    const r = this.ride, st = r.st, p = rideP; r.t += dt; let ang = this.heading;
    if (r.kind === 'loop') {
      const was = r.th; r.th += ((r.v / LOOP.R) * (0.86 + 0.24 * Math.cos(r.th))) * dt;
      const k = Math.min(1, r.th / (Math.PI * 2)); loopPoint(track, st, k * Math.PI * 2, r.lane, p);
      const soft = 1 - smoothstep(0, 0.12, k); // slide over from wherever the car came in
      const q = track.pointAt(st.s, r.lat, {}), w = track.pointAt(st.s, -LOOP.side + r.lane, {});
      this.x = p.x + (q.x - w.x) * soft; this.z = p.z + (q.z - w.z) * soft; this.y = p.y + r.lift * soft; this.groundY = p.gy; ang = p.ang;
      this.pitch = -r.th; this.s = track.wrapS(st.s + LOOP.D * k); this.speed = r.v;
      if (this.isPlayer && Math.floor(r.th * 3) !== Math.floor(was * 3)) fx.burst(this.x, this.y, this.z, 6, 4, undefined, 0.24, 0.8);
      if (this.isPlayer && was < Math.PI && r.th >= Math.PI) { this.honk = 1; }
      this.dropCrumb(r.th);
      if (k >= 1) { this.land(st.s + LOOP.D, LOOP.side + r.lane, p.ang); this.boostT = 1; if (this.isPlayer) { addStars(this, 5, this.x, this.y + 2, this.z); sound.boost(); fx.confettiPop(this.x, this.y + 2, this.z, 40); } }
    } else {
      const IN = 0.4, WAIT = 1.2, FLY = 2.9;
      if (r.t < WAIT) { // drive in, then wait for the fuse
        const k = Math.min(1, r.t / IN), s = st.s + lerp(0, 4, k); track.pointAt(s, lerp(r.lat, CANNON.lat, smoothstep(0, 0.7, k)), p);
        this.x = p.x; this.z = p.z; this.groundY = p.y; this.y = p.y + lerp(r.lift, 0.6, k); ang = p.ang; this.s = track.wrapS(s); this.pitch = 0; this.speed = k < 1 ? 14 : 0;
        this.hide(k >= 0.85); this.dropCrumb(0);
      } else {
        if (!r.bang) {
          r.bang = true; st.kick = 1; st.load = Math.min(st.load, 0.05); flightPoint(track, st, 0, CANNON.lat, p);
          for (let i = 0; i < 16; i++) fx.puff(p.x, p.y + 0.5, p.z, pickOne(['#ffffff', '#ffe9c0', '#ffd0e6']), 1.3, 2, Math.sin(p.ang) * rnd(2, 14), Math.cos(p.ang) * rnd(2, 14));
          fx.confettiPop(p.x, p.y + 1, p.z, 50); fx.burst(p.x, p.y + 1, p.z, 40, 14, ['#ffd23f', '#ff7a1c', '#ffffff', '#ff4f9a'], 0.4, 0.9);
          if (this.isPlayer) { sound.cannon(); toast('KABOOM!', this); camShake(0.8, this); sound.say('Wheeeeee!', { pitch: 1.8 }); } else if (near(this, 70)) sound.cannon(0.35);
          this.crumbs.length = 0; for (let i = 0; i < 24; i++) this.crumbs.push({ x: p.x - Math.sin(p.ang) * (24 - i) * 0.5, y: p.y, z: p.z - Math.cos(p.ang) * (24 - i) * 0.5, th: 0, h: p.ang });
        }
        this.hide(false);
        const e = Math.min(1, (r.t - WAIT) / FLY), lat = lerp(CANNON.lat, clamp(r.lat * 0.4, -1.5, 1.5), e); flightPoint(track, st, e, lat, p);
        this.vy = (p.y - this.y) / Math.max(dt, 1e-3); this.x = p.x; this.y = p.y; this.z = p.z; this.groundY = p.gy; ang = p.ang; this.s = track.wrapS(p.s); this.speed = 34;
        const spin = O.calm ? 0 : smoothstep(0.12, 0.88, e) * Math.PI * 4;
        this.pitch = lerp(-0.6, 0.55, e); r.roll = this.cars.length ? 0 : spin; this.honk = Math.max(this.honk, 0.7);
        if (Math.random() < dt * 26) fx.burst(this.x - Math.sin(ang) * 2.6, this.y - 0.4, this.z - Math.cos(ang) * 2.6, 2, 2, this.isPlayer ? trailDef().spark : ['#ffe14d', '#ffffff'], 0.2, 0.7);
        const hoop = Math.floor((e - 0.2) / 0.16 + 1); if (hoop > (r.hoop || 0) && e < 0.95) { r.hoop = hoop; if (this.isPlayer) { st.gone[hoop - 1] = 3; sound.star(hoop * 2); addStars(this, 2, this.x, this.y + 1.5, this.z); fx.burst(this.x, this.y + 1, this.z, 26, 10, undefined, 0.3, 0.8); } }
        this.dropCrumb(0);
        if (e >= 1) {
          this.land(p.s, lat, p.ang); this.model.kick(-4); this.boostT = 1.2; fx.dust(this.x, this.groundY, this.z, 22); fx.confettiPop(this.x, this.y + 1, this.z, 40);
          this.airborne = true; this.vy = 8; this.y = this.groundY + 0.05;
          if (this.isPlayer) { sound.land(); sound.horn('boing', 0.6); camShake(0.6, this); toast(pickOne(['BULLSEYE!', 'SPLAT!', 'WHAT A SHOT!']), this); }
        }
      }
    }
    this.heading = ang; this.lastHeading = ang; this.steerVis = damp(this.steerVis, 0, 8, dt);
    this.sync(dt);
  }
  hide(on) { this.model.root.visible = !on; for (const c of this.cars) c.root.visible = !on; }
  // back on the road after a ride
  land(s, lat, ang) {
    this.ride = null; this.s = track.wrapS(s); const p = track.pointAt(this.s, lat, {}); this.x = p.x; this.z = p.z; this.y = this.groundY = p.y; this.heading = this.lastHeading = ang; this.lat = lat; this.idx = track.nearest(p.x, p.z); this.pitch = 0; this.vy = 0; this.airborne = false; this.rampH = 0;
    this.hide(false); if (this.eye) this.eye.cam.ease = 1;
  }

  sync(dt) {
    const m = this.model;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.set(0, this.heading + this.spin + wacky.back * Math.PI, 0);
    const z = silly.size; m.root.scale.set(this.scale * z[0], this.scale * z[1], this.scale * z[2]);
    // flips and rolls turn about the middle of the car, not its wheels
    let flip = 0, roll = (this.ride?.roll || 0) + wacky.roof * Math.PI; const hh = this.height, up = m._lift || 0;
    if (this.trick) { const a = smoothstep(0, 1, clamp(this.trick.t / this.trick.dur, 0, 1)) * Math.PI * 2 * this.trick.turns * this.trick.dir; if (this.trick.roll) roll += a; else flip = -Math.abs(a); }
    m.tilt.rotation.x = this.pitch + flip; m.tilt.rotation.z = roll;
    m.tilt.position.set(Math.sin(roll) * hh, up + hh * (2 - Math.cos(roll) - Math.cos(flip)), -Math.sin(flip) * hh);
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
    this.blob.scale.setScalar(this.scale * silly.size[0] * (1 + lift * 0.04));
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
      let acc = 0, px = this.x, py = this.y, pz = this.z, pt = this.ride?.th || 0, ph = this.heading;
      for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        const seg = Math.hypot(p.x - px, p.y - py, p.z - pz);
        if (acc + seg >= dist && seg > 1e-5) {
          const f = (dist - acc) / seg;
          return { x: lerp(px, p.x, f), y: lerp(py, p.y, f), z: lerp(pz, p.z, f), th: pt + wrapAngle((p.th || 0) - pt) * f, h: p.h };
        }
        acc += seg; px = p.x; py = p.y; pz = p.z; pt = p.th || 0; ph = p.h;
      }
      return { x: px, y: py, z: pz, th: pt, h: ph };
    };
    this.cars.forEach((c, i) => {
      const D = (4.75 + i * 4.4) * this.scale * silly.size[2];
      const f = at(D - 1.3 * this.scale), r = at(D + 1.3 * this.scale);
      c.root.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
      c.root.rotation.set(0, Math.atan2(f.x - r.x, f.z - r.z), 0);
      c.root.scale.set(this.scale * silly.size[0], this.scale * silly.size[1], this.scale * silly.size[2]);
      c.tilt.rotation.x = -Math.atan2(f.y - r.y, Math.hypot(f.x - r.x, f.z - r.z));
      const th = r.th + wrapAngle(f.th - r.th) / 2; // on the way round a loop
      if (Math.abs(wrapAngle(th)) > 0.02 && r.h !== undefined) { c.root.rotation.y = r.h; c.tilt.rotation.x = -th; }
      c.tilt.rotation.z = wacky.roof * Math.PI; c.tilt.position.y = (c._lift || 0) + (1 - Math.cos(wacky.roof * Math.PI)) * 1.25;
      c.update(dt, T, { speed: this.speed, steer: 0, boost: false, honk: 0 });
      const b = this.carBlobs[i];
      b.position.set(c.root.position.x, c.root.position.y + 0.06, c.root.position.z);
      b.rotation.y = c.root.rotation.y;
      b.scale.setScalar(this.scale * silly.size[0]);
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
    if (silly.bubbles && Math.random() < dt * (this.isPlayer ? 9 : 3)) props.wash.spawn(this.x - Math.sin(this.heading) * 2, this.y + 1.2, this.z - Math.cos(this.heading) * 2, 1, 0.8, 1.6, Math.sin(this.heading) * this.speed * 0.6, Math.cos(this.heading) * this.speed * 0.6);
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
        if (silly.toot) { fx.puff(tmpV.x, tmpV.y + 0.3, tmpV.z, pickOne(['#7cc62c', '#9ade34', '#5fb52a']), 0.95 * this.scale, 2.2, Math.sin(this.heading) * this.speed * 0.62, Math.cos(this.heading) * this.speed * 0.62); continue; }
        fx.burst(tmpV.x, tmpV.y, tmpV.z, this.isPlayer ? 3 : 2, 3, this.isPlayer ? trailDef().spark : ['#ffd23f', '#ff7a1c', '#ffffff'], this.isPlayer ? 0.22 : 0.16, this.isPlayer ? 0.7 : 0.4);
      }
    }
  }
}

// ---------------------------------------------------------------- race setup
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

function clearRacers() {
  stopCrazy();
  for (const r of racers) r.dispose();
  racers = []; players = []; player = null;
  if (ghost) { ghost.dispose(); ghost = null; }
}
const runKey = () => `${THEMES[worldIdx].id}|${courseTag(COURSES[courseIdx])}|${O.speed}${O.mirror ? '|m' : ''}`;
const bestKey = () => `${mode.id}|${THEMES[worldIdx].id}|${COURSES[courseIdx].id === 'mine' ? courseTag(COURSES[courseIdx]) : COURSES[courseIdx].id}`;
const score = (r) => (mode.id === 'pop' ? r.pops : r.stars);

// star hunt and balloon party fill the track with extra things to collect
function fitProps(kind) {
  if (props.kind === kind) return;
  const was = props.kind, of = (k) => props.slots.filter((q) => q.kind === k);
  props.kind = kind;
  if ((was === 'stars') !== (kind === 'stars')) { props.stars.dispose(); props.stars = new Stars(world, kind === 'stars'); }
  if ((was === 'pop') !== (kind === 'pop')) { props.gates.dispose(); props.gates = new BalloonGates(world, of('balloons'), kind === 'pop'); }
}

// defs: the cars people are driving, or nothing for the title screen's show race
function setupRace(defs = []) {
  sound.rush = 1; state.slow = 0;
  clearRacers();
  const L = track.length, M = defs.length ? mode : MODES.race;
  goal = M.time ? 0 : cup && defs.length ? Math.min(2, laps) : M.laps ?? laps;
  fitProps(M.id === 'stars' || M.id === 'pop' ? M.id : 'race');
  const others = shuffle(VEHICLES.filter((v) => !defs.includes(v))).slice(0, defs.length ? Math.min(O.rivals, M.rivals ?? 9, 8 - defs.length) : 6);
  // the same friends race through the whole cup
  if (cup && defs.length) { if (cup.field) others.splice(0, others.length, ...cup.field); else cup.field = [...others]; }
  others.sort((a, b) => (a.id === 'chugga') - (b.id === 'chugga'));
  const grid = [[L - 6, -3.4], [L - 6, 3.4], [L - 14, -3.4], [L - 14, 3.4], [L - 23, -3.4], [L - 23, 3.4], [L - 32, -3.4], [L - 32, 3.4]];
  // always a car or two to chase, never last on a big grid; two players start next to each other
  const spots = grid.splice(defs.length > 1 ? Math.min(4, others.length & ~1) : M.id === 'ghost' ? 0 : Math.min(5, others.length), defs.length || 0);
  defs.forEach((def, k) => {
    const r = new Racer(def, true, k);
    r.place(...spots[k]);
    r.eye = eyes[k]; r.ui = defs.length > 1 ? halves[k] : ui1;
    players.push(r); racers.push(r);
  });
  player = players[0] || null;
  if (M.id === 'ghost' && player) {
    const run = runs.get(runKey()) || paceRun(track, goal, spots[0][0], SPD * BASE_SPEED * 0.8);
    const def = VEHICLES.find((v) => v.id === run.car) || pickOne(VEHICLES.filter((v) => v !== player.def));
    if (!ghostCars.has(def.id)) ghostCars.set(def.id, buildVehicle(def));
    ghost = new Ghost(scene, ghostCars.get(def.id), run); ghost.def = def; ghost.rec = [];
  }
  const lanes = shuffle([-4.6, -2.2, 0, 2.2, 4.6, 1, -1]);
  others.forEach((def, i) => {
    const r = new Racer(def, false);
    r.place(...grid[i]);
    r.laneBase = lanes[i % lanes.length];
    r.skill = rnd(...(LEVELS[M.time ? 'easy' : O.level] || LEVELS.easy).skill);
    racers.push(r);
  });
  finishCount = 0; state.timeLeft = M.time || 0; state.lastTick = 99;
  props.stars.reset(); props.gifts.reset(); props.gifts.amount(M.id === 'crazy' && O.gifts !== 'off' ? 'lots' : O.gifts); props.toys.clear(); calmDown(); tickSize(0, true); show_ = M.id === 'crazy' && player ? new CrazyShow(crazyGame, $('reel')) : null; props.blocks.reset(); props.balls.reset(); props.gates.reset(); props.wash.reset();
  fx.clear(); skids.clear();
  world.startLights.set(0);
  for (const r of players) {
    r.ui.pos.hidden = !M.id.match(/race|ghost|crazy/) || (M.id !== 'ghost' && others.length + defs.length < 2);
    r.ui.star.textContent = `${M.unit || '⭐'} 0`;
    updatePowerHud(r);
  }
  onResize();
  buildProgressDots();
}

// ---------------------------------------------------------------- race loop
// how kindly the other racers treat you: easing off when ahead, and at the finish
const LEVELS = {
  easy: { skill: [0.88, 0.97], ahead: [60, 0.34], last: 0.35, home: 0.62, behind: 0.1 },
  medium: { skill: [0.99, 1.06], ahead: [130, 0.12], last: 0, home: 1, behind: 0.1 },
  hard: { skill: [1.06, 1.13], ahead: [400, 0.05], last: 0, home: 1, behind: 0.12, boost: 0.07 },
};
function readSteer(pn = 0) {
  const input = inputs[pn];
  let s = 0;
  if (input.btnL || input.keyL) s -= 1;
  if (input.btnR || input.keyR) s += 1;
  for (const v of input.touch.values()) s += v;
  if (O.controls === 'tilt') s += input.tilt;
  return clamp(s + input.pad, -1, 1);
}

function updateRacers(dt) {
  // rivals pace themselves against whichever player is in front
  const active = players.filter((p) => !p.finished).sort((a, b) => b.progress - a.progress), lead = active[0] || null;
  const finalLap = goal > 0 && lead && lead.lap >= goal;
  const lv = LEVELS[mode.time ? 'easy' : O.level] || LEVELS.easy;
  for (const r of racers) {
    let ctl;
    if (state.mode === 'countdown') ctl = { frozen: true };
    else if (r.isPlayer && !r.finished) {
      const steer = readSteer(r.pn);
      if (O.help === 'auto') {
        // the car drives itself; left and right just choose where on the road
        r.wish = clamp((r.wish || 0) + steer * dt * 11, -6.2, 6.2);
        ctl = { auto: true, lane: r.wish };
      } else ctl = { steer, auto: false };
      // two players: whoever is behind gets a gentle tailwind
      if (split() && !mode.time) ctl.speedMul = 1 + clamp((players[1 - r.pn].progress - r.progress) / 140, 0, 0.12);
    }
    else {
      let mul = r.skill;
      if (player && !r.isPlayer) {
        if (lead) {
          const gap = r.progress - lead.progress;
          if (gap > 0) mul *= 1 - clamp(gap / lv.ahead[0], 0, lv.ahead[1]) - (finalLap && lv.last ? clamp(gap / 25, 0, lv.last) : 0);
          else mul *= 1 + clamp(-gap / 100, 0, lv.behind);
          // home stretch: little drivers get to zoom past for an exciting finish
          if (finalLap && lead.s > track.length * 0.45 && gap > -16) mul *= lv.home;
        }
      } else if (!player) mul *= 1 + Math.sin(T * 0.3 + r.lanePhase) * 0.05;
      if (lv.boost && !r.isPlayer && player && !r.finished && r.boostT <= 0 && Math.random() < dt * lv.boost) r.boostT = 1.6;
      if (r.finished) mul = Math.min(mul, 0.6);
      ctl = { auto: true, speedMul: mul };
      // don't sit between a player and their camera: hang back or pull out to one side
      if (player && !r.isPlayer) {
        const P = players.find((q) => { const g = r.progress - q.progress; return g < -2 && g > -20; });
        if (P) {
          const side = Math.abs(r.lat - P.lat) > 0.4 ? Math.sign(r.lat - P.lat) : -Math.sign(P.lat) || 1;
          const want = clamp(P.lat + side * 4.6, -5.8, 5.8);
          r.dodge = damp(r.dodge ?? r.lat, Math.abs(want - P.lat) < 3.4 ? clamp(P.lat - side * 4.6, -5.8, 5.8) : want, 1.6, dt);
          ctl.lane = r.dodge;
          if (Math.abs(r.lat - P.lat) < 2.6 && r.progress - P.progress > -13) ctl.speedMul *= 0.93;
        } else r.dodge = undefined;
      }
    }
    safely(() => r.update(dt, ctl));
  }
  collide();
  if (state.mode === 'race' || state.mode === 'finish') {
    for (const r of racers) {
      if (goal > 0 && !r.finished && r.lap > goal) {
        r.finished = true; r.order = ++finishCount;
        if (r.isPlayer && state.mode === 'race') onPlayerFinish(r);
      }
    }
  }
}

function collide() {
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
    const a = racers[i], b = racers[j];
    if (a.ride || b.ride || Math.abs(a.y - b.y) > 2 * Math.max(a.scale, b.scale)) continue;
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
        if (big.isPlayer && Math.random() < 0.5) toast(pickOne(['BOING!', 'WHOOPS!', 'BONK!']), big);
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
      (a.isPlayer ? b : a).honk = 1; const who = a.isPlayer ? a : b;
      fx.burst((a.x + b.x) / 2, (a.y + b.y) / 2 + 1.2, (a.z + b.z) / 2, 10, 5, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.2);
      if (Math.random() < 0.5) toast(pickOne(['BOING!', 'BONK!', 'BUMP!']), who);
    }
  }
}

function sendStar(r, x, y, z) {
  tmpV.set(x, y, z).project(r.eye.camera); if (tmpV.z > 1 || Math.abs(tmpV.x) > 1 || Math.abs(tmpV.y) > 1) return;
  const b = split() ? r.ui.el.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  flyStar({ x: b.left + (tmpV.x * 0.5 + 0.5) * b.width, y: b.top + (0.5 - tmpV.y * 0.5) * b.height }, r.ui.star);
}
function addStars(r, n, x, y, z) {
  r.stars += n;
  if (mode.id !== 'pop') showScore(r, r.stars, n, 'STARS');
  if (x !== undefined) { fx.burst(x, y, z, n > 1 ? 34 : 12, n > 1 ? 9 : 6); if (!paused) sendStar(r, x, y, z); }
}
function showScore(r, v, n, word) {
  const el = r.ui.star;
  el.textContent = `${mode.unit || '⭐'} ${v}`;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  const by = mode.time ? 50 : 10, big = Math.floor(v / by) * by; // cheer now and then
  if (big !== Math.floor((v - n) / by) * by) {
    toast(`${big} ${word}!`, r);
    sound.say(`${big} ${word.toLowerCase()}!`, { interrupt: false });
  }
}

function collectStars(dt) {
  for (const p of players) {
    if (p.finished) continue;
    p.comboT -= dt;
    if (p.comboT < 0) p.combo = 0;
    if (p.power && p.power.kind === 'magnet') props.stars.magnet(p.x, p.y + 1.2, p.z, p.s, dt);
    const got = props.stars.collect(p.x, p.y + 1.1, p.z, p.s, 3.0 * p.scale);
    for (const st of got) {
      p.combo++; p.comboT = 1.4;
      sound.star(p.combo);
      addStars(p, st.v || 1, st.x, st.y, st.z);
      if (st.v > 1) { toast('SUPER STAR!', p); sound.powerUp(); fx.confettiPop(st.x, st.y, st.z, 24); }
    }
  }
}

// props: gifts give power-ups, blocks tumble, balls get kicked, balloons pop
const propHooks = {
  gift(r, b) {
    fx.confettiPop(b.x, b.y, b.z, 24);
    if (r.isPlayer) givePower(r);
    else { r.honk = 1; r.hop(3); }
    if (r.isPlayer || near(r, 40)) sound.balloonPop();
  },
  blocks(r, n, tower) {
    if (r.isPlayer || near(r, 45)) sound.clonk(n);
    if (r.isPlayer) {
      camShake(0.25, r);
      fx.dust(r.x, r.groundY, r.z, 8, '#fff4d6');
      if (Math.random() < 0.6) toast(pickOne(['CRASH!', 'KABOOM!', 'TUMBLE!']), r);
    }
  },
  ball(r) {
    if (r.isPlayer || near(r, 40)) sound.kick();
    if (r.isPlayer && Math.random() < 0.4) toast(pickOne(['KICK!', 'BOING!', 'GOAL!']), r);
  },
  wash(r) {
    if (r.isPlayer) {
      sound.squeaky();
      toast(pickOne(['SQUEAKY CLEAN!', 'BUBBLES!', 'SPARKLY!']), r);
      if (Math.random() < 0.5) sound.say(pickOne(['Squeaky clean!', 'Bubbles!', 'So shiny!']), { pitch: 1.5, interrupt: false });
      r.model.kick(1.4); r.honk = 1;
      for (let k = 0; k < 3; k++) setTimeout(() => fx.burst(r.x, r.y + 2, r.z, 10, 5, ['#ffffff', '#bff7ff', '#ffd6f5'], 0.2, 0.6), k * 180);
    } else if (near(r, 30)) sound.squeaky(0.4);
  },
  pop(r, b) {
    if (r.isPlayer || near(r, 40)) sound.balloonPop();
    fx.burst(b.x, b.y, b.z, 14, 6, ['#' + b.c.getHexString(), '#ffffff'], 0.22, 0.6);
    if (!r.isPlayer || (r.finished && mode.time)) return;
    fx.confettiPop(b.x, b.y, b.z, b.v > 1 ? 40 : 10);
    if (mode.id === 'pop') { r.pops += b.v || 1; showScore(r, r.pops, b.v || 1, 'POPS'); } else addStars(r, 1);
    if (b.v > 1) { toast('GOLDEN BALLOON!', r); sound.powerUp(); }
  },
};
const near = (r, d) => players.some((p) => Math.hypot(r.x - p.x, r.z - p.z) < d);

function updateProps(dt) {
  const go = (what, ...a) => safely(() => what.update(dt, ...a));
  go(props.gifts, T, racers, propHooks.gift);
  go(props.blocks, racers, propHooks.blocks);
  go(props.balls, racers, propHooks.ball);
  go(props.gates, T, mode.id === 'pop' && player ? players : racers, propHooks.pop);
  go(props.wash, T, racers, propHooks.wash);
  go(props.stunts, T); safely(updateToys, dt);
  props.stars.lineUp = state.mode === 'countdown';
  props.stars.update(dt, T, players.map((p) => p.s));
}

// ---------------------------------------------------------------- power-ups
function givePower(r, kind, quiet = false) {
  if (!r || r.finished) return;
  const kinds = Object.keys(POWERS).filter((k) => (!r.power || k !== r.power.kind) && !(k === 'magnet' && mode.id === 'pop'));
  kind = kind || pickOne(kinds);
  endPower(r);
  const P = POWERS[kind];
  r.power = { kind, t: P.dur, dur: P.dur };
  if (!quiet) { sound.powerUp(); toast(P.name, r); setTimeout(() => sound.say(P.say), 350); }
  r.honk = 1;
  if (kind === 'ducks') { props.toys.squad(r, P.dur); sound.horn('quack', 0.8); }
  if (kind === 'whirl') sound.whoosh();
  if (kind === 'pie') r.power.next = 0.5;
  if (kind === 'giant') { r.giantT = P.dur; sound.giant(); camShake(0.3, r); }
  if (kind === 'turbo') { r.boostT = P.dur; sound.boost(); }
  if (kind === 'fly') {
    r.flyT = r.flyDur = P.dur; r.airborne = false;
    const b = r.model.balloons(); b.visible = true; b.scale.setScalar(0.01);
    props.stars.addSky(r.s + 22, 18, 7.2, players.some((q) => q !== r && q.flying));
    sound.float();
  }
  updatePowerHud(r);
}
function endPower(r) {
  if (!r || !r.power) return;
  if (r.power.kind === 'giant') r.giantT = 0;
  r.power = null;
  updatePowerHud(r);
}
function tickPower(dt) {
  for (const r of players) {
    const w = r.power;
    if (!w) continue;
    w.t -= dt;
    if (w.kind === 'fly' && r.model._balloons) {
      const k = clamp((w.dur - w.t) / 0.5, 0, 1) * clamp(w.t / 0.4, 0, 1);
      r.model._balloons.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(1, k))));
    }
    if (w.kind === 'magnet' && Math.random() < dt * 20) fx.burst(r.x, r.y + 2, r.z, 2, 3, ['#ff4f7b', '#3fb8ff', '#ffffff'], 0.15, 0.5);
    if (w.kind === 'pie' && (w.next -= dt) < 0 && !r.ride) { w.next = 0.5; throwPie(r); }
    if (w.kind === 'whirl') {
      props.stars.magnet(r.x, r.y + 2, r.z, r.s, dt * 0.7);
      if (Math.random() < dt * 30) { const a = rnd(0, 6.28); fx.puff(r.x + Math.cos(a) * 3.6, r.groundY + 0.4, r.z + Math.sin(a) * 3.6, '#ffffff', 0.5, 3, -Math.sin(a) * 9, Math.cos(a) * 9); }
      for (const q of racers) if (!q.isPlayer && !q.ride && q.bumpCD <= 0 && Math.hypot(q.x - r.x, q.z - r.z) < 9) { q.bumpCD = 2; q.airborne = true; q.vy = 17; q.y = Math.max(q.y, q.groundY + 0.1); q.spinV = 20; q.honk = 1; addStars(r, 3, q.x, q.y + 2, q.z); sound.kick(); toast(pickOne(['WHOOSH!', 'WHEEE!', 'UP YOU GO!']), r); }
    }
    r.ui.bar.style.transform = `scaleX(${clamp(w.t / w.dur, 0, 1).toFixed(3)})`;
    if (w.t <= 0) endPower(r);
  }
}
function updatePowerHud(r) {
  const el = r.ui.power;
  if (!r.power) { el.hidden = true; return; }
  el.hidden = false;
  r.ui.icon.textContent = POWERS[r.power.kind].icon;
  r.ui.pname.textContent = POWERS[r.power.kind].name;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
}

// ---------------------------------------------------------------- toys and Crazy Race
const wacky = { roof: 0, back: 0, on: null }; // cars on their roofs, or facing the wrong way
let show_ = null, dim = 1;
const PIE_WORDS = ['SPLAT!', 'SPLOSH!', 'YUMMY!', 'GOTCHA!'];
const toyHooks = {
  land(it) { if (players.some((p) => Math.hypot(p.x - it.x, p.z - it.z) < 32)) { if (it.kind === 'duck') sound.squeaky(0.12); fx.dust(it.x, it.gy, it.z, 3); } },
  hit(r, it) {
    const mineAll = r.isPlayer || near(r, 30);
    if (it.kind === 'duck') { if (mineAll) sound.horn('quack', r.isPlayer ? 0.5 : 0.2); fx.burst(it.x, it.y + 0.6, it.z, 10, 6, ['#ffd21f', '#ffffff'], 0.22, 0.6); if (r.isPlayer) addStars(r, 1); }
    if (it.kind === 'star') { if (r.isPlayer) { sound.star(++r.combo); r.comboT = 1.4; addStars(r, 2, it.x, it.y, it.z); } else fx.burst(it.x, it.y, it.z, 8, 5); }
    if (it.kind === 'donut') {
      fx.burst(it.x, it.y, it.z, 44, 11, ['#ff6fb5', '#ffe14d', '#35b6ff', '#59e06a', '#e0a04c', '#ffffff'], 0.4, 1);
      if (!r.flying) { r.airborne = true; r.vy = 14; r.y = Math.max(r.y, r.groundY + 0.1); r.flip(14, 0.8); r.model.kick(4); }
      if (mineAll) { sound.kick(); sound.boing(r.isPlayer ? 2 : 0.6); }
      if (r.isPlayer) { addStars(r, 3); toast(pickOne(['YUM!', 'NOM NOM!', 'DONUT!', 'BOING!']), r); camShake(0.4, r); }
    }
  },
  // a pie has landed on someone
  splat(r, by) {
    props.toys.splat(r); r.honk = 1; r.model.kick(4); fx.burst(r.x, r.y + 2, r.z, 30, 9, ['#ffd95a', '#fff3c0', '#ffffff'], 0.4, 0.8);
    if (!r.isPlayer && !r.ride) { r.speed *= 0.55; r.spinV = 11; }
    if (r.isPlayer || by?.isPlayer || near(r, 40)) sound.splat();
    if (by?.isPlayer) { addStars(by, 3); toast(pickOne(PIE_WORDS), by); }
    if (r.isPlayer) { screenSplat(r); if (by !== r) { toast('SPLAT!', r); if (Math.random() < 0.6) sound.say(pickOne(['Custard!', 'Yucky yummy!', 'Splat!']), { pitch: 1.6 }); } }
  },
  // nobody there: it lands on the road
  plop(it) {
    fx.burst(it.x, it.y, it.z, 30, 9, ['#ffd95a', '#fff3c0', '#ffffff'], 0.4, 0.8); fx.dust(it.x, it.y - 1, it.z, 6);
    if (it.by?.isPlayer || players.some((p) => near(p, 40))) sound.splat();
  },
  sweep(r, it) {
    for (const st of props.stars.collect(it.x, it.y + 1, it.z, it.s, 2.6)) { r.combo++; r.comboT = 1.4; sound.star(r.combo); addStars(r, st.v || 1, st.x, st.y, st.z); }
  },
};
// custard on the screen: it slides down and is gone in a moment
function screenSplat(r) {
  const el = document.createElement('div'), blob = (x, y, a, c) => `<circle cx="${x}" cy="${y}" r="${a}" fill="${c}"/>`; let edge = blob(150, 130, 78, 'currentColor');
  for (let k = 0; k < 13; k++) { const a = k * 0.483 + rnd(0, 0.2), d = rnd(62, 92); edge += blob(150 + Math.cos(a) * d, 130 + Math.sin(a) * d * 0.8, rnd(12, 30), 'currentColor'); }
  for (const [x, y, w, h] of [[90, 150, 22, 80], [128, 170, 18, 60], [168, 170, 26, 100], [212, 150, 20, 54]]) edge += `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h + rnd(-14, 24)}" rx="${w / 2}" fill="currentColor"/>`;
  const cream = [[118, 118, 24], [146, 98, 26], [180, 112, 25], [184, 146, 23], [152, 160, 25], [120, 148, 22]];
  const s = `<g color="#e59a1f" transform="translate(0 9)">${edge}</g><g color="#ffd452">${edge}</g><ellipse cx="96" cy="86" rx="26" ry="11" fill="#fff3b8" transform="rotate(-38 96 86)"/><ellipse cx="222" cy="170" rx="6" ry="13" fill="#fff3b8"/>`
    + cream.map(([x, y, a]) => blob(x, y + 5, a, '#e8cfa0')).join('') + cream.map(([x, y, a]) => blob(x, y, a, '#ffffff')).join('') + blob(150, 131, 32, '#fff8ea') + blob(150, 126, 17, '#d5142f') + blob(149, 123, 16, '#ff3450') + blob(143, 117, 5, '#ffc4cc');
  el.className = 'custard'; el.innerHTML = `<svg viewBox="0 0 300 330">${s}</svg>`; el.style.setProperty('--x', rnd(18, 62) + '%'); el.style.setProperty('--y', rnd(6, 22) + '%');
  (split() ? r.ui.el : $('hud')).prepend(el); setTimeout(() => el.remove(), 2600);
}
function throwPie(r, to) {
  // the nearest car ahead, or failing that anyone close by
  const gap = (q) => { const g = track.sDelta(r.s, q.s); return g > 0 ? g : 40 - g; };
  to ||= racers.filter((q) => q !== r && !q.ride && gap(q) < 95).sort((a, b) => (a.isPlayer ? 60 : 0) - (b.isPlayer ? 60 : 0) + gap(a) - gap(b))[0];
  r.model.kick(2); sound.whoosh();
  if (to) { props.toys.throwPie(r, to, r); return; }
  const q = track.pointAt(r.s + 45, rnd(-4, 4), {}); props.toys.throwPie(r, { x: q.x, y: q.y - 1, z: q.z }, r);
}
// everyone trades places; players never lose out by much
function swapAll() {
  const list = rankedRacers().filter((r) => !r.finished && !r.ride), KEYS = ['x', 'y', 'z', 'heading', 'lastHeading', 's', 'lat', 'lap', 'idx', 'groundY', 'rampH', 'speed', 'laneBase'], spots = list.map((r) => Object.fromEntries(KEYS.map((k) => [k, r[k]])));
  if (list.length < 2) return;
  const free = spots.map((_, i) => i), take = (i) => free.splice(free.indexOf(i), 1)[0], put = [];
  for (const p of players) { const i = list.indexOf(p); if (i < 0) continue; const w = free.filter((k) => (i === 0 ? k === 1 : k < i)); put.push([p, take(w.length ? pickOne(w) : free.includes(i) ? i : free[0])]); }
  for (const r of list) if (!r.isPlayer) { const w = free.filter((k) => spots[k].x !== r.x); put.push([r, take(pickOne(w.length ? w : free))]); }
  for (const [r, i] of put) {
    for (let k = 0; k < 9; k++) fx.puff(r.x + rnd(-1.5, 1.5), r.y + rnd(0.3, 2.2), r.z + rnd(-1.5, 1.5), pickOne(['#ffffff', '#ffd6f5', '#d6f0ff']), 1.2, 2);
    if (r.power?.kind === 'fly') endPower(r);
    Object.assign(r, spots[i]); r.lastLap = r.lap; r.wish = r.lat; r.airborne = false; r.vy = 0; r.trick = null; r.flyT = 0; if (r.model._balloons) r.model._balloons.visible = false;
    r.crumbs.length = 0; for (let d = 24; d >= 0; d -= 0.5) { const q = track.pointAt(r.s - d, r.lat, {}); r.crumbs.push({ x: q.x, y: q.y, z: q.z }); }
    r.sync(0); fx.confettiPop(r.x, r.y + 1.5, r.z, 26); r.spinV = 12; if (r.eye) { r.eye.cam.heading = r.heading; r.eye.cam.y = r.y; }
  }
  for (const t of trails) t.pts.length = 0;
  sound.horn('boing', 0.9); sound.whee();
}
const crazyGame = {
  sound, racers: () => racers, players: () => players.filter((p) => !p.finished), power: (r, k) => givePower(r, k, true), swap: () => swapAll(),
  begin(ev) {
    toast(ev.name); if (split()) for (const p of players) toast(ev.name, p);
    sound.powerUp(); setTimeout(() => sound.say(ev.say, { pitch: 1.5 }), 200);
    if (ev.silly) { surprise(ev.silly); for (const r of racers) sillyLook(r.model); startDisco(); }
    wacky.on = ev.wacky || null;
    for (const r of racers) { r.honk = 1; if (near(r, 60)) fx.confettiPop(r.x, r.y + 1.5, r.z, 18); }
  },
  end(ev) { calmDown(); if (ev.silly || ev.wacky) for (const r of racers) if (near(r, 40)) fx.burst(r.x, r.y + 1, r.z, 10, 5); },
  rain(kind, dt, rate) { for (const p of players) if (!p.finished && Math.random() < dt * rate) props.toys.drop(kind, p.s + rnd(24, 120), rnd(-6.2, 6.2)); },
  donuts(dt, rate) { for (const p of players) if (!p.finished && Math.random() < dt * rate) props.toys.roll(p.s + rnd(70, 130), rnd(-4.6, 4.6)); },
  rivalPie() { const p = pickOne(players.filter((q) => !q.finished && !q.ride)), r = p && racers.filter((q) => !q.isPlayer && Math.abs(track.sDelta(p.s, q.s)) < 90)[0]; if (r) props.toys.throwPie(r, p, r); },
  everybodyFly(dur) {
    for (const p of players) if (!p.finished && !p.ride) { givePower(p, 'fly', true); }
    for (const r of racers) if (!r.isPlayer && !r.ride) { r.flyT = r.flyDur = dur; r.airborne = false; const b = r.model.balloons(); b.visible = true; b.scale.setScalar(1); }
  },
};
// everything back to normal
function calmDown() { wacky.on = null; surprise([]); for (const r of racers) sillyLook(r.model); if (!silly.party) endDisco(); }
function stopCrazy() { if (show_) { show_.stop(); show_ = null; calmDown(); } }
function updateToys(dt) {
  if (show_ && state.mode === 'race') { if (players.some((p) => !p.finished)) show_.update(dt); else stopCrazy(); }
  tickSize(dt);
  for (const k of ['roof', 'back']) wacky[k] = Math.abs(wacky[k] - (wacky.on === k ? 1 : 0)) < 0.004 ? (wacky.on === k ? 1 : 0) : damp(wacky[k], wacky.on === k ? 1 : 0, 6, dt);
  const dark = disco && !silly.disco && !world.night ? 0.42 : 1; dim = Math.abs(dim - dark) < 0.004 ? dark : damp(dim, dark, 3, dt); post.dim = dim; renderer.toneMappingExposure = dim;
  props.toys.update(dt, T, racers);
  players.forEach((p, i) => { const w = p.power?.kind === 'whirl' ? p.power : null; p.whirlK = damp(p.whirlK || 0, w && !p.ride ? Math.min(1, w.t * 3) : 0, 6, dt); if (p.whirlK > 0.01 || props.toys.whirls[i]?.visible) props.toys.whirl(i, p, p.whirlK, T); });
}

// ---------------------------------------------------------------- laps and finish
function checkLaps() {
  for (const r of players) {
    if (r.finished) continue;
    if (r.lap !== r.lastLap) {
      if (r.lap > r.lastLap && r.lap >= 2 && (goal === 0 || r.lap <= goal)) {
        const last_ = r.lap === goal;
        if (!mode.time) {
          if (last_ && !split()) banner('LAST LAP!'); else toast(last_ ? 'LAST LAP!' : `LAP ${r.lap}!`, r);
          if (last_) sound.rush = 1.16;
          sound.lap();
          sound.say(last_ ? 'Last lap! Go go go!' : `Lap ${r.lap}!`);
        }
        // the first player round tidies the track up for everyone
        if (players.every((q) => q === r || q.lap < r.lap)) {
          const at = players.map((q) => q.s);
          if (!props.stars.hunt) props.stars.reset();
          props.blocks.reset(at); props.balls.reset(at); if (!props.gates.party) props.gates.reset(at);
        }
      }
      r.lastLap = r.lap;
    }
    const inTun = track.inTunnel(r.s);
    if (inTun && !r.tunnelSaid && state.mode === 'race') { sound.say(pickOne(['Tunnel! Whooo!', 'Into the tunnel!', 'Ooh, sparkly lights!']), { pitch: 1.5 }); sound.whee(); toast('TUNNEL!', r); }
    r.tunnelSaid = inTun;
  }
}

// games against the clock
function tickClock(dt) {
  if (!mode.time || state.mode !== 'race') return;
  state.timeLeft -= dt;
  const t = Math.ceil(state.timeLeft);
  if (t !== state.lastTick) {
    state.lastTick = t;
    if (t === 10) { toast('10 SECONDS!'); sound.say('Ten seconds!'); }
    if (t > 0 && t <= 5) { bigText(String(t)); sound.beep(false); }
  }
  if (state.timeLeft <= 0) {
    sound.beep(true);
    [...players].sort((a, b) => score(b) - score(a)).forEach((r, k) => { r.finished = true; r.order = k + 1; endPower(r); });
    endRace();
  }
}

function rankedRacers() {
  if (mode.time && player) return [...[...players].sort((a, b) => score(b) - score(a)), ...racers.filter((r) => !r.isPlayer)];
  return [...racers].sort((a, b) => (a.finished && b.finished ? a.order - b.order : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
}

function onPlayerFinish(r) {
  endPower(r);
  r.doneT = 0;
  fx.confettiPop(r.x, r.y + 2, r.z, 80);
  if (mode.id === 'ghost') { r.time = state.raceT; endRace(); return; }
  // two players: the first one home waves the other in
  if (split() && players.some((p) => !p.finished)) {
    sound.fanfare();
    state.waitT = 0; r.ui.el.classList.add('done');
    toast(r.order === 1 ? 'WIN!' : 'FINISH!', r);
    sound.say(`Player ${r.pn + 1} is home!`);
    return;
  }
  endRace();
}

function endRace() {
  stopCrazy(); sound.rush = 1; if (!O.calm && !mode.time) state.slow = 0.9;
  state.mode = 'finish'; state.finishT = 0;
  sound.fanfare();
  world.crowd.setExcite(1);
  const top = [...players].sort((a, b) => a.order - b.order)[0], place = top.order;
  let say, big = 'FINISH!', head, line, icon;
  if (mode.time) {
    const pts = score(top), medal = mode.goals.filter((g) => pts >= g).length, u = mode.unit;
    big = "TIME'S UP!"; icon = medal ? MEDALS[medal - 1] : mode.emoji;
    if (split()) {
      const [a, b] = players.map(score);
      head = a === b ? "IT'S A TIE!" : `PLAYER ${top.pn + 1} WINS!`; icon = a === b ? '🤝' : '🏆';
      line = `1️⃣ ${u} ${a}   2️⃣ ${u} ${b}`; say = a === b ? "It's a tie! Hooray for both!" : `Player ${top.pn + 1} wins! Hooray!`;
    } else {
      const old = best.get(bestKey()), rec = best.score(bestKey(), pts) && old > 0;
      head = `${pts} ${mode.word}!`; line = rec ? '🎉 New record!' : old ? `Best: ${u} ${Math.max(old, pts)}` : `${u} Super job!`;
      say = `${pts} ${mode.word.toLowerCase()}! ${rec ? 'A new record!' : 'Amazing!'}`;
    }
  } else if (mode.id === 'ghost') {
    const t = top.time, old = runs.get(runKey()), target = ghost.run.time, beat = t < target;
    if (!old || t < old.time) runs.save(runKey(), t, top.def.id, ghost.rec, COURSES[courseIdx].id !== 'surprise');
    big = beat ? 'WIN!' : 'FINISH!'; icon = beat ? '🏆' : '👻'; head = beat ? 'YOU BEAT IT!' : 'SO CLOSE!';
    line = `⏱️ ${fmtTime(t)}   👻 ${fmtTime(target)}`; say = beat ? 'You beat the ghost! Hooray!' : 'The ghost got there first! Try again!';
  } else {
    const words = ['', 'You win! Hooray!', 'Second place! Great driving!', 'Third place! Well done!', 'Fourth place! Super job!', 'Fifth place! Good racing!', 'You finished! Hooray!'];
    if (place === 1) big = 'WIN!';
    icon = place === 1 ? '🏆' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🎖️';
    head = split() ? `PLAYER ${top.pn + 1} WINS!` : place === 1 ? 'YOU WIN!' : `${place}${ord(place)} PLACE!`;
    line = split() ? players.map((p) => `${p.pn ? '2️⃣' : '1️⃣'} ${p.order}${ord(p.order)} ⭐ ${p.stars}`).join('   ') : `⭐ × ${player.stars}`;
    say = split() ? `Player ${top.pn + 1} wins! What a race!` : words[place] || words[6];
    if (split()) icon = '🏆';
    if (cup) {
      cup.score(rankedRacers());
      line = `${cup.def.emoji} Race ${cup.i + 1} of ${cup.rounds.length}`;
      if (cup.done) {
        const t = cup.table, me = t.find((e) => e.me), rank = cup.rank = t.indexOf(me) + 1; cup.fresh = trophies.win(cup.def.id, rank);
        icon = TROPHY[rank] || '🎖️'; line = `${cup.def.emoji} ${cup.def.name}`;
        head = split() ? `PLAYER ${me.pn + 1} WINS!` : rank === 1 ? 'CHAMPION!' : `${rank}${ord(rank)} PLACE!`;
        cup.say = split() ? `Player ${me.pn + 1} wins the ${cup.def.name}! Hip hip hooray!` : rank === 1 ? `You won the ${cup.def.name}! You are the champion!` : rank < 4 ? `You won a ${rank === 2 ? 'silver' : 'bronze'} trophy! Fantastic!` : `You finished the ${cup.def.name}! Super driving!`;
      }
    }
  }
  setTimeout(() => sound.say(say), 600);
  bigText(big, big === "TIME'S UP!" ? 'go small' : 'go');
  syncFinish();
  $('trophy').textContent = icon; $('finishText').textContent = head; $('finishStars').textContent = line;
  releaseWake();
}

const ord = (n) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

// ---------------------------------------------------------------- cameras
const newCam = () => ({ heading: 0, shake: 0, dir: { t: 0, shot: 0, target: null, h: 0 }, orbit: 0, look: new THREE.Vector3(), lift: 0 });
let camera2;
// one eye per player; camera and cam always point at the one being moved
const eyes = [{ camera: null, cam: newCam() }, { camera: null, cam: newCam() }];
let cam = eyes[0].cam;
function lookWith(e) { camera = e.camera; cam = e.cam; }
function camShake(v, r = player) { if (!O.calm && r?.eye) r.eye.cam.shake = Math.max(r.eye.cam.shake, v); }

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
  if (r.ride) { rideCam(dt, r); return; }
  if (cam.ease > 0) { cam.ease -= dt * 0.9; cam.heading = r.heading; if (cam.ease > 0) { chaseCam(dt, r, 5 + (1 - cam.ease) * 22); return; } }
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

// stand back and watch the crazy bits
function rideCam(dt, r) {
  const st = r.ride.st, p = {};
  if (r.ride.kind === 'loop') {
    track.pointAt(st.s - 15 / Math.min(1, camera.aspect * 0.9 + 0.1), 5.2, p); const q = track.pointAt(st.s + LOOP.D / 2, 0, {});
    setCam(p.x, p.y + 6.5, p.z, lerp(q.x, r.x, 0.45), lerp(q.y + LOOP.R * 0.9, r.y, 0.5), lerp(q.z, r.z, 0.45), dt, 4.5);
    camera.fov = damp(camera.fov, baseFov() + 14, 3, dt);
  } else if (!r.ride.bang) {
    track.pointAt(st.s - 11, CANNON.lat - 4.5, p); const q = track.pointAt(st.s + 5, CANNON.lat - 0.5, {});
    setCam(p.x, p.y + 4.4, p.z, q.x, q.y + 3.6, q.z, dt, 4.5); camera.fov = damp(camera.fov, baseFov() + 4, 3, dt);
  } else {
    const h = r.heading; cam.heading = dampAngle(cam.heading, h, 3, dt);
    const back = 10.5 + r.cars.length * 5;
    setCam(r.x - Math.sin(cam.heading) * back, r.y + 3.4 + r.cars.length * 1.6, r.z - Math.cos(cam.heading) * back, r.x + Math.sin(h) * 7, r.y - 1.5, r.z + Math.cos(h) * 7, dt, 9);
    camera.fov = damp(camera.fov, baseFov() + (O.calm ? 6 : 18), 3, dt);
  }
  cam.y = r.groundY; camera.updateProjectionMatrix();
}

// how much another car gets between r and a camera dist behind it, 0..1
function crowding(r, dist, fx_, fz_) {
  let block = 0;
  const test = (x, z) => {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * fx_ + dz * fz_;
    if (along > -1.5 || along < -(dist + 2.5)) return;
    const side = Math.abs(-dx * fz_ + dz * fx_);
    if (side < 3.2) block = Math.max(block, 1 - side / 3.2);
  };
  for (const o of racers) {
    if (o === r || o.y - r.y > 3) continue; // someone floating overhead is out of the way
    test(o.x, o.z);
    for (const c of o.cars) test(c.root.position.x, c.root.position.z);
  }
  return block;
}

function chaseCam(dt, r, k = 0) {
  const far = O.camera === 'far' && r.isPlayer ? 1.45 : 1;
  const big = r.scale * silly.big;
  let dist = far * (r.def.camDist || 9.8) * backOff() * (0.5 + 0.5 * big);
  let h = (far > 1 ? 1.3 : 1) * (r.def.id === 'stompy' ? 5.2 : 4.4) * (0.55 + 0.45 * r.scale * lerp(silly.big, silly.size[1], 0.6));
  dist += r.cars.length * 2.1 * big; h += r.cars.length * 1.25; // see over the whole train
  cam.heading = dampAngle(cam.heading, r.heading, 4.5, dt);
  const fx_ = Math.sin(cam.heading), fz_ = Math.cos(cam.heading);
  const block = crowding(r, dist, fx_, fz_);
  cam.lift = damp(cam.lift, Math.min(1, block * 1.6), 2.5, dt);
  h += cam.lift * 3.2; dist -= cam.lift * 1.5;
  cam.fly = damp(cam.fly || 0, r.flying ? 1 : 0, 2, dt);
  dist += cam.fly * 4; h += cam.fly * 1.5;
  // inside the tunnel keep the camera under the roof
  if (track.inTunnel(r.s, 6) && !world.theme.tunnelStyle.rings) h = Math.min(h, r.flying ? 4.2 : 5.6);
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

function countdownCam(dt, r) {
  if (state.countT < 0) { introCam(dt, r); return; }
  const e = smoothstep(0, 1, clamp((state.countT - 0.2) / 3.4, 0, 1));
  const fx_ = Math.sin(r.heading), fz_ = Math.cos(r.heading), rx = -Math.cos(r.heading), rz = Math.sin(r.heading);
  const dist = (r.def.camDist || 9.8) * backOff();
  // start face to face in the gap between the lanes, then swing up over the grid
  const arc = Math.sin(e * Math.PI), side = -Math.sign(r.lat || 1) * ((1 - e) * 3.2 + arc * 2.2);
  cam.lift = Math.min(1, crowding(r, dist, fx_, fz_) * 1.6);
  const along = lerp(7, -dist + cam.lift * 1.5, e);
  setCam(r.x + fx_ * along + rx * side, r.y + lerp(1.9, 4.4 + cam.lift * 3.2, e) + arc * 4, r.z + fz_ * along + rz * side,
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
const show = { scene: null, cam: null, slot: null, table: null, model: null, popT: 1, hopY: 0, hopV: 0, bulbs: null, stage: null, winners: [] };
function buildShowroom() {
  const s = new THREE.Scene();
  const atm = show.atm = atmosphere(THEMES[0]);
  atm.grade = { ...atm.grade, vig: 0.42 };
  const room = buildWorkshop(); s.add(room); // the garage
  show.shelf = buildShelf(); show.shelf.position.set(4.78, 3.05, -10.45); room.add(show.shelf);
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
  const cam_ = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 800);
  Object.assign(show, { scene: s, cam: cam_, slot, table, bulbs, room, fx: makeFx(s) });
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
  if (show.stage?.visible) show.stage.userData.anim(T);
  if (show.room.visible) { show.room.userData.anim(T); show.shelf.userData.anim(T); }
  show.fx.update(dt);
}

// the top three line up on the podium, with fireworks
function showPodium() {
  state.mode = 'podium'; state.podT = 0;
  const order = cup?.done ? cup.table.map((e) => e.r) : rankedRacers();
  const top = order.slice(0, 3);
  show.winners = [];
  if (show.model) show.slot.remove(show.model.root);
  show.model = null;
  if (!show.stage) show.scene.add(show.stage = buildStage()); // curtains and lights, made the first time somebody wins
  show.table.visible = show.room.visible = false; show.stage.visible = true;
  const spots = STEPS;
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
  for (const player of players) if (!top.includes(player)) {
    const m = player.model;
    show.scene.add(m.root);
    m.root.position.set(split() ? (player.pn ? 3 : -3) : 0, 0, 5.2); m.root.rotation.set(0, 0, 0); m.tilt.rotation.set(0, 0, 0);
    m.root.scale.setScalar(player.def.len > 5 ? 4.0 / player.def.len : 0.9);
    show.winners.push({ m, base: 0, hop: 0, v: 0, me: true, place: player.order });
  }
  // fit all three steps across the screen, whatever its shape
  const aspect = innerWidth / innerHeight, fov = 40;
  const fitD = 9.2 / (Math.tan((fov * Math.PI) / 360) * aspect);
  const d = Math.max(17.5, fitD);
  show.view = { d, y: 3.2 + d * 0.12, ly: aspect < 1 ? 3.4 : 2.4 };
  show.cam.position.set(0, 3.2 + d * 0.12, d);
  show.cam.fov = fov;
  show.cam.aspect = aspect;
  show.cam.updateProjectionMatrix();
  show.cam.lookAt(0, aspect < 1 ? 3.4 : 2.4, 0);
  show.fx.clear();
  if (cup?.done && cup.rank < 4) { show.trophy = buildTrophy(cup.rank); show.trophy.position.set(0, 14, 3.7); show.trophy.scale.setScalar(0.86); show.trophy.userData.v = 0; show.scene.add(show.trophy); }
  if (cup?.done) sound.say(cup.say);
  showScreen('finish');
}

// the finish screen: what to do next, and how the cup is going
function syncFinish() {
  const going = cup && !cup.done;
  $('roundBtn').hidden = !going; $('againBtn').hidden = !!going; $('carsBtn').hidden = !!cup;
  $('worldsBtn').textContent = cup ? (going ? '🗺️ Stop' : '🏆 Cups') : '🗺️ Worlds';
  const box = $('cupBoard'); box.hidden = !cup; box.innerHTML = '';
  if (cup) for (const e of cup.table) { const d = document.createElement('div'); d.className = e.me ? (e.pn ? 'me p2' : 'me') : ''; d.innerHTML = `<i>${e.emoji}</i><b>${e.n}</b><small>+${e.got}</small>`; box.appendChild(d); }
}

function updatePodium(dt) {
  state.podT += dt;
  // start close to the winner, then pull back to show everyone
  const v = show.view, e = smoothstep(0.5, 2.3, state.podT); show.cam.position.set(Math.sin(T * 0.35) * 1.1 * e, lerp(4.4, v.y, e), lerp(Math.min(9.5, v.d * 0.55), v.d, e)); show.cam.lookAt(0, lerp(4.5, v.ly, e), 0);
  for (const w of show.winners) {
    w.v -= 30 * dt; w.hop = Math.max(0, w.hop + w.v * dt);
    if (w.hop === 0) {
      w.v = 0;
      if (Math.random() < dt * (w.place === 1 ? 1.4 : 0.6)) { w.v = w.place === 1 ? 8 : 5; w.m.kick(2); if (w.me) sound.horn(hornOf(w.m.def), 0.35); }
    }
    w.m.root.position.y = w.base + w.hop;
    w.m.root.rotation.y = Math.sin(T * 0.8 + w.place) * 0.35;
    w.m.update(dt, T, { speed: 0, steer: 0, look: Math.sin(T * 0.7 + w.place) * 0.6, honk: w.hop > 0.3 ? 0.8 : 0, boost: false });
  }
  if (show.trophy) {
    const t = show.trophy, u = t.userData; u.v -= 26 * dt; t.position.y += u.v * dt;
    if (t.position.y < 0) { t.position.y = 0; if (u.v < -3) { sound.star(5); show.fx.confettiPop(0, 1.5, 5, 60); } u.v = u.v < -2 ? -u.v * 0.42 : 0; }
    t.rotation.y += dt * 1.1; if (Math.random() < dt * 9) show.fx.sparkle.spawn({ x: t.position.x + rnd(-1.4, 1.4), y: t.position.y + rnd(0.6, 3.2), z: t.position.z + 1.2, color: '#ffe9a0', glow: 2, s0: 0.5, s1: 0.1, life: 0.7 });
  }
  if (Math.random() < dt * 2.5) show.fx.firework(rnd(-11, 11), rnd(7, 13), rnd(-6, -2));
  if (Math.random() < dt * 5) show.fx.confettiRain(0, 12, 0, 6, 18);
  updateShowDeco(dt);
}

function snapCar(def, c2, g) {
  placeShowModel(def, false);
  show.slot.scale.setScalar(1); show.slot.position.y = 0.45;
  show.table.rotation.y = -0.65;
  show.model.update(0.016, 1, { speed: 0, steer: 0, look: 0 });
  const tall = (['stompy', 'sprinkles', 'twinkle'].includes(def.id) ? 0.5 : 0) + ((looks[def.id] || {}).h ? 0.5 : 0);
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
const TABS = [['cars', '🚗', 'Cars'], ['paint', '🎨', 'Paint'], ['finish', '✨', 'Finish'], ['hat', '🎩', 'Hats'], ['wheel', '🛞', 'Wheels'], ['trail', '🌈', 'Boost trails'], ['horn', '📯', 'Horns']];
let tab = 'cars', dirtyCar = -1;
function buildTabs() {
  $('tabs').innerHTML = '';
  for (const [id, em, name] of TABS) {
    const b = document.createElement('button');
    b.textContent = em; b.title = name; b.setAttribute('aria-label', name); b.setAttribute('role', 'tab'); b.dataset.tab = id;
    b.addEventListener('click', () => { sound.init(); sound.pop(); setTab(id); sound.say(name); });
    $('tabs').appendChild(b);
  }
  const d = document.createElement('button'); d.textContent = '🎲'; d.title = 'Surprise me!'; d.className = 'dice'; d.setAttribute('aria-label', 'Surprise me!');
  d.addEventListener('click', () => { sound.init(); surpriseLook(); d.classList.remove('roll'); void d.offsetWidth; d.classList.add('roll'); }); $('tabs').appendChild(d);
}
// a whole new outfit at the roll of a dice
function surpriseLook() {
  const def = VEHICLES[selIdx], any = (a, no = 0) => (Math.random() < no ? '' : pickOne(a.slice(1))), c = any(PAINTS, 0.15);
  looks[def.id] = { ...(looks[def.id] || {}), c, f: pickOne(FINISHES).id, h: any(HATS, 0.1).id || '', w: any(WHEELS, 0.15).id || '' }; storage.set('looks', looks);
  dress(def); dirtyCar = selIdx;
  show.hopV = 8; show.model?.kick(4); show.honk = 1; sound.pop(); sound.powerUp(); sound.say(pickOne(['Ta da!', 'Wow!', 'Looking good!', 'Fancy!']), { pitch: 1.6 });
  show.fx.confettiPop(0, 2.6, 0, 50); show.fx.burst(0, 2.6, 1, 40, 8, c ? [c, '#ffffff', '#ffe14d'] : undefined, 0.26, 0.9);
  if (tab === 'cars') flushThumb(); else buildStrip();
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
  if (tab === 'wheel') for (const w of WHEELS) add(w, (l.w || '') === w.id, () => change('w', w.id, w.name + '!'));
  if (tab === 'horn') for (const h of HORNS) add(h, (l.n || '') === h.id, () => {
    looks[def.id] = { ...(looks[def.id] || {}), n: h.id }; storage.set('looks', looks);
    show.hopV = 5; show.model?.kick(3); show.honk = 1; sound.horn(h.id || def.horn, 0.9); show.fx.burst(0, 2.6, 1, 10, 5, undefined, 0.2, 0.6);
  });
  if (tab === 'trail') for (const t of TRAILS) add(t, trailId === t.id, () => { trailId = t.id; storage.set('trail', t.id); trails[0].setColors(t.cols); sound.boost(); sound.say(t.name + '!'); show.fx.burst(0, 2.2, 1.5, 60, 9, t.spark.concat(t.cols.slice(1, 5)), 0.3, 1.1); });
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
  const n = VEHICLES.length, step = i < selIdx ? -1 : 1;
  i = (i + n) % n;
  if (picking && i === picks[0]) i = (i + step + n) % n; // that one is taken
  selIdx = picks[picking] = i;
  storage.set(picking ? 'car2' : 'car', selIdx);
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
    sound.horn(hornOf(def), 0.8);
    show.honk = 1;
    show.fx.confettiPop(0, 2.5, 0, 30);
    setTimeout(() => sound.say(def.say), 250);
  }
}

// ---------------------------------------------------------------- UI helpers
function showScreen(id) {
  for (const s of ['loading', 'title', 'select', 'worlds', 'cups', 'courses', 'draw', 'hud', 'hud2', 'finish']) $(s).classList.toggle('on', s === id);
}
function bigText(text, cls = '') {
  const el = $('big').firstElementChild;
  el.className = cls; el.textContent = text;
  void el.offsetWidth; el.classList.add('anim');
}
// a chequered flag sweeping across
function banner(text) { const el = $('banner'); el.className = ''; el.firstElementChild.textContent = text; void el.offsetWidth; el.className = 'go'; }
function toast(text, r = null) {
  const el = (r && split() ? r.ui.msg : $('toast')).firstElementChild;
  el.className = ''; el.textContent = text; void el.offsetWidth; el.className = 'anim';
}

function buildLogo() {
  const txt = 'NEEDFUL SPEED';
  const cols = ['#ff4f7b', '#ffd23f', '#4fd65a', '#3fb8ff', '#a066ff', '#ff9a3c'];
  let i = 0;
  $('logoText').innerHTML = txt.split(' ').map((w) => `<span class="word">${[...w].map((ch) => { const k = i++; return `<span style="--c:${cols[k % cols.length]};--i:${k}">${ch}</span>`; }).join('')}</span>`).join(' ');
}

const CARDS = [['#8be04e', '#2fa84f'], ['#ffd84d', '#ff9a2e'], ['#ff9ad0', '#f0509a'], ['#7fe0ff', '#2f8df0'], ['#c9a4ff', '#7a4fe0'], ['#ffb36b', '#f0603a'], ['#6fe8c8', '#17a589'], ['#ff9aa8', '#e8344f'], ['#ffe27a', '#e8a21c'], ['#9ad4ff', '#4a6fe8'], ['#fff0c2', '#f2b84b'], ['#e0a4ff', '#b03fd8']].map(([a, b]) => `radial-gradient(circle at 50% 36%, ${a}, ${b})`);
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
    b.innerHTML = `<canvas width="240" height="180"></canvas><span class="nm">${c.name}</span>`; b.style.setProperty('--card', CARDS[i % CARDS.length]);
    b.addEventListener('click', () => pickCourse(i));
    $('courseCards').appendChild(b);
  });
  CUPS.forEach((c, i) => {
    const b = document.createElement('button'); b.style.setProperty('--card', c.card);
    b.innerHTML = (c.rounds ? c.rounds.map(([w], k) => `<i class="s${k}" style="background-image:url('img/${w}.jpg')"></i>`).join('') : '<i class="q">?</i>') + `<span class="won"></span><span class="nm">${c.emoji} ${c.name}</span>`;
    b.addEventListener('click', () => pickCup(i)); $('cupCards').appendChild(b);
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

// one full-screen dashboard, and a small one for each half in two-player games
const ui1 = { pos: $('pos'), lap: $('lap'), star: $('starCount'), boost: $('boost'), power: $('power'), icon: $('powerIcon'), pname: $('powerName'), bar: $('powerBar') };
const halves = [...document.querySelectorAll('#hud2 .half')].map((el) => { const q = (c) => el.querySelector(c); return { el, pos: q('.pos'), lap: q('.lap'), star: q('.star'), boost: q('.boost'), power: q('.pow'), icon: q('.ic'), pname: q('small'), bar: q('.bar'), msg: q('.msg'), honk: q('.honk'), l: q('.l'), r: q('.r') }; });

function buildProgressDots() {
  const bar = $('progress');
  bar.querySelectorAll('.dot').forEach((d) => d.remove());
  const add = (text, cls = '') => { const d = document.createElement('span'); d.className = 'dot' + cls; d.textContent = text; bar.appendChild(d); return d; };
  bar.classList.toggle('medals', !!mode.time);
  if (mode.time && player) {
    mode.goals.forEach((g, k) => { add(MEDALS[k], ' medal').style.left = (g / mode.goals[2]) * 100 + '%'; });
    for (const r of players) r.dot = add(r.def.emoji, ' me');
    return;
  }
  for (const r of racers) r.dot = add(r.def.emoji, r.isPlayer ? ' me' : '');
  if (ghost) ghost.dot = add('👻');
}

let hudAcc = 0;
function updateHud(dt) {
  hudAcc += dt;
  if (hudAcc < 0.1 || !player) return;
  hudAcc = 0;
  const L = track.length, order = rankedRacers(), clock = Math.max(0, Math.ceil(state.timeLeft));
  for (const r of players) {
    const place = order.indexOf(r) + 1, u = r.ui;
    if (mode.id === 'ghost') u.pos.textContent = '⏱️ ' + fmtTime(state.mode === 'countdown' ? 0 : r.time ?? state.raceT);
    else u.pos.innerHTML = `${place}<small>${ord(place)}</small>`;
    u.lap.textContent = mode.time ? `⏱️ ${clock}` : goal ? `🏁 ${clamp(r.lap, 1, goal)}/${goal}` : `🏁 ${Math.max(1, r.lap)} ∞`;
    u.lap.classList.toggle('hurry', !!mode.time && clock <= 10);
    const p = clamp(1 - r.boostCD / BOOST_COOLDOWN, 0, 1);
    u.boost.style.setProperty('--p', (p * 100).toFixed(0) + '%');
    u.boost.classList.toggle('cool', p < 1);
    if (mode.time) r.dot.style.left = clamp((score(r) / mode.goals[2]) * 100, 0, 100).toFixed(2) + '%';
  }
  if (mode.time) return;
  for (const r of racers) {
    const f = r.finished ? 1 : goal ? clamp((r.progress - L) / (goal * L), 0, 1) : r.s / L;
    r.dot.style.left = (f * 100).toFixed(2) + '%';
  }
  if (ghost) ghost.dot.style.left = (clamp(state.raceT / ghost.run.time, 0, 1) * 100).toFixed(2) + '%';
}

// ---------------------------------------------------------------- flow
// leaving a cup puts the chosen game back
function leaveCup() { if (cup) { cup = null; mode = MODES[O.mode] || MODES.race; } }
function goTitle() {
  leaveCup();
  setupRace();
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
  if (show.trophy) { show.scene.remove(show.trophy); show.trophy.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); show.trophy = null; }
  show.table.visible = show.room.visible = true; if (show.stage) show.stage.visible = false;
  show.fx.clear();
}

function goSelect(who = 0) {
  if (typeof who !== 'number') who = 0;
  leaveCup();
  for (const r of players) endPower(r);
  clearRacers();
  picking = who; selIdx = picks[who];
  $('who').hidden = playerCount < 2; $('who').textContent = `Player ${who + 1}`; $('who').className = who ? 'p2' : 'p1';
  [...$('thumbs').children].forEach((b, k) => b.classList.toggle('taken', who > 0 && k === picks[0]));
  resetShowroom(); show.shelf.userData.sync();
  state.mode = 'select';
  showroomCam();
  while (show.slot.children.length) show.slot.remove(show.slot.children[0]);
  show.model = null;
  selectCar(selIdx, false);
  sound.engine(0, false, false);
  showScreen('select');
  setTab('cars');
}

// the big GO button: player two gets a turn to choose as well
function carChosen() {
  if (playerCount > 1 && picking === 0) { flushThumb(); goSelect(1); sound.say('Player two, pick your car!'); return; }
  goWorlds();
}

// three races, one trophy
let cupIdx = 0;
function goCups() {
  leaveCup(); state.mode = 'cups';
  [...$('cupCards').children].forEach((b, k) => { b.classList.toggle('sel', k === cupIdx); b.querySelector('.won').textContent = TROPHY[trophies.get(CUPS[k].id)] || ''; });
  showScreen('cups'); sound.say('Pick a cup!');
}
async function pickCup(i) {
  sound.init(); sound.pop(); cupIdx = i; mode = MODES.race;
  cup = new CupRun(CUPS[i], THEMES.map((t) => t.id), COURSES.map((c) => c.id));
  sound.say(`${cup.def.name}! Three races!`);
  await playRound();
}
async function playRound() {
  const r = cup.round; worldIdx = THEMES.findIndex((t) => t.id === r.world); courseIdx = COURSES.findIndex((c) => c.id === r.course);
  await wipeTo(async () => { await loadWorld(worldIdx); startRace(!paused); });
  if (cup) toast(`${cup.def.emoji} RACE ${cup.i + 1} OF ${cup.rounds.length}`);
}

function goWorlds() {
  leaveCup();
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
  if (playerCount > 1 && mode.solo) setMode('race');
  syncModes();
  [...$('courseCards').children].forEach((b, k) => {
    const c = COURSES[k], cv = b.querySelector('canvas');
    b.classList.toggle('sel', k === courseIdx);
    if (c.id === 'surprise' || (c.id === 'mine' && !mine.line)) { const g = cv.getContext('2d'); g.clearRect(0, 0, 240, 180); g.font = '110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.id === 'mine' ? '✏️' : '🎁', 120, 98); }
    else drawMap(cv, coursePoints(c, t), { mirror: O.mirror });
    if (c.id === 'mine') b.querySelector('.nm').textContent = mine.line ? '✏️ My Track' : 'Draw One!';
  });
  showScreen('courses');
}

function setMode(id) { mode = MODES[id]; O.mode = id; setOption('mode', id); syncModes(); }
function buildModeChips() {
  for (const m of Object.values(MODES)) {
    const b = document.createElement('button');
    b.dataset.v = m.id; b.innerHTML = `<i>${m.emoji}</i><span>${m.name}</span>`;
    b.addEventListener('click', () => { sound.init(); sound.pop(); setMode(m.id); sound.say(m.say); });
    $('modeChips').appendChild(b);
  }
}
function syncModes() {
  for (const b of $('modeChips').children) { b.classList.toggle('sel', b.dataset.v === mode.id); b.setAttribute('aria-pressed', b.dataset.v === mode.id); b.hidden = playerCount > 1 && MODES[b.dataset.v].solo; }
}

// draw your own track
let pad = null;
function goDraw() {
  sound.init(); sound.pop();
  state.mode = 'draw'; showScreen('draw');
  pad ||= new DrawPad($('paper'), {
    ready(line) { mine.line = line; storage.set('drawing', line); $('drawGo').hidden = $('drawWipe').hidden = false; sound.fanfare(); sound.say('Wow! What a great track!'); },
    start() { $('drawGo').hidden = $('drawWipe').hidden = true; sound.pop(); },
    tick() { sound.star(Math.floor(Math.random() * 6)); },
    tooSmall() { sound.say('Draw a big wiggly line!'); },
  });
  pad.emoji = VEHICLES[picks[0]].emoji;
  pad.open(mine.line);
  $('drawGo').hidden = $('drawWipe').hidden = !mine.line;
  sound.say(mine.line ? 'Here is your track! Draw a new one, or press go!' : 'Draw a track with your finger!');
}
async function raceDrawing() { courseIdx = COURSES.findIndex((c) => c.id === 'mine'); storage.set('course', 'mine'); await wipeTo(async () => { await loadWorld(worldIdx); startRace(!paused); }); }

async function pickCourse(i) {
  if (COURSES[i].id === 'mine') { goDraw(); return; }
  sound.init(); sound.pop();
  courseIdx = i; storage.set('course', COURSES[i].id);
  if (COURSES[i].id === 'surprise') surpriseSeed = Math.floor(Math.random() * 1e6);
  sound.say(COURSES[i].name + '!');
  await wipeTo(async () => { await loadWorld(worldIdx); startRace(!paused); });
}

function startRace(intro = false) {
  if (playerCount > 1 && picks[0] === picks[1]) picks[1] = (picks[1] + 1) % VEHICLES.length;
  if (playerCount > 1 && mode.solo) mode = MODES.race;
  const defs = playerCount > 1 ? picks.map((i) => VEHICLES[i]) : [VEHICLES[picks[0]]];
  closeOverlays();
  resetShowroom();
  startDisco();
  trails[0].setColors(trailDef().cols); trails[1].setColors((trailId === 'ocean' ? TRAILS[0] : TRAILS.find((t) => t.id === 'ocean') || TRAILS[1]).cols);
  for (const t of trails) t.pts.length = 0;
  for (const i of inputs) { i.touch.clear(); i.btnL = i.btnR = false; }
  setupRace(defs);
  sound.setEngineKind(defs[0].horn);
  $('honk').textContent = defs[0].emoji; defs.forEach((d, k) => { halves[k].honk.textContent = d.emoji; });
  for (const h of halves) h.el.classList.remove('done');
  state.mode = 'countdown'; state.countT = intro ? -INTRO : 0; state.lastCount = -1; showIntro(intro); state.waitT = 0; state.raceT = 0;
  for (const e of eyes) { e.camera.fov = baseFov(); e.cam.orbit = 0; }
  showScreen(split() ? 'hud2' : 'hud');
  $('hud2').classList.toggle('tall', !sideBySide()); document.body.classList.toggle('two', split());
  world.crowd.setExcite(0.8);
  keepAwake();
}

// disco lights come and go with the switch
let disco = null;
function endDisco() { if (disco) { disco.dispose(); disco = null; } }
function startDisco() { if (!silly.party) endDisco(); else if (!disco) disco = new Disco(world); }

// a quick look at the track before the lights, with its name. Any tap skips it.
const INTRO = 3.6;
function showIntro(on) {
  const el = $('intro'), c = COURSES[courseIdx], t = THEMES[worldIdx]; el.classList.remove('on'); $('hud').classList.toggle('quiet', on); $('hud2').classList.toggle('quiet', on);
  if (!on) return;
  el.style.setProperty('--card', t.card); el.innerHTML = `<b>${t.emoji} ${t.name}</b><span>${cup ? `${cup.def.emoji} Race ${cup.i + 1} of ${cup.rounds.length}` : `${mode.emoji} ${c.id === 'home' ? mode.name : c.id === 'mine' ? 'My Track' : c.name.replace('!', '')}`}</span>`;
  void el.offsetWidth; el.classList.add('on');
}
function skipIntro() { if (state.mode === 'countdown' && state.countT < 0) { state.countT = 0; showIntro(false); return true; } return false; }
function introCam(dt, r) {
  const k = clamp(1 + state.countT / INTRO, 0, 1), st = track.stunts.find((q) => q.kind === 'loop') || track.stunts[0], p = {}, q = {};
  if (k < 0.56) { // past the best bit
    const e = smoothstep(0, 1, k / 0.56), s = (st ? st.s : track.length * 0.45) - lerp(62, 20, e), side = lerp(-5, 9, e); track.pointAt(s, side, p); track.pointAt((st ? st.s : track.length * 0.45) + 4, 0, q);
    const roof = track.inTunnel(track.wrapS(s), 4); setCam(p.x, p.y + (roof ? 3.2 : lerp(12, 5.5, e)), p.z, q.x, q.y + (st ? 7 : 1), q.z, dt);
  } else { // and down to the start line
    const e = smoothstep(0, 1, (k - 0.56) / 0.44), side = -Math.sign(r.lat || 1) * 3.2, fx_ = Math.sin(r.heading), fz_ = Math.cos(r.heading), rx = -fz_, rz = fx_, along = lerp(62, 7, e);
    setCam(r.x + fx_ * along + rx * side * e, r.y + lerp(17, 1.9, e), r.z + fz_ * along + rz * side * e, r.x, r.y + 1.2, r.z, dt);
  }
  camera.fov = baseFov(); camera.updateProjectionMatrix(); cam.heading = r.heading; cam.y = r.y;
}

function updateCountdown(dt) {
  const was = state.countT; state.countT += dt; if (was < 0 && state.countT >= 0) showIntro(false);
  const steps = [[0.6, 'Ready?'], [1.5, '3'], [2.5, '2'], [3.5, '1'], [4.5, 'GO!']];
  let k = -1;
  for (let i = 0; i < steps.length; i++) if (state.countT >= steps[i][0]) k = i;
  if (k !== state.lastCount && k >= 0) {
    state.lastCount = k;
    const txt = steps[k][1];
    if (k === 0) { bigText('Ready?', ''); sound.say('Ready?'); }
    else if (k < 4) { bigText(txt); sound.beep(false); world.startLights.set(k); sound.say(txt, { rate: 1.1 }); for (const r of players) { r.model.kick(1.5); r.honk = 0.5; } }
    else {
      bigText('GO!', 'go'); sound.beep(true); world.startLights.set(4); sound.say('Go!', { pitch: 1.6 });
      state.mode = 'race'; state.raceT = 0;
      // rocket start!
      for (const r of players) { r.boostT = 1.4; camShake(0.3, r); }
      sound.boost();
      setTimeout(() => { for (const r of split() ? players : [null]) toast('ROCKET START!', r); }, 500);
    }
  }
}

// ---------------------------------------------------------------- input
const inputs = [0, 1].map(() => ({ btnL: false, btnR: false, keyL: false, keyR: false, touch: new Map(), tilt: 0, pad: 0 })), input = inputs[0];
function holdButton(el, on, off) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add('down'); on(); });
  const end = () => { el.classList.remove('down'); off && off(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}

function playerHonk(pn = 0) {
  const p = players[typeof pn === 'number' ? pn : 0];
  if (!p || p.honkCD > 0) return;
  p.honkCD = 0.7; p.honk = 1;
  sound.horn(hornOf(p.def));
  if (silly.confetti) fx.confettiPop(p.x, p.y + 2 * p.scale, p.z, 70);
  p.hop(5.2);
  p.model.kick(2);
  fx.burst(p.x, p.y + 3 * p.scale, p.z, 8, 4, ['#ffffff', '#ffe14d', '#ff9ad5'], 0.18);
  const nearby = racers.filter((r) => !r.isPlayer && Math.hypot(r.x - p.x, r.z - p.z) < 45);
  if (nearby.length && Math.random() < 0.75) {
    setTimeout(() => {
      const r = pickOne(nearby);
      if (!r || !racers.includes(r)) return;
      r.honk = 1; r.hop(4); sound.horn(hornOf(r.def), 0.4);
    }, 750);
  }
}

function playerBoost(pn = 0) {
  const p = players[typeof pn === 'number' ? pn : 0];
  if (!p || p.boostCD > 0 || state.mode !== 'race' || p.finished) return;
  p.boostT = Math.max(p.boostT, 2.3); p.boostCD = BOOST_COOLDOWN;
  if (silly.toot) sound.toot(); else sound.boost();
  toast(silly.toot ? 'TOOT!' : 'BOOST!', p); camShake(0.3, p);
  p.model.kick(1.5);
}

// which player and which way a finger on the picture means
function touchSteer(e) {
  let x = e.clientX / innerWidth, pn = 0;
  if (split()) { if (sideBySide()) { pn = x < 0.5 ? 0 : 1; x = (x * 2) % 1; } else pn = e.clientY < innerHeight / 2 ? 0 : 1; }
  return [pn, x < 0.5 ? -1 : 1];
}

function bindInput() {
  holdButton($('leftBtn'), () => (input.btnL = true), () => (input.btnL = false));
  holdButton($('rightBtn'), () => (input.btnR = true), () => (input.btnR = false));
  holdButton($('honk'), () => playerHonk(0));
  holdButton($('boost'), () => playerBoost(0));
  halves.forEach((h, k) => {
    holdButton(h.l, () => (inputs[k].btnL = true), () => (inputs[k].btnL = false));
    holdButton(h.r, () => (inputs[k].btnR = true), () => (inputs[k].btnR = false));
    holdButton(h.honk, () => playerHonk(k)); holdButton(h.boost, () => playerBoost(k));
  });
  const cv = $('game');
  cv.addEventListener('pointerdown', (e) => {
    if (state.mode === 'select') {
      sound.init();
      show.honk = 1; show.hopV = 7; show.model?.kick(3);
      sound.horn(hornOf(VEHICLES[selIdx]), 0.8);
      return;
    }
    if (state.mode === 'podium') {
      const w = show.winners.find((x) => x.me);
      if (w && w.hop === 0) { w.v = 9; sound.horn(hornOf(w.m.def), 0.7); }
      return;
    }
    if (skipIntro()) return;
    if (state.mode !== 'race' && state.mode !== 'countdown') return;
    const [pn, v] = touchSteer(e); inputs[pn].touch.set(e.pointerId, v);
  });
  const lift = (e) => { for (const i of inputs) i.touch.delete(e.pointerId); };
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('pointerleave', lift);
  cv.addEventListener('pointermove', (e) => { for (const i of inputs) if (i.touch.has(e.pointerId)) i.touch.set(e.pointerId, touchSteer(e)[1]); });

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k !== 'escape' && !e.repeat && skipIntro()) return;
    // two players: A and D with W and S for the first, arrow keys for the second
    const arrows = inputs[split() ? 1 : 0];
    if (k === 'arrowleft') arrows.keyL = true;
    if (k === 'arrowright') arrows.keyR = true;
    if (k === 'a') input.keyL = true;
    if (k === 'd') input.keyR = true;
    if (e.repeat) return;
    if (split() && (state.mode === 'race' || state.mode === 'countdown')) {
      if (k === 'w') playerBoost(0); if (k === 's' || k === ' ') playerHonk(0);
      if (k === 'arrowup') playerBoost(1); if (k === 'arrowdown' || k === 'enter') playerHonk(1);
      if (k === 'escape') { if (!$('options').hidden) closeOptions(); else setPitStop(!pitStop); }
      if (k === ' ') e.preventDefault();
      return;
    }
    if (k === ' ' || k === 'h') { e.preventDefault(); if (state.mode === 'select') $('goBtn').click(); else playerHonk(); }
    if (k === 'arrowup' || k === 'w' || k === 'shift' || k === 'b') playerBoost();
    if (state.mode === 'select' && k === 'arrowleft') selectCar(selIdx - 1);
    if (state.mode === 'select' && k === 'arrowright') selectCar(selIdx + 1);
    if (/^[1-8]$/.test(k)) { if (state.mode === 'worlds') { pickWorld(+k - 1); return; } if (state.mode === 'courses') { pickCourse(+k - 1); return; } if (state.mode === 'cups' && CUPS[+k - 1]) { pickCup(+k - 1); return; } }
    if (k === 'enter') {
      if (state.mode === 'title') $('playBtn').click();
      else if (state.mode === 'select') $('goBtn').click();
      else if (state.mode === 'worlds') pickWorld(worldIdx);
      else if (state.mode === 'courses') pickCourse(courseIdx);
      else if (state.mode === 'cups') pickCup(cupIdx);
      else if (state.mode === 'podium') $(cup && !cup.done ? 'roundBtn' : 'againBtn').click();
      else if (state.mode === 'draw' && !$('drawGo').hidden) raceDrawing();
    }
    if (k === 'escape' && !$('silly').hidden) { closeSilly(); return; }
    if (k === 'escape' && !$('options').hidden) { closeOptions(); return; }
    if (k === 'escape' && state.mode === 'race') { setPitStop(!pitStop); return; }
    if (k === 'c' && state.mode === 'race') $('camBtn').click();
    if (k === 'escape' && ['race', 'countdown', 'finish', 'podium', 'worlds', 'cups', 'courses', 'draw'].includes(state.mode)) { if (state.mode === 'draw') goCourses(); else if (state.mode === 'courses' || state.mode === 'cups') goWorlds(); else goSelect(); }
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'a' || k === 'arrowleft') { if (k === 'a') input.keyL = false; else for (const i of inputs) i.keyL = false; }
    if (k === 'd' || k === 'arrowright') { if (k === 'd') input.keyR = false; else for (const i of inputs) i.keyR = false; }
  });
  addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  const play = (n) => {
    sound.init(); sound.pop();
    goFullscreen();
    playerCount = n;
    goSelect();
    setTimeout(() => sound.say(n > 1 ? 'Player one, pick your car!' : 'Pick your car!'), 200);
  };
  $('playBtn').addEventListener('click', () => play(1));
  $('play2Btn').addEventListener('click', () => play(2));
  $('prevBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx - 1); });
  $('nextBtn').addEventListener('click', () => { sound.init(); selectCar(selIdx + 1); });
  $('goBtn').addEventListener('click', () => { sound.init(); sound.pop(); carChosen(); });
  $('worldsBack').addEventListener('click', () => { sound.pop(); goSelect(); });
  $('drawBack').addEventListener('click', () => { sound.pop(); goCourses(); });
  $('drawWipe').addEventListener('click', () => { sound.pop(); pad.open(null); $('drawGo').hidden = $('drawWipe').hidden = true; });
  $('drawGo').addEventListener('click', () => { sound.init(); sound.pop(); raceDrawing(); });
  $('coursesBack').addEventListener('click', () => { sound.pop(); goWorlds(); });
  $('cupsBtn').addEventListener('click', () => { sound.init(); sound.pop(); goCups(); });
  $('cupsBack').addEventListener('click', () => { sound.pop(); goWorlds(); });
  $('roundBtn').addEventListener('click', async () => { sound.pop(); if (!cup || cup.done) return; cup.next(); await playRound(); });
  $('againBtn').addEventListener('click', async () => { sound.pop(); if (cup) { pickCup(cupIdx); return; } await wipeTo(async () => { await loadWorld(worldIdx); startRace(); }); });
  $('carsBtn').addEventListener('click', () => { sound.pop(); wipeTo(() => goSelect()); });
  $('worldsBtn').addEventListener('click', () => { sound.pop(); wipeTo(() => { const c = cup?.done; goSelect(); if (c) goCups(); else goWorlds(); }); });
  document.querySelectorAll('.musicBtn').forEach((b) => b.addEventListener('click', () => { sound.init(); setOption('music', O.music ? 0 : storage.get('lastMusic', 3)); sound.pop(); }));
  document.querySelectorAll('.sillyBtn').forEach((b) => b.addEventListener('click', () => { sound.init(); sound.pop(); openSilly(); }));
  $('sillyClose').addEventListener('click', () => { sound.pop(); closeSilly(); });
  $('silly').addEventListener('click', (e) => { if (e.target === $('silly')) closeSilly(); });
  document.querySelectorAll('.optBtn').forEach((b) => b.addEventListener('click', () => { sound.init(); sound.pop(); openOptions(); }));
  $('optClose').addEventListener('click', () => { sound.pop(); closeOptions(); });
  $('options').addEventListener('click', (e) => { if (e.target === $('options')) closeOptions(); });
  $('camBtn').addEventListener('click', () => { const v = ['chase', 'far', 'bonnet', 'sky']; setOption('camera', v[(v.indexOf(O.camera) + 1) % v.length]); sound.pop(); });
  $('resumeBtn').addEventListener('click', () => { sound.pop(); setPitStop(false); });
  $('restartBtn').addEventListener('click', async () => { sound.pop(); closeOverlays(); await wipeTo(async () => { await loadWorld(worldIdx); startRace(); }); });
  $('quitBtn').addEventListener('click', () => { sound.pop(); closeOverlays(); goSelect(); });

  // hold the home button for a second to leave the race (toddler-proof)
  document.querySelectorAll('.home').forEach((home) => {
  const ring = home.querySelector('circle');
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
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hidden = true; sound.suspend(); } else if (hidden) wakeUp();
  });

  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('installBtn').style.display = 'grid'; });
  $('installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch { /* ignore */ } deferred = null; $('installBtn').style.display = 'none'; });
}

function syncToggles() {
  document.querySelectorAll('.musicBtn').forEach((b) => { b.style.opacity = O.music ? '1' : '0.45'; });
  document.body.classList.toggle('sides', O.controls !== 'buttons');
  document.querySelectorAll('.sillyBtn').forEach((b) => { b.classList.toggle('sel', silly.any); b.setAttribute('aria-pressed', silly.any); });
}

// ---------------------------------------------------------------- options and the pit stop menu
let pitStop = false;
function setPitStop(on) {
  pitStop = on; $('pause').hidden = !on;
  sound.engine(0, false, false);
  if (on) { for (const i of inputs) { i.touch.clear(); i.btnL = i.btnR = false; } sound.say('Pit stop!'); }
}
function closeOverlays() { pitStop = false; $('pause').hidden = $('options').hidden = $('silly').hidden = true; }
function openSilly() { syncSilly($('sillyGrid')); $('silly').hidden = false; sound.say('Silly stuff!'); }
function closeSilly() { $('silly').hidden = true; }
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
  if (k === 'tone') { sound.setTone(v); sound.say('Hello! This is my voice!'); }
  if (k === 'btn') document.body.dataset.btn = v;
  if (k === 'gifts') props?.gifts.amount(v);
  if (k === 'silly') { readSilly(); for (const m of models.values()) sillyLook(m); if (players.length) startDisco(); }
  if (k === 'camera' && state.mode === 'race') toast({ chase: 'BEHIND', far: 'FAR AWAY', bonnet: 'DRIVER', sky: 'SKY HIGH' }[v]);
  if (k === 'controls') askTilt();
  syncToggles();
}
onOption(applyOption);
for (const k of ['music', 'sfx']) sound.setVolume(k, VOL[O[k]] ?? 1);
sound.setVoice(O.voice); sound.setTone(O.tone); document.body.dataset.btn = O.btn;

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
  for (const i of inputs) i.pad = 0;
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean);
  for (const [n, p] of pads.entries()) {
    // with two players the first controller is player one, the next is player two
    const pn = split() ? n % 2 : 0, input = inputs[pn];
    const ax = p.axes[0] || 0, b = (i) => !!p.buttons[i]?.pressed;
    const st = clamp((Math.abs(ax) > 0.16 ? ax * 1.1 : 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), -1, 1);
    input.pad = clamp(input.pad + st, -1, 1);
    const now = { a: b(0) || b(7), x: b(1) || b(2) || b(3) || b(6), s: b(9), l: st < -0.6, r: st > 0.6 }, was = padWas[p.index] || {};
    const hit = (k) => now[k] && !was[k];
    padWas[p.index] = now;
    if (state.mode === 'race' || state.mode === 'countdown') {
      if (hit('a') && skipIntro()) continue;
      if (hit('s')) setPitStop(!pitStop);
      else if (pitStop) { if (hit('a')) setPitStop(false); } else { if (hit('a')) playerBoost(pn); if (hit('x')) playerHonk(pn); }
    } else if (state.mode === 'title') { if (hit('a') || hit('s')) $('playBtn').click(); }
    else if (state.mode === 'select') { if (hit('l')) selectCar(selIdx - 1); if (hit('r')) selectCar(selIdx + 1); if (hit('a') || hit('s')) carChosen(); }
    else if (state.mode === 'worlds') { if (hit('l') || hit('r')) { worldIdx = (worldIdx + (now.r ? 1 : THEMES.length - 1)) % THEMES.length; goWorlds(); } if (hit('a')) pickWorld(worldIdx); if (hit('x')) goSelect(); }
    else if (state.mode === 'courses') { if (hit('l') || hit('r')) { courseIdx = (courseIdx + (now.r ? 1 : COURSES.length - 1)) % COURSES.length; goCourses(); } if (hit('a')) pickCourse(courseIdx); if (hit('x')) goWorlds(); }
    else if (state.mode === 'cups') { if (hit('l') || hit('r')) { cupIdx = (cupIdx + (now.r ? 1 : CUPS.length - 1)) % CUPS.length; goCups(); } if (hit('a')) pickCup(cupIdx); if (hit('x')) goWorlds(); }
    else if (state.mode === 'draw') { if (hit('a') && !$('drawGo').hidden) raceDrawing(); if (hit('x')) goCourses(); }
    else if (state.mode === 'podium') { if (hit('a')) $(cup && !cup.done ? 'roundBtn' : 'againBtn').click(); if (hit('x')) $('carsBtn').click(); }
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
// If one part of the game trips over, the rest carries on: the camera must always follow and the picture must always move.
const oops = [];
function safely(fn, ...a) {
  try { return fn(...a); } catch (e) {
    const what = `${e?.message} ${String(e?.stack).split('\n')[1] || ''}`;
    if (!oops.includes(what) && oops.length < 20) { oops.push(what); console.error(e); }
  }
}

function wakeUp() {
  hidden = false; last = performance.now(); sound.resume();
  if (state.mode === 'race' || state.mode === 'countdown') keepAwake();
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (hidden && !document.hidden) wakeUp(); // some browsers forget to say that the page is back
  if (paused || hidden) return;
  dt = clamp(dt, 0, 1 / 20);
  const real = dt;
  if (state.slow > 0 && !pitStop) { state.slow -= dt; dt *= state.slow > 0.25 ? 0.28 : 0.28 + (0.25 - Math.max(0, state.slow)) * 2.8; } // savour the finish
  T += dt;
  // keep it smooth on slower tablets
  ftAcc += real; ftN++; ftT += real;
  if (ftT > 4) {
    if (ftAcc / ftN > 0.027 && gfxPick === 'auto' && state.mode !== 'loading') {
      stepDown();
    }
    ftAcc = ftN = ftT = 0;
  }
  pollPad();
  if (!pitStop) safely(update, dt);
  safely(render);
}

function render() {
  const indoors = state.mode === 'draw' || state.mode === 'select' || state.mode === 'worlds' || state.mode === 'cups' || state.mode === 'courses' || state.mode === 'podium';
  if (state.mode === 'loading') return;
  const atm = indoors ? show.atm : world.atm;
  if (post.atm !== atm) { post.atm = atm; post.setLook(atm); }
  U.time.value = T;
  post.look.speed = indoors || !player || split() || O.calm ? 0 : damp(post.look.speed, player.boostT > 0 && state.mode === 'race' ? 1 : 0, 6, 1 / 60);
  if (indoors) post.render(show.scene, show.cam);
  else if (split()) {
    const wide = sideBySide();
    post.render(scene, eyes[0].camera, players.map((r, k) => ({
      camera: r.eye.camera, x: wide ? k * 0.5 : 0, y: wide ? 0 : k ? 0 : 0.5, w: wide ? 0.5 : 1, h: wide ? 1 : 0.5,
      before: () => { aimLamp(r); world.view(r.eye.camera, r); r.eye.camera.updateMatrixWorld(); },
    })));
  } else post.render(scene, camera);
}

// the headlamp is one real light, so it moves to whichever car is being drawn
function aimLamp(r) {
  if (!headlamp || !r) return;
  const fx_ = Math.sin(r.heading), fz_ = Math.cos(r.heading);
  headlamp.intensity = 95;
  headlamp.position.set(r.x + fx_ * 1.5, r.y + 2.2, r.z + fz_ * 1.5);
  headlamp.target.position.set(r.x + fx_ * 20, r.y - 0.5, r.z + fz_ * 20);
  headlamp.updateMatrixWorld(); headlamp.target.updateMatrixWorld();
}

function update(dt) {
  if (state.mode === 'draw') { pad.update(dt); return; }
  if (state.mode === 'select' || state.mode === 'worlds' || state.mode === 'cups' || state.mode === 'courses') { updateShowroom(dt); return; }
  if (state.mode === 'podium') { updatePodium(dt); return; }
  if (state.mode === 'loading') return;

  if (state.mode === 'countdown') updateCountdown(dt);
  safely(updateRacers, dt);
  if (state.mode === 'race' || state.mode === 'finish') {
    safely(collectStars, dt);
    safely(checkLaps);
    safely(tickPower, dt);
    safely(tickClock, dt);
    for (const r of players) r.boostCD = Math.max(0, r.boostCD - dt);
    if (ghost && state.mode === 'race') while (ghost.rec.length / 4 <= state.raceT / STEP) record(player, ghost.rec);
    state.raceT += dt;
    // don't keep the winner waiting for ever
    if (split() && state.mode === 'race' && players.some((p) => p.finished)) {
      state.waitT += dt;
      if (state.waitT > 30) { for (const p of players) if (!p.finished) { p.finished = true; p.order = ++finishCount; } endRace(); }
    }
    if (state.raceT > 3.5 && state.raceT - dt <= 3.5) world.startLights.set(0);
  }
  safely(updateProps, dt);
  if (disco) disco.update(T, (player || racers[0] || { s: 0 }).s, sound.tune?.bpm, 1 / dim);
  fx.update(dt, camera.position);

  if (ghost) ghost.update(dt, T, state.mode === 'countdown' ? 0 : state.raceT);
  if (state.mode === 'title') attractCam(dt);
  else for (const r of players) {
    lookWith(r.eye);
    if (state.mode === 'countdown') countdownCam(dt, r);
    else if (r.finished) orbitCam(dt, r);
    else raceCam(dt, r);
  }
  lookWith(eyes[0]);
  if (state.mode === 'finish') {
    state.finishT += dt;
    for (const r of players) {
      if (state.finishT < 6 && Math.random() < dt * 3) {
        fx.firework(r.x + rnd(-25, 25), r.y + rnd(14, 26), r.z + rnd(-25, 25));
        if (Math.random() < 0.5) sound.thump();
      }
      if (state.finishT < 3 && Math.random() < dt * 4) fx.confettiRain(r.x, r.y + 10, r.z, 12, 16);
    }
    if (state.finishT > 3.2 && !wiping()) wipeTo(() => { if (state.mode === 'finish') showPodium(); });
  }

  if (player && state.mode !== 'podium') {
    for (const r of players) {
      const boosting = r.boostT > 0 && state.mode === 'race' && !r.finished, rear = r.model.flames[0];
      let rxp = r.x - Math.sin(r.heading) * 2.2, rzp = r.z - Math.cos(r.heading) * 2.2;
      if (rear) { tmpV.set(0, 0.1, rear.position.z); r.model.root.localToWorld(tmpV); rxp = tmpV.x; rzp = tmpV.z; }
      trails[r.pn].update(dt, boosting, rxp, (r.flying ? r.y : r.groundY) + 0.15, rzp, r.heading);
      if (boosting) {
        const f = [Math.sin(r.heading), Math.cos(r.heading)];
        for (let i = 0; i < 2; i++) {
          const a = rnd(-1, 1) * 7, d = rnd(12, 30);
          fx.speedStreak(r.x + f[0] * d - f[1] * a, r.y + rnd(0.5, 5), r.z + f[1] * d + f[0] * a, -f[0] * 70, 0, -f[1] * 70);
        }
      }
    }
    const loud = players.reduce((a, b) => (b.speed > a.speed ? b : a));
    sound.engine(loud.speed, players.some((r) => r.boostT > 0), state.mode === 'race' || state.mode === 'countdown');
    updateHud(dt);
  } else for (const t of trails) t.update(dt, false, 0, 0, 0, 0);

  const focus = player || cam.dir.target || racers[0];
  aimLamp(focus);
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
  trails = [new RainbowTrail(scene), new RainbowTrail(scene)];
  skids = new Skids(scene);
  setLoad(18, 'Painting the sky…');
  await nextFrame();
  const car = params.get('car');
  if (car) { const i = VEHICLES.findIndex((v) => v.id === car); if (i >= 0) selIdx = picks[0] = i; }
  if (params.has('mode') && MODES[params.get('mode')]) mode = MODES[params.get('mode')];
  if (params.get('players') === '2') playerCount = 2;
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
  buildModeChips();
  renderOptions($('optBody'), () => sound.pop());
  buildSilly($('sillyGrid'), (s, on) => { sound.init(); if (on) { if (s.id === 'toot') sound.toot(); else if (s.id === 'boing') sound.boing(2); else sound.powerUp(); sound.say(s.name + '!'); } else sound.pop(); });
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
  get track() { return track; }, get stars() { return player ? player.stars : 0; }, get power() { return player && player.power; }, get players() { return players; }, get mode() { return mode; }, get ghost() { return ghost; }, inputs, eyes, sound, VEHICLES, THEMES,
  startRace: (id) => { const i = VEHICLES.findIndex((v) => v.id === id); if (i >= 0) selIdx = picks[0] = i; startRace(); }, setMode(id) { mode = MODES[id]; }, setPlayers(n, car2) { playerCount = n; const i = VEHICLES.findIndex((v) => v.id === car2); if (i >= 0) picks[1] = i; },
  loadWorld: (id, course) => { if (course) courseIdx = COURSES.findIndex((c) => c.id === course); return loadWorld(THEMES.findIndex((t) => t.id === id), false); }, COURSES, pickWorld,
  get cup() { return cup; }, CUPS, pickCup, goCups, goSelect, goTitle, goWorlds, honk: playerHonk, boost: playerBoost, givePower: (kind, k = 0) => givePower(players[k], kind), input, showPodium,
  sim(seconds, step = 1 / 60, draw = true) { for (let t = 0; t < seconds; t += step) { T += step; update(step); } if (draw) render(); },
  setLaps(n) { laps = n; }, O, setOption, setTab, looks, dress,
  get world() { return world; }, get show() { return show; }, selectCar, get camera() { return camera; },
  get renderer() { return renderer; }, get scene() { return scene; }, get post() { return post; }, get props() { return props; }, get crazy() { return show_; }, get oops() { return oops; }, givePowerTo: givePower,
  pause(v) { paused = v; }, render, step(dt) { T += dt; update(dt); },
};

boot().catch((err) => {
  console.error(err);
  const el = $('loadErr');
  el.style.display = 'block';
  el.textContent = 'Oops! This device could not start the 3D engine. ' + (err && err.message ? err.message : '');
});
