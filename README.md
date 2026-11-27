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
| 🏗️ | **Diggy Digger** – caterpillar tracks and a digging arm that scoops when you honk | reversing *beep-beep-beep* |
| 🦖 | **Chompy** – dinosaur car with spikes, a wagging tail and tiny waving arms | *roooar!* |
| 🚀 | **Blastoff** – rocket on wheels with portholes and fins | countdown and launch |
| 🚌 | **Busy Bus** – passengers in the windows and a stop sign that swings out | *The Wheels on the Bus* |

All characters, the music and every sound effect are original and generated in code, with no image or audio files.

## Four worlds

| | World | Highlights |
|---|---|---|
| 🌻 | **Sunny Meadow** | farm with windmill, sheep and cows, duck pond, toadstools, a tunnel full of rainbow lights |
| 🍭 | **Candy Land** | chocolate road with sprinkles, lollipop and cotton-candy trees, candy canes, cupcake houses, a giant birthday cake, donuts floating in a chocolate lake |
| ⛄ | **Snowy Peaks** | falling snow, snowmen, igloos, chalets with twinkling lights, a giant decorated tree, penguins on a frozen lake, an ice cave |
| 🪐 | **Starry Space** | a glowing road floating among stars, planets and asteroids, UFOs with friendly aliens, rockets that blast off, a warp tunnel of light rings, and low gravity for big floaty jumps |

Each world has its own track, jumps, boost pads, tunnel and music.

## How to play

- **Steer**: hold the big ◀ ▶ buttons, or touch the left/right half of the screen.
  If nobody touches anything, the car gently drives itself round the track.
- **Honk** (yellow button): plays your vehicle's horn and makes it hop. Other cars honk back!
- **Boost** (rocket button): rocket flames and a rainbow trail. It recharges after a few seconds.
- Drive over the glowing **boost pads**, fly off the **jump ramps**, and collect **stars**. You also get a rocket start at GO.
- Drive through the **? gift boxes** for a surprise power-up:
  💪 **Super Big** (your car grows and bounces everyone out of the way),
  🎈 **Fly** (balloons lift you over the track to collect sky stars),
  🌈 **Rainbow Turbo**, and 🧲 **Star Magnet**.
- Smash through **toy block towers**, kick **beach balls** down the road, pop **balloon arches** (each pop is a star)
  and drive through the **bubble car wash**.
- Bumpers are bouncy, crashes are just *boing!*, and every race ends on a podium with a trophy or medal.
- Parents: the 🏠 button must be **held for a second** to leave a race, so little hands don't quit by accident.
  Laps (1/2/3/5, or ∞ to just drive around forever), music, voice and the ✨ glow effects can be set on the car picker screen.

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

- [three.js](https://threejs.org) r170 and its post-processing addons, vendored in `vendor/` so the game runs offline. MIT licence in `vendor/three.LICENSE`.
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font, vendored in `fonts/` (SIL Open Font License, `fonts/OFL.txt`).
- Visuals: PBR materials with clear-coat car paint, image-based lighting from a generated sky, soft shadows,
  HDR bloom (post-processing) with tone mapping and MSAA, soft contact shadows, skid marks, wind-swaying plants,
  instanced scenery split into chunks for culling. On slower tablets the game drops the bloom first, then resolution.
- Audio: WebAudio synthesis for engines, horns, effects and an original tune per world, plus the browser's speech voice for callouts.

```
index.html          UI, styles, import map
js/main.js          game flow, driving physics, AI, power-ups, cameras, podium, input, HUD
js/world.js         track maths, sky, lighting, terrain, road, tunnel and shared race furniture
js/themes.js        the four worlds: track layouts, palettes and scenery
js/props.js         stars, gift boxes, block towers, beach balls, balloon arches, bubble car wash
js/post.js          bloom post-processing
js/vehicles.js      the twelve vehicles, faces, decals and animation
js/particles.js     smoke, sparkles, confetti, fireworks, rainbow trail
js/audio.js         synthesised sound, music and speech
js/geo.js, js/textures.js, js/util.js   helpers
sw.js, manifest.webmanifest, icons/     PWA bits
```

Debug helpers: `?car=buzz&world=candy&go` jumps straight into a race; `window.NS` exposes the game state in the console.
