# Map Editor 0.4.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add every OvO gameplay part, real-image picker, moving-block paths, signs/pop-ups, a settings box, shape tools and ghost runs to the map editor.

**Architecture:** A new `mods/mapparts.js` defines a part catalogue (`M.maps.parts`). It holds each type's box, spawn and draw logic, and builds icons from the game's loaded textures. `mods/maps.js` stages pieces through the catalogue and runs movers, pop-ups, coins, the flag, launcher targets and the ghost during play. `mods/mapeditor.js` gets the picker, the settings box, path editing and shapes. No test framework exists. Each task is verified live in the built-in browser by stepping the runtime (`rt.tick(false,t)`), plus `node --check`.

**Tech Stack:** Plain ES5 JavaScript on Construct 2's runtime, bundled by `scripts/build-userscript.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-14-map-editor-parts-design.md`

## Global Constraints
- Never spawn game `coin` or `endflag` instances in custom maps. Coins and the flag are drawn by the mod.
- Old maps (v1: solid / jumpthrough / spike, goal, gems, checkpoints) and old `OVOMAP-` codes must still load and play.
- Version 0.4.0 in `package.json`, `LOADER_VERSION`, the client CHANGELOG and `CHANGELOG.md`.
- Every change is committed and pushed to `main` on GitHub (the user's standing rule).

## Review Focus
- Portal with no partner, or a link to a deleted portal: it must not crash; the portal just does nothing. Test in Task 2.
- A moving block with 0 or 1 path points stays still. Test in Task 3.
- A sign with empty text, or text over 200 characters: empty is allowed, longer text is cut to 200. Test in Task 1 (`clean`).
- An old v1 code imported after the update plays the same as before. Test in Task 1.
- Dying while a ghost is recording keeps recording on map time, and the ghost doesn't restart. Test in Task 5.

---

### Task 1: Part catalogue + v2 data model
**Files:** Create `mods/mapparts.js` (listed in mods.json before maps). Modify `mods/maps.js` (`clean`, `fromCode`, `stage`, `bounds`).

**Interfaces:**
- Produces `M.maps.parts = { list, get(t), box(pc) -> {x1,y1,x2,y2}, icon(t) -> dataURL, spawn(pc, origin, opts) -> inst|null, drawImage(g, tex, frameIndex, sx, sy, scale, alpha) }`.
- Each catalogue entry has `{t, tex, name, group, kind:'box'|'click'|'drag', defaults}`.
- `clean(def)` keeps the v2 fields and `coins`. Sign and pop-up text is cut to 200 characters.

- [ ] Write a live check: `clean({pieces:[{t:'sign',x:0,y:0,w:100,h:20,text:'x'.repeat(300)}]}).pieces[0].text.length === 200`; `fromCode(oldV1Code).pieces.length === 3`; staging one of each type gives an instance for every type except sign/popup/coin.
- [ ] Implement the catalogue and stage through `parts.spawn`. Rules:
  - Gravity zones: spawn position and angle come from `dir`, using the table in the spec findings.
  - Launchers: call `AddTarget` unless `opts.editing`.
  - Portals: set var0 = id and var1 = link.
  - Jump boosts: set var0 = `s`.
- [ ] Run the check. Expected: all true.

### Task 2: Portals, gravity and launchers work in play
**Files:** `mods/maps.js`
- [ ] Live check (runtime stepped):
  - A linked portal pair teleports the player.
  - An unlinked portal doesn't crash.
  - Gravity zone `dir:'up'` makes the platform `ga` ≈ 4.71.
  - A launcher fires a rocket within 120 frames.
- [ ] Fix whatever fails, then re-run.

### Task 3: Moving blocks
**Files:** `mods/maps.js` (mover runtime: `onBeforeTick` moves each `solidmove` along `path` with `speed`, `mode` loop|bounce and `pause`).
- [ ] Live check:
  - After 60 frames a 2-point mover's x changes.
  - A player standing on it moves with it.
  - A 0-point mover doesn't move.
- [ ] Implement; re-run.

### Task 4: Coins, flag, signs, pop-ups in play
**Files:** `mods/maps.js`
- [ ] Live check:
  - The coin count goes up when the player overlaps a coin.
  - The flag image is drawn at `goal`, and touching it wins.
  - The sign instance's text equals `pc.text`.
  - Entering a pop-up area shows its message once when `once` is true.
- [ ] Implement; re-run.

### Task 5: Ghost
**Files:** `mods/maps.js`
- Produces `M.maps.ghost = { recording(), toggleRecord(), get(key) }`. Two modules:
  - `map-ghost`: a toggle, on by default.
  - `map-ghost-rec`: an action, key F8.
- Ghost data is `{hz:15, t, d:[...deltas]}`. It's stored in `store.maps.ghosts[key]` and in `toCode` when there is one.
- [ ] Live check:
  - Recording 3 s then stopping saves a ghost of about 45 samples.
  - A faster finish replaces it.
  - Dying mid-recording keeps one continuous timeline.
  - A code made with a ghost brings the ghost back on import.
- [ ] Implement; re-run.

### Task 6: Editor (picker, settings box, path edit, shapes)
**Files:** `mods/mapeditor.js`
- [ ] The left palette uses `parts.icon` images, in groups.
- [ ] The right settings box edits the selected piece through `change()`.
- [ ] Path mode: clicks add points, dragging a dot moves it, right-clicking a dot deletes it, Enter or Done ends it.
- [ ] Shapes: stairs, box, ring, spike row, jump-through stairs.
- [ ] While editing, the player is parked off-map and launchers don't fire.
- [ ] Live check with real mouse input:
  - Draw a solid.
  - Place a portal pair.
  - Draw a mover and add 2 points.
  - Type sign text.
  - Make a ring.
  - Test the map, press Esc back to the editor, and save.

### Task 7: Docs, version, ship
**Files:** `package.json`, `src/ovo-mods.js`, `src/client.js` CHANGELOG, `CHANGELOG.md`, `README.md`, `HOW-TO-USE.md`.
- [ ] Bump to 0.4.0 and write the docs.
- [ ] Run `npm run build` and `node --check` on the bundles.
- [ ] Commit, push, then live-load from the raw commit and smoke-test the editor.

---
## Added tasks (user requests 19:19 / 19:36, spec Addendum A–F)

### Task 8: Fullscreen fix + menu cleanup (Addendum A, B minus the wording pass)
**Files:** `src/ovo-api.js` or `mods/misc.js` (fullscreen hook), `src/client.js`.
- [ ] Live check: simulate fullscreen as in the spec (define `document.webkitIsFullScreen`, fire `fullscreenchange`). The canvas must become window-sized, not 640×640.
- [ ] Menu shows:
  - the Home page with a starter row
  - grouped sidebar headers
  - search matching a setting label (e.g. "gravity")
  - Enter toggling the top result
  - cards with one-line descriptions and ⚙
  - the settings panel with help text and ↺ reset
- [ ] Old stored favorites, recent and keybinds keep working.

### Task 9: OvO home screen (Addendum D)
**Files:** create `mods/home.js` (add to mods.json).
- [ ] Live check:
  - The home overlay appears on the title layout and hides in levels.
  - Each button lands on the right layout or page.
  - The Client setting turns it off.

### Task 10: Multiplayer (Addendum E)
**Files:** create `mods/multiplayer.js` (add to mods.json).
- Produces `M.mp = { connected(), players(), room(), send(type,data) }`.
- Consumes the `item:blast` event and the ghost-runner drawing (copy or shared helper).
- [ ] Live check with two tabs on the same page:
  - Create in A, join in B, and each sees the other's position within 0.2 s.
  - Race countdown starts both.
  - A blast from A knocks B.
  - Leaving cleans up.

### Task 11: Items (Addendum F)
**Files:** create `mods/items.js` (core: hotbar, aiming, projectiles, Items page, event) and `mods/items-list.js` (the 40 item definitions). Add both to mods.json.
- [ ] Live check (stepped runtime):
  - Each item's use runs without errors.
  - The rocket launcher boosts the player.
  - The eraser and explosives destroy a spike/solid.
  - The block placer spawns a solid.
  - `item:blast` is emitted.
  - The hotbar switches with the wheel and Z/C.

### Task 12: Only Up maps upgrade (Addendum C)
**Files:** `mods/maps.js` (generator).
- [ ] The generator emits coins instead of gems, a start sign, and, for Floating Isles and Chaos Tower, a few movers and jump boosts placed so the bot route still passes.
- [ ] Re-run the physics bot on all 4 maps: 100% of jumps pass.

### Task 13: Wording and consistency pass (Addendum B wording, C)
**Files:** all `mods/*.js` names, descriptions and labels; `README.md`, `HOW-TO-USE.md`, `CHANGELOG.md`.
- [ ] One style: Title Case names; descriptions as one sentence in the present tense; setting labels with units.
- [ ] Verify with `node --check` and a load test with 0 errors.

### Task 14: Runtime hooks survive the host re-building them from source (bug found by Tasks 8 and 10)
**Files:** `src/ovo-api.js` (`hook()`).
- [ ] Repro: install OvO Client before the host's mod loader (hooks.js). The host turns `rt.doChangeLayout` back into source text and evals it, so our wrapper's closure variables (`rt`, `origChange`, `pendingRestart`) are lost. Every level change then throws "rt is not defined".
- [ ] Fix: wrappers for `tick`, `drawGL`/`draw` and `doChangeLayout` must refer only to `this`, `arguments` and one global hook object (e.g. `window.__ovoClientHooks = {origTick, origDraw:{}, origChange, before, after, beforeDraw, onChange(from,to)}`). A copy rebuilt from source text then behaves the same.
- [ ] Live check: in a fresh page, rebuild each wrapper from its own source with `rt.doChangeLayout = (0,eval)('(' + rt.doChangeLayout.toString() + ')')` (same for tick/drawGL). Then change levels and die/restart. Expect no errors, respawn and levelStart events still firing, and tick hooks still running.

---
## 0.5.0: OvO black & white look (user approved the quick Blender pistol in OvO B&W style, 20:54)
Style: flat white shapes with thick black outlines, no colour. Reference render: `/home/claude/blender/scripts/pistol_bw.py`, output `/home/claude/blender/out/pistol_bw_preview.png`. Hover or selected states invert to a black fill with white text. Font: bold system-ui.

### Task 15: Blender item art
**Files:** create `assets/items/<id>.png` (256×256 icon, transparent background, tight framing) and `assets/items/<id>-s.png` (64×64 in-game sprite) for all 40 item ids in mods/items-list.js; `assets/ui/bg.png` (1600×900 B&W 3D scene of floating platforms and spikes for the home screen, NOT the OvO character or logo); `assets/items/manifest.json`; `blender/items/*.py` render scripts; `mods/items.js` (icons and held sprites load from `M.assetBase + 'items/<id>.png'`, falling back to the emoji).
- Produces `M.assetBase` = `https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/assets/` (defined in src/ovo-mods.js).

### Task 16: B&W theme everywhere
**Files:** `src/client.js` (CSS), `mods/home.js`, `mods/items.js` (hotbar CSS only), `mods/mapeditor-ui.js`, `mods/multiplayer.js` (HUD and panel styles), `src/fx.js`/toasts, `mods/hud.js` HUD boxes, `mods/skins.js` page.
- One set of shared style tokens (`M.ui.theme`) that every DOM UI uses.

### Task 17: Replace the game's own GUI
**Files:** create `mods/gameui.js`; small hooks in `mods/home.js` (Levels/Settings buttons call `M.gameui`).
- Hide the game's in-level pause/restart buttons and timer box, and its title-menu buttons under the home screen.
- Add our own B&W pause menu (Esc or P: Resume, Restart, Levels, Home, Options), level select (unlocked/beaten levels from the game's save, click to play) and options (volume, music, fullscreen, the game's own settings where readable).
- A `game-ui` module (on by default) toggles all of it back.
