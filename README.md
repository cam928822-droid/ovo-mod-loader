# OvO Mod Loader + OvO Client

A full mod client for OvO with **184 modules**, **multiplayer**, **40 items** (guns, explosives, jetpacks…), a **new home screen**, **4 Only Up–style climbing maps**, a **map editor** with every game part, **ghost runs**, a **skin painter**, a polished in-game GUI, keybinds for everything, and a launcher for the versions you have.

Press <kbd>`</kbd> in game to open the **OvO Client** menu.

- **Modern GUI**: category sidebar, searchable module cards, a settings panel for every module, themes (accent colors, blur, size), toasts, and a drag-and-drop HUD editor.
- **Keybinds**: bind any module to a key, in **Toggle** or **Hold** mode, or set them all on one **Keybinds** page that warns about clashes.
- **Favorites & Recent**: star the modules you use most.
- **Skins**: wear any of the site's 50 skins, mix parts from different skins, or **paint your own** pixel by pixel. Add a hat, face accessory, cape or outline.
- **Map editor**: build your own maps inside OvO, test them, and save them.
- **Share codes**: every custom skin and map turns into a short code (`OVOSKIN-…` / `OVOMAP-…`). Paste a friend's code to import it.
- **Profiles**: save whole setups and switch between them.
- **Multiplayer**: room codes, see friends live, races with a countdown, chat, item hits.
- **40 items** on a hotbar: mouse wheel or Z/X to switch, click or E to use.
- **184 modules** in 14 categories (full list below), including a whole **Glitch Lab** for finding and testing glitches.
- **4 Only Up maps**: climbing towers built right inside OvO, with a height meter, checkpoints, gems and best times.
- **Hides the host site's own mod menu**, so you only see this one (you can turn that off in Client Settings).
- **Saved settings and configs**: everything is remembered. You can also export or import your whole setup as text.
- **Mod API**: write your own modules in one small JavaScript file. See [docs/WRITING-MODS.md](docs/WRITING-MODS.md).

> **No game files are included.** OvO belongs to Dedra Games. This is a fan-made tool and isn't affiliated with them. The client runs on top of whatever page you already play OvO on.

**New here? Read [HOW-TO-USE.md](HOW-TO-USE.md)** for install steps (with or without an extension), controls and tips.

## Install (userscript)

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/) in your browser.
2. Open [`userscript/ovo-mod-loader.user.js`](https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js) and click **Install**.
3. Open OvO and press <kbd>`</kbd>.

It runs on the sites listed in `userscript/matches.json`. To add a site, put its address there and run `npm run build`.

## Modules

| Category | Modules |
|---|---|
| **Movement** (16) | Speed (ground + air), Jump Boost, Gravity, Noclip, Fly, Air Jump, Glide, Dash, Air Brake, Auto Jump, Auto Walk, Acceleration, Ice Physics, Fall Speed Limit, Bounce, Speed Burst |
| **Player** (10) | God Mode, Teleport to Finish, Click Teleport, Checkpoints, Quick Restart, Teleport to Start, Ghost, Anti-Void, Auto Finish, Freeze Player |
| **World** (12) | Hitboxes (player, spikes, rockets, portals, flag, coins, jump boosts, gravity zones, solids, platforms, triggers), Coin Magnet, Collect All Coins, Next Level, Previous Level, Level Warp, Game Speed (slow-mo), Zoom, No Spikes, Freeze Rockets, No Gravity Zones, Hide Decorations |
| **Render** (11) | Tracers, ESP Labels, Flag Compass, Trail, Velocity Arrow, Grid, Color Filter, Rainbow Mode, Mirror Mode, CRT Effect, Hide Level Titles |
| **HUD** (10) | Speedrun Timer (PBs + splits), Keystrokes, FPS, Speed & Position, Module List, Watermark, Level Info, Death Counter, Session Stats, Clock |
| **Misc** (6) | Panic Button, Freeze Game, Fullscreen, Tab Title, Hide Cursor, Focus Mode |
| **Glitch Lab** (34) | Frame Advance, Fixed Timestep, Lag Spikes, Frame Counter, Data Logger (CSV), Input Timeline, Frame-Perfect Checker, Physics Inspector, Jump Meter, Speed Graph, Height Graph, Save States, Input Recorder (record + replay), PB Ghost, Rewind, Practice Respawn, Set Position, Copy Position, Pixel Nudge, Velocity Injector, Clip Detector, Clip Launcher, Collision Log, Near-Miss Meter, Corner Markers, Contact Sensors, Push-Out Detector, Phase Through Floors, Jump Arc Preview, Landing Predictor, Overlap Highlighter, Level Bounds, Free Camera, Hitbox Resizer |
| **Fun** (29) | Random Gravity, Earthquake, Trampoline Floors, Moon Mode, Charge Jump, Rocket Boots, Grappling Hook, Wind, Reverse Controls, Sonic Mode, Chaos Teleport, Bouncy Walls, Knockback Spikes, Black Hole, Momentum, Pogo Stick, Ground Slam, Retro Sound Effects, Party Mode, Emoji Trail, Wobble, Spin, Squash & Stretch, Hype Text, Pet Buddy, Commentator, Dramatic Deaths, Name Tag, Cursor Sparkles |
| **Effects** (21) | Sparkle Trail, Impact Shake, Disco, Victory Fireworks, Confetti, Speed Lines, Motion Blur, Flashlight, Game Boy, Film Noir, Thermal Vision, Vaporwave, Glitchy Screen, Big Head Mode, Aura, Camera Lean, Speed Zoom, Afterimages, Jump Rings, Footstep Dust, Death Flash |
| **Challenges** (18) | Hardcore Lives, No Jumping, One Way Only, Time Attack, Coin Hunt, Chaos Roulette, The Floor Is Lava, Keep Moving, Jump Limit, Orb Collector, Meteor Shower, Level Randomizer, Marathon, Style Score, Blind Run, Input Delay, Scrambled Keys, Spike Surprise |
| **Skins** (6) | Hats, Face Accessories, Cape, Player Outline, Skin Cycler, Random Skin, plus the skin gallery and the paint skin maker |
| **Maps** (6) | Only Up: Sky Stairs (easy), Spike Spire (medium), Floating Isles (hard), Chaos Tower (expert), Leave Map, Map Editor |

