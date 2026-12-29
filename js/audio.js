// Every sound is synthesised live with WebAudio, so the game ships with no audio files.

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Original music: one loop per world (8 bars of eighth notes each).
const MAJ = [0, 4, 7], MIN = [0, 3, 7];
const TUNES = {
  city: { // a strutting, finger-clicking walk down the avenue
    bpm: 126, lead: 'pluck', drums: 'pop',
    root: [48, 45, 41, 43, 48, 52, 41, 43], chord: [MAJ, MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ],
    mel: [
      [72, null, 76, 79, null, 81, 79, null], [76, null, 72, 76, null, 79, 76, null],
      [77, null, 81, 84, null, 81, 77, null], [79, 81, 79, 77, 74, null, 71, null],
      [72, null, 76, 79, null, 84, 83, 79], [83, null, 79, 76, null, 79, 83, null],
      [84, 81, 77, null, 81, 77, 72, null], [74, null, 79, 77, 74, 71, 72, null],
    ],
  },
  canyon: { // a bouncy cowboy trot
    bpm: 132, lead: 'pluck', drums: 'shaker',
    root: [43, 43, 48, 43, 50, 48, 43, 50], chord: [MAJ, MAJ, MAJ, MAJ, MAJ, MAJ, MAJ, MAJ],
    mel: [
      [67, 71, 74, null, 74, 76, 74, 71], [74, null, 79, null, 74, 71, 67, null],
      [72, 76, 79, null, 79, 81, 79, 76], [74, null, 71, 74, 79, null, null, null],
      [78, null, 81, 78, 74, null, 78, null], [76, 79, 76, 72, 76, null, 79, null],
      [79, 78, 76, 74, 71, null, 74, null], [69, 74, 72, 69, 67, null, null, null],
    ],
  },
  spooky: { // tiptoeing about, more giggle than ghoul
    bpm: 112, lead: 'bell', drums: 'pop',
    root: [45, 45, 50, 45, 41, 50, 52, 45], chord: [MIN, MIN, MIN, MIN, MAJ, MIN, MAJ, MIN],
    mel: [
      [69, null, 72, null, 76, null, 72, null], [75, 76, null, 72, 69, null, null, null],
      [74, null, 77, null, 81, null, 77, null], [76, 75, 76, null, 72, null, 69, null],
      [77, null, 81, 77, 72, null, 77, null], [74, null, 77, 74, 69, null, 74, null],
      [76, null, 80, null, 83, null, 80, 76], [81, null, 76, null, 69, null, null, null],
    ],
  },
  clouds: { // drifting and dreamy
    bpm: 104, lead: 'bell', drums: 'soft', arp: true,
    root: [48, 52, 53, 55, 45, 52, 53, 55], chord: [MAJ, MIN, MAJ, MAJ, MIN, MIN, MAJ, MAJ],
    mel: [
      [79, null, null, 84, 83, null, 79, null], [76, null, null, 79, 83, null, null, null],
      [81, null, null, 84, 88, null, 84, null], [86, null, 83, null, 79, null, null, null],
      [84, null, null, 88, 84, null, 81, null], [83, null, null, 79, 76, null, null, null],
      [77, null, 81, null, 84, null, 81, null], [83, null, 86, null, 84, null, null, null],
    ],
  },
  beach: {
    bpm: 122, lead: 'pluck', drums: 'shaker',
    root: [48, 53, 55, 48, 45, 50, 55, 48], chord: [MAJ, MAJ, MAJ, MAJ, MIN, MIN, MAJ, MAJ],
    mel: [
      [79, null, 76, 79, null, 76, 79, 81], [81, null, 77, 81, null, 77, 81, null],
      [83, null, 79, 83, null, 81, 79, 77], [76, null, 79, null, 84, null, null, null],
      [84, 81, null, 76, 81, null, 76, null], [81, 77, null, 74, 77, null, 81, null],
      [79, null, 77, 74, null, 77, 79, 83], [84, null, 79, 76, 72, null, null, null],
    ],
  },
  dino: {
    bpm: 116, lead: 'synth', drums: 'tribal',
    root: [45, 45, 43, 45, 41, 43, 45, 45], chord: [MIN, MIN, MAJ, MIN, MAJ, MAJ, MIN, MIN],
    mel: [
      [69, null, 69, 72, null, 69, 76, null], [74, 72, 69, null, 67, null, 69, null],
      [67, null, 67, 71, null, 67, 74, null], [72, 71, 69, null, 64, null, 69, null],
      [72, null, 77, null, 76, 72, 69, null], [71, null, 74, null, 79, 74, 71, null],
      [76, null, 81, null, 79, 76, 74, 72], [69, null, null, 64, 69, null, null, null],
    ],
  },
  toys: {
    bpm: 140, lead: 'bell', drums: 'pop',
    root: [48, 45, 50, 43, 52, 45, 50, 43], chord: [MAJ, MIN, MIN, MAJ, MIN, MIN, MIN, MAJ],
    mel: [
      [72, 76, 79, 76, 84, null, 79, null], [81, 79, 76, null, 72, null, 76, null],
      [74, 77, 81, 77, 86, null, 81, null], [83, 81, 79, null, 74, null, 71, null],
      [76, null, 79, 83, 88, null, 83, 79], [81, null, 84, 81, 76, null, 72, null],
      [77, 81, 77, 74, 77, null, 81, null], [79, 77, 74, 71, 72, null, 79, null],
    ],
  },
  sea: {
    bpm: 96, lead: 'bell', drums: 'soft', arp: true,
    root: [53, 50, 46, 48, 53, 57, 46, 48], chord: [MAJ, MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ],
    mel: [
      [77, null, 81, null, 84, null, 81, null], [77, null, null, 74, 77, null, null, null],
      [74, null, 77, null, 82, null, 77, null], [79, null, null, 76, 79, null, null, null],
      [84, null, 81, null, 77, null, 81, null], [84, null, null, 88, 84, null, 81, null],
      [82, null, 77, null, 74, null, 77, null], [79, null, 76, null, 72, null, null, null],
    ],
  },
  meadow: {
    bpm: 132, lead: 'pluck', drums: 'pop',
    root: [48, 45, 41, 43, 48, 45, 41, 48], chord: [MAJ, MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ],
    mel: [
      [76, null, 79, 76, 72, null, 74, 76], [76, null, 72, null, 69, null, 72, 74],
      [77, null, 81, 77, 72, null, 74, 77], [79, null, 74, null, 71, 74, 79, null],
      [84, null, 79, 76, 79, null, 76, 72], [76, 74, 72, null, 69, null, 72, null],
      [77, null, 76, 74, 79, null, 77, 74], [72, null, 76, null, 79, null, 84, null],
    ],
  },
  candy: {
    bpm: 144, lead: 'bell', drums: 'pop',
    root: [53, 50, 46, 48, 53, 50, 46, 53], chord: [MAJ, MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ],
    mel: [
      [77, 81, 84, null, 81, 77, 81, null], [74, 77, 81, null, 77, 74, 77, null],
      [74, 77, 82, 81, 79, 77, 74, null], [72, 76, 79, null, 84, null, 79, null],
      [84, null, 81, 84, 89, null, 84, 81], [81, 77, 74, null, 77, 81, 86, null],
      [82, 81, 79, 77, 76, 77, 79, 76], [77, null, 72, null, 77, null, null, null],
    ],
  },
  snow: {
    bpm: 120, lead: 'bell', drums: 'bells',
    root: [43, 40, 48, 50, 43, 40, 48, 43], chord: [MAJ, MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ],
    mel: [
      [74, null, 71, 74, 79, null, 74, null], [76, null, 71, 76, 79, null, 76, null],
      [76, 74, 72, null, 72, 74, 76, null], [74, null, 78, null, 81, null, 78, null],
      [79, 81, 83, null, 81, 79, 74, null], [76, 79, 83, null, 79, 76, 71, null],
      [72, 76, 79, 76, 74, 78, 81, 78], [79, null, 74, null, 67, null, null, null],
    ],
  },
  space: {
    bpm: 112, lead: 'synth', drums: 'soft', arp: true,
    root: [45, 41, 48, 43, 45, 41, 43, 40], chord: [MIN, MAJ, MAJ, MAJ, MIN, MAJ, MAJ, MAJ],
    mel: [
      [76, null, null, null, 79, null, 81, null], [77, null, null, null, 76, null, 72, null],
      [76, null, 79, null, 84, null, 83, null], [79, null, null, null, 74, null, 76, null],
      [81, null, 84, null, 88, null, 86, null], [84, null, 81, null, 77, null, 81, null],
      [83, null, 79, null, 74, null, 79, null], [80, null, 76, null, 71, null, null, null],
    ],
  },
};

