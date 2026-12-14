# Adding game versions

The launcher shows one card per entry in `versions.json`. Each card points at a game build that **you** provide. This repo doesn't include any OvO game files: they belong to Dedra Games. Only use builds you have the rights to use.

## Put a build in `games/`

1. Make a folder named after the version, like `games/1.4.5/`.
2. Copy that version's files into it, so that `games/1.4.5/index.html` exists.
3. Start the launcher (`start.bat`, or `npm start`) and the card switches from **Not installed** to **Installed**.

Files in `games/` are ignored by git, so they're never uploaded to GitHub.

## Add a version to the list

Add an entry to `versions.json`:

```json
{
  "id": "1.4.3",
  "name": "OvO 1.4.3",
  "path": "games/1.4.3/index.html",
  "tag": "Old",
  "description": "Optional short note shown on the card"
}
```

- `id`: short version id. Mods see it as `OvOMods.game.version`.
- `path`: the game's `index.html`, relative to the repo root, or a full URL.
- `tag`, `description`: optional, shown on the card.

Cards are sorted newest first automatically.

You can also click **+ Add version** in the launcher. That saves the version only in your browser, which is handy for testing.

## Local folder vs. URL

| | Local folder (`games/...`) | URL to another site |
|---|---|---|
| Mods load automatically | ✅ | ❌ The browser blocks one site from changing another site's page |
| Works offline | ✅ | ❌ |

For a URL, use the **userscript** instead (see the README): it runs inside the game page itself.

## Why do I need `start.bat`?

Browsers don't let a page opened straight from a file (`file:///...`) read other files like `versions.json` or load mods into a game frame. `start.bat` runs a tiny local web server at `http://localhost:8080`, so everything works. It needs [Node.js](https://nodejs.org) or Python installed.
