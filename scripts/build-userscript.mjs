// Bundles the mod loader, the mod menu and every mod in mods/mods.json
// into one userscript: userscript/ovo-mod-loader.user.js
// Usage: npm run build   (or: node scripts/build-userscript.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const pkg = JSON.parse(read('package.json'));
const modList = JSON.parse(read('mods/mods.json')).mods || [];
const matches = JSON.parse(read('userscript/matches.json')).match || [];

const header = [
  '// ==UserScript==',
  '// @name         OvO Client (OvO Mod Loader)',
  '// @namespace    ' + (pkg.homepage || 'ovo-mod-loader'),
  ...(pkg.userscriptUrl ? [`// @updateURL    ${pkg.userscriptUrl}`, `// @downloadURL  ${pkg.userscriptUrl}`] : []),
  `// @version      ${pkg.version}`,
  '// @description  OvO Client: a full mod menu with 60+ modules for OvO. Press ` in game to open it.',
  '// @author       ' + (pkg.author || 'OvO Mod Loader contributors'),
  ...matches.map((m) => `// @match        ${m}`),
  '// @run-at       document-idle',
  '// @grant        none',
  '// ==/UserScript==',
  '',
  '// GENERATED FILE: edit src/ and mods/ instead, then run `npm run build`.',
  ''
].join('\n');

const parts = [
  ['src/ovo-mods.js', read('src/ovo-mods.js')],
  ['src/ovo-api.js', read('src/ovo-api.js')],
  ['src/fx.js', read('src/fx.js')],
  ['src/client.js', read('src/client.js')],
  ...modList
    .filter((m) => !/^(https?:)?\/\//.test(m)) // URL mods can't be bundled
    .map((m) => [`mods/${m}`, read(`mods/${m}`)])
];

const body = parts
  .map(([name, code]) => `// ----- ${name} -----\n;(function(){\n${code}\n})();\n`)
  .join('\n');

// Mods the player added by URL in the menu are loaded on each page visit.
const tail = `
;(function(){
  var M = window.OvOMods;
  if (!M) return;
  M.extraMods.forEach(function (u) { M.loadModFromUrl(u).catch(function (e) { console.warn(e); }); });
})();
`;

fs.mkdirSync(path.join(root, 'userscript'), { recursive: true });
const out = path.join(root, 'userscript', 'ovo-mod-loader.user.js');
fs.writeFileSync(out, header + body + tail);
console.log(`Built ${path.relative(root, out)} (${parts.length} files, ${matches.length} @match rules)`);
