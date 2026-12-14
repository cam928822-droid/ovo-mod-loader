# OvO Mod Loader + OvO Client

A full mod client for OvO with **65 modules**, a polished in-game GUI, keybinds for everything, and a launcher for the versions you have.

Press <kbd>`</kbd> in game to open the **OvO Client** menu.

- **Modern GUI**: category sidebar, searchable module cards, a settings panel for every module, themes (accent colors, blur, size), toasts, and a drag-and-drop HUD editor.
- **Keybinds**: bind any module to a key, in **Toggle** or **Hold** mode.
- **65 modules** in 6 categories (full list below).
- **Hides the host site's own mod menu**, so you only see this one (you can turn that off in Client Settings).
- **Saved settings and configs**: everything is remembered. You can also export or import your whole setup as text.
- **Mod API**: write your own modules in one small JavaScript file. See [docs/WRITING-MODS.md](docs/WRITING-MODS.md).

> **No game files are included.** OvO belongs to Dedra Games. This is a fan-made tool and isn't affiliated with them. The client runs on top of whatever page you already play OvO on.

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

Default keybinds (all changeable): Noclip `N`, Fly `F`, God Mode `G`, Hitboxes `H`, Dash `Q`, Teleport to Finish `T`, Next/Previous level `]` / `[`, Panic `End`.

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
