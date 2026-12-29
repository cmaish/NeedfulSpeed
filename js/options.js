// Every setting in one place, saved on the device, plus the grown-ups' screen.
import { storage } from './util.js';

export const DEFAULTS = {
  laps: 3, speed: 'zippy', help: 'lots', level: 'easy', rivals: 5, controls: 'buttons', camera: 'chase', gfx: 'auto',
  time: 'day', weather: 'clear', music: 3, sfx: 3, voice: true, calm: false, mirror: false, mode: 'race',
  silly: [], gifts: 'some', stunts: true, btn: 'normal', tone: 'happy',
};
export const O = { ...DEFAULTS, ...storage.get('opts', { laps: storage.get('laps', 3), voice: storage.get('voice', true), music: storage.get('music', true) ? 3 : 0 }) };
const subs = [];
export const onOption = (fn) => subs.push(fn);
export function setOption(k, v) {
  O[k] = v; storage.set('opts', O);
  for (const f of subs) f(k, v);
}

const tiltOK = () => 'DeviceOrientationEvent' in window && navigator.maxTouchPoints > 0 && !window.NS_NO_SW;
export const SCHEMA = [
  { group: 'Driving', items: [
    { k: 'speed', label: 'Speed', opts: [['gentle', '🐢 Gentle'], ['zippy', '🚗 Zippy'], ['turbo', '🚀 Turbo']] },
    { k: 'help', label: 'Steering help', hint: 'Self-driving steers itself. Kids just nudge left and right.', opts: [['auto', '🤖 Self-driving'], ['lots', 'Lots'], ['some', 'Some'], ['off', 'None']] },
    { k: 'btn', label: 'Button size', opts: [['small', 'Small'], ['normal', 'Medium'], ['big', 'Big']] },
    { k: 'controls', label: 'Steer with', opts: [['buttons', '◀ ▶ Buttons'], ['sides', '👆 Tap sides'], ['tilt', '📱 Tilt']], filter: (v) => v !== 'tilt' || tiltOK() },
    { k: 'camera', label: 'Camera', opts: [['chase', 'Behind'], ['far', 'Far'], ['bonnet', 'Bonnet'], ['sky', 'Sky']] },
  ] },
  { group: 'Racing', items: [
    { k: 'laps', label: 'Laps', opts: [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, '∞ Forever']] },
    { k: 'level', label: 'Other racers', opts: [['easy', '😊 Easy'], ['medium', '😎 Medium'], ['hard', '😈 Tricky']] },
    { k: 'rivals', label: 'How many rivals', opts: [[0, 'None'], [2, '2'], [5, '5'], [7, '7']] },
    { k: 'gifts', label: 'Surprise boxes', hint: 'Balloons, turbos, star magnets and super big cars.', opts: [['off', 'None'], ['some', 'Some'], ['lots', 'Lots!']] },
    { k: 'stunts', label: 'Crazy stunts', hint: 'Loop-the-loops, a circus cannon and wobbly jellies.', opts: [[true, 'On'], [false, 'Off']] },
    { k: 'mirror', label: 'Mirror tracks', opts: [[false, 'Off'], [true, 'On']] },
  ] },
  { group: 'Picture and sound', items: [
    { k: 'gfx', label: 'Graphics', hint: 'Auto lowers the detail by itself if the game gets slow.', opts: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']] },
    { k: 'calm', label: 'Calm mode', hint: 'No camera shake, flashing or speed blur.', opts: [[false, 'Off'], [true, 'On']] },
    { k: 'music', label: 'Music', opts: [[0, 'Off'], [1, 'Quiet'], [2, 'Medium'], [3, 'Loud']] },
    { k: 'sfx', label: 'Sounds', opts: [[0, 'Off'], [1, 'Quiet'], [2, 'Medium'], [3, 'Loud']] },
    { k: 'voice', label: 'Talking', opts: [[true, 'On'], [false, 'Off']] },
    { k: 'tone', label: 'Voice', opts: [['happy', '😊 Happy'], ['squeaky', '🐿️ Squeaky'], ['bear', '🐻 Big bear']] },
  ] },
];

export function renderOptions(box, click = () => {}) {
  box.innerHTML = '';
  for (const g of SCHEMA) {
    const sec = document.createElement('section');
    sec.innerHTML = `<h3>${g.group}</h3>`;
    for (const it of g.items) {
      const row = document.createElement('div'); row.className = 'opt';
      row.innerHTML = `<div class="lab"><b>${it.label}</b>${it.hint ? `<small>${it.hint}</small>` : ''}</div>`;
      const seg = document.createElement('div'); seg.className = 'seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', it.label);
      for (const [v, t] of it.opts) {
        if (it.filter && !it.filter(v)) continue;
        const b = document.createElement('button'); b.textContent = t; b.dataset.k = it.k; b.dataset.v = JSON.stringify(v);
        b.addEventListener('click', () => { setOption(it.k, v); click(); syncOptions(box); });
        seg.appendChild(b);
      }
      row.appendChild(seg); sec.appendChild(row);
    }
    box.appendChild(sec);
  }
  const r = document.createElement('button'); r.className = 'btn blue mini reset'; r.textContent = 'Put everything back';
  r.addEventListener('click', () => { for (const k of Object.keys(DEFAULTS)) if (O[k] !== DEFAULTS[k] && k !== 'mode') setOption(k, DEFAULTS[k]); click(); syncOptions(box); });
  box.appendChild(r);
  syncOptions(box);
}
export function syncOptions(box) {
  box.querySelectorAll('.seg button').forEach((b) => { const on = b.dataset.v === JSON.stringify(O[b.dataset.k]); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
}
