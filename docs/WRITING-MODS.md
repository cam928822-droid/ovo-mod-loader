# Writing mods

A mod is one JavaScript file that calls `OvOMods.register({...})`. The loader takes care of the on/off switch, the settings UI, saving settings, and cleaning up after your mod when it's turned off.

## 1. Make the file

Create `mods/my-mod.js`:

```js
OvOMods.register({
  id: 'my-mod',               // unique; letters, numbers, - and _
  name: 'My Mod',
  description: 'What it does, in one line.',
  author: 'you',
  version: '1.0.0',

  settings: {
    message: { type: 'text', label: 'Message', default: 'Hello!' }
  },

  onEnable(ctx) {
    const box = document.createElement('div');
    box.textContent = ctx.get('message');
    box.style.cssText = 'position:fixed;top:10px;left:10px;color:#fff;z-index:99999';
    ctx.addElement(box);   // removed automatically when the mod is turned off
    ctx.box = box;
  },

  onSettingChange(ctx, key, value) {
    if (key === 'message') ctx.box.textContent = value;
  }
});
```

## 2. Turn it on in the loader

Add the file name to `mods/mods.json`:

```json
{ "mods": ["fps-counter.js", "my-mod.js"] }
```

Reload the game, press <kbd>`</kbd>, and switch your mod on. Players can also add a mod hosted anywhere by pasting its `.js` link into the box at the bottom of the mod menu.

If you use the userscript, run `npm run build` afterwards so the userscript includes your mod.

## What you can put in `register({...})`

| Field | What it's for |
|---|---|
| `id` | **Required.** Unique id. Used to save settings. |
| `name`, `description`, `author`, `version` | Shown in the mod menu. |
| `versions` | Optional list of OvO versions the mod works on, like `["1.4.5", "1.4.4"]`. Leave it out to allow all. |
| `enabledByDefault` | `true` to switch the mod on the first time it loads. |
| `settings` | Settings shown in the menu (see below). |
| `onEnable(ctx)` | Runs when the mod is switched on (and on page load if it was left on). |
| `onDisable(ctx)` | Runs when it's switched off. Usually not needed: see `ctx.addElement` and `ctx.onCleanup`. |
| `onTick(ctx, dt)` | Runs every frame while the mod is on. `dt` is seconds since the last frame. |
| `onSettingChange(ctx, key, value)` | Runs when the player changes one of your settings. |

Inside these functions, `this` is your mod object, so you can add your own helper methods (the FPS counter's `applyStyle` is an example).

## Settings

```js
settings: {
  enabled:  { type: 'toggle', label: 'Show trail', default: true },
  speed:    { type: 'slider', label: 'Speed', default: 1, min: 0.5, max: 3, step: 0.1 },
  lives:    { type: 'number', label: 'Lives', default: 3, min: 1, max: 99 },
  name:     { type: 'text',   label: 'Name', default: 'Player' },
  theme:    { type: 'select', label: 'Theme', default: 'dark', options: ['dark', 'light'] },
  tint:     { type: 'color',  label: 'Tint', default: '#ff5577' },
  hotkey:   { type: 'key',    label: 'Hotkey', default: 'KeyR' }
}
```

Read them with `ctx.get('speed')` and change them with `ctx.set('speed', 2)`. Values are saved in the browser and come back next time.

`key` settings store a [`KeyboardEvent.code`](https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_code_values) like `KeyR` or `Space`, so compare with `e.code`:

```js
onEnable(ctx) {
  const onKey = (e) => { if (e.code === ctx.get('hotkey')) ctx.log('pressed!'); };
  addEventListener('keydown', onKey);
  ctx.onCleanup(() => removeEventListener('keydown', onKey));
}
```

## The `ctx` object

| | |
|---|---|
| `ctx.get(key)` / `ctx.set(key, value)` | Read or change this mod's settings. |
| `ctx.addElement(el, parent?)` | Add an element to the page. It's removed when the mod turns off. |
| `ctx.onCleanup(fn)` | Run `fn` when the mod turns off. Good for removing event listeners or undoing changes. |
| `ctx.on(event, fn)` | Listen to a loader event. Removed when the mod turns off. |
| `ctx.log(...)` | `console.log` with your mod's name in front. |
| `ctx.game` | Same as `OvOMods.game` (below). |

You can also store your own values on `ctx` (like `ctx.box` above). A fresh `ctx` is made each time the mod is turned on.

## Game helpers: `OvOMods.game`

| | |
|---|---|
| `game.version` | The version picked in the launcher, like `"1.4.5"`. `null` when running from the userscript. |
| `game.getCanvas()` | The game's main `<canvas>`. |
| `game.waitForCanvas(ms?)` | Promise that resolves with the canvas once it exists. |
| `game.getRuntime()` | Best-effort access to the game engine's runtime object. Returns `null` if this build doesn't expose it. |

OvO is made with the Construct engine, and different builds expose its internals differently (or not at all). Mods that only draw on top of the game, change the page, or react to keys work everywhere. Mods that reach into the engine with `getRuntime()` should check for `null` and may need different code per version. Use the `versions` field to mark which versions a mod was tested on.

## Loader events

Listen with `OvOMods.on(name, fn)` (or `ctx.on`):

| Event | Arguments |
|---|---|
| `ready` | Loader finished starting. |
| `modRegistered` | `(modInfo)` |
| `modChanged` | `(modInfo)` when a mod is switched on/off or errors. |
| `settingChanged` | `(modId, key, value)` |
| `tick` | `(dt)` every frame. |

Mods can also send their own events to each other with `OvOMods.emit('my-event', data)`.

## Tips

- If `onEnable` throws an error, the mod stays off and the error shows in the menu in red. If `onTick` throws, the mod is switched off so it can't spam errors.
- Test quickly with the **Mod Sandbox** card in the launcher. It's a tiny stand-in game that exposes `__OVO_RUNTIME__.player` so you can try mods without a real build.
- Open the browser console (F12) to see `ctx.log` output and errors.
