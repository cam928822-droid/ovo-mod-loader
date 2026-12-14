# games/

Put each OvO version in its own folder here, named after its version id in `versions.json`:

```
games/
  1.4.5/
    index.html   <- the game's own index.html
    ...           <- the rest of that build's files
  1.4.4/
    index.html
  1.4/
    index.html
  sandbox/       <- included test page (not OvO)
```

Only use builds you have the rights to use. Game files in this folder are ignored by git, so they never get uploaded to GitHub.

See [../docs/ADDING-VERSIONS.md](../docs/ADDING-VERSIONS.md) for details.
