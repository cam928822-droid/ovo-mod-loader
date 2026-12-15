# Changelog

## 0.5.0
- **New OvO black & white look** everywhere: white panels, thick black outlines, and black-fill hover. It covers the menu, home screen, hotbar, Items page, map editor, multiplayer, HUD and pop-ups.
- **3D item art**: all 40 items were modelled in Blender in the same black & white style. They are used for hotbar and Items-page icons and for the sprites you see in game. The home screen also gets a rendered background.
- **The game's own GUI is replaced.** The in-level pause button, restart button and timer are swapped for new black & white ones, and the game's title buttons are hidden under the home screen. There's a new pause menu (Esc or P) with Resume, Restart, Levels, Home and Options. The new level select reads your real progress. The new Options screen has volume, music, sound and fullscreen. Turn off the **Game UI** module to get the originals back.

## 0.4.1
- **Only Up maps upgraded** to the new map parts:
  - All 4 maps have coins (in place of gems), a start sign and the real finish flag.
  - **Floating Isles** now has 3 moving blocks and 2 jump boosts.
  - **Chaos Tower** now has 4 moving blocks and 3 jump boosts.
- A bot played all 4 maps in the real game, from the start to the flag, and landed every jump: Sky Stairs 39/39, Spike Spire 54/54, Floating Isles 67/67, Chaos Tower 83/83.

## 0.4.0
- **New OvO home screen** in the OvO Client style. The buttons are Play / Continue, Levels, Skins, Maps, Map Editor, Multiplayer, Items, Mods and Settings. You can turn it off with the *Home Screen* module.
- **Multiplayer** works on every version:
  - Create a room and share the 6-letter code. Friends join with it.
  - Everyone sees each other running live with name tags.
  - Race mode: the host picks a level or map, there's a 3-2-1 countdown, then a finish leaderboard.
  - Chat with Enter.
  - Item hits knock friends back. Turn off *Allow hits* to ignore them.
- **40 items** with a 6-slot hotbar:
  - Controls: mouse wheel or Z / X switch slots, left click or E uses the item, and the mouse aims.
  - Guns: pistol, shotgun, rocket launcher (rocket jumps), sniper, minigun, laser, freeze ray, gravity gun, portal gun, grapple gun, flamethrower, lightning, black hole, crossbow, paint, bubble, snowball and boomerang.
  - Explosives: grenade, sticky bomb, dynamite, mine and nuke.
  - Movement: jetpack, glider, spring shoes, teleport pearl, balloon, umbrella and human cannon.
  - Builders: block placer, bridge, trampoline and eraser.
  - Melee and fun: sword, hammer, lightsaber, rubber chicken, banana peel and confetti cannon.
  - Broken blocks come back when you restart.
- **Map editor upgrade:**
  - Every gameplay part, with the game's real images: 4 solid kinds, jump-through, breakable, spike, laser spike, rocket launcher, jump boost, portals (placed in linked pairs), gravity zones, moving blocks, signs, pop-up messages, coins and the real finish flag.
  - Moving blocks follow a path you click out. You can set speed, loop or back-and-forth, and a pause at each point.
  - A settings box for the selected part.
  - Shape tools: stairs, box room, ring, spike row and jump-through stairs.
  - Undo now survives ▶ Test.
- **Ghost runs:**
  - Your best finish replays as a see-through runner.
  - F8 records any run.
  - Ghosts are included in `OVOMAP-` share codes.
- **Cleaner menu:**
  - A Home page with favorites, recent and a quick-start row.
  - Grouped categories.
  - Search that also matches settings. Enter turns on the top result.
  - Simpler cards.
  - A slide-in settings panel with ↺ reset buttons.
- Fixed: fullscreen showed the game as a small box.
- Fixed: level changes broke ("rt is not defined") when the Mod Hub's loader started after OvO Client.
- Fixed: favorites weren't being saved.

## 0.3.0
- **Skins page**: wear any OvO skin (even locked ones, only inside OvO Client), with previews.
- **Skin maker with painting**: paint over any body part pixel by pixel (brush, eraser, fill, color picker, mirror, undo), mix parts from different skins, add hats, face accessories, a cape and a glowing outline.
- **Map editor**: draw platforms and thin platforms, place spikes, checkpoints, gems, the start and the goal, zoom and pan, undo, test-play, save to *My maps*.
- **Share codes**: custom skins (`OVOSKIN-…`) and maps (`OVOMAP-…`) can be copied and imported with one code. Built-in Only Up maps can be remixed.
- **Favorites** (☆ on every module), **Recent** modules, and a **Keybinds** page with clash warnings, reset and clear.
- **Profiles**: save and switch whole setups. "Turn all off" button for each category. What's new list in Client Settings.
- Fixed: sliders, text boxes and mouse-wheel scrolling in the menu (the game was blocking them).
- Fixed: Dash's "Cancel falling while dashing" setting now updates right away.

## 0.2.0
- 100+ new modules: Glitch Lab, Fun, Effects, Challenges, and 4 Only Up maps.
- Custom mod version for OvO Mod Hub (no extension needed).

## 0.1.0
- First release: OvO Client GUI, 65 modules, launcher, userscript.
