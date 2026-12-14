@echo off
rem Starts the OvO Mod Loader at http://localhost:8080 and opens it in your browser.
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  node scripts\serve.mjs 8080
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  python -m http.server 8080 --bind 127.0.0.1
  goto :eof
)

echo Could not find Node.js or Python.
echo Install Node.js from https://nodejs.org (LTS), then run this file again.
pause