Default keybinds (all changeable): Noclip `N`, Fly `F`, God Mode `G`, Hitboxes `H`, Dash `Q`, Teleport to Finish `T`, Next/Previous level `]` / `[`, Frame Advance `,` (step with `.`), Panic `End`.

### Glitch hunting quick guide

- **Frame Advance** (`,`) freezes the game; tap `.` to move one frame. Hold `.` to crawl.
- **Save States**: `Shift`+`1`–`9` saves your exact position and speed, `1`–`9` loads it.
- **Input Recorder**: `F6` records a run, `F7` replays it. Turn on **Fixed Timestep** first so replays match.
- **Clip Detector**, **Push-Out Detector**, **Contact Sensors** and **Corner Markers** show exactly when and where you hit (or go through) walls.
- **Lag Spikes** fakes laggy frames. Lag is a classic way to clip through thin walls.
- **Rewind** (hold `B`) runs time backwards so you can retry a setup instantly.

### Only Up maps

Open the **Maps** category and press **Run** on a map. The tower is built inside Level 1: climb to the 🏆 at the top. Falling sends you back down (that's the point). Checkpoint flags ⚑ save your spot, 💎 gems are optional, and your best time is saved. Every jump is checked against OvO's real jump physics, so every map can be beaten. Use **Leave Map** to go back to the normal level.

### Skins and the skin painter

Open the **Skins** category. Click any skin in the gallery to wear it. Click **+ New custom skin (paint)** to make your own:

- **Paint**: pick a body part (head, body, arms, hands, legs, feet) and paint over it with the brush, eraser, fill and color picker. Turn on **Mirror** to paint both sides at once.
- **Mix parts**: use a different skin for each body part.
- **Extras**: hat, face accessory, cape and outline.

Press **Save & wear**. **Copy code** gives you an `OVOSKIN-…` code to share; paste one into the import box to get someone else's skin.

### Map editor

Open **Maps** and press **Run** on **Map Editor** (or **+ New map**). Draw platforms by dragging, then add spikes, checkpoints, gems, the start and the 🏆 goal. Keys `1`–`9` switch tools, right-drag or WASD moves the camera, the mouse wheel zooms, and `Ctrl+Z` undoes. Press **▶ Test** to play it (`Esc` takes you back to the editor), **💾 Save** to keep it, and **📋 Code** to get an `OVOMAP-…` code. Friends paste the code into **Import & play** on the Maps page. You can also **Remix** any built-in map.

Most modules change OvO's Construct 2 engine directly, so they need a page where the game exposes it (the 1.4.x builds do).

## Launcher (optional, for your own copies)

1. Download this repo: **Code → Download ZIP**, then unzip it. Or run `git clone https://github.com/cam928822-droid/ovo-mod-loader.git`.
2. Put each game version in `games/<version>/`, for example `games/1.4.5/index.html`.
3. Double-click **`start.bat`**. Your browser opens at `http://localhost:8080`.
4. Click a version to play. Press <kbd>`</kbd> (the key under <kbd>Esc</kbd>) to open the mod menu.

`start.bat` needs [Node.js](https://nodejs.org) (or Python) installed. On macOS or Linux, run `./start.sh` or `npm start`.

There's also a **Mod Sandbox** card. It's a tiny stand-in game for testing mods without a real build.

## Project layout

```
index.html            launcher (version picker)
play.html             game page: loads a version + injects the mod loader
versions.json         the version list
src/ovo-mods.js       mod loader core (the OvOMods API: modules, keybinds, settings, HUD)
src/ovo-api.js        OvO engine helpers (OvOMods.ovo: player, objects, levels, overlay)
src/client.js         the OvO Client GUI
mods/                 the 65 built-in modules + mods.json (which files load)
games/                your game builds go here (ignored by git)
userscript/           userscript build + the sites it runs on
scripts/              local server and userscript build script
docs/                 guides for modders
```

## Making a mod

```js
OvOMods.register({
  id: 'hello',
  name: 'Hello',
  description: 'Says hello in the console when switched on.',
  onEnable(ctx) { ctx.log('Hello from OvO', ctx.game.version); }
});
```

Save it as `mods/hello.js`, add `"hello.js"` to `mods/mods.json`, and reload. Full guide: [docs/WRITING-MODS.md](docs/WRITING-MODS.md).

## License

MIT. Covers the code in this repo only, not any game files.
