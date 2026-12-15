# How to use OvO Client

OvO Client is a mod menu for OvO with **184 modules**, **multiplayer**, **40 items**, a **new home screen**, **4 Only Up maps**, a **map editor** with every game part and a **skin painter**. It runs on top of the OvO page you already play on.

**The code:** everything is bundled into one file: [`custom-mod/ovo-client.js`](custom-mod/ovo-client.js) (for OvO Mod Hub's custom mods tab) or [`userscript/ovo-mod-loader.user.js`](userscript/ovo-mod-loader.user.js) (for Tampermonkey). The separate source files are in [`src/`](src) (the menu and engine) and [`mods/`](mods) (all the modules).

---

## 1. Install it (pick one)

### Option A: OvO Mod Hub custom mod (no extension needed, recommended)

1. **Download the code:** open [`custom-mod/ovo-client.js`](custom-mod/ovo-client.js) and click the **Download raw file** button (⬇ at the top right of the code). Or open it, press **Ctrl+A** then **Ctrl+C** to copy it all.
2. Open OvO on **arjun99ab.github.io/ovo** (any version) and click the site's **menu button** to open its mod menu.
3. On the **Mods** tab, click **+ Add Mod**.
4. Fill it in:
   - **Mod Name:** `OvO Client`
   - **Mod Code:** paste the **whole** file (open the downloaded file in Notepad, Ctrl+A, Ctrl+C, then paste)
   - **Mod Description:** anything, like `OvO Client`
5. Click **Save Mod**, then turn the new **OvO Client** card **on**.
6. **Reload** the page. Press **`** (the key under Esc) to open OvO Client.

It stays installed: every time you open the game it loads by itself. To remove it, turn it off (or delete it) in the site's mod menu.

> **Want it to update by itself?** Paste [`custom-mod/ovo-client-loader.js`](custom-mod/ovo-client-loader.js) (a tiny file) as the Mod Code instead. It downloads the newest version from GitHub each time you play, so it needs internet.


### Option B: Tampermonkey extension (updates automatically)

1. Add the **Tampermonkey** extension to your browser from [tampermonkey.net](https://www.tampermonkey.net/).
2. Open this link and click **Install**:
   **https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js**
3. Open OvO. That's it.

### Option C: Bookmark (no extension needed)

1. Make a new bookmark (right-click the bookmarks bar → **Add page…**).
2. Name it `OvO Client`, and paste this as the URL:

```
javascript:void(fetch('https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js').then(r=>r.text()).then(t=>(0,eval)(t)).catch(e=>alert('OvO Client could not load: '+e)))
```

3. Open OvO, wait for the game to load, then click the bookmark. Click it again each time you open the game.

---

## 2. Open the menu

Press **`** (the key under **Esc**) or click the **Client** button in the bottom-right corner.

- Pick a category on the left (Movement, Player, World, Render, HUD, Skins, Glitch, Fun, Effects, Challenges, Maps, Misc).
- Click a switch to turn a module on. Click the card itself to see its settings.
- **Favorites:** click the ☆ on any module to add it to **Favorites**. **Recent** shows what you used last.
- **Keybinds:** open **Keybinds** (under Client) to set every key on one page, or open a module and click its key box. Press any key, then choose **Toggle** or **Hold**. Red means two modules share a key; yellow means the game also uses it. Backspace clears a key.
- **Search:** type in the search box (or press Ctrl+F while the menu is open).
- **Client Settings:** colors, menu size, notifications, HUD size, and export/import of your whole setup.
- **Edit HUD layout:** drag on-screen info boxes (timer, keystrokes, FPS…) wherever you want.

Everything you change is saved automatically.

---

## 3. Default keys

| Key | Does |
|---|---|
| **`** | Open / close the menu |
| **N** | Noclip (fly through walls) |
| **F** | Fly |
| **G** | God Mode |
| **H** | Hitboxes |
| **Q** | Dash |
| **T** | Teleport to the finish |
| **]** / **[** | Next / previous level |
| **,** then **.** | Frame Advance: freeze, then step one frame |
| **End** | Panic: turn every module off |

All of these can be changed in the menu.

---

## 4. Glitch testing (Glitch category)

- **Frame Advance:** **,** freezes the game. Tap **.** to move one frame, or hold it to crawl.
- **Save States:** **Shift + 1–9** saves your exact position and speed. **1–9** loads it.
- **Input Recorder:** **F6** starts/stops recording, **F7** replays. Turn on **Fixed Timestep** first so replays match.
- **Rewind:** hold **B** to go back in time.
- **PB Ghost:** race a ghost of your best run on each level.
- **Lag Spikes:** fakes laggy frames (a common way to clip through thin walls).
- **Clip Detector**, **Push-Out Detector**, **Contact Sensors**, **Corner Markers**: see exactly when and where you hit or go through walls.
- **Jump Arc Preview** and **Landing Predictor:** see where a jump will go before you make it.
- **Physics Inspector**, **Speed Graph**, **Jump Meter**, **Data Logger** (copy as CSV): live numbers.

## 5. Only Up maps (Maps category)

1. Press **Run** on a map: **Sky Stairs** (easy), **Spike Spire** (medium), **Floating Isles** (hard) or **Chaos Tower** (expert).
2. Climb to the 🏆 at the top. Falling sends you down (that's the point!).
3. ⚑ flags are checkpoints, 💎 gems are optional, and your best time is saved.
4. Press **Run** on **Leave Map** to go back to the normal level.

Every map was tested with a bot using OvO's real jump physics, so every jump is possible.

### Make your own maps

1. Press **Run** on **Map Editor**, or **+ New map** at the top of the Maps page.
2. Drag to draw platforms. Use the toolbar (or keys `1`–`9`) for thin platforms, spikes (click on a platform), checkpoints, gems, the start point and the 🏆 goal. The eraser removes things.
3. Right-drag or WASD/arrows to move around, the mouse wheel to zoom, `Ctrl+Z` to undo.
4. **▶ Test** plays the map. Press `Esc` to go back to editing.
5. **💾 Save** keeps it under **My maps**. **📋 Code** copies an `OVOMAP-…` code.
6. To play a friend's map, paste their code into **Import & play** on the Maps page.

---

## 6. Skins and painting

Open the **Skins** category.

- Click a skin in the gallery to wear it.
- **+ New custom skin (paint)** opens the skin maker:
  - **Paint:** choose a body part, then paint over it (brush, eraser, fill, color picker, 1–3px sizes, mirror, undo).
  - **Mix parts:** a different skin for each body part.
  - **Extras:** hat, face accessory, cape, outline.
- **Save & wear** puts it on. **Copy code** gives you an `OVOSKIN-…` code to share. Paste a friend's code into the import box to get their skin.

---


## Multiplayer
1. Open **Multiplayer**, from the home screen or the OvO Client menu.
2. Type your name and pick a colour.
3. Press **Create room** and send your friend the 6-letter code. They type it into **Join**.
4. You'll see each other running live. To race, the host picks a level or map and presses **Race**.
5. Press **Enter** to chat. Turn off **Allow hits** if you don't want to be knocked around by items.

## Items
1. Turn on **Items**.
2. Open the **Items** page and click items to put them in your 6 hotbar slots.
3. **Mouse wheel** or **Z / X** switches slots. **Click** or **E** uses the item, and the mouse aims.
4. Anything you break comes back when you restart the level.

## Troubleshooting

- **Nothing happens when I press `:** click on the game first, then press it. Or use the **Client** button in the bottom-right.
- **The menu shows but modules do nothing:** most modules need OvO version 1.4.x.
- **Something feels broken:** press **End** (Panic) to turn everything off, or use **Client Settings → Reset everything**.
- **Tampermonkey didn't update:** open the install link again and click **Update**.
- **Custom mod version is old:** delete it in the site's mod menu and add the newest `custom-mod/ovo-client.js` again (or use the auto-updating loader).
- **I can't find the site's menu after installing:** it's only hidden if you turned on *Hide the site's mod menu* in OvO Client → Client Settings. Turn it back off there.

Fan-made. Not affiliated with Dedra Games.
