# Map editor 0.4.0: every game part, moving paths, text, shapes, ghost runs

Approved by the user on 2026-12-14.

## Why
The user wants the map editor to build maps that feel like real OvO levels: every gameplay part the game has, a picker showing the game's real images, moving blocks that follow a path they draw, the finish flag and coins, text, quick shape tools, and a ghost to race.

## Goals
- A part picker grouped as Blocks / Danger / Movement / Goal / Text, with icons cut from the game's own loaded images. Nothing is re-uploaded.
- Parts:
  - Blocks: solid, solid2, solid3, jump-through, breakable (groundpoundsolid)
  - Danger: spike, spike2, rocket launcher
  - Movement: jump boost, portal, gravity zone, moving block
  - Goal: start, flag, checkpoint, coin, gem
  - Text: sign, pop-up area
- Moving blocks:
  - Waypoint path drawn by clicking; points can be dragged, and right-clicking a point deletes it.
  - Speed, loop or back-and-forth, and a pause at each point.
  - They carry the player.
- A settings box for the selected part:
  - X, Y, W, H and angle.
  - Per-type settings: portal link, jump strength, launcher range and fire rate, gravity direction, mover settings, sign text and size, pop-up message and once/always.
- Text: signs in the game's own bitmap font (a spawned `layoutsubtitle` instance), and pop-up areas that show a message when entered.
- Shape tools, each made of normal pieces:
  - stairs / ramp
  - box room
  - ring
  - spike row
  - jump-through staircase
- Ghost runs:
  - Your best finish replaces the ghost when it's faster.
  - A Record Ghost action (F8) records any run on demand.
  - Ghost on/off is a module.
  - The ghost is included in the map share code.
- Old maps and codes keep working.

## Non-goals
- Editing the real OvO levels.
- Changing the user's real game save. Coins and the flag are drawn by the mod, never spawned as game coins or flags.

## Findings from live tests (1.4.5, Level 1, spawned instances)
- **Native:** spike, spike2, jumpboost (var0 = strength 0.7), portal (var0 = id, var1 = target id), gravityzone (player gravity angle = zone angle + π/2, top-left origin), groundpoundsolid (ground pound turns it non-solid).
- **Rocket launcher:** fires only after `Turret.acts.AddTarget(playerType)`. Its rockets kill the player.
- **Text:** `layoutsubtitle` takes `.text`, `characterScale` and `halign`.
- **Testing:** the hidden browser pane runs at about 1 fps. Tests step the runtime by hand with `rt.tick(false, t)`.

## Approaches
1. **Spawn the real game objects** and add our own code only where the game has none: movers, signs and pop-ups, coins and flag, launcher targets, ghost. **Picked:** the parts behave exactly like OvO.
2. Draw every part ourselves and fake its behaviour. Rejected: it would look right but act slightly differently from the real game.

## Builder's calls
- Data model: `pieces[]` gets the optional fields `a, id, link, s, path, mode, pause, text, size, once, rate, range, dir`, plus a `coins[]` list. Map version 2.
- Editor: the player is parked far off-map while editing, so hazards don't kill them and launchers don't fire.
- Ghost: sampled at 15 Hz, delta-encoded, capped at 5 minutes.
- Version 0.4.0.
