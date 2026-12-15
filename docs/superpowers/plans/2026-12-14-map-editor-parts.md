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
