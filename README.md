# Needful Speed 🏎️🐝🚂

A happy 3D racing game for little drivers, built as an installable **Progressive Web App**.
It runs in the browser, works offline once loaded, and is designed so a toddler can't really "do it wrong".

## The cast

| | Vehicle | Horn |
|---|---|---|
| 🏎️ | **Zoomy McZoom** – red racer, number 7, big blue eyes | *vroom vroom* |
| 🐝 | **Buzz Bomb** – stripy bee van with flapping wings, antennae and a stinger | *bzzzz* |
| 🚂 | **Chugga Choo** – steam train pulling a passenger coach and a wagon of balls | *choo choo* |
| 🛻 | **Stompy** – bouncy purple monster truck | big air horn |
| 🚒 | **Sparky** – fire engine with ladder and flashing lights | *nee-naw* |
| 🍦 | **Sprinkles** – ice cream van with a giant cone on the roof | ice cream jingle |
| 🚓 | **Wee-Woo** – police car | *wee-woo* |
| 🚜 | **Tilly Tractor** | *mooo!* |

All characters, the music and every sound effect are original and generated in code, with no image or audio files.

## How to play

- **Steer**: hold the big ◀ ▶ buttons, or touch the left/right half of the screen.
  If nobody touches anything, the car gently drives itself round the track.
- **Honk** (yellow button): plays your vehicle's horn and makes it hop. Other cars honk back!
- **Boost** (rocket button): rocket flames and a rainbow trail. It recharges after a few seconds.
- Drive over the glowing **boost pads**, fly off the **jump ramps**, and collect **stars**.
- Bumpers are bouncy, crashes are just *boing!*, and every finish gets a trophy or medal.
- Parents: the 🏠 button must be **held for a second** to leave a race, so little hands don't quit by accident.
  Laps (1/2/3/5), music and voice can be set on the car picker screen.

Keyboard: ← → steer, Space honk, ↑ / Shift boost, Enter start, Esc back.

## Running it

It's a static site with no build step. Serve the folder over HTTP:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Service workers need `https://` or `localhost`.

### Install on a tablet / phone

Host the folder anywhere with HTTPS. GitHub Pages works: *Settings → Pages → Deploy from a branch*, then pick this branch and `/ (root)`.
Open the URL, then choose **Add to Home Screen** (iOS Safari) or **Install app** (Chrome/Android).
It launches full-screen in landscape and works offline.

When you change files, bump `VERSION` in `sw.js` so installed copies pick up the update.

## Under the hood

- [three.js](https://threejs.org) r170, vendored in `vendor/` so the game runs offline. MIT licence in `vendor/three.LICENSE`.
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font, vendored in `fonts/` (SIL Open Font License, `fonts/OFL.txt`).
- Visuals: PBR materials with clear-coat car paint, image-based lighting from a generated sky, soft shadows,
  tone mapping, MSAA, instanced scenery split into chunks for culling, and an adaptive resolution that steps down on slower tablets.
- Audio: WebAudio synthesis for engines, horns, effects and the music loop, plus the browser's speech voice for callouts.

```
index.html          UI, styles, import map
js/main.js          game flow, driving physics, AI, cameras, input, HUD
js/world.js         sky, lighting, track, terrain, scenery, stars
js/vehicles.js      the eight vehicles, faces, decals and animation
js/particles.js     smoke, sparkles, confetti, fireworks, rainbow trail
js/audio.js         synthesised sound, music and speech
js/geo.js, js/textures.js, js/util.js   helpers
sw.js, manifest.webmanifest, icons/     PWA bits
```

Debug helpers: `?car=buzz&go` jumps straight into a race; `window.NS` exposes the game state in the console.
