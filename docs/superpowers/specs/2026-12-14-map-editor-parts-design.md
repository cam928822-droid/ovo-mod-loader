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

---

# Addendum (2026-12-14, user requests at 19:19 and 19:36)

Approved by the user's answers in chat. The user asked for speed: "do it quick".

## A. Fullscreen fix
Root cause, confirmed live: the Fullscreen module calls `requestFullscreen()` directly and leaves `rt.fullscreen_scaling` at 0, so C2 lays the game out as a 640×640 box.

Fix:
- On every `fullscreenchange` into fullscreen, set `rt.fullscreen_scaling` to 3 (scale outer, the game's own mode) when it is 0.
- Force `rt.setSize(innerWidth, innerHeight, true)` on the next frame.
- Restore it on exit.
- This must work whatever triggered the fullscreen.

## B. Menu cleanup (OvO Client GUI)
Keep the current colours and glass look.
- **Home page:** shown when the menu opens. It has favorites, recent, and a starter row (Speed, Noclip, Fly, God Mode, Hitboxes, Speedrun Timer, Map Editor, Skins).
- **Grouped sidebar:**
  - Gameplay: Movement, Player, World
  - Look: Render, Effects, HUD, Skins
  - Play: Maps, Challenges, Fun, Items, Multiplayer
  - Tools: Glitch, Misc
- **Search:** always visible. It matches names, descriptions and setting labels, and Enter toggles or runs the top result.
- **Cards:** one-line description, toggle, key chip, and a small ⚙ when there are settings. No badge pile.
- **Settings:** a panel slides in from the right instead of replacing the grid. Each setting has a one-line help text, units where they apply, and a ↺ reset to default.
- **Wording:** a consistency pass over every module's name, description and setting labels, done last.

## C. Consistency rule (user's standing preference)
When one part changes, update the related parts too.
- This update: the 4 Only Up maps use the new parts.
  - Every map: the real flag (automatic), coins instead of gems, and a start sign with the map name.
  - Harder maps: some moving blocks and jump boosts.
  - All jumps stay verified by the physics bot.
- Update the Maps page, Remix, docs and What's New.

## D. New OvO home screen
- **When:** whenever the game's title/menu layout is running, show a full-screen DOM home menu in the mod's style.
- **Look:** the real titlelogo image and big buttons, with the game blurred behind.
- **Buttons:** Play/Continue, Levels, Skins, Maps, Map Editor, Multiplayer, Items, Mods (opens OvO Client), Settings.
- **How they work:** each uses the game's own navigation (layouts/actions) or opens the matching OvO Client page.
- **Toggle:** a Client setting turns it off and brings back the original screen.

## E. Multiplayer (our own, every version)
- **Connection:** peer-to-peer with PeerJS, loaded at runtime from cdn.jsdelivr.net, using the PeerJS public signalling server. Star topology: the host relays.
- **Rooms:** Create room gives a short code; Join takes a code. Each player has a name (saved) and a colour.
- **State:** players send their level/map, position, facing and colour at 15 Hz.
- **Drawing:** others on the same level/map are drawn as colored runners with name tags (reuse the ghost runner drawing).
- **Race mode:** the host picks a level or map, everyone is sent there, a 3-2-1 countdown freezes everyone, then there's a finish leaderboard.
- **Quick chat:** short messages shown as toasts.
- **Hits:** items fire `M.emit('item:blast', {x, y, r, fx, fy})` (layer coords, force in px/s). Multiplayer forwards it to remote players within r. The receiver adds fx, fy to its own platform dx/dy. A receiver-side toggle can block hits. Nothing touches anyone's real save.

## F. Items (40)
- **Category:** new "Items" category with one "Items" module that turns the hotbar on.
- **Controls:** the hotbar has 6 slots at the bottom of the screen. Mouse wheel or Z/C switch slots, the mouse aims, and left click or F uses the item. An Items page picks what goes in each slot.
- **Guns (18):** pistol, shotgun (recoil boost), rocket launcher (rocket jumps), sniper, minigun, laser, freeze ray, gravity gun, portal gun, grapple gun, flamethrower, lightning gun, black-hole gun, crossbow, paint gun, bubble gun, snowball launcher, boomerang.
- **Explosives (5):** grenade, sticky bomb, dynamite, mine, nuke.
- **Movement (7):** jetpack, glider, spring shoes, teleport pearl, balloon, umbrella, human cannon.
- **Builders (4):** block placer, bridge builder, trampoline placer, eraser gun.
- **Melee and fun (6):** sword, hammer, lightsaber, rubber chicken, banana peel, confetti cannon.
- **Effects on the level:** guns and explosives can destroy spike/solid instances, which come back on restart (native). Items push the player through platform dx/dy. Hits on friends go through item:blast.
- **Mouse:** while the hotbar is on, mouse clicks on the game area are used by items. The menus are unaffected.
