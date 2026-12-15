# How to use OvO Client

OvO Client is a mod menu for OvO with **172 modules** and **4 Only Up maps**. It runs on top of the OvO page you already play on.

**The code:** everything is bundled into one file, [`userscript/ovo-mod-loader.user.js`](userscript/ovo-mod-loader.user.js). The separate source files are in [`src/`](src) (the menu and engine) and [`mods/`](mods) (all the modules).

---

## 1. Install it (pick one)

### Option A: Tampermonkey (recommended, updates automatically)

1. Add the **Tampermonkey** extension to your browser from [tampermonkey.net](https://www.tampermonkey.net/).
2. Open this link and click **Install**:
   **https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js**
3. Open OvO. That's it.

### Option B: Bookmark (no extension needed)

1. Make a new bookmark (right-click the bookmarks bar → **Add page…**).
2. Name it `OvO Client`, and paste this as the URL:

```
javascript:void(fetch('https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js').then(r=>r.text()).then(t=>(0,eval)(t)).catch(e=>alert('OvO Client could not load: '+e)))
```

3. Open OvO, wait for the game to load, then click the bookmark. Click it again each time you open the game.

---

## 2. Open the menu

Press **`** (the key under **Esc**) or click the **Client** button in the bottom-right corner.

- Pick a category on the left (Movement, Player, World, Render, HUD, Glitch, Fun, Effects, Challenges, Maps, Misc).
- Click a switch to turn a module on. Click the card itself to see its settings.
- **Keybinds:** open a module and click its key box, then press any key. Choose **Toggle** or **Hold**.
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

---

## Troubleshooting

- **Nothing happens when I press `:** click on the game first, then press it. Or use the **Client** button in the bottom-right.
- **The menu shows but modules do nothing:** most modules need OvO version 1.4.x.
- **Something feels broken:** press **End** (Panic) to turn everything off, or use **Client Settings → Reset everything**.
- **Tampermonkey didn't update:** open the install link again and click **Update**.

Fan-made. Not affiliated with Dedra Games.
