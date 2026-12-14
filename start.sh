#!/usr/bin/env sh
# Starts the OvO Mod Loader at http://localhost:8080 (macOS / Linux).
cd "$(dirname "$0")"
if command -v node >/dev/null 2>&1; then
  exec node scripts/serve.mjs 8080
elif command -v python3 >/dev/null 2>&1; then
  exec python3 -m http.server 8080 --bind 127.0.0.1
else
  echo "Install Node.js (https://nodejs.org) or Python 3, then run this again."
  exit 1
fi