const ENGINES = {
  vroom: { base: 52, k: 3.4, type: 'sawtooth', vol: 1 },
  buzz: { base: 120, k: 3.0, type: 'sawtooth', vol: 0.8, vib: 26 },
  choo: { base: 46, k: 1.6, type: 'square', vol: 0.9, chug: true },
  stomp: { base: 38, k: 2.4, type: 'sawtooth', vol: 1.3 },
  siren: { base: 48, k: 2.8, type: 'sawtooth', vol: 1 },
  jingle: { base: 60, k: 3.0, type: 'triangle', vol: 1.3 },
  wee: { base: 55, k: 3.3, type: 'sawtooth', vol: 1 },
  moo: { base: 34, k: 1.8, type: 'square', vol: 0.9, chug: true },
  dig: { base: 32, k: 1.7, type: 'square', vol: 1, chug: true },
  roar: { base: 44, k: 2.6, type: 'sawtooth', vol: 1.1 },
  blast: { base: 70, k: 3.6, type: 'sawtooth', vol: 0.8, vib: 12 },
  bus: { base: 40, k: 2.2, type: 'sawtooth', vol: 1 },
  quack: { base: 58, k: 2.6, type: 'square', vol: 0.8, chug: true },
  magic: { base: 78, k: 3.4, type: 'triangle', vol: 1.3 },
  bell: { base: 105, k: 2.8, type: 'sawtooth', vol: 0.7, vib: 18 },
  toot: { base: 42, k: 2.3, type: 'square', vol: 0.9, chug: true },
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.vol = { music: 1, sfx: 1 };
    this.voiceOn = true;
    this.engineKind = 'vroom';
    this.tune = TUNES.meadow;
    this.voice = null;
  }
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.8 * this.vol.sfx; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = 0.22 * this.vol.music; this.mus.connect(this.master);
    const len = c.sampleRate;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.setupEngine();
    this.startMusic();
    this.pickVoice();
    if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = () => this.pickVoice();
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  get musicOn() { return this.vol.music > 0; }
  // volumes from 0 (off) to 1
  setVolume(kind, v) {
    this.vol[kind] = v;
    if (this.ctx) (kind === 'music' ? this.mus : this.sfx).gain.setTargetAtTime((kind === 'music' ? 0.22 : 0.8) * v, this.ctx.currentTime, 0.1);
  }
  setVoice(on) { this.voiceOn = on; }
  setTone(k) { this.toneOf = { squeaky: [1.55, 1.12], bear: [0.3, 0.84] }[k] || [1, 1]; }

  // ---------------------------------------------------------------- primitives
  tone(o) {
    const c = this.ctx; if (!c) return;
    const t0 = c.currentTime + (o.t || 0);
    const dur = o.dur ?? 0.2, rel = o.rel ?? 0.08, vol = o.vol ?? 0.3, att = o.att ?? 0.006;
    const osc = c.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + (o.glide ?? dur));
    if (o.f3) osc.frequency.exponentialRampToValueAtTime(o.f3, t0 + dur);
    let lfo;
    if (o.vib) {
      lfo = c.createOscillator(); lfo.frequency.value = o.vib[0];
      const lg = c.createGain(); lg.gain.value = o.vib[1];
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t0); lfo.stop(t0 + dur + rel + 0.05);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + att);
    g.gain.setValueAtTime(vol, t0 + Math.max(att, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);
    let node = osc;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = o.filter[0]; f.frequency.setValueAtTime(o.filter[1], t0); f.Q.value = o.filter[2] || 1;
      if (o.filter[3]) f.frequency.exponentialRampToValueAtTime(o.filter[3], t0 + dur);
      osc.connect(f); node = f;
    }
    node.connect(g).connect(o.dest || this.sfx);
    osc.start(t0); osc.stop(t0 + dur + rel + 0.05);
  }
  noise(o) {
    const c = this.ctx; if (!c) return;
    const t0 = c.currentTime + (o.t || 0);
    const dur = o.dur ?? 0.2, vol = o.vol ?? 0.2;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter();
    f.type = o.ft || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t0); f.Q.value = o.q || 1;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + (o.att ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(o.dest || this.sfx);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.05);
  }

  // ---------------------------------------------------------------- horns
  horn(kind, vol = 1) {
    if (!this.ctx) return;
    const v = (x) => x * vol;
    switch (kind) {
      case 'vroom':
        for (const [t, a, b] of [[0, 70, 260], [0.38, 90, 330]]) {
          this.tone({ type: 'sawtooth', f: a, f2: b, t, dur: 0.3, rel: 0.12, vol: v(0.22), filter: ['lowpass', 500, 2, 2200] });
          this.tone({ type: 'square', f: a / 2, f2: b / 2, t, dur: 0.3, rel: 0.12, vol: v(0.12), filter: ['lowpass', 700, 1] });
        }
        break;
      case 'buzz':
        this.tone({ type: 'sawtooth', f: 210, f2: 250, dur: 0.85, vol: v(0.2), vib: [28, 26], filter: ['bandpass', 900, 2] });
        this.tone({ type: 'sawtooth', f: 216, f2: 255, dur: 0.85, vol: v(0.15), vib: [31, 22], filter: ['bandpass', 1400, 3] });
        break;
      case 'choo':
        for (const [t, d] of [[0, 0.32], [0.42, 0.6]]) {
          for (const f of [740, 932, 1109]) this.tone({ type: 'sine', f, f2: f * 1.03, t, dur: d, att: 0.04, rel: 0.12, vol: v(0.09) });
          this.noise({ t, dur: d + 0.1, f: 1800, q: 1.5, vol: v(0.08), att: 0.04 });
        }
        break;
      case 'stomp':
        for (const f of [155, 196, 233]) this.tone({ type: 'sawtooth', f, f2: f * 0.97, dur: 0.75, att: 0.03, rel: 0.15, vol: v(0.12), filter: ['lowpass', 1600, 1.5] });
        break;
      case 'siren':
        [960, 720, 960, 720].forEach((f, i) => this.tone({ type: 'triangle', f, t: i * 0.3, dur: 0.27, rel: 0.04, vol: v(0.22) }));
        break;
      case 'wee':
        [[0, 900, 1450], [0.32, 1450, 900], [0.64, 900, 1450], [0.96, 1450, 900]].forEach(([t, a, b]) =>
          this.tone({ type: 'square', f: a, f2: b, t, dur: 0.3, rel: 0.03, vol: v(0.09), filter: ['lowpass', 2600, 1] }));
        break;
      case 'jingle':
        [84, 88, 91, 88, 89, 86, 84].forEach((n, i) => {
          this.tone({ type: 'triangle', f: midi(n), t: i * 0.13, dur: 0.11, rel: 0.2, vol: v(0.22) });
          this.tone({ type: 'sine', f: midi(n + 12), t: i * 0.13, dur: 0.05, rel: 0.25, vol: v(0.08) });
        });
        break;
      case 'moo':
        this.tone({ type: 'sawtooth', f: 150, f2: 128, f3: 96, dur: 1.0, att: 0.08, rel: 0.2, vol: v(0.28), vib: [5, 3], filter: ['lowpass', 500, 4, 900] });
        this.tone({ type: 'sawtooth', f: 151, f2: 129, f3: 97, dur: 1.0, att: 0.08, rel: 0.2, vol: v(0.12), filter: ['bandpass', 700, 5] });
        break;
      case 'dig':
        for (let i = 0; i < 4; i++) this.tone({ type: 'square', f: 1040, t: i * 0.28, dur: 0.16, rel: 0.02, vol: v(0.1), filter: ['lowpass', 2600, 1] });
        break;
      case 'roar':
        this.tone({ type: 'sawtooth', f: 260, f2: 150, f3: 90, dur: 0.85, att: 0.05, rel: 0.2, vol: v(0.22), vib: [24, 18], filter: ['lowpass', 1400, 3, 500] });
        this.noise({ dur: 0.8, f: 500, q: 1.2, vol: v(0.14), att: 0.05 });
        break;
      case 'blast':
        [880, 660, 440].forEach((f, i) => this.tone({ type: 'sine', f, t: i * 0.16, dur: 0.1, rel: 0.03, vol: v(0.14) }));
        this.noise({ t: 0.5, dur: 0.8, f: 300, f2: 4000, q: 0.8, vol: v(0.3), att: 0.05 });
        this.tone({ type: 'sine', f: 200, f2: 1600, t: 0.5, dur: 0.7, rel: 0.2, vol: v(0.12) });
        break;
      case 'quack':
        for (const [t, f] of [[0, 330], [0.24, 350], [0.48, 310]]) {
          this.tone({ type: 'sawtooth', f, f2: f * 0.72, t, dur: 0.13, att: 0.01, rel: 0.05, vol: v(0.3), filter: ['bandpass', 1500, 4, 900] });
          this.tone({ type: 'square', f: f * 1.01, f2: f * 0.7, t, dur: 0.12, att: 0.01, rel: 0.05, vol: v(0.08), filter: ['lowpass', 2200, 2] });
        }
        break;
      case 'magic':
        [79, 84, 88, 91, 96, 100].forEach((n, i) => {
          this.tone({ type: 'triangle', f: midi(n), t: i * 0.07, dur: 0.08, rel: 0.45, vol: v(0.16) });
          this.tone({ type: 'sine', f: midi(n + 12), t: i * 0.07 + 0.03, dur: 0.04, rel: 0.5, vol: v(0.06) });
        });
        break;
      case 'bell':
        for (const t of [0, 0.4]) for (let i = 0; i < 6; i++) for (const f of [2093, 2794]) this.tone({ type: 'sine', f, t: t + i * 0.045, dur: 0.02, att: 0.003, rel: i === 5 ? 0.35 : 0.08, vol: v(0.09) });
        break;
      case 'toot':
        for (const [t, d] of [[0, 0.16], [0.24, 0.5]]) {
          this.tone({ type: 'sawtooth', f: 170, f2: 330, t, dur: d, att: 0.03, rel: 0.08, vol: v(0.2), filter: ['bandpass', 800, 2, 1300] });
          this.tone({ type: 'square', f: 172, f2: 334, t, dur: d, att: 0.03, rel: 0.08, vol: v(0.08), filter: ['lowpass', 1500, 1] });
        }
        break;
      case 'bus': {
        // "The Wheels on the Bus" (traditional)
        const tune = [[60, 0.2], [65, 0.2], [65, 0.12], [65, 0.12], [65, 0.2], [69, 0.2], [72, 0.2], [69, 0.2], [65, 0.35], [67, 0.2], [64, 0.2], [60, 0.35], [72, 0.2], [69, 0.2], [65, 0.4]];
        let t = 0;
        for (const [n, d] of tune) {
          this.tone({ type: 'square', f: midi(n), t, dur: d * 0.8, rel: 0.05, vol: v(0.08), filter: ['lowpass', 1800, 1] });
          this.tone({ type: 'triangle', f: midi(n - 12), t, dur: d * 0.8, rel: 0.05, vol: v(0.12) });
          t += d;
        }
        break;
      }
      case 'meow':
        this.tone({ type: 'sawtooth', f: 430, f2: 880, f3: 360, glide: 0.26, dur: 0.85, att: 0.05, rel: 0.14, vol: v(0.2), vib: [6, 10], filter: ['bandpass', 1100, 2.5, 1900] });
        this.tone({ type: 'triangle', f: 432, f2: 884, f3: 362, glide: 0.26, dur: 0.85, att: 0.05, rel: 0.14, vol: v(0.12) });
        break;
      case 'woof':
        for (const t of [0, 0.3]) { this.tone({ type: 'sawtooth', f: 330, f2: 130, t, dur: 0.13, att: 0.008, rel: 0.07, vol: v(0.34), filter: ['lowpass', 1100, 3] }); this.noise({ t, dur: 0.12, f: 900, q: 1, vol: v(0.2) }); }
        break;
      case 'rooster':
        for (const [t, a, b, d] of [[0, 520, 640, 0.1], [0.15, 640, 660, 0.09], [0.29, 660, 900, 0.16], [0.5, 1020, 560, 0.75]]) this.tone({ type: 'sawtooth', f: a, f2: b, t, dur: d, att: 0.02, rel: 0.06, vol: v(0.2), vib: [18, 14], filter: ['bandpass', 1700, 1.8] });
        break;
      case 'laugh':
        [660, 720, 640, 700, 610, 660, 560].forEach((f, i) => { this.tone({ type: 'sawtooth', f, f2: f * 0.82, t: i * 0.125, dur: 0.065, att: 0.008, rel: 0.035, vol: v(0.17), filter: ['bandpass', 1500, 1.6] }); this.noise({ t: i * 0.125, dur: 0.06, f: 2400, q: 0.8, vol: v(0.06) }); });
        break;
      case 'fanfare':
        for (const [n, t, d] of [[67, 0, 0.1], [67, 0.14, 0.1], [67, 0.28, 0.1], [72, 0.42, 0.28], [71, 0.76, 0.12], [72, 0.92, 0.7]]) for (const [k, x] of [[0, 0.13], [-5, 0.08], [-12, 0.08]]) this.tone({ type: 'sawtooth', f: midi(n + k), t, dur: d, att: 0.02, rel: 0.08, vol: v(x), filter: ['lowpass', 1300, 1, 2800] });
        break;
      case 'cuckoo':
        for (const t of [0, 0.75]) for (const [f, dt] of [[784, 0], [622, 0.28]]) { this.tone({ type: 'sine', f, t: t + dt, dur: 0.2, att: 0.02, rel: 0.12, vol: v(0.3) }); this.tone({ type: 'triangle', f: f / 2, t: t + dt, dur: 0.2, att: 0.02, rel: 0.12, vol: v(0.1) }); }
        break;
      case 'boing':
        this.tone({ type: 'sine', f: 140, f2: 620, dur: 0.6, rel: 0.25, vol: v(0.3), vib: [16, 60] }); this.tone({ type: 'triangle', f: 280, f2: 1240, dur: 0.5, rel: 0.25, vol: v(0.08), vib: [16, 110] });
        break;
      case 'rude': this.toot(vol * 1.1); break;
      default:
        this.tone({ type: 'square', f: 420, dur: 0.15, vol: v(0.15) });
        this.tone({ type: 'square', f: 420, t: 0.2, dur: 0.25, vol: v(0.15) });
    }
  }

  // ---------------------------------------------------------------- effects
  star(combo = 0) {
    const f = midi(84 + ((combo * 2) % 14));
    this.tone({ type: 'triangle', f, dur: 0.05, rel: 0.18, vol: 0.2 });
    this.tone({ type: 'sine', f: f * 1.5, t: 0.06, dur: 0.06, rel: 0.25, vol: 0.14 });
  }
  boost() {
    this.noise({ dur: 0.7, f: 400, f2: 3500, q: 1.2, vol: 0.3, att: 0.03 });
    this.tone({ type: 'sawtooth', f: 180, f2: 900, dur: 0.45, rel: 0.2, vol: 0.12, filter: ['lowpass', 1500, 1] });
  }
  // a very rude noise
  toot(vol = 1) {
    const f = 95 + Math.random() * 60, d = 0.45 + Math.random() * 0.35;
    this.tone({ type: 'sawtooth', f: f * 1.25, f2: f * 0.7, dur: d, att: 0.02, rel: 0.08, vol: 0.34 * vol, vib: [31, 26], filter: ['lowpass', 620, 3] });
    this.tone({ type: 'square', f: f * 0.63, f2: f * 0.36, dur: d, att: 0.02, rel: 0.08, vol: 0.13 * vol, vib: [27, 14], filter: ['lowpass', 420, 2] });
    this.noise({ dur: d, f: 320, f2: 180, q: 0.9, vol: 0.16 * vol, att: 0.02 });
  }
  boing(vol = 1) { this.tone({ type: 'sine', f: 190, f2: 480, dur: 0.16, rel: 0.12, vol: 0.13 * vol, vib: [22, 34] }); }
  splat() { this.noise({ dur: 0.3, ft: 'lowpass', f: 1400, f2: 180, vol: 0.5, att: 0.004 }); this.tone({ type: 'sine', f: 260, f2: 70, dur: 0.24, rel: 0.12, vol: 0.4 }); this.noise({ dur: 0.35, f: 900, f2: 350, q: 2, vol: 0.12, att: 0.1 }); }
  // loop-the-loop: a slide whistle up and over and down again
  loop() {
    this.tone({ type: 'sine', f: 420, f2: 1650, f3: 380, glide: 0.95, dur: 1.95, att: 0.05, rel: 0.15, vol: 0.2, vib: [7, 22] }); this.tone({ type: 'triangle', f: 210, f2: 825, f3: 190, glide: 0.95, dur: 1.95, att: 0.05, rel: 0.15, vol: 0.1 });
    this.noise({ dur: 1.9, f: 500, f2: 2600, q: 0.7, vol: 0.1, att: 0.5 });
  }
  fuse() { this.noise({ dur: 1.15, f: 5200, q: 0.8, vol: 0.13, att: 0.05 }); for (let i = 0; i < 6; i++) this.tone({ type: 'square', f: 330 * Math.pow(1.13, i), t: 0.1 + i * 0.17, dur: 0.06, rel: 0.05, vol: 0.08, filter: ['lowpass', 2400, 1] }); }
  cannon(vol = 1) {
    this.tone({ type: 'sine', f: 170, f2: 32, dur: 0.6, rel: 0.25, vol: 0.75 * vol }); this.noise({ dur: 0.75, ft: 'lowpass', f: 1500, f2: 120, vol: 0.6 * vol, att: 0.004 });
    this.tone({ type: 'sine', f: 1500, f2: 420, t: 0.25, dur: 2.3, att: 0.2, rel: 0.2, vol: 0.13 * vol, vib: [9, 16] });
  }
  jump() { this.tone({ type: 'sine', f: 330, f2: 990, dur: 0.38, rel: 0.1, vol: 0.25 }); }
  land() {
    this.tone({ type: 'sine', f: 140, f2: 45, dur: 0.2, rel: 0.05, vol: 0.4 });
    this.noise({ dur: 0.2, ft: 'lowpass', f: 600, vol: 0.2 });
  }
  bump() { this.tone({ type: 'sine', f: 190, f2: 330, dur: 0.28, rel: 0.08, vol: 0.28, vib: [16, 40] }); }
  beep(go = false) {
    this.tone({ type: 'square', f: go ? 880 : 440, dur: go ? 0.5 : 0.18, rel: 0.1, vol: 0.12, filter: ['lowpass', 3000, 1] });
    this.tone({ type: 'sine', f: go ? 1760 : 880, dur: go ? 0.5 : 0.18, rel: 0.1, vol: 0.08 });
  }
  pop() { this.tone({ type: 'sine', f: 520, f2: 1250, dur: 0.07, rel: 0.05, vol: 0.25 }); }
  whoosh() { this.noise({ dur: 0.4, f: 600, f2: 2400, q: 0.8, vol: 0.18, att: 0.05 }); }
  lap() { [72, 76, 79, 84].forEach((n, i) => this.tone({ type: 'triangle', f: midi(n), t: i * 0.09, dur: 0.08, rel: 0.2, vol: 0.2 })); }
  fanfare() {
    const seq = [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.3], [76, 0.8, 0.14], [79, 0.95, 0.8]];
    for (const [n, t, d] of seq) {
      this.tone({ type: 'sawtooth', f: midi(n), t, dur: d, rel: 0.2, vol: 0.12, filter: ['lowpass', 2400, 1] });
      this.tone({ type: 'square', f: midi(n - 12), t, dur: d, rel: 0.2, vol: 0.06, filter: ['lowpass', 1200, 1] });
    }
    for (const n of [72, 76, 79, 84]) this.tone({ type: 'triangle', f: midi(n), t: 0.95, dur: 0.9, rel: 0.4, vol: 0.07 });
    this.cheer(0.4);
  }
  cheer(t = 0) {
    for (let i = 0; i < 14; i++) this.noise({ t: t + i * 0.12 + Math.random() * 0.08, dur: 0.35, f: 1200 + Math.random() * 1800, q: 1.4, vol: 0.06 + Math.random() * 0.05, att: 0.05 });
  }
  thump() { this.tone({ type: 'sine', f: 90, f2: 40, dur: 0.15, rel: 0.05, vol: 0.3 }); }
  // wooden toy blocks tumbling
  clonk(n = 3) {
    for (let i = 0; i < Math.min(n, 5); i++) {
      const t = i * 0.07 + Math.random() * 0.03;
      this.tone({ type: 'triangle', f: 380 + Math.random() * 260, f2: 200, t, dur: 0.05, rel: 0.08, vol: 0.22 });
      this.noise({ t, dur: 0.07, f: 1600, q: 3, vol: 0.12 });
    }
  }
  balloonPop() {
    this.noise({ dur: 0.08, ft: 'highpass', f: 1200, vol: 0.45, att: 0.002 });
    this.tone({ type: 'sine', f: 900, f2: 1600, dur: 0.06, rel: 0.05, vol: 0.12 });
  }
  kick() { this.tone({ type: 'sine', f: 160, f2: 420, dur: 0.18, rel: 0.1, vol: 0.32 }); this.noise({ dur: 0.08, ft: 'lowpass', f: 900, vol: 0.15 }); }
  powerUp() {
    [72, 76, 79, 84, 88, 91].forEach((n, i) => this.tone({ type: 'triangle', f: midi(n), t: i * 0.06, dur: 0.06, rel: 0.2, vol: 0.18 }));
    this.noise({ dur: 0.5, f: 3000, f2: 7000, q: 1, vol: 0.06 });
  }
  giant() { this.tone({ type: 'sawtooth', f: 300, f2: 70, dur: 0.6, rel: 0.2, vol: 0.18, filter: ['lowpass', 900, 2] }); this.tone({ type: 'sine', f: 120, f2: 60, dur: 0.5, vol: 0.3 }); }
  float() { this.tone({ type: 'sine', f: 400, f2: 1200, dur: 0.7, rel: 0.2, vol: 0.18, vib: [6, 20] }); }
  squeaky(vol = 1) {
    for (let i = 0; i < 6; i++) this.tone({ type: 'sine', f: 1200 + Math.random() * 1400, f2: 2600 + Math.random() * 800, t: i * 0.07 + Math.random() * 0.03, dur: 0.05, rel: 0.04, vol: 0.09 * vol });
    for (let i = 0; i < 5; i++) this.tone({ type: 'sine', f: 300 + Math.random() * 300, f2: 900, t: 0.1 + i * 0.09, dur: 0.06, rel: 0.05, vol: 0.12 * vol });
  }
  whee() { this.tone({ type: 'triangle', f: 500, f2: 1100, f3: 700, dur: 0.6, rel: 0.1, vol: 0.12, vib: [9, 30] }); }

  // ---------------------------------------------------------------- engine
  setupEngine() {
    const c = this.ctx;
    this.eg = c.createGain(); this.eg.gain.value = 0;
    this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 400; this.ef.Q.value = 2;
    this.eo1 = c.createOscillator(); this.eo1.type = 'sawtooth'; this.eo1.frequency.value = 60;
    this.eo2 = c.createOscillator(); this.eo2.type = 'square'; this.eo2.frequency.value = 30;
    this.eAm = c.createGain(); this.eAm.gain.value = 1;
    this.eLfo = c.createOscillator(); this.eLfo.frequency.value = 4;
    this.eLfoG = c.createGain(); this.eLfoG.gain.value = 0;
    this.eLfo.connect(this.eLfoG).connect(this.eAm.gain);
    this.eVib = c.createOscillator(); this.eVib.frequency.value = 26;
    this.eVibG = c.createGain(); this.eVibG.gain.value = 0;
    this.eVib.connect(this.eVibG).connect(this.eo1.frequency);
    this.eo1.connect(this.ef); this.eo2.connect(this.ef);
    this.ef.connect(this.eAm).connect(this.eg).connect(this.sfx);
    for (const o of [this.eo1, this.eo2, this.eLfo, this.eVib]) o.start();
  }
  setEngineKind(kind) { this.engineKind = kind; }
  engine(speed, boost, on) {
    if (!this.ctx) return;
    const e = ENGINES[this.engineKind] || ENGINES.vroom;
    const t = this.ctx.currentTime;
    const f = e.base + speed * e.k + (boost ? 40 : 0);
    this.eo1.type = e.type;
    this.eo1.frequency.setTargetAtTime(f, t, 0.05);
    this.eo2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.ef.frequency.setTargetAtTime(260 + speed * 28 + (boost ? 900 : 0), t, 0.08);
    this.eLfo.frequency.setTargetAtTime(e.chug ? 1.5 + speed * 0.28 : 8, t, 0.1);
    this.eLfoG.gain.setTargetAtTime(e.chug ? 0.85 : 0.08, t, 0.1);
    this.eVibG.gain.setTargetAtTime(e.vib ? 18 : 0, t, 0.1);
    const vol = on ? (0.045 + Math.min(speed, 45) * 0.0012) * e.vol : 0;
    this.eg.gain.setTargetAtTime(vol, t, 0.12);
  }

  // ---------------------------------------------------------------- music
  startMusic() {
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.2;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.schedule(), 30);
  }
  schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.nextT < c.currentTime - 0.5) this.nextT = c.currentTime + 0.05;
    const dt8 = 60 / (this.tune.bpm * (this.rush || 1)) / 2;
    while (this.nextT < c.currentTime + 0.15) {
      this.playStep(this.step, this.nextT - c.currentTime);
      this.nextT += dt8;
      this.step = (this.step + 1) % 64;
    }
  }
  setTune(id) { this.tune = TUNES[id] || TUNES.meadow; }
  playStep(step, t) {
    if (!this.musicOn) return;
    const T = this.tune;
    const bar = step >> 3, i = step & 7;
    const d = this.mus;
    const n = T.mel[bar][i];
    const root = T.root[bar], chord = T.chord[bar];
    if (n) {
      if (T.lead === 'pluck') {
        this.tone({ type: 'square', f: midi(n), t, dur: 0.1, rel: 0.12, vol: 0.09, dest: d, filter: ['lowpass', 2800, 1] });
        this.tone({ type: 'triangle', f: midi(n + 12), t, dur: 0.05, rel: 0.1, vol: 0.05, dest: d });
      } else if (T.lead === 'bell') {
        this.tone({ type: 'triangle', f: midi(n), t, dur: 0.05, rel: 0.35, vol: 0.13, dest: d });
        this.tone({ type: 'sine', f: midi(n + 12), t, dur: 0.03, rel: 0.4, vol: 0.07, dest: d });
        this.tone({ type: 'sine', f: midi(n + 19), t, dur: 0.02, rel: 0.25, vol: 0.025, dest: d });
      } else {
        this.tone({ type: 'triangle', f: midi(n), t, dur: 0.3, att: 0.04, rel: 0.45, vol: 0.1, vib: [5, 4], dest: d });
        this.tone({ type: 'sine', f: midi(n - 12), t, dur: 0.3, att: 0.04, rel: 0.4, vol: 0.06, dest: d });
      }
    }
    if (T.arp) {
      const iv = [0, chord[1], chord[2], 12][i % 4];
      this.tone({ type: 'sine', f: midi(root + 12 + iv), t, dur: 0.06, rel: 0.25, vol: 0.05, dest: d });
    }
    const bassPat = T.drums === 'soft' ? { 0: 0, 4: 7 } : { 0: 0, 3: 12, 4: 7, 6: 12 };
    if (bassPat[i] !== undefined) this.tone({ type: 'triangle', f: midi(root - 12 + bassPat[i]), t, dur: T.drums === 'soft' ? 0.4 : 0.14, rel: 0.08, vol: 0.32, dest: d });
    if (!T.arp && (i === 2 || i === 6)) for (const v of chord) this.tone({ type: 'triangle', f: midi(root + 12 + v), t, dur: 0.07, rel: 0.08, vol: 0.06, dest: d });
    if (i === 0 || i === 4) this.tone({ type: 'sine', f: 150, f2: 45, t, dur: 0.12, rel: 0.04, vol: T.drums === 'soft' ? 0.3 : 0.5, dest: d });
    if (T.drums !== 'soft' && (i === 2 || i === 6)) this.noise({ t, dur: 0.12, f: 1800, q: 0.7, vol: 0.12, dest: d });
    if (T.drums === 'tribal') {
      // log drums and rattles
      const f = [0, 1.5, 1.2, 0, 1, 1.5, 0, 1.2][i];
      if (f) this.tone({ type: 'sine', f: 150 * f, f2: 92 * f, t, dur: 0.1, rel: 0.06, vol: 0.3, dest: d });
    }
    if (T.drums === 'shaker') this.noise({ t, dur: 0.06, ft: 'highpass', f: 5200, vol: [0.13, 0.04, 0.07, 0.1][i % 4], dest: d });
    if (T.drums === 'bells') {
      // sleigh bells
      this.noise({ t, dur: 0.09, ft: 'bandpass', f: 7500, q: 3, vol: i % 2 ? 0.07 : 0.12, dest: d });
      this.noise({ t: t + 0.03, dur: 0.06, ft: 'bandpass', f: 9000, q: 4, vol: 0.05, dest: d });
    } else this.noise({ t, dur: 0.04, ft: 'highpass', f: 7000, vol: (i % 2 ? 0.05 : 0.08) * (T.drums === 'soft' ? 0.5 : 1), dest: d });
  }

  // ---------------------------------------------------------------- voice
  pickVoice() {
    const ss = window.speechSynthesis; if (!ss) return;
    const vs = ss.getVoices().filter((v) => /^en/i.test(v.lang));
    const prefer = ['Samantha', 'Google UK English Female', 'Karen', 'Moira', 'Tessa', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Female'];
    for (const p of prefer) { const v = vs.find((x) => x.name.includes(p)); if (v) { this.voice = v; return; } }
    this.voice = vs[0] || null;
  }
  say(text, { pitch = 1.35, rate = 1.02, interrupt = true } = {}) {
    if (!this.voiceOn) return;
    const ss = window.speechSynthesis; if (!ss) return;
    try {
      if (interrupt) ss.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      const [tp, tr] = this.toneOf || [1, 1]; u.pitch = Math.min(2, Math.max(0.1, pitch * tp)); u.rate = rate * tr; u.volume = 1;
      ss.speak(u);
    } catch { /* speech not available */ }
  }
}
