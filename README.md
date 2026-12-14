# OvO Mod Loader

A launcher for every OvO version you have, with a mod loader built in. Pick a version, click play, and press <kbd>`</kbd> in game to open the mod menu.

- **Version picker**: one card per version (1.4.5, 1.4.4, 1.4, …). Adding a version is one line in `versions.json`.
- **Mod menu**: turn mods on and off and change their settings in game. It's draggable, searchable, and stays out of the game's way.
- **Saved settings**: which mods are on and how they're set up are remembered between sessions.
- **Mod API**: write a mod in one small JavaScript file. See [docs/WRITING-MODS.md](docs/WRITING-MODS.md).
- **Userscript**: the same loader for playing OvO on other sites, via Tampermonkey or Violentmonkey.

> **No game files are included.** OvO belongs to Dedra Games. This project is a fan-made tool and isn't affiliated with them. You supply your own copy of each version you have the rights to use. See [docs/ADDING-VERSIONS.md](docs/ADDING-VERSIONS.md).

## Quick start (Windows)

1. Download this repo: **Code → Download ZIP**, then unzip it. Or run `git clone https://github.com/cam928822-droid/ovo-mod-loader.git`.
2. Put each game version in `games/<version>/`, for example `games/1.4.5/index.html`.
3. Double-click **`start.bat`**. Your browser opens at `http://localhost:8080`.
4. Click a version to play. Press <kbd>`</kbd> (the key under <kbd>Esc</kbd>) to open the mod menu.

`start.bat` needs [Node.js](https://nodejs.org) (or Python) installed. On macOS or Linux, run `./start.sh` or `npm start`.

There's also a **Mod Sandbox** card. It's a tiny stand-in game for testing mods without a real build.

## Userscript (play on other sites)

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Open [`userscript/ovo-mod-loader.user.js`](https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js) and click **Install**.
3. Play OvO on a supported site and press <kbd>`</kbd>.

The sites it runs on are listed in `userscript/matches.json`. To add a site, add its address there and run `npm run build`.

## Project layout

```
index.html            launcher (version picker)
play.html             game page: loads a version + injects the mod loader
versions.json         the version list
src/ovo-mods.js       mod loader core (the OvOMods API)
src/menu.js           in-game mod menu
mods/                 mods + mods.json (which mods load)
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
