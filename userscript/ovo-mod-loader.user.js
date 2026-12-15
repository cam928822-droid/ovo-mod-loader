// ==UserScript==
// @name         OvO Client (OvO Mod Loader)
// @namespace    https://github.com/cam928822-droid/ovo-mod-loader
// @updateURL    https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @downloadURL  https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @version      0.5.0
// @description  OvO Client: a full mod menu with 60+ modules for OvO. Press ` in game to open it.
// @author       cam928822-droid
// @match        *://arjun99ab.github.io/ovo/*/*
// @match        *://*.dedragames.com/*
// @match        *://dedragames.com/*
// @match        *://*.coolmathgames.com/0-ovo*
// @match        *://*.coolmath-games.com/0-ovo*
// @match        *://*.poki.com/*/g/ovo*
// @match        *://*.poki-gdn.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// GENERATED FILE: edit src/ and mods/ instead, then run `npm run build`.
// ----- src/ovo-mods.js -----
;(function(){
/*!
 * OvO Mod Loader - core
 * window.OvOMods: register modules, toggle them, keybinds, saved settings,
 * HUD elements, a tick loop, and helpers for the game page.
 * MIT License
 */
(function (global) {
  'use strict';

  if (global.OvOMods) return; // already loaded on this page

  var LOADER_VERSION = '0.5.0';
  var STORE_KEY = 'ovoModLoader:v1';

  // ---------------------------------------------------------------------------
  // Saved data (localStorage)
  // ---------------------------------------------------------------------------
  function readStore() {
    try {
      var raw = global.localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  var store = readStore();
  function ensureStore() {
    store.enabled = store.enabled || {};     // { modId: bool }
    store.settings = store.settings || {};   // { modId: { key: value } }
    store.keybinds = store.keybinds || {};   // { modId: "KeyH" | "" }
    store.bindModes = store.bindModes || {}; // { modId: "toggle" | "hold" }
    store.hud = store.hud || {};             // { modId: { x, y } } as % of the window
    store.extraMods = store.extraMods || []; // [ url ]
    store.menu = store.menu || {};           // GUI state
    store.client = store.client || {};       // GUI/theme settings
    store.data = store.data || {};           // free storage for mods
  }
  ensureStore();

  // Saved right away (it's small), so nothing is lost if the page reloads.
  function save() {
    try {
      global.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) {
      console.warn('[OvOMods] Could not save settings:', e);
    }
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  var listeners = {};
  function on(name, fn) {
    (listeners[name] = listeners[name] || []).push(fn);
    return function off() {
      var list = listeners[name] || [];
      var i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }
  function emit(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    (listeners[name] || []).slice().forEach(function (fn) {
      try { fn.apply(null, args); } catch (e) { console.error('[OvOMods] "' + name + '" listener failed:', e); }
    });
  }
  function notify(title, text, kind) { emit('notify', { title: title, text: text || '', kind: kind || 'info' }); }

  // ---------------------------------------------------------------------------
  // Game helpers (engine-specific helpers live in ovo-api.js as OvOMods.ovo)
  // ---------------------------------------------------------------------------
  var game = {
    /** Version id picked in the launcher (e.g. "1.4.5"), or guessed from the page address. */
    get version() {
      if (global.__OVO_VERSION__) return global.__OVO_VERSION__;
      var m = String(global.location && global.location.pathname || '').match(/\/(\d+\.\d+(?:\.\d+)?[a-z]?)\//i);
      return m ? m[1] : null;
    },

    /** The main game canvas, if there is one. */
    getCanvas: function () {
      var c2 = document.getElementById('c2canvas');
      if (c2) return c2;
      var canvases = document.querySelectorAll('canvas');
      var best = null;
      for (var i = 0; i < canvases.length; i++) {
        var c = canvases[i];
        if (c.hasAttribute('data-ovo-overlay')) continue;
        if (!best || c.width * c.height > best.width * best.height) best = c;
      }
      return best;
    },

    /** Best-effort access to the Construct engine runtime that OvO runs on (null if unavailable). */
    getRuntime: function () {
      try {
        if (typeof global.cr_getC2Runtime === 'function') return global.cr_getC2Runtime(); // Construct 2
      } catch (e) { /* ignore */ }
      try {
        var ri = global.c3_runtimeInterface;
        if (ri && typeof ri._GetLocalRuntime === 'function') return ri._GetLocalRuntime(); // Construct 3 (DOM mode)
      } catch (e) { /* ignore */ }
      return global.__OVO_RUNTIME__ || null;
    },

    /** Resolves once a game canvas exists (or after timeoutMs with null). */
    waitForCanvas: function (timeoutMs) {
      timeoutMs = timeoutMs || 30000;
      return new Promise(function (resolve) {
        var start = Date.now();
        (function check() {
          var c = game.getCanvas();
          if (c) return resolve(c);
          if (Date.now() - start > timeoutMs) return resolve(null);
          setTimeout(check, 200);
        })();
      });
    }
  };

  // ---------------------------------------------------------------------------
  // HUD layer: draggable on-screen elements for HUD modules
  // ---------------------------------------------------------------------------
  var hudLayer = null;
  function getHudLayer() {
    if (hudLayer) return hudLayer;
    hudLayer = document.createElement('div');
    hudLayer.id = 'ovo-hud-layer';
    hudLayer.setAttribute('data-ovo-ui', '');
    var css = document.createElement('style');
    css.textContent = [
      '#ovo-hud-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483600;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--ovo-accent:#000;--ovo-accent2:#000;--ovo-hud-bg:rgba(255,255,255,1);--ovo-hud-text:#000;--ovo-hud-radius:3px;--ovo-hud-scale:1}',
      '#ovo-hud-layer .ovo-hud{position:absolute;color:var(--ovo-hud-text);background:var(--ovo-hud-bg);border:3px solid #000;border-radius:var(--ovo-hud-radius);padding:5px 10px;font-size:13px;font-weight:700;line-height:1.35;white-space:nowrap;box-shadow:3px 3px 0 #000;transform-origin:top left;transform:scale(var(--ovo-hud-scale));user-select:none}',
      '#ovo-hud-layer .ovo-hud.bare{background:none;border:0;box-shadow:none;padding:0}',
      '#ovo-hud-layer.editing{pointer-events:auto;background:rgba(255,255,255,.35)}',
      '#ovo-hud-layer.editing .ovo-hud{cursor:grab;outline:2px dashed #000;outline-offset:3px}',
      '#ovo-hud-layer.editing .ovo-hud:active{cursor:grabbing}',
      '#ovo-hud-layer .ovo-hud-label{display:none;position:absolute;top:-20px;left:0;font-size:10px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:#000;padding:1px 5px}',
      '#ovo-hud-layer.editing .ovo-hud-label{display:block}',
      '#ovo-hud-layer .acc{color:var(--ovo-accent)}',
      '#ovo-hud-layer .dim{color:#666}',
      '#ovo-hud-layer .mono{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace}'
    ].join('');
    hudLayer.appendChild(css);
    (document.body || document.documentElement).appendChild(hudLayer);

    // Dragging (only while the layer is in edit mode).
    var drag = null;
    hudLayer.addEventListener('pointerdown', function (e) {
      if (!hudLayer.classList.contains('editing')) return;
      var el = e.target.closest('.ovo-hud');
      if (!el) return;
      var r = el.getBoundingClientRect();
      drag = { el: el, dx: e.clientX - r.left, dy: e.clientY - r.top };
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    hudLayer.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var x = Math.min(Math.max(0, e.clientX - drag.dx), global.innerWidth - 20);
      var y = Math.min(Math.max(0, e.clientY - drag.dy), global.innerHeight - 20);
      drag.el.style.left = (x / global.innerWidth * 100) + '%';
      drag.el.style.top = (y / global.innerHeight * 100) + '%';
    });
    hudLayer.addEventListener('pointerup', function () {
      if (!drag) return;
      var id = drag.el.getAttribute('data-mod');
      store.hud[id] = { x: parseFloat(drag.el.style.left), y: parseFloat(drag.el.style.top) };
      save();
      drag = null;
    });
    return hudLayer;
  }

  function createHud(mod, opts) {
    opts = opts || {};
    var el = document.createElement('div');
    el.className = 'ovo-hud' + (opts.bare ? ' bare' : '');
    el.setAttribute('data-mod', mod.id);
    var pos = store.hud[mod.id] || mod.def.hudPos || { x: 1, y: 30 };
    el.style.left = pos.x + '%';
    el.style.top = pos.y + '%';
    var label = document.createElement('div');
    label.className = 'ovo-hud-label';
    label.textContent = mod.name;
    var body = document.createElement('div');
    el.appendChild(label);
    el.appendChild(body);
    getHudLayer().appendChild(el);
    el.body = body;
    return el;
  }

  // ---------------------------------------------------------------------------
  // Mods / modules
  // ---------------------------------------------------------------------------
  var mods = {};   // id -> mod record
  var order = [];  // registration order

  var SETTING_TYPES = ['toggle', 'number', 'slider', 'text', 'select', 'color', 'key', 'button'];

  function normalizeSettings(defs) {
    var out = {};
    Object.keys(defs || {}).forEach(function (key) {
      var d = defs[key];
      if (typeof d !== 'object' || d === null) d = { default: d };
      var type = d.type;
      if (!type) {
        if (typeof d.default === 'boolean') type = 'toggle';
        else if (typeof d.default === 'number') type = 'number';
        else type = 'text';
      }
      if (SETTING_TYPES.indexOf(type) === -1) {
        console.warn('[OvOMods] Unknown setting type "' + type + '" for "' + key + '", using text');
        type = 'text';
      }
      out[key] = {
        key: key,
        type: type,
        label: d.label || key,
        default: d.default,
        min: d.min, max: d.max, step: d.step, unit: d.unit || '',
        options: d.options || [],
        description: d.description || d.help || d.hint || d.desc || '',
        showIf: d.showIf || null,
        onClick: d.onClick || null,
        group: d.group || ''
      };
    });
    return out;
  }

  function makeContext(mod) {
    var offs = [];
    var ctx = {
      id: mod.id,
      mod: mod.def,
      game: game,
      get ovo() { return global.OvOMods.ovo; },
      log: function () {
        var a = Array.prototype.slice.call(arguments);
        console.log.apply(console, ['[' + mod.name + ']'].concat(a));
      },
      get: function (key) { return getSetting(mod.id, key); },
      set: function (key, value) { setSetting(mod.id, key, value); },
      /** Saved storage for this mod (survives reloads). */
      data: function () { store.data[mod.id] = store.data[mod.id] || {}; return store.data[mod.id]; },
      saveData: save,
      notify: function (text, kind) { notify(mod.name, text, kind); },
      /** Like OvOMods.on, but removed automatically when the mod is turned off. */
      on: function (name, fn) { var off = on(name, fn); offs.push(off); return off; },
      /** addEventListener that is removed when the mod is turned off. */
      listen: function (target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        offs.push(function () { target.removeEventListener(type, fn, opts); });
      },
      /** Adds an element to the page that is removed when the mod is turned off. */
      addElement: function (el, parent) {
        (parent || document.body).appendChild(el);
        offs.push(function () { if (el.parentNode) el.parentNode.removeChild(el); });
        return el;
      },
      /** Creates a draggable HUD box (position saved). Removed when the mod is turned off. */
      createHud: function (opts) {
        var el = createHud(mod, opts);
        offs.push(function () { if (el.parentNode) el.parentNode.removeChild(el); });
        return el;
      },
      /** Run any cleanup function when the mod is turned off. */
      onCleanup: function (fn) { offs.push(fn); },
      _cleanup: function () {
        while (offs.length) {
          try { offs.pop()(); } catch (e) { console.error('[OvOMods] cleanup failed in ' + mod.id, e); }
        }
      }
    };
    return ctx;
  }

  function register(def) {
    if (!def || typeof def !== 'object') throw new Error('OvOMods.register needs an object');
    if (!def.id || !/^[a-z0-9][a-z0-9-_]*$/i.test(def.id)) {
      throw new Error('OvOMods.register: "id" is required and may only use letters, numbers, - and _');
    }
    if (mods[def.id]) {
      console.warn('[OvOMods] A mod with id "' + def.id + '" is already registered; skipping the duplicate.');
      return publicInfo(mods[def.id]);
    }

    var mod = {
      id: def.id,
      name: def.name || def.id,
      description: def.description || '',
      author: def.author || '',
      version: def.version || '',
      category: def.category || 'Misc',
      kind: def.kind === 'action' ? 'action' : 'toggle',
      versions: def.versions || null, // game versions this mod supports, null = all
      settings: normalizeSettings(def.settings),
      enabled: false,
      def: def,
      ctx: null,
      error: null
    };
    mods[mod.id] = mod;
    order.push(mod.id);

    if (!store.keybinds.hasOwnProperty(mod.id) && def.keybind) store.keybinds[mod.id] = def.keybind;

    emit('modRegistered', publicInfo(mod));

    if (mod.kind === 'toggle') {
      var shouldEnable = store.enabled.hasOwnProperty(mod.id) ? store.enabled[mod.id] : !!def.enabledByDefault;
      if (shouldEnable) enable(mod.id, { silent: true });
    }

    return publicInfo(mod);
  }

  function supportsCurrentVersion(mod) {
    if (!mod.versions || !game.version) return true;
    return mod.versions.indexOf(game.version) !== -1;
  }

  function enable(id, opts) {
    var mod = mods[id];
    if (!mod || mod.enabled || mod.kind !== 'toggle') return false;
    if (!supportsCurrentVersion(mod)) {
      mod.error = 'Not made for OvO ' + game.version;
      emit('modChanged', publicInfo(mod));
      return false;
    }
    mod.ctx = makeContext(mod);
    mod.error = null;
    try {
      if (typeof mod.def.onEnable === 'function') mod.def.onEnable(mod.ctx);
      mod.enabled = true;
    } catch (e) {
      mod.error = String(e && e.message || e);
      console.error('[OvOMods] ' + mod.name + ' failed to start:', e);
      mod.ctx._cleanup();
      mod.ctx = null;
    }
    store.enabled[id] = mod.enabled;
    save();
    emit('modChanged', publicInfo(mod));
    if (!(opts && opts.silent)) emit('modToggled', publicInfo(mod));
    return mod.enabled;
  }

  function disable(id, opts) {
    var mod = mods[id];
    if (!mod || !mod.enabled) return false;
    try {
      if (typeof mod.def.onDisable === 'function') mod.def.onDisable(mod.ctx);
    } catch (e) {
      console.error('[OvOMods] ' + mod.name + ' failed to stop cleanly:', e);
    }
    if (mod.ctx) mod.ctx._cleanup();
    mod.ctx = null;
    mod.enabled = false;
    store.enabled[id] = false;
    save();
    emit('modChanged', publicInfo(mod));
    if (!(opts && opts.silent)) emit('modToggled', publicInfo(mod));
    return true;
  }

  function toggle(id) {
    var mod = mods[id];
    if (!mod) return false;
    if (mod.kind === 'action') { run(id); return false; }
    return mod.enabled ? (disable(id), false) : enable(id);
  }

  /** Runs an action module (one-shot, like "Skip level"). */
  var actionCtx = {};
  function run(id) {
    var mod = mods[id];
    if (!mod || mod.kind !== 'action') return;
    if (!actionCtx[id]) actionCtx[id] = makeContext(mod);
    try {
      var r = mod.def.onRun && mod.def.onRun(actionCtx[id]);
      mod.error = null;
      emit('modRan', publicInfo(mod), r);
    } catch (e) {
      mod.error = String(e && e.message || e);
      console.error('[OvOMods] ' + mod.name + ' failed:', e);
      notify(mod.name, mod.error, 'error');
      emit('modChanged', publicInfo(mod));
    }
  }

  function disableAll() {
    order.forEach(function (id) { if (mods[id].enabled) disable(id, { silent: true }); });
    emit('allDisabled');
  }

  function getSetting(id, key) {
    var mod = mods[id];
    var saved = store.settings[id];
    if (saved && saved.hasOwnProperty(key)) return saved[key];
    if (mod && mod.settings[key]) return mod.settings[key].default;
    return undefined;
  }

  function setSetting(id, key, value) {
    var mod = mods[id];
    var s = mod && mod.settings[key];
    if (s && (s.type === 'number' || s.type === 'slider')) {
      value = Number(value);
      if (isNaN(value)) value = s.default;
      if (typeof s.min === 'number') value = Math.max(s.min, value);
      if (typeof s.max === 'number') value = Math.min(s.max, value);
    }
    if (s && s.type === 'toggle') value = !!value;
    store.settings[id] = store.settings[id] || {};
    store.settings[id][key] = value;
    save();
    if (mod && mod.enabled && typeof mod.def.onSettingChange === 'function') {
      try { mod.def.onSettingChange(mod.ctx, key, value); } catch (e) { console.error(e); }
    }
    emit('settingChanged', id, key, value);
  }

  function resetSettings(id) {
    delete store.settings[id];
    save();
    var mod = mods[id];
    if (mod && mod.enabled && typeof mod.def.onSettingChange === 'function') {
      Object.keys(mod.settings).forEach(function (k) {
        try { mod.def.onSettingChange(mod.ctx, k, getSetting(id, k)); } catch (e) { console.error(e); }
      });
    }
    emit('settingChanged', id, null, null);
  }

  function clickSettingButton(id, key) {
    var mod = mods[id];
    var s = mod && mod.settings[key];
    if (!s || typeof s.onClick !== 'function') return;
    var ctx = mod.ctx || actionCtx[id] || (actionCtx[id] = makeContext(mod));
    try { s.onClick(ctx); } catch (e) { console.error(e); notify(mod.name, String(e.message || e), 'error'); }
  }

  // --- keybinds --------------------------------------------------------------
  function getKeybind(id) { return store.keybinds[id] || ''; }
  function setKeybind(id, code) {
    store.keybinds[id] = code || '';
    save();
    emit('keybindChanged', id, code || '');
  }
  function getBindMode(id) { return store.bindModes[id] || 'toggle'; }
  function setBindMode(id, mode) {
    store.bindModes[id] = mode === 'hold' ? 'hold' : 'toggle';
    save();
    emit('keybindChanged', id, getKeybind(id));
  }

  var keybindsPaused = false;
  function isTyping(e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (!n || !n.tagName) continue;
      var tag = n.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable) return true;
    }
    return false;
  }
  var held = {};
  global.addEventListener('keydown', function (e) {
    if (keybindsPaused || e.repeat || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    order.forEach(function (id) {
      if (store.keybinds[id] && store.keybinds[id] === e.code) {
        var mod = mods[id];
        if (mod.kind === 'toggle' && getBindMode(id) === 'hold') {
          if (!mod.enabled) { held[id] = true; enable(id); }
        } else {
          toggle(id);
        }
      }
    });
  }, true);
  global.addEventListener('keyup', function (e) {
    order.forEach(function (id) {
      if (held[id] && store.keybinds[id] === e.code) { held[id] = false; disable(id); }
    });
  }, true);

  function publicInfo(mod) {
    return {
      id: mod.id, name: mod.name, description: mod.description, author: mod.author,
      version: mod.version, versions: mod.versions, enabled: mod.enabled, error: mod.error,
      category: mod.category, kind: mod.kind, settings: mod.settings,
      keybind: getKeybind(mod.id), bindMode: getBindMode(mod.id)
    };
  }

  function list() {
    return order.map(function (id) { return publicInfo(mods[id]); });
  }

  // ---------------------------------------------------------------------------
  // Loading mod files
  // ---------------------------------------------------------------------------
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = false;
      s.onload = function () { resolve(url); };
      s.onerror = function () { reject(new Error('Could not load ' + url)); };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  function loadModFromUrl(url, opts) {
    return loadScript(url).then(function () {
      if (opts && opts.remember && store.extraMods.indexOf(url) === -1) {
        store.extraMods.push(url);
        save();
      }
      emit('modFileLoaded', url);
      return url;
    });
  }

  function forgetModUrl(url) {
    store.extraMods = store.extraMods.filter(function (u) { return u !== url; });
    save();
  }

  // ---------------------------------------------------------------------------
  // Config export / import / reset
  // ---------------------------------------------------------------------------
  function exportConfig() {
    return JSON.stringify({ ovoModLoader: LOADER_VERSION, store: store });
  }
  function importConfig(text) {
    var parsed = JSON.parse(text);
    var next = parsed && parsed.store;
    if (!next || typeof next !== 'object') throw new Error('That is not an OvO Mod Loader config.');
    disableAll();
    Object.keys(store).forEach(function (k) { delete store[k]; });
    Object.keys(next).forEach(function (k) { store[k] = next[k]; });
    ensureStore();
    save();
    order.forEach(function (id) { if (store.enabled[id]) enable(id, { silent: true }); });
    emit('configLoaded');
  }
  function resetAll() {
    disableAll();
    var extra = store.extraMods;
    Object.keys(store).forEach(function (k) { delete store[k]; });
    ensureStore();
    store.extraMods = extra;
    save();
    order.forEach(function (id) { if (mods[id].def.enabledByDefault) enable(id, { silent: true }); });
    emit('configLoaded');
  }

  // ---------------------------------------------------------------------------
  // Share codes: OVOSKIN-xxxx / OVOMAP-xxxx (base64 of JSON, safe to paste anywhere)
  // ---------------------------------------------------------------------------
  var codec = {
    encode: function (kind, data) {
      var json = JSON.stringify(data);
      var b64 = global.btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return 'OVO' + String(kind).toUpperCase() + '-' + b64;
    },
    /** Returns { kind: 'map'|'skin'|..., data } or throws a friendly error. */
    decode: function (code) {
      var m = /OVO([A-Z]+)-([A-Za-z0-9_\-]+)/.exec(String(code || '').replace(/\s+/g, ''));
      if (!m) throw new Error('That is not an OvO Client code (they start with OVOMAP- or OVOSKIN-).');
      var b64 = m[2].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      try { return { kind: m[1].toLowerCase(), data: JSON.parse(decodeURIComponent(escape(global.atob(b64)))) }; }
      catch (e) { throw new Error('That code is damaged or incomplete. Copy the whole thing.'); }
    }
  };

  // ---------------------------------------------------------------------------
  // Tick loop (onTick(ctx, dtSeconds) for enabled mods)
  // ---------------------------------------------------------------------------
  var last = 0;
  function frame(t) {
    var dt = last ? Math.min((t - last) / 1000, 0.25) : 0;
    last = t;
    for (var i = 0; i < order.length; i++) {
      var mod = mods[order[i]];
      if (mod.enabled && typeof mod.def.onTick === 'function') {
        try { mod.def.onTick(mod.ctx, dt); } catch (e) {
          console.error('[OvOMods] ' + mod.name + ' crashed in onTick and was turned off:', e);
          mod.error = String(e && e.message || e);
          disable(mod.id);
        }
      }
    }
    emit('tick', dt);
    global.requestAnimationFrame(frame);
  }
  global.requestAnimationFrame(frame);

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Shared look: the OvO black & white theme (M.ui). Every standalone DOM UI uses these tokens/classes.
  // ---------------------------------------------------------------------------
  // NOTE: these constants are mirrored inline in the standalone UIs (home, items, editor, multiplayer, HUD); a full refactor to read from here is deferred.
  var theme = {
    bg: '#fff', fg: '#000', grey: '#666', line: '#000',
    border: 3, borderThick: 5, radius: 3,
    font: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
    mono: 'ui-monospace,Consolas,monospace',
    shadow: '4px 4px 0 #000'
  };
  var UI_CSS = [
    '.ovo-box{background:#fff;color:#000;border:4px solid #000;border-radius:3px;box-shadow:4px 4px 0 #000;font:700 13px system-ui,-apple-system,"Segoe UI",sans-serif;box-sizing:border-box}',
    '.ovo-box *{box-sizing:border-box}',
    '.ovo-h{font:900 14px system-ui,sans-serif;text-transform:uppercase;letter-spacing:.06em;color:#000}',
    '.ovo-muted{color:#666;font-weight:600}',
    '.ovo-btn{background:#fff;color:#000;border:3px solid #000;border-radius:3px;font:800 13px system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;cursor:pointer;padding:8px 12px;box-sizing:border-box;transition:none}',
    '.ovo-btn:hover,.ovo-btn.on,.ovo-btn[data-sel="1"]{background:#000;color:#fff}',
    '.ovo-btn:disabled{opacity:.4;cursor:default}',
    '.ovo-inp{background:#fff;color:#000;border:3px solid #000;border-radius:3px;font:700 13px system-ui,sans-serif;padding:6px 8px;outline:none;box-sizing:border-box}',
    '.ovo-inp:focus{box-shadow:3px 3px 0 #000}',
    '.ovo-slot{background:#fff;color:#000;border:3px solid #000;border-radius:3px;box-sizing:border-box}',
    '.ovo-slot.sel{border-width:6px;background:#fff}',
    '.ovo-tag{display:inline-block;border:2px solid #000;border-radius:2px;padding:0 6px;font:800 10px system-ui,sans-serif;text-transform:uppercase;letter-spacing:.06em;background:#fff;color:#000}'
  ].join('');
  var uiStyleEl = null;
  function uiInject() {
    if (uiStyleEl && uiStyleEl.parentNode) return;
    uiStyleEl = document.createElement('style');
    uiStyleEl.id = 'ovo-ui-style';
    uiStyleEl.setAttribute('data-ovo-ui', '');
    uiStyleEl.textContent = UI_CSS;
    (document.head || document.documentElement).appendChild(uiStyleEl);
  }
  var ui = { theme: theme, css: UI_CSS, inject: uiInject, cls: { box: 'ovo-box', btn: 'ovo-btn', inp: 'ovo-inp', h: 'ovo-h', muted: 'ovo-muted', slot: 'ovo-slot', tag: 'ovo-tag' } };
  uiInject();

  global.OvOMods = {
    version: LOADER_VERSION,
    ui: ui,
    assetBase: global.__OVO_ASSET_BASE__ || 'https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/assets/',
    register: register,
    enable: enable,
    disable: disable,
    toggle: toggle,
    run: run,
    disableAll: disableAll,
    isEnabled: function (id) { return !!(mods[id] && mods[id].enabled); },
    get: function (id) { return mods[id] ? publicInfo(mods[id]) : null; },
    list: list,
    getSetting: getSetting,
    setSetting: setSetting,
    resetSettings: resetSettings,
    clickSettingButton: clickSettingButton,
    getKeybind: getKeybind,
    setKeybind: setKeybind,
    getBindMode: getBindMode,
    setBindMode: setBindMode,
    pauseKeybinds: function (paused) { keybindsPaused = !!paused; },
    on: on,
    emit: emit,
    notify: notify,
    game: game,
    hudLayer: getHudLayer,
    loadModFromUrl: loadModFromUrl,
    forgetModUrl: forgetModUrl,
    exportConfig: exportConfig,
    importConfig: importConfig,
    resetAll: resetAll,
    codec: codec,
    resetKeybinds: function () {
      order.forEach(function (id) { store.keybinds[id] = mods[id].def.keybind || ''; store.bindModes[id] = 'toggle'; });
      save(); emit('keybindChanged', null, null);
    },
    clearKeybinds: function () {
      order.forEach(function (id) { store.keybinds[id] = ''; });
      save(); emit('keybindChanged', null, null);
    },
    get extraMods() { return store.extraMods.slice(); },
    _store: store,
    _save: save
  };

  emit('ready');
  console.log('%c[OvOMods] mod loader ' + LOADER_VERSION + ' ready', 'color:#a78bfa');
})(window);

})();

// ----- src/ovo-api.js -----
;(function(){
/*!
 * OvO Mod Loader - OvO engine helpers (OvOMods.ovo)
 * Finds the player, hazards, portals etc. inside OvO's Construct 2 runtime,
 * converts game positions to the screen, and gives mods a shared overlay
 * canvas plus level events. Objects are matched by their image names
 * (collider, spike, portal...), which stay the same across 1.4.x builds.
 * MIT License
 */
(function (global) {
  'use strict';

  var M = global.OvOMods;
  if (!M) { console.error('[OvOMods] ovo-api.js needs ovo-mods.js first'); return; }
  if (M.ovo) return;

  var api = {};
  M.ovo = api;

  // Object groups by image name. Used by hitboxes, ESP, god mode, etc.
  api.GROUPS = {
    player: ['collider'],
    body: ['body', 'head', 'leftarm'],
    spikes: ['spike', 'spike2'],
    rockets: ['rocket', 'rocketlauncher'],
    portals: ['portal'],
    flag: ['endflag'],
    coins: ['coin'],
    jumpboost: ['jumpboost'],
    gravity: ['gravityzone'],
    solids: ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid'],
    jumpthrough: ['jumpthrough'],
    triggers: ['buttontrigger', 'triggerarea', 'noentry', 'cameratrigger', 'movearea'],
    decor: ['decor', 'decor2', 'bgparticles', 'particles', 'particles2', 'particlesbg', 'particlesbg2', 'pulse']
  };

  // ---------------------------------------------------------------------------
  // Runtime access
  // ---------------------------------------------------------------------------
  api.rt = function () {
    var rt = M.game.getRuntime();
    return rt && rt.types && rt.layouts ? rt : null;
  };
  api.ready = function () { var rt = api.rt(); return !!(rt && rt.running_layout); };

  var texCache = new WeakMap();
  api.texName = function (type) {
    if (!type || type.is_family) return '';
    if (texCache.has(type)) return texCache.get(type);
    var tex = '';
    try {
      if (type.animations && type.animations[0] && type.animations[0].frames[0]) tex = type.animations[0].frames[0].texture_file || '';
      if (!tex && type.texture_file) tex = type.texture_file;
    } catch (e) { /* ignore */ }
    tex = String(tex).split('/').pop().replace(/-sheet\d+\.png$/i, '').replace(/\.(png|jpe?g|webp)$/i, '').toLowerCase();
    texCache.set(type, tex);
    return tex;
  };

  var typeCache = { rt: null, map: null };
  api.typesByTex = function (names) {
    var rt = api.rt();
    if (!rt) return [];
    if (typeCache.rt !== rt) {
      typeCache.rt = rt;
      typeCache.map = {};
      Object.keys(rt.types).forEach(function (k) {
        var t = rt.types[k];
        var n = api.texName(t);
        if (n) (typeCache.map[n] = typeCache.map[n] || []).push(t);
      });
    }
    var out = [];
    (Array.isArray(names) ? names : [names]).forEach(function (n) {
      (typeCache.map[n] || []).forEach(function (t) { out.push(t); });
    });
    return out;
  };

  /** All live instances for a group name (see GROUPS) or a list of image names. */
  api.instances = function (groupOrNames) {
    var names = typeof groupOrNames === 'string' ? (api.GROUPS[groupOrNames] || [groupOrNames]) : groupOrNames;
    var out = [];
    api.typesByTex(names).forEach(function (t) {
      for (var i = 0; i < t.instances.length; i++) out.push(t.instances[i]);
    });
    return out;
  };

  /** Members of every family that contains a type with one of these image names. */
  api.familyMembersOf = function (names) {
    var rt = api.rt();
    if (!rt) return [];
    var seeds = api.typesByTex(names);
    var out = [];
    Object.keys(rt.types).forEach(function (k) {
      var f = rt.types[k];
      if (!f.is_family || !f.members) return;
      if (f.members.some(function (m) { return seeds.indexOf(m) !== -1; })) {
        f.members.forEach(function (m) { if (out.indexOf(m) === -1) out.push(m); });
      }
    });
    return out;
  };
  /** Live instances of the player's visible parts (body, head, arms, skins). */
  api.playerParts = function () {
    var types = api.familyMembersOf(['head']).concat(api.familyMembersOf(['skin1']));
    var out = [];
    types.forEach(function (t) { for (var i = 0; i < t.instances.length; i++) out.push(t.instances[i]); });
    return out;
  };

  api.behavior = function (inst, name) {
    if (!inst || !inst.behavior_insts) return null;
    for (var i = 0; i < inst.behavior_insts.length; i++) {
      var b = inst.behavior_insts[i];
      if (b.type && b.type.name === name) return b;
    }
    return null;
  };

  /** The player's collider (the object with the Platform behavior). */
  api.player = function () {
    var rt = api.rt();
    if (!rt) return null;
    var list = api.instances('player');
    for (var i = 0; i < list.length; i++) if (api.behavior(list[i], 'Platform')) return list[i];
    // Fallback: any instance with a Platform behavior.
    var keys = Object.keys(rt.types);
    for (var k = 0; k < keys.length; k++) {
      var t = rt.types[keys[k]];
      if (t.is_family || !t.behaviors || !t.instances.length) continue;
      for (var j = 0; j < t.behaviors.length; j++) {
        if (t.behaviors[j].name === 'Platform') return t.instances[0];
      }
    }
    return null;
  };
  api.platform = function () { return api.behavior(api.player(), 'Platform'); };
  api.onFloor = function () {
    var p = api.platform();
    try { return !!(p && p.isOnFloor()); } catch (e) { return false; }
  };

  api.setPos = function (inst, x, y) {
    if (!inst) return;
    inst.x = x;
    inst.y = y;
    if (inst.set_bbox_changed) inst.set_bbox_changed();
    api.redraw();
  };
  api.redraw = function () { var rt = api.rt(); if (rt) rt.redraw = true; };

  // ---------------------------------------------------------------------------
  // Layouts / levels
  // ---------------------------------------------------------------------------
  api.layoutName = function () { var rt = api.rt(); return rt && rt.running_layout ? rt.running_layout.name : ''; };
  api.levelNumber = function (name) {
    var m = String(name == null ? api.layoutName() : name).match(/^Level (\d+)$/);
    return m ? Number(m[1]) : null;
  };
  api.inLevel = function () { return api.levelNumber() !== null && !!api.player(); };
  api.levels = function () {
    var rt = api.rt();
    if (!rt) return [];
    return Object.keys(rt.layouts).filter(function (n) { return /^Level \d+$/.test(n); })
      .sort(function (a, b) { return api.levelNumber(a) - api.levelNumber(b); });
  };
  var manualNavAt = 0;
  api.goTo = function (layoutName) {
    var rt = api.rt();
    if (!rt || !rt.layouts[layoutName]) return false;
    manualNavAt = performance.now();
    rt.changelayout = rt.layouts[layoutName];
    return true;
  };
  api.goToLevel = function (n) { return api.goTo('Level ' + n); };
  api.restart = function () { return api.goTo(api.layoutName()); };
  api.nextLevel = function () {
    var n = api.levelNumber();
    if (n === null) return false;
    var list = api.levels();
    var i = list.indexOf('Level ' + n);
    return i >= 0 && i < list.length - 1 ? api.goTo(list[i + 1]) : false;
  };
  api.prevLevel = function () {
    var n = api.levelNumber();
    if (n === null) return false;
    var list = api.levels();
    var i = list.indexOf('Level ' + n);
    return i > 0 ? api.goTo(list[i - 1]) : false;
  };

  api.globalVar = function (name) {
    var rt = api.rt();
    if (!rt || !rt.all_global_vars) return undefined;
    for (var i = 0; i < rt.all_global_vars.length; i++) if (rt.all_global_vars[i].name === name) return rt.all_global_vars[i].data;
    return undefined;
  };

  // ---------------------------------------------------------------------------
  // Screen <-> game coordinates
  // ---------------------------------------------------------------------------
  api.canvas = function () { return M.game.getCanvas(); };

  function viewScale(rt, rect) {
    var w = rt.width;
    if (rt.isRetina && rt.devicePixelRatio) w /= rt.devicePixelRatio;
    return w ? rect.width / w : 1;
  }

  /** Game (layer) position -> position in page CSS pixels. */
  api.toScreen = function (layer, x, y) {
    var rt = api.rt(), cv = api.canvas();
    if (!rt || !cv || !layer || !layer.layerToCanvas) return null;
    var rect = cv.getBoundingClientRect();
    var s = viewScale(rt, rect);
    return {
      x: rect.left + layer.layerToCanvas(x, y, true, false) * s,
      y: rect.top + layer.layerToCanvas(x, y, false, false) * s
    };
  };

  /** Page CSS pixel position -> game (layer) position. */
  api.toLayer = function (layer, clientX, clientY) {
    var rt = api.rt(), cv = api.canvas();
    if (!rt || !cv || !layer || !layer.canvasToLayer) return null;
    var rect = cv.getBoundingClientRect();
    var s = viewScale(rt, rect);
    var cx = (clientX - rect.left) / s, cy = (clientY - rect.top) / s;
    return { x: layer.canvasToLayer(cx, cy, true, false), y: layer.canvasToLayer(cx, cy, false, false) };
  };

  /** Screen-space outline of an instance: its collision polygon, or its box. */
  api.outline = function (inst) {
    if (!inst || !inst.layer) return null;
    var pts = [];
    try {
      if (inst.update_bbox) inst.update_bbox();
      var poly = inst.collision_poly;
      if (poly && poly.pts_count > 2 && !(poly.is_empty && poly.is_empty())) {
        poly.cache_poly(inst.width, inst.height, inst.angle || 0);
        for (var i = 0; i < poly.pts_count; i++) {
          pts.push(api.toScreen(inst.layer, inst.x + poly.pts_cache[i * 2], inst.y + poly.pts_cache[i * 2 + 1]));
        }
      } else if (inst.bquad) {
        var q = inst.bquad;
        pts.push(api.toScreen(inst.layer, q.tlx, q.tly), api.toScreen(inst.layer, q.trx, q.try_),
          api.toScreen(inst.layer, q.brx, q.bry), api.toScreen(inst.layer, q.blx, q.bly));
      }
    } catch (e) { return null; }
    return pts.length && pts[0] ? pts : null;
  };

  api.center = function (inst) {
    if (!inst || !inst.layer) return null;
    if (inst.update_bbox) inst.update_bbox();
    var b = inst.bbox;
    var cx = b ? (b.left + b.right) / 2 : inst.x, cy = b ? (b.top + b.bottom) / 2 : inst.y;
    return api.toScreen(inst.layer, cx, cy);
  };

  // ---------------------------------------------------------------------------
  // Shared overlay canvas (drawn after each game frame)
  // ---------------------------------------------------------------------------
  var overlay = null, octx = null, drawers = [];
  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('canvas');
    overlay.setAttribute('data-ovo-overlay', '');
    overlay.setAttribute('data-ovo-ui', '');
    overlay.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483500';
    (document.body || document.documentElement).appendChild(overlay);
    octx = overlay.getContext('2d');
  }
  /** Adds fn(g, info) to run every frame on a full-window overlay canvas. Returns a remover. */
  api.onDraw = function (fn, order) {
    ensureOverlay();
    var d = { fn: fn, order: order || 0 };
    drawers.push(d);
    drawers.sort(function (a, b) { return a.order - b.order; });
    return function () {
      var i = drawers.indexOf(d);
      if (i >= 0) drawers.splice(i, 1);
      if (!drawers.length && octx) octx.clearRect(0, 0, overlay.width, overlay.height);
    };
  };
  function drawOverlay() {
    if (!overlay) return;
    var dpr = global.devicePixelRatio || 1;
    var w = Math.round(global.innerWidth * dpr), h = Math.round(global.innerHeight * dpr);
    if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, w, h);
    if (!drawers.length || !api.ready()) return;
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var info = { player: api.player(), rt: api.rt(), width: global.innerWidth, height: global.innerHeight };
    for (var i = 0; i < drawers.length; i++) {
      octx.save();
      try { drawers[i].fn(octx, info); } catch (e) { console.error('[OvOMods] overlay drawer failed', e); }
      octx.restore();
    }
  }

  /** Draws a polygon from screen points. */
  api.drawPoly = function (g, pts, stroke, fill, width) {
    if (!pts || pts.length < 2) return;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width || 1.5; g.stroke(); }
  };
  api.hexA = function (hex, a) {
    var h = String(hex || '#ffffff').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };

  // ---------------------------------------------------------------------------
  // Tick hooks: run code right before / after each game tick
  // ---------------------------------------------------------------------------
  var before = [], after = [], beforeDraw = [];
  /** fn(rt) runs after the game's logic, right before it draws (good for visual changes). */
  api.onBeforeDraw = function (fn) { beforeDraw.push(fn); return function () { var i = beforeDraw.indexOf(fn); if (i >= 0) beforeDraw.splice(i, 1); }; };
  api.onBeforeTick = function (fn) { before.push(fn); return function () { var i = before.indexOf(fn); if (i >= 0) before.splice(i, 1); }; };
  api.onAfterTick = function (fn) { after.push(fn); return function () { var i = after.indexOf(fn); if (i >= 0) after.splice(i, 1); }; };

  var hookedRt = null;
  // Each evaluation of this file gets a rising number. Only the newest one writes
  // its handler arrays / onChange into the shared hooks object, so evaluating the
  // client twice makes the NEW copy's hooks run (the old copy goes quiet) and the
  // old copy can never write itself back.
  window.__ovoClientSeq = (window.__ovoClientSeq || 0) + 1;
  var mySeq = window.__ovoClientSeq;
  function hook() {
    var rt = api.rt();
    if (!rt || hookedRt === rt || typeof rt.tick !== 'function') return !!hookedRt;
    // The host's mod loader may rebuild runtime functions from their source text
    // (toString + eval), which drops closure variables. So every wrapper below
    // may only use `this`, `arguments` and the one global hooks object. Each
    // wrapper also keeps its original on itself as a fallback.
    var H = window.__ovoClientHooks;
    if (!H || typeof H !== 'object') H = window.__ovoClientHooks = { orig: {} };
    if (!H.orig) H.orig = {};
    if (!(H.ownerSeq > mySeq)) {
      H.ownerSeq = mySeq;
      H.before = before; H.after = after; H.beforeDraw = beforeDraw;
      H.onChange = function (from, to) { pendingRestart = true; };
    }
    // A function that already carries our marker (ours, or a copy the host rebuilt
    // from our source) is not wrapped again; its original stays in H.orig.
    function ours(f) { try { return Function.prototype.toString.call(f).indexOf('__ovoClientHooks') >= 0; } catch (e) { return false; } }
    // Returns true when rt[name] is (now) wrapped. Never leaves a wrapper without an original.
    function wrap(name, make) {
      var f = rt[name];
      if (typeof f !== 'function') return false;
      if (ours(f)) {
        if (!H.orig[name] && f.__ovoOrig) H.orig[name] = f.__ovoOrig;
        if (!H.orig[name]) { console.warn('OvO Client: ' + name + ' is hooked but its original is missing; leaving it alone'); return false; }
        return true;
      }
      H.orig[name] = f;
      var w = make();
      w.__ovoOrig = f;
      rt[name] = w;
      return true;
    }
    wrap('tick', function () {
      return function ovoClientTick() {
        var H = window.__ovoClientHooks || {}, i, j, b = H.before || [], a = H.after || [];
        for (i = 0; i < b.length; i++) { try { b[i](this); } catch (e) { console.error(e); } }
        var o = (H.orig && H.orig.tick) || ovoClientTick.__ovoOrig;
        var r = o ? o.apply(this, arguments) : undefined;
        for (j = 0; j < a.length; j++) { try { a[j](this); } catch (e) { console.error(e); } }
        return r;
      };
    });
    // Run "before draw" handlers between the game's logic and its rendering.
    wrap('drawGL', function () {
      return function ovoClientDrawGL() {
        var H = window.__ovoClientHooks || {}, b = H.beforeDraw || [];
        for (var i = 0; i < b.length; i++) { try { b[i](this); } catch (e) { console.error(e); } }
        var o = (H.orig && H.orig.drawGL) || ovoClientDrawGL.__ovoOrig;
        return o ? o.apply(this, arguments) : undefined;
      };
    });
    wrap('draw', function () {
      return function ovoClientDraw() {
        var H = window.__ovoClientHooks || {}, b = H.beforeDraw || [];
        for (var i = 0; i < b.length; i++) { try { b[i](this); } catch (e) { console.error(e); } }
        var o = (H.orig && H.orig.draw) || ovoClientDraw.__ovoOrig;
        return o ? o.apply(this, arguments) : undefined;
      };
    });
    // Catch every level change, including OvO's own restart after a death
    // (it keeps the same player object, so watching the player isn't enough).
    wrap('doChangeLayout', function () {
      return function ovoClientChange(to) {
        var H = window.__ovoClientHooks || {};
        var from = this.running_layout ? this.running_layout.name : null;
        var o = (H.orig && H.orig.doChangeLayout) || ovoClientChange.__ovoOrig;
        var r = o ? o.apply(this, arguments) : undefined;
        if (to && from === to.name && typeof H.onChange === 'function') H.onChange(from, to);
        return r;
      };
    });
    hookedRt = rt;
    M.emit('ovoReady', rt);
    return true;
  }
  api.hooked = function () { return !!hookedRt; };

  // ---------------------------------------------------------------------------
  // Level events: layoutChanged, levelStart, respawn, levelComplete
  // ---------------------------------------------------------------------------
  var lastLayout = null, lastPlayerUid = null, lastBeat = 0, levelStartTime = 0, completedThisLevel = false, pendingRestart = false;
  api.levelTime = function () { return levelStartTime ? (performance.now() - levelStartTime) / 1000 : 0; };

  function watch() {
    var name = api.layoutName();
    var p = api.player();
    var uid = p ? p.uid : null;
    if (name !== lastLayout) {
      var prev = lastLayout;
      // Finished a level by reaching the next one (and not by a skip/warp hotkey)?
      var pn = api.levelNumber(prev), nn = api.levelNumber(name);
      if (pn !== null && !completedThisLevel && performance.now() - manualNavAt > 1500 && nn === pn + 1) {
        M.emit('levelComplete', prev, api.levelTime());
      }
      completedThisLevel = false;
      lastLayout = name;
      lastPlayerUid = uid;
      levelStartTime = performance.now();
      M.emit('layoutChanged', name, prev);
      if (api.levelNumber(name) !== null) M.emit('levelStart', name, { restart: false });
    } else if (pendingRestart || (uid !== null && uid !== lastPlayerUid)) {
      pendingRestart = false;
      lastPlayerUid = uid;
      levelStartTime = performance.now();
      M.emit('respawn', name);
      if (api.levelNumber(name) !== null) M.emit('levelStart', name, { restart: true });
    }
    var beat = Number(api.globalVar('justBeatTheDamnLevel')) || 0;
    if (beat && !lastBeat && api.levelNumber(name) !== null && !completedThisLevel) {
      completedThisLevel = true;
      M.emit('levelComplete', name, api.levelTime());
    }
    lastBeat = beat;
  }

  // ---------------------------------------------------------------------------
  // Keyboard state (for keystrokes, fly, noclip...)
  // ---------------------------------------------------------------------------
  api.keys = {};
  global.addEventListener('keydown', function (e) { api.keys[e.code] = true; }, true);
  global.addEventListener('keyup', function (e) { api.keys[e.code] = false; }, true);
  global.addEventListener('blur', function () { api.keys = {}; });
  api.down = function () {
    for (var i = 0; i < arguments.length; i++) if (api.keys[arguments[i]]) return true;
    return false;
  };

  // ---------------------------------------------------------------------------
  // Shared state helpers for mods
  // ---------------------------------------------------------------------------

  /** Original value of a property the first time a mod touched it (per object). */
  var bases = new WeakMap();
  api.base = function (obj, key) {
    if (!obj) return undefined;
    var b = bases.get(obj);
    if (!b) { b = {}; bases.set(obj, b); }
    if (!b.hasOwnProperty(key)) b[key] = obj[key];
    return b[key];
  };
  /** Put a property back to its original value (if a mod changed it). */
  api.restore = function (obj, key) {
    var b = obj && bases.get(obj);
    if (b && b.hasOwnProperty(key)) obj[key] = b[key];
  };

  /**
   * Multiply / override a property without fighting the game: if the game
   * changes the value itself (e.g. while sliding or in a gravity zone), that
   * new value becomes the base and the mod's change is applied on top.
   */
  var mods = new WeakMap();
  function rec(obj, key) {
    var m = mods.get(obj);
    if (!m) { m = {}; mods.set(obj, m); }
    var r = m[key];
    if (!r || obj[key] !== r.set) { r = m[key] = { base: obj[key], set: obj[key] }; }
    return r;
  }
  api.scale = function (obj, key, mult) {
    if (!obj || typeof obj[key] !== 'number') return;
    var r = rec(obj, key);
    r.set = r.base * mult;
    obj[key] = r.set;
  };
  api.override = function (obj, key, value) {
    if (!obj) return;
    var r = rec(obj, key);
    r.set = value;
    obj[key] = value;
  };
  /** Undo api.scale / api.override (only if the game hasn't changed it since). */
  api.unset = function (obj, key) {
    var m = obj && mods.get(obj);
    var r = m && m[key];
    if (r && obj[key] === r.set) obj[key] = r.base;
    if (m) delete m[key];
  };

  /** Hazards (spikes, rockets) can't hurt the player while any mod holds a lock. */
  var hazardLocks = {}, hazardTouched = [];
  api.lockHazards = function (owner, on) {
    if (on) hazardLocks[owner] = true; else delete hazardLocks[owner];
    if (!Object.keys(hazardLocks).length) {
      hazardTouched.forEach(function (inst) { inst.collisionsEnabled = true; });
      hazardTouched = [];
    }
  };
  function applyHazardLocks() {
    if (!Object.keys(hazardLocks).length) return;
    var list = api.instances(api.GROUPS.spikes.concat(api.GROUPS.rockets));
    for (var i = 0; i < list.length; i++) {
      if (list[i].collisionsEnabled !== false) { list[i].collisionsEnabled = false; hazardTouched.push(list[i]); }
    }
    if (hazardTouched.length > 2000) hazardTouched = hazardTouched.filter(function (x) { return !x.destroyed && x.type; }).slice(-500);
  }
  api.onBeforeTick(applyHazardLocks);

  /** CSS filters on the game canvas, combined from several mods. */
  var filters = {};
  api.setFilter = function (owner, css) {
    if (css) filters[owner] = css; else delete filters[owner];
    var cv = api.canvas();
    if (cv) cv.style.filter = Object.keys(filters).map(function (k) { return filters[k]; }).join(' ');
  };
  /** CSS transforms on the game canvas, combined from several mods. */
  var transforms = {};
  api.setTransform = function (owner, css) {
    if (css) transforms[owner] = css; else delete transforms[owner];
    var cv = api.canvas();
    if (cv) cv.style.transform = Object.keys(transforms).map(function (k) { return transforms[k]; }).join(' ');
  };

  // ---------------------------------------------------------------------------
  // Spawning, collisions, fake input, player state
  // ---------------------------------------------------------------------------

  /** Pick the best type for an image name: one the game's "pin" logic won't move. */
  api.spawnType = function (tex) {
    var list = api.typesByTex([tex]);
    for (var i = 0; i < list.length; i++) {
      var b = list[i].behaviors || [];
      if (!b.some(function (x) { return x.name === 'SkymenPin'; })) return list[i];
    }
    return list[0] || null;
  };
  /**
   * Create an object in the player's layer. tex: 'solid', 'jumpthrough', 'spike',
   * 'spike2', 'coin', 'jumpboost', 'endflag', 'portal', 'gravityzone'...
   * Spawned objects vanish when the level restarts.
   */
  api.spawn = function (tex, x, y, w, h, angle) {
    var rt = api.rt(), p = api.player(), t = api.spawnType(tex);
    if (!rt || !p || !t || typeof rt.createInstance !== 'function') return null;
    var inst = rt.createInstance(t, p.layer, x, y);
    if (!inst) return null;
    if (w) inst.width = w;
    if (h) inst.height = h;
    inst.angle = angle || 0;
    inst.set_bbox_changed();
    api.redraw();
    return inst;
  };
  api.destroy = function (inst) {
    var rt = api.rt();
    try { if (rt && inst && inst.type && inst.type.instances.indexOf(inst) !== -1) rt.DestroyInstance(inst); } catch (e) { /* already gone */ }
  };
  api.alive = function (inst) { return !!(inst && inst.type && inst.type.instances.indexOf(inst) !== -1); };

  /** Is this object overlapping any solid? */
  api.inSolid = function (inst) { var rt = api.rt(); try { return !!(rt && inst && rt.testOverlapSolid(inst)); } catch (e) { return false; } };
  /** Would the object overlap a solid at (x, y)? (Moves it there and back.) */
  api.solidAt = function (inst, x, y) {
    if (!inst) return false;
    var ox = inst.x, oy = inst.y;
    inst.x = x; inst.y = y; inst.set_bbox_changed();
    var hit = api.inSolid(inst);
    inst.x = ox; inst.y = oy; inst.set_bbox_changed();
    return hit;
  };
  /** Are two objects overlapping? */
  api.overlap = function (a, b) { var rt = api.rt(); try { return !!(rt && a && b && rt.testOverlap(a, b)); } catch (e) { return false; } };
  /** All objects in a group that the player overlaps right now. */
  api.touching = function (group) {
    var p = api.player(); if (!p) return [];
    return api.instances(group).filter(function (i) { return i !== p && api.overlap(p, i); });
  };

  var KEYCODES = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32, ShiftLeft: 16, ShiftRight: 16, Enter: 13, Escape: 27,
    KeyA: 65, KeyD: 68, KeyS: 83, KeyW: 87, KeyZ: 90, KeyX: 88, KeyC: 67, KeyR: 82, KeyP: 80 };
  api.keyCodeOf = function (code) {
    if (KEYCODES[code]) return KEYCODES[code];
    var m = /^Key([A-Z])$/.exec(code); if (m) return m[1].charCodeAt(0);
    m = /^Digit(\d)$/.exec(code); if (m) return 48 + Number(m[1]);
    return 0;
  };
  /** Press or release a key as if the player did it (the game sees it). */
  api.fakeKey = function (code, down) {
    var kc = api.keyCodeOf(code);
    var e = new KeyboardEvent(down ? 'keydown' : 'keyup', { code: code, key: code, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: function () { return kc; } });
    Object.defineProperty(e, 'which', { get: function () { return kc; } });
    e.__ovoFake = true;
    document.dispatchEvent(e);
  };
  /** Block real keys from reaching the game. filter(e) returns true to block. Returns an un-blocker. */
  api.blockKeys = function (filter) {
    var h = function (e) { if (!e.__ovoFake && filter(e)) { e.stopImmediatePropagation(); e.preventDefault(); } };
    window.addEventListener('keydown', h, true);
    window.addEventListener('keyup', h, true);
    return function () { window.removeEventListener('keydown', h, true); window.removeEventListener('keyup', h, true); };
  };

  var STATE_KEYS = ['dx', 'dy', 'g', 'maxspeed', 'jumpStrength', 'acc', 'dec', 'maxFall', 'doubleJumped', 'enabled'];
  /** Snapshot of the player (position, velocity, physics). */
  api.saveState = function () {
    var p = api.player(), b = api.platform();
    if (!p || !b) return null;
    var s = { layout: api.layoutName(), x: p.x, y: p.y, t: api.levelTime() };
    STATE_KEYS.forEach(function (k) { s[k] = b[k]; });
    return s;
  };
  api.loadState = function (s) {
    var p = api.player(), b = api.platform();
    if (!s || !p || !b || s.layout !== api.layoutName()) return false;
    STATE_KEYS.forEach(function (k) { if (s[k] !== undefined) b[k] = s[k]; });
    api.setPos(p, s.x, s.y);
    return true;
  };

  // ---------------------------------------------------------------------------
  // Skins (OvO's own skin system: skymen_skinsCore + SkymenSkin behavior)
  // ---------------------------------------------------------------------------
  function crOk() { return !!(global.cr && global.cr.plugins_ && global.cr.behaviors); }
  function byPlugin(name) {
    var rt = api.rt(); if (!rt || !crOk() || !global.cr.plugins_[name]) return null;
    var list = rt.types_by_index || [];
    for (var i = 0; i < list.length; i++) if (list[i].plugin instanceof global.cr.plugins_[name]) return list[i].instances[0] || null;
    return null;
  }
  api.skins = {
    available: function () { return !!byPlugin('skymen_skinsCore'); },
    /** Skin ids the game knows about ('' is the default look). */
    list: function () { var c = byPlugin('skymen_skinsCore'); return c && c.skins ? Object.keys(c.skins) : []; },
    current: function () { var g = byPlugin('Globals'); return g ? g.instance_vars[8] : ''; },
    PARTS: ['head', 'body', 'leftarm', 'rightarm', 'lefthand', 'righthand', 'leftleg', 'rightleg', 'leftfoot', 'rightfoot'],
    /**
     * Put a skin on the player right now. `id` is a skin id, or an object mapping
     * body parts to skin ids ({ head: 'knight', body: 'alien' }) for a mixed skin.
     * save: also make it the game's saved skin (whole skins only).
     */
    equip: function (id, save) {
      var rt = api.rt(), g = byPlugin('Globals');
      if (!rt || !g || !crOk() || !global.cr.behaviors.SkymenSkin) return false;
      var parts = id && typeof id === 'object' ? id : null;
      id = parts ? (parts.body || parts.head || '') : (id || '');
      g.instance_vars[8] = id;
      if (save && !parts) {
        var st = byPlugin('SyncStorage');
        try { st.data.CurSkin = id; global.cr.plugins_.SyncStorage.prototype.acts.SaveData.call(st); } catch (e) { /* ignore */ }
      }
      var SB = global.cr.behaviors.SkymenSkin, p = api.player(), n = 0;
      (rt.types_by_index || []).forEach(function (t) {
        if (!t.behaviors || !t.behaviors.some(function (b) { return b.behavior instanceof SB; })) return;
        (t.is_family ? t.members : [t]).forEach(function (m) {
          m.instances.forEach(function (cur) {
            var b = cur.behaviorSkins && cur.behaviorSkins[0]; if (!b || !cur.curFrame) return;
            try {
              cur.width = cur.curFrame.width; cur.height = cur.curFrame.height; cur.set_bbox_changed();
              b.syncScale = true; b.syncSize = false;
              var use = parts ? (parts[b.properties && b.properties[2]] || '') : id;
              if (use === '') SB.prototype.acts.UseDefault.call(b); else SB.prototype.acts.SetSkin.call(b, use);
              if (p && p.curFrame) { cur.width = (p.width / p.curFrame.width) * cur.curFrame.width; cur.height = (p.height / p.curFrame.height) * cur.curFrame.height; }
              cur.set_bbox_changed(); n++;
            } catch (e) { /* skip this part */ }
          });
        });
      });
      api.redraw();
      return n > 0;
    },
    /** Image info to draw a preview of a skin part: { img, sx, sy, sw, sh }. */
    preview: function (id, part) {
      part = part || 'head';
      try {
        var t, animName = part;
        if (id) { var c = byPlugin('skymen_skinsCore'); var s = c && c.skins[id] && c.skins[id][part]; if (!s) return null; t = s.type; animName = s.anim; }
        else { t = api.typesByTex([part])[0]; }
        if (!t || !t.animations) return null;
        var a = t.animations.filter(function (x) { return x.name === animName; })[0] || t.animations[0];
        var f = a.frames[0];
        return f && f.texture_img ? { img: f.texture_img, sx: f.offx || 0, sy: f.offy || 0, sw: f.width, sh: f.height } : null;
      } catch (e) { return null; }
    }
  };

  /** Is one of the "jump" keys held? (Up arrow, W or Space by default.) */
  api.jumpHeld = function () { return api.down('ArrowUp', 'KeyW', 'Space'); };
  /** -1 left, 1 right, 0 none, from arrows / A-D. */
  api.inputX = function () { return (api.down('ArrowRight', 'KeyD') ? 1 : 0) - (api.down('ArrowLeft', 'KeyA') ? 1 : 0); };
  api.inputY = function () { return (api.down('ArrowDown', 'KeyS') ? 1 : 0) - (api.down('ArrowUp', 'KeyW', 'Space') ? 1 : 0); };

  // ---------------------------------------------------------------------------
  // Fullscreen fix. Going fullscreen with requestFullscreen() (our Fullscreen
  // module, the browser, F11 on some sites...) leaves C2's fullscreen_scaling
  // at 0, so setSize lays the game out as a small fixed box. While fullscreen,
  // use "scale outer" (3, the game's own mode) and re-run setSize; put the old
  // value back on exit.
  // ---------------------------------------------------------------------------
  var fsPrevScaling = null;
  function isFullscreen() {
    var d = document;
    return !!(d.fullscreenElement || d.webkitFullscreenElement || d.webkitIsFullScreen || d.mozFullScreen || d.msFullscreenElement);
  }
  function fsResize() {
    var rt = api.rt();
    if (rt && typeof rt.setSize === 'function') {
      try { rt.setSize(global.innerWidth, global.innerHeight, true); } catch (e) { console.warn('[OvOMods] setSize failed', e); }
    }
  }
  function onFullscreenChange() {
    var rt = api.rt();
    if (!rt) return;
    if (isFullscreen()) {
      if (!rt.fullscreen_scaling) { fsPrevScaling = rt.fullscreen_scaling || 0; rt.fullscreen_scaling = 3; }
    } else if (fsPrevScaling !== null) {
      rt.fullscreen_scaling = fsPrevScaling; fsPrevScaling = null;
    }
    // The browser's resize event can come before or after this one.
    global.requestAnimationFrame(fsResize);
    setTimeout(fsResize, 200);
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  api.isFullscreen = isFullscreen;

  // ---------------------------------------------------------------------------
  // Main loop: hook when the runtime appears, watch levels, draw overlay
  // ---------------------------------------------------------------------------
  M.on('tick', function () {
    if (!hookedRt || hookedRt !== api.rt()) hook();
    if (api.ready()) watch();
    drawOverlay();
  });
})(window);

})();

// ----- src/fx.js -----
;(function(){
/*!
 * OvO Mod Loader - effects toolkit (OvOMods.fx)
 * Particles in game-world coordinates, floating text, synthesized sound
 * effects, screen shake and tiny graphs for HUD modules.
 * MIT License
 */
(function (global) {
  'use strict';
  var M = global.OvOMods;
  if (!M || !M.ovo) { console.error('[OvOMods] fx.js needs ovo-mods.js and ovo-api.js first'); return; }
  if (M.fx) return;
  var O = M.ovo;
  var fx = {};
  M.fx = fx;

  // ---------------------------------------------------------------------------
  // Particles (positions in game coordinates, drawn on the overlay)
  // ---------------------------------------------------------------------------
  var parts = [];
  var MAX = 1500;
  /**
   * Emit particles at a game position. opts: { count, speed, spread (rad), angle (rad),
   * life (s), size, color | colors[] | 'rainbow', gravity (px/s²), shape: 'dot'|'square'|'star'|'text', text, drag, fade }
   */
  fx.burst = function (x, y, opts) {
    opts = opts || {};
    var n = opts.count || 20;
    for (var i = 0; i < n && parts.length < MAX; i++) {
      var ang = (opts.angle !== undefined ? opts.angle : -Math.PI / 2) + (Math.random() - 0.5) * (opts.spread !== undefined ? opts.spread : Math.PI * 2);
      var sp = (opts.speed || 200) * (0.4 + Math.random() * 0.8);
      var col = opts.colors ? opts.colors[(Math.random() * opts.colors.length) | 0] : opts.color === 'rainbow' ? 'hsl(' + ((Math.random() * 360) | 0) + ',95%,62%)' : (opts.color || '#ffffff');
      parts.push({
        x: x + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0), y: y + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: (opts.life || 1) * (0.6 + Math.random() * 0.6), age: 0,
        size: (opts.size || 4) * (0.6 + Math.random() * 0.8), color: col,
        g: opts.gravity !== undefined ? opts.gravity : 600, drag: opts.drag || 0,
        shape: opts.shape || 'dot', text: opts.text || '', rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10,
        fade: opts.fade !== false, screen: !!opts.screen
      });
    }
  };
  /** Particles at the player's center. */
  fx.burstAtPlayer = function (opts) { var c = fx.playerCenter(); if (c) fx.burst(c.x, c.y, opts); };
  fx.playerCenter = function () {
    var p = O.player(); if (!p) return null;
    if (p.update_bbox) p.update_bbox();
    var b = p.bbox;
    return b ? { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, bottom: b.bottom, top: b.top } : { x: p.x, y: p.y, bottom: p.y, top: p.y };
  };
  fx.clearParticles = function () { parts = []; };

  function star(g, r) {
    g.beginPath();
    for (var i = 0; i < 10; i++) { var a = i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  var lastLayout = '';
  O.onDraw(function (g, info) {
    if (!parts.length) return;
    if (O.layoutName() !== lastLayout) { lastLayout = O.layoutName(); parts = parts.filter(function (q) { return q.screen; }); }
    var dt = Math.min(0.05, fx._dt || 0.016);
    var L = info.player && info.player.layer;
    for (var i = parts.length - 1; i >= 0; i--) {
      var q = parts[i];
      q.age += dt;
      if (q.age >= q.life) { parts.splice(i, 1); continue; }
      q.vy += q.g * dt;
      if (q.drag) { q.vx *= 1 - q.drag * dt; q.vy *= 1 - q.drag * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      var s = q.screen ? { x: q.x, y: q.y } : (L ? O.toScreen(L, q.x, q.y) : null);
      if (!s) continue;
      g.globalAlpha = q.fade ? Math.max(0, 1 - q.age / q.life) : 1;
      g.fillStyle = q.color;
      if (q.shape === 'text') {
        g.font = Math.round(q.size * 4) + 'px "Segoe UI Emoji","Apple Color Emoji",system-ui,sans-serif';
        g.textAlign = 'center';
        g.fillText(q.text, s.x, s.y);
      } else if (q.shape === 'square') {
        g.save(); g.translate(s.x, s.y); g.rotate(q.rot); g.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.66); g.restore();
      } else if (q.shape === 'star') {
        g.save(); g.translate(s.x, s.y); g.rotate(q.rot); star(g, q.size); g.restore();
      } else {
        g.beginPath(); g.arc(s.x, s.y, q.size / 2, 0, 6.283); g.fill();
      }
    }
    g.globalAlpha = 1;
  }, 20);
  M.on('tick', function (dt) { fx._dt = dt; });

  // ---------------------------------------------------------------------------
  // Floating text in the world
  // ---------------------------------------------------------------------------
  fx.text = function (str, x, y, opts) {
    opts = opts || {};
    parts.push({ x: x, y: y, vx: 0, vy: -(opts.rise || 60), life: opts.life || 1.2, age: 0, size: (opts.size || 22) / 4, color: opts.color || '#fff',
      g: 0, drag: 0, shape: 'text', text: str, rot: 0, vr: 0, fade: true, screen: !!opts.screen });
  };
  fx.textAtPlayer = function (str, opts) { var c = fx.playerCenter(); if (c) fx.text(str, c.x, c.top - 20, opts); };

  // ---------------------------------------------------------------------------
  // Sound effects (synthesized, no files)
  // ---------------------------------------------------------------------------
  var ac = null;
  fx.volume = 0.25;
  function audio() {
    if (!ac) { try { ac = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  /** Play a short tone. type: 'sine'|'square'|'triangle'|'sawtooth'. slide: end frequency. */
  fx.tone = function (freq, dur, type, slide, vol) {
    var a = audio(); if (!a) return;
    var o = a.createOscillator(), gn = a.createGain(), t = a.currentTime;
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    gn.gain.setValueAtTime((vol || 1) * fx.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  };
  fx.noise = function (dur, vol) {
    var a = audio(); if (!a) return;
    var len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = a.createBufferSource(), gn = a.createGain();
    gn.gain.value = (vol || 1) * fx.volume;
    s.buffer = buf; s.connect(gn); gn.connect(a.destination); s.start();
  };
  fx.sfx = {
    jump: function () { fx.tone(320, 0.12, 'square', 640, 0.6); },
    land: function () { fx.tone(140, 0.08, 'triangle', 70, 0.8); },
    coin: function () { fx.tone(988, 0.07, 'square', null, 0.5); setTimeout(function () { fx.tone(1319, 0.14, 'square', null, 0.5); }, 70); },
    death: function () { fx.tone(440, 0.45, 'sawtooth', 60, 0.6); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { fx.tone(f, 0.16, 'square', null, 0.5); }, i * 110); }); },
    boom: function () { fx.noise(0.35, 0.9); fx.tone(90, 0.3, 'sine', 40, 1); },
    blip: function () { fx.tone(660, 0.05, 'square', null, 0.4); },
    whoosh: function () { fx.noise(0.18, 0.4); }
  };

  // ---------------------------------------------------------------------------
  // Screen shake (moves the game canvas)
  // ---------------------------------------------------------------------------
  var shakeAmt = 0;
  fx.shake = function (amount) { shakeAmt = Math.max(shakeAmt, amount || 8); };
  M.on('tick', function (dt) {
    if (shakeAmt <= 0.1) { if (shakeAmt) { shakeAmt = 0; O.setTransform('fx-shake', null); } return; }
    O.setTransform('fx-shake', 'translate(' + ((Math.random() - 0.5) * 2 * shakeAmt).toFixed(1) + 'px,' + ((Math.random() - 0.5) * 2 * shakeAmt).toFixed(1) + 'px)');
    shakeAmt *= Math.pow(0.02, dt);
  });

  // ---------------------------------------------------------------------------
  // Mini line graph for HUD modules
  // ---------------------------------------------------------------------------
  fx.graph = function (parent, w, h) {
    var cv = document.createElement('canvas');
    var dpr = global.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.style.display = 'block';
    parent.appendChild(cv);
    var g = cv.getContext('2d'); g.scale(dpr, dpr);
    return {
      el: cv,
      draw: function (series, opts) {
        opts = opts || {};
        g.clearRect(0, 0, w, h);
        var all = [];
        series.forEach(function (s) { all = all.concat(s.data); });
        if (!all.length) return;
        var mn = opts.min !== undefined ? opts.min : Math.min.apply(null, all), mx = opts.max !== undefined ? opts.max : Math.max.apply(null, all);
        if (mx - mn < 1e-6) mx = mn + 1;
        series.forEach(function (s) {
          g.strokeStyle = s.color || '#7c5cff'; g.lineWidth = 1.5; g.beginPath();
          s.data.forEach(function (v, i) {
            var x = s.data.length > 1 ? i / (s.data.length - 1) * (w - 2) + 1 : 1, y = h - 1 - (v - mn) / (mx - mn) * (h - 2);
            if (i) g.lineTo(x, y); else g.moveTo(x, y);
          });
          g.stroke();
        });
        if (opts.zero && mn < 0 && mx > 0) { var zy = h - 1 - (0 - mn) / (mx - mn) * (h - 2); g.strokeStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(0, zy); g.lineTo(w, zy); g.stroke(); }
      }
    };
  };

  // ---------------------------------------------------------------------------
  // Player movement events for fun mods: jump, land, coin
  // ---------------------------------------------------------------------------
  var wasFloor = true, lastDy = 0, coinCount = -1, coinLayout = '';
  O.onAfterTick(function () {
    var b = O.platform(); if (!b) return;
    var fl = O.onFloor();
    if (wasFloor && !fl && b.dy < -50) M.emit('playerJump', b.dy);
    if (!wasFloor && fl) M.emit('playerLand', lastDy);
    wasFloor = fl; lastDy = b.dy;
    var name = O.layoutName(), n = O.instances('coins').length;
    if (name !== coinLayout) { coinLayout = name; coinCount = n; }
    else { if (n < coinCount) M.emit('coinCollected', coinCount - n); coinCount = n; }
  });
})(window);

})();

// ----- src/client.js -----
;(function(){
/*!
 * OvO Mod Loader - "OvO Client" GUI
 * Category sidebar, module grid, per-module keybinds and settings, theme
 * settings, HUD editor and toasts. Hides the host site's own mod menu.
 * Open/close with ` (changeable in Client Settings).
 * MIT License
 */
(function (global) {
  'use strict';

  var M = global.OvOMods;
  if (!M) { console.error('[OvOMods] client.js needs ovo-mods.js first'); return; }
  if (global.__ovoClientLoaded) return;
  global.__ovoClientLoaded = true;

  var store = M._store;
  // Sidebar groups. Categories that show up later (new mod files, added mods)
  // still appear: unknown ones go under Tools.
  var GROUPS = [
    ['Gameplay', ['Movement', 'Player', 'World']],
    ['Look', ['Render', 'Effects', 'HUD', 'Skins']],
    ['Play', ['Maps', 'Challenges', 'Fun', 'Items', 'Multiplayer']],
    ['Tools', ['Glitch', 'Misc']]
  ];
  var SPECIAL_PAGES = { Home: 1, All: 1, Favorites: 1, Recent: 1, Settings: 1, Keybinds: 1 };
  // Starter row on the Home page (module ids; missing ones are skipped).
  var STARTER = ['speed', 'noclip', 'fly', 'god-mode', 'hitboxes', 'timer', 'map-editor'];
  // Page shortcuts in the starter row: [page, description].
  var STARTER_PAGES = [['Skins', 'Equip any OvO skin, mix parts, add hats and capes.']];
  var ICONS = {
    Movement: '<path d="M13 4l7 8-7 8M4 12h15"/>',
    Player: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c1.2-4 4-6 7-6s5.8 2 7 6"/>',
    World: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5S14.6 18.1 12 20.5M12 3.5C9.4 5.9 8.2 8.7 8.2 12s1.2 6.1 3.8 8.5"/>',
    Render: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    HUD: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>',
    Misc: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
    Glitch: '<path d="M4 7h6M14 7h6M4 12h3M10 12h10M4 17h9M16 17h4"/>',
    Fun: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>',
    Effects: '<path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
    Challenges: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3"/>',
    Maps: '<path d="M12 3l7 18H5zM9.5 14h5M8 18h8"/>',
    Skins: '<path d="M8 3l-5 4 3 4 2-1v11h8V10l2 1 3-4-5-4c-.6 1.7-2.1 2.8-4 2.8S8.6 4.7 8 3z"/>',
    Items: '<path d="M4 15l7-7 3 3-7 7H4zM14 5l2-2 5 5-2 2M12.5 6.5l5 5"/>',
    Multiplayer: '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5M14.5 14.2c.6-.2 1.3-.3 2-.3 2.2 0 3.9 1.6 4.5 4.6"/>',
    Home: '<path d="M4 11l8-6.5 8 6.5M6.5 9.5V19.5h11V9.5"/>',
    Favorites: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    Recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    Keybinds: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
    Settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    HUDEdit: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    Search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    Close: '<path d="M6 6l12 12M18 6L6 18"/>',
    Bolt: '<path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12z"/>'
  };
  function icon(name, size) {
    return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  var CHANGELOG = [
    'New OvO black & white look for the whole client: menu, home screen, hotbar, map editor, multiplayer and HUD.',
    'All 40 items have new 3D icons and sprites modelled in Blender.',
    'The game\'s own buttons, timer and menus are replaced: new pause menu (Esc or P), level select, options, restart and timer. Turn off "Game UI" to bring the originals back.',
    'Only Up maps upgraded: coins, a start sign and the real flag on all 4; Floating Isles and Chaos Tower now have moving blocks and jump boosts (every jump re-tested by a bot).',
    'New OvO home screen in the OvO Client style: Play, Levels, Skins, Maps, Map Editor, Multiplayer, Items, Mods, Settings.',
    'Multiplayer: create a room, share the code, see friends live, race with a countdown, chat, and knock each other around with items.',
    '40 items (guns, explosives, jetpack, portal gun, block placer, sword...). Hotbar: mouse wheel or Z/X to switch, click or E to use.',
    'Map editor: every game part with its real image, moving blocks with paths, portals, gravity zones, rocket launchers, signs, pop-ups, coins, the real flag, shape tools and a settings box.',
    'Ghost runs: race your best time, record with F8, and share ghosts inside map codes.',
    'Cleaner menu: Home page, grouped categories, smarter search (Enter turns on the top result), settings panel with reset buttons.',
    'Fixed: fullscreen no longer shows a small box. Fixed: level changes breaking when the Mod Hub loaded after OvO Client.',
    'Skins page: equip any OvO skin, mix parts from different skins, and add hats, accessories, a cape and an outline.',
    'Custom skins and custom maps can be shared with a simple OVOSKIN- / OVOMAP- code.',
    'Map editor: build your own maps with platforms, spikes, checkpoints, gems, start and goal, then test-play them.',
    'Favorites (click ☆ on any module), Recent, and a full Keybinds page with clash warnings.',
    'Profiles: save and switch whole setups. Turn every module in a category off in one click.',
    'Fixed: sliders, text boxes and mouse-wheel scrolling in the menu.'
  ];
  var DEFAULTS = {
    accent: '#7c5cff', accent2: '#22d3ee', menuKey: 'Backquote', guiScale: 1, blur: true, dim: 0.5,
    animations: true, toasts: true, toastPos: 'bottom-right', hudScale: 1, hudOpacity: 0.62, hudRadius: 10,
    // Keep OvO Mod Hub's own menu visible when we were added as one of its custom mods,
    // so you can still open its custom mods tab.
    hideSiteMenu: !global.__OVO_CUSTOM_MOD__, cardStyle: 'grid'
  };
  function cfg(k) { return store.client.hasOwnProperty(k) ? store.client[k] : DEFAULTS[k]; }
  function setCfg(k, v) { store.client[k] = v; M._save(); applyTheme(); }

  function keyName(code) {
    if (!code) return 'None';
    return String(code).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, '↑').replace('↑Up', '↑').replace('↑Down', '↓').replace('↑Left', '←').replace('↑Right', '→')
      .replace('Backquote', '`').replace('ShiftLeft', 'LShift').replace('ShiftRight', 'RShift').replace('ControlLeft', 'LCtrl').replace('ControlRight', 'RCtrl')
      .replace('AltLeft', 'LAlt').replace('AltRight', 'RAlt').replace('BracketLeft', '[').replace('BracketRight', ']').replace('Semicolon', ';').replace('Quote', "'")
      .replace('Comma', ',').replace('Period', '.').replace('Slash', '/').replace('Backslash', '\\').replace('Minus', '-').replace('Equal', '=').replace('Numpad', 'Num ');
  }

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:"Segoe UI Variable","Segoe UI",system-ui,-apple-system,Roboto,sans-serif}',
    '.root{--a:#7c5cff;--a2:#22d3ee;--bg:rgba(13,15,24,.86);--panel:rgba(255,255,255,.035);--panel2:rgba(255,255,255,.06);--line:rgba(255,255,255,.08);--text:#eef0fb;--muted:#9aa3bd;--dim:#69708a;--scale:1;color:var(--text);font-size:13px}',
    '.backdrop{position:fixed;inset:0;z-index:2147483640;background:rgba(5,6,12,var(--dimv,.5));opacity:0;pointer-events:none;transition:opacity .22s ease}',
    '.root.blur .backdrop{backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}',
    '.root.open .backdrop{opacity:1;pointer-events:auto}',
    '.win{position:fixed;left:50%;top:50%;z-index:2147483641;width:min(1080px,calc(100vw - 32px));height:min(680px,calc(100vh - 32px));display:grid;grid-template-columns:218px 1fr;border-radius:18px;overflow:hidden;background:var(--bg);border:1px solid var(--line);box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.02) inset,0 0 60px -20px var(--a);transform:translate(-50%,-50%) scale(calc(var(--scale)*.96));opacity:0;pointer-events:none;transition:transform .24s cubic-bezier(.2,.8,.2,1),opacity .2s ease}',
    '.root.blur .win{backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%)}',
    '.root.open .win{opacity:1;pointer-events:auto;transform:translate(-50%,-50%) scale(var(--scale))}',
    '.root.noanim *{transition:none!important;animation:none!important}',
    '.win:before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--a),var(--a2));opacity:.9}',
    /* sidebar */
    '.side{display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;padding:16px 12px;background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.01));border-right:1px solid var(--line);min-height:0}',
    '.brand{display:flex;align-items:center;gap:10px;padding:2px 8px 12px;flex:none}',
    '.logo{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(135deg,var(--a),var(--a2));color:#fff;font-weight:900;font-size:13px;letter-spacing:-.5px;box-shadow:0 6px 20px -6px var(--a)}',
    '.brand b{display:block;font-size:15px;letter-spacing:.02em;background:linear-gradient(90deg,#fff,#c9cdf5);-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.brand small{display:block;color:var(--dim);font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}',
    '.navlbl{color:var(--dim);font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;padding:10px 10px 3px;flex:none}',
    '.navs{display:flex;flex-direction:column;flex:none}',
    '.nav{display:flex;align-items:center;gap:11px;width:100%;border:0;background:none;color:var(--muted);padding:6px 10px;flex:none;border-radius:10px;font-size:13.5px;font-weight:600;cursor:pointer;text-align:left;position:relative;transition:background .15s,color .15s}',
    '.nav:hover{background:var(--panel2);color:var(--text)}',
    '.nav.on{background:linear-gradient(90deg,color-mix(in srgb,var(--a) 26%,transparent),transparent);color:#fff}',
    '.nav.on:before{content:"";position:absolute;left:-12px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--a);box-shadow:0 0 12px var(--a)}',
    '.nav .cnt{margin-left:auto;font-size:11px;color:var(--dim);font-weight:700;background:var(--panel);border-radius:999px;padding:1px 7px;min-width:22px;text-align:center}',
    '.nav .cnt:empty{display:none}',
    '.nav.on .cnt{color:#fff;background:color-mix(in srgb,var(--a) 45%,transparent)}',
    '.side .grow{flex:1;min-height:8px}',
    '.foot{color:var(--dim);font-size:11px;padding:10px 10px 0;line-height:1.5}',
    /* main */
    '.main{display:flex;flex-direction:column;min-width:0;min-height:0}',
    '.top{display:flex;align-items:center;gap:10px;padding:16px 18px 12px}',
    '.top h2{margin:0;font-size:19px;font-weight:750;letter-spacing:-.01em;flex:none}',
    '.top .sub{color:var(--dim);font-size:12px;font-weight:600}',
    '.search{display:flex;align-items:center;gap:8px;margin-left:auto;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:0 10px;color:var(--dim);width:min(280px,40%);transition:border-color .15s,background .15s}',
    '.search:focus-within{border-color:color-mix(in srgb,var(--a) 70%,transparent);background:var(--panel2)}',
    '.search input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--text);font-size:13px;padding:8px 0}',
    '.chip{border:1px solid var(--line);background:var(--panel);color:var(--muted);border-radius:999px;padding:6px 11px;font-size:12px;font-weight:650;cursor:pointer;white-space:nowrap}',
    '.chip.on{border-color:transparent;background:color-mix(in srgb,var(--a) 30%,transparent);color:#fff}',
    '.iconbtn{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--muted);cursor:pointer;flex:none}',
    '.iconbtn:hover{color:#fff;background:var(--panel2)}',
    '.body{flex:1;display:flex;position:relative;min-height:0;overflow:hidden}',
    '.body>.grid,.body>.page{flex:1;min-width:0}',
    '.grid{overflow:auto;padding:4px 18px 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));grid-auto-rows:max-content;gap:10px;align-content:start}',
    '.grid.list{grid-template-columns:1fr}',
    '.grid::-webkit-scrollbar,.detail-pane::-webkit-scrollbar,.page::-webkit-scrollbar{width:8px}',
    '.grid::-webkit-scrollbar-thumb,.detail-pane::-webkit-scrollbar-thumb,.page::-webkit-scrollbar-thumb{background:rgba(255,255,255,.1);border-radius:8px}',
    '.card{position:relative;display:flex;flex-direction:column;gap:5px;padding:12px 13px 10px;border-radius:13px;background:var(--panel);border:1px solid var(--line);cursor:pointer;transition:transform .15s,background .15s,border-color .15s,box-shadow .15s;min-height:82px;outline:none}',
    '.card:hover,.card:focus-visible{background:var(--panel2);transform:translateY(-1px);border-color:rgba(255,255,255,.14)}',
    '.card.sel{border-color:color-mix(in srgb,var(--a) 70%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--a) 40%,transparent) inset}',
    '.card.en{background:linear-gradient(160deg,color-mix(in srgb,var(--a) 20%,transparent),color-mix(in srgb,var(--a2) 6%,transparent) 70%);border-color:color-mix(in srgb,var(--a) 45%,transparent)}',
    '.card .hd{display:flex;align-items:center;gap:8px}',
    '.card .nm{font-weight:700;font-size:13.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.card .ds{flex:none;color:var(--muted);font-size:12px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gear{display:grid;place-items:center;border:0;background:none;color:var(--dim);cursor:pointer;width:24px;height:24px;padding:0;border-radius:7px;margin-left:auto;flex:none}',
    '.gear:hover{color:#fff;background:var(--panel2)}',
    '.card .match{font-size:11px;color:var(--a2);font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '.card.link .ds{white-space:normal}',
    '.gsec{grid-column:1/-1;display:flex;align-items:baseline;gap:8px;padding:8px 2px 0;color:var(--dim);font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}',
    '.gsec:first-child{padding-top:0}',
    '.gsec span{letter-spacing:0;text-transform:none;font-weight:550;font-size:11.5px}',
    '.ghint{grid-column:1/-1;color:var(--dim);font-size:12px;padding:2px 2px 4px}',
    '.card .hd,.card .ft{flex:none}',
    '.card .ft{display:flex;align-items:center;gap:6px;margin-top:auto;padding-top:2px}',
    '.kbd{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;font-weight:700;color:var(--muted);background:rgba(255,255,255,.06);border:1px solid var(--line);border-bottom-width:2px;border-radius:6px;padding:1px 6px}',
    '.tag{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--dim)}',
    '.tag.act{color:var(--a2)}',
    '.err{color:#ff8f8f;font-size:11.5px}',
    '.sw{position:relative;width:38px;height:22px;flex:none;border-radius:999px;background:rgba(255,255,255,.12);border:0;cursor:pointer;transition:background .18s;padding:0}',
    '.sw:after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.4);transition:transform .2s cubic-bezier(.3,1.4,.5,1)}',
    '.sw.on{background:linear-gradient(90deg,var(--a),var(--a2))}',
    '.sw.on:after{transform:translateX(16px)}',
    '.sw:focus-visible{outline:2px solid var(--a2);outline-offset:2px}',
    '.run{border:0;border-radius:8px;padding:5px 12px;font-size:12px;font-weight:750;color:#fff;background:linear-gradient(90deg,var(--a),var(--a2));cursor:pointer;flex:none;box-shadow:0 4px 14px -6px var(--a)}',
    '.run:active{transform:scale(.96)}',
    '.empty{grid-column:1/-1;color:var(--muted);text-align:center;padding:50px 10px;line-height:1.6}',
    /* detail pane */
    '.detail-pane{position:absolute;top:0;right:0;bottom:0;z-index:3;width:min(360px,100%);overflow:auto;border-left:1px solid var(--line);background:rgba(16,18,29,.97);box-shadow:-24px 0 48px -12px rgba(0,0,0,.55);transform:translateX(105%);visibility:hidden;transition:transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s linear .26s}',
    '.detail-pane.open{transform:none;visibility:visible;transition:transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s}',
    '.rst{border:0;background:none;color:var(--dim);font-size:14px;line-height:1;width:22px;height:22px;border-radius:6px;cursor:pointer;flex:none;opacity:.3;padding:0}',
    '.rst.dirty{opacity:1;color:var(--a2)}',
    '.rst:hover{background:var(--panel2);color:#fff}',
    '.unit{color:var(--dim);font-size:11.5px;font-weight:650}',
    '.dp{padding:16px 16px 22px;display:grid;gap:14px}',
    '.dp-hd{display:flex;align-items:flex-start;gap:10px}',
    '.dp-hd h3{margin:0;font-size:16px;font-weight:750}',
    '.dp-hd p{margin:4px 0 0;color:var(--muted);font-size:12.5px;line-height:1.45}',
    '.sect{display:grid;gap:10px;padding:12px;border-radius:12px;background:var(--panel);border:1px solid var(--line)}',
    '.sect h4{margin:0;font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}',
    '.row{display:flex;align-items:center;gap:10px;min-height:28px}',
    '.row .lb{flex:1;min-width:0;color:#d9ddf0;font-size:12.5px;font-weight:550}',
    '.row .lb small{display:block;color:var(--dim);font-weight:500;font-size:11px;margin-top:1px}',
    '.help{display:block;color:var(--dim);font-weight:500;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.col .top2 .grow{flex:1;min-width:0}',
    '.col .top2{gap:8px}',
    '.col{display:grid;gap:6px}',
    '.col .top2{display:flex;align-items:center;justify-content:space-between;color:#d9ddf0;font-size:12.5px;font-weight:550}',
    '.val{font-family:ui-monospace,Consolas,monospace;font-size:11.5px;color:#fff;background:rgba(255,255,255,.07);border-radius:6px;padding:1px 7px}',
    'input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:999px;background:linear-gradient(90deg,var(--a) 0,var(--a2) var(--p,50%),rgba(255,255,255,.1) var(--p,50%));outline:none;cursor:pointer}',
    'input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 35%,transparent),0 2px 6px rgba(0,0,0,.4)}',
    'input[type=range]::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 35%,transparent)}',
    '.seg{display:flex;background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:9px;padding:2px;gap:2px;flex-wrap:wrap}',
    '.seg button{flex:1;border:0;background:none;color:var(--muted);font-size:11.5px;font-weight:700;padding:5px 8px;border-radius:7px;cursor:pointer;white-space:nowrap}',
    '.seg button.on{background:linear-gradient(90deg,var(--a),color-mix(in srgb,var(--a2) 60%,var(--a)));color:#fff}',
    '.inp,select.inp{width:150px;background:rgba(0,0,0,.25);border:1px solid var(--line);color:var(--text);border-radius:8px;padding:6px 8px;font-size:12px;outline:none}',
    '.inp:focus{border-color:var(--a)}',
    '.color{display:flex;align-items:center;gap:8px}',
    '.color input{width:34px;height:26px;border:1px solid var(--line);border-radius:8px;background:none;padding:2px;cursor:pointer}',
    '.color code{font-size:11px;color:var(--muted)}',
    '.keybtn{min-width:86px;border:1px solid var(--line);background:rgba(0,0,0,.25);color:var(--text);border-radius:8px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:ui-monospace,Consolas,monospace}',
    '.keybtn.listen{border-color:var(--a2);color:var(--a2);box-shadow:0 0 0 3px color-mix(in srgb,var(--a2) 25%,transparent)}',
    '.btn{border:1px solid var(--line);background:var(--panel2);color:var(--text);border-radius:9px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer}',
    '.btn:hover{border-color:rgba(255,255,255,.2)}',
    '.btn.pri{border:0;background:linear-gradient(90deg,var(--a),var(--a2));color:#fff}',
    '.btn.bad{color:#ffb4b4}',
    '.btns{display:flex;gap:8px;flex-wrap:wrap}',
    '.hint{color:var(--dim);font-size:11.5px;line-height:1.5}',
    /* settings page */
    '.page{overflow:auto;padding:4px 18px 22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-content:start}',
    'textarea.inp{width:100%;height:70px;resize:vertical;font-family:ui-monospace,Consolas,monospace;font-size:11px}',
    /* hud editor bar + toasts + fab */
    '.editbar{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483645;display:none;align-items:center;gap:12px;padding:8px 10px 8px 16px;border-radius:12px;background:var(--bg);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.5);color:var(--text);font-weight:650}',
    '.editbar.show{display:flex}',
    '.toasts{position:fixed;z-index:2147483646;display:flex;flex-direction:column;gap:8px;pointer-events:none;width:270px}',
    '.toasts.bottom-right{right:16px;bottom:16px}',
    '.toasts.top-right{right:16px;top:16px;flex-direction:column-reverse}',
    '.toasts.bottom-left{left:16px;bottom:16px}',
    '.toasts.top-left{left:16px;top:16px;flex-direction:column-reverse}',
    '.toast{position:relative;overflow:hidden;display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--bg);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.45);animation:tin .28s cubic-bezier(.2,.8,.2,1)}',
    '.root.blur .toast{backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
    '.toast .dot{width:9px;height:9px;border-radius:50%;flex:none;background:var(--dim)}',
    '.toast.on .dot{background:#3ee08f;box-shadow:0 0 10px #3ee08f}',
    '.toast.off .dot{background:#ff6b6b;box-shadow:0 0 10px #ff6b6b}',
    '.toast.info .dot{background:var(--a2);box-shadow:0 0 10px var(--a2)}',
    '.toast.error .dot{background:#ff6b6b}',
    '.toast b{display:block;font-size:12.5px}',
    '.toast span{display:block;color:var(--muted);font-size:11.5px;margin-top:1px}',
    '.toast i{position:absolute;left:0;bottom:0;height:2px;background:linear-gradient(90deg,var(--a),var(--a2));animation:tbar 2.4s linear forwards}',
    '.toast.out{animation:tout .25s ease forwards}',
    '@keyframes tin{from{opacity:0;transform:translateX(30px)}to{opacity:1;transform:none}}',
    '@keyframes tout{to{opacity:0;transform:translateX(30px)}}',
    '@keyframes tbar{from{width:100%}to{width:0}}',
    '.fab{position:fixed;right:14px;bottom:14px;z-index:2147483630;display:flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:999px;padding:7px 13px 7px 9px;font-size:12px;font-weight:750;cursor:pointer;opacity:.55;transition:opacity .15s}',
    '.fab:hover{opacity:1}',
    '.fab .k{color:var(--dim);font-weight:600}',
    '.root.open .fab,.root.hidefab .fab{display:none}',
    '.star{border:0;background:none;color:var(--dim);font-size:16px;line-height:1;cursor:pointer;padding:2px 3px;border-radius:6px;flex:none}',
    '.star:hover{color:#ffd166}',
    '.star.on{color:#ffd166;text-shadow:0 0 10px rgba(255,209,102,.6)}',
    '.extra-wide{grid-column:1/-1;display:grid;gap:10px}',
    '.kbtable{display:grid;gap:4px}',
    '.kbrow{display:grid;grid-template-columns:1fr 110px 130px 28px;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}',
    '.kbrow.conflict{border-color:#ff6b6b;background:rgba(255,107,107,.08)}',
    '.kbrow.game{border-color:#ffd166}',
    '.kbrow .nm2{font-weight:650;font-size:12.5px}',
    '.kbrow .nm2 small{display:block;color:var(--dim);font-weight:500;font-size:11px}',
    '.kbcat{color:var(--dim);font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:10px 4px 2px}',
    '.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}',
    '.tile{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 6px;border-radius:12px;background:var(--panel);border:1px solid var(--line);cursor:pointer;color:var(--text);font-size:11.5px;font-weight:650;text-align:center}',
    '.tile:hover{background:var(--panel2);border-color:rgba(255,255,255,.18)}',
    '.tile.on{border-color:var(--a);box-shadow:0 0 0 1px var(--a) inset;background:color-mix(in srgb,var(--a) 18%,transparent)}',
    '.tile canvas{width:56px;height:56px;image-rendering:pixelated}',
    '.listrow{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}',
    '.listrow .grow{flex:1;min-width:0}',
    '.listrow b{display:block;font-size:13px}',
    '.listrow small{color:var(--dim);font-size:11px}',
    /* ---- OvO black & white theme (the only theme) ---- */
    '.root.bw{--a:#000;--a2:#000;--bg:#fff;--panel:#fff;--panel2:#000;--line:#000;--text:#000;--muted:#333;--dim:#666;font-weight:700}',
    '.root.bw *{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-shadow:none!important}',
    '.root.bw .backdrop{background:rgba(255,255,255,var(--dimv,.5));backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '.root.bw .win{border:5px solid #000;border-radius:4px;background:#fff;box-shadow:6px 6px 0 #000;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '.root.bw .win:before{display:none}',
    '.root.bw .side{background:#fff;border-right:4px solid #000}',
    '.root.bw .logo{border-radius:3px;background:#000;color:#fff;box-shadow:none;border:0}',
    '.root.bw .brand b{background:none;-webkit-background-clip:border-box;background-clip:border-box;color:#000;text-transform:uppercase;letter-spacing:.08em}',
    '.root.bw .brand small,.root.bw .navlbl,.root.bw .gsec,.root.bw .kbcat,.root.bw .sect h4{color:#000;font-weight:900}',
    '.root.bw .nav{border-radius:3px;color:#000;font-weight:800;text-transform:uppercase;letter-spacing:.03em;font-size:12.5px;border:3px solid transparent}',
    '.root.bw .nav:hover,.root.bw .nav.on{background:#000;color:#fff;border-color:#000}',
    '.root.bw .nav.on:before{display:none}',
    '.root.bw .nav .cnt{background:#fff;color:#000;border:2px solid #000;border-radius:2px}',
    '.root.bw .nav:hover .cnt,.root.bw .nav.on .cnt{background:#fff;color:#000}',
    '.root.bw .top{border-bottom:4px solid #000}',
    '.root.bw .top h2{text-transform:uppercase;letter-spacing:.06em;font-weight:900}',
    '.root.bw .search{background:#fff;border:3px solid #000;border-radius:3px;color:#000}',
    '.root.bw .search:focus-within{border-color:#000;background:#fff;box-shadow:3px 3px 0 #000}',
    '.root.bw .chip,.root.bw .iconbtn,.root.bw .btn,.root.bw .keybtn{background:#fff;color:#000;border:3px solid #000;border-radius:3px;font-weight:800;text-transform:uppercase;letter-spacing:.03em}',
    '.root.bw .chip:hover,.root.bw .iconbtn:hover,.root.bw .btn:hover,.root.bw .keybtn:hover,.root.bw .chip.on,.root.bw .btn.pri,.root.bw .tile:hover{background:#000;color:#fff;border-color:#000}',
    '.root.bw .btn.bad{color:#000}.root.bw .btn.bad:hover{color:#fff}',
    '.root.bw .keybtn{font-family:ui-monospace,Consolas,monospace;text-transform:none}',
    '.root.bw .keybtn.listen{background:#000;color:#fff;box-shadow:none}',
    '.root.bw .grid::-webkit-scrollbar-thumb,.root.bw .detail-pane::-webkit-scrollbar-thumb,.root.bw .page::-webkit-scrollbar-thumb{background:#000;border-radius:0}',
    '.root.bw .card,.root.bw .sect,.root.bw .listrow,.root.bw .kbrow,.root.bw .tile{background:#fff;border:3px solid #000;border-radius:3px}',
    '.root.bw .card{transition:none}',
    '.root.bw .card:hover,.root.bw .card:focus-visible{background:#fff;transform:none;border-color:#000;box-shadow:4px 4px 0 #000}',
    '.root.bw .card.sel{border-width:5px;box-shadow:none}',
    '.root.bw .card.en{background:#000;color:#fff;border-color:#000}',
    '.root.bw .card.en .ds,.root.bw .card.en .match,.root.bw .card.en .tag,.root.bw .card.en .gear{color:#ddd}',
    '.root.bw .card.en .gear:hover{background:#fff;color:#000}',
    '.root.bw .card.en .kbd{background:#000;color:#fff;border-color:#fff}',
    '.root.bw .card .match,.root.bw .tag.act{color:#000;text-decoration:underline}',
    '.root.bw .card.en .match,.root.bw .card.en .tag.act{color:#fff}',
    '.root.bw .card .nm{font-weight:900;text-transform:uppercase;letter-spacing:.02em;font-size:13px}',
    '.root.bw .card .ds,.root.bw .hint,.root.bw .help,.root.bw .unit,.root.bw .foot,.root.bw .top .sub{color:#555;font-weight:600}',
    '.root.bw .gear{color:#000;border-radius:3px}.root.bw .gear:hover{background:#000;color:#fff}',
    '.root.bw .kbd{background:#fff;color:#000;border:2px solid #000;border-radius:2px}',
    '.root.bw .err{color:#000;text-decoration:underline wavy}',
    '.root.bw .sw{border-radius:0;background:#fff;border:3px solid #000;width:44px;height:24px}',
    '.root.bw .sw:after{border-radius:0;background:#000;box-shadow:none;top:2px;left:2px;width:14px;height:14px}',
    '.root.bw .sw.on{background:#000}',
    '.root.bw .sw.on:after{background:#fff;transform:translateX(20px)}',
    '.root.bw .sw:focus-visible{outline:3px solid #000;outline-offset:2px}',
    '.root.bw .run{border:3px solid #000;border-radius:3px;background:#000;color:#fff;box-shadow:none;text-transform:uppercase;letter-spacing:.04em;font-weight:900}',
    '.root.bw .run:hover{background:#fff;color:#000}',
    '.root.bw .detail-pane{background:#fff;border-left:5px solid #000;box-shadow:none}',
    '.root.bw .rst{color:#000;opacity:.35;border-radius:3px}',
    '.root.bw .rst.dirty{opacity:1;color:#000}.root.bw .rst:hover{background:#000;color:#fff}',
    '.root.bw .row .lb,.root.bw .col .top2{color:#000;font-weight:800}',
    '.root.bw .row .lb small{color:#555}',
    '.root.bw .val{background:#000;color:#fff;border-radius:2px}',
    '.root.bw input[type=range]{height:10px;border-radius:0;border:3px solid #000;background:linear-gradient(90deg,#000 0,#000 var(--p,50%),#fff var(--p,50%))}',
    '.root.bw input[type=range]::-webkit-slider-thumb{width:16px;height:22px;border-radius:0;background:#fff;border:3px solid #000;box-shadow:none}',
    '.root.bw input[type=range]::-moz-range-thumb{width:12px;height:18px;border-radius:0;background:#fff;border:3px solid #000;box-shadow:none}',
    '.root.bw .seg{background:#fff;border:3px solid #000;border-radius:3px;padding:0;gap:0}',
    '.root.bw .seg button{color:#000;border-radius:0;font-weight:800;text-transform:uppercase;border-right:2px solid #000}',
    '.root.bw .seg button:last-child{border-right:0}',
    '.root.bw .seg button:hover,.root.bw .seg button.on{background:#000;color:#fff}',
    '.root.bw .inp,.root.bw select.inp{background:#fff;color:#000;border:3px solid #000;border-radius:3px;font-weight:700}',
    '.root.bw .inp:focus{border-color:#000;box-shadow:3px 3px 0 #000}',
    '.root.bw .color input{border:3px solid #000;border-radius:3px}',
    '.root.bw .color code{color:#000}',
    '.root.bw .kbrow.conflict{border-color:#000;background:#fff;border-style:dashed}',
    '.root.bw .kbrow.game{border-color:#000;border-style:dotted}',
    '.root.bw .kbrow .nm2 small{color:#555}',
    '.root.bw .tile.on{background:#000;color:#fff;box-shadow:none;border-color:#000}',
    '.root.bw .star{color:#000}.root.bw .star:hover,.root.bw .star.on{color:#000;text-shadow:none}',
    '.root.bw .editbar{border:4px solid #000;border-radius:3px;background:#fff;box-shadow:4px 4px 0 #000;color:#000;text-transform:uppercase}',
    '.root.bw .toast{border:4px solid #000;border-radius:3px;background:#fff;box-shadow:4px 4px 0 #000;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '.root.bw .toast .dot{border-radius:0;box-shadow:none;background:#fff;border:3px solid #000;width:12px;height:12px}',
    '.root.bw .toast.on .dot,.root.bw .toast.error .dot{background:#000;box-shadow:none}',
    '.root.bw .toast.off .dot{background:#fff;box-shadow:none}',
    '.root.bw .toast.info .dot{background:#fff;box-shadow:none}',
    '.root.bw .toast b{text-transform:uppercase;letter-spacing:.04em;font-weight:900}',
    '.root.bw .toast span{color:#333;font-weight:600}',
    '.root.bw .toast i{background:#000;height:4px}',
    '.root.bw .fab{border:3px solid #000;border-radius:3px;background:#fff;color:#000;box-shadow:3px 3px 0 #000;opacity:.9;text-transform:uppercase;font-weight:900}',
    '.root.bw .fab:hover{background:#000;color:#fff}.root.bw .fab .k{color:inherit;opacity:.7}',
    '.root.bw .empty{color:#000}'
  ].join('\n');

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  // ---------------------------------------------------------------------------
  // Build
  // ---------------------------------------------------------------------------
  var host, root, win, gridEl, bodyEl, detailEl, titleEl, subEl, searchInput, navEls = {}, navWrap, navSig = '', toastsEl, editbar, fab, siteStyle;
  var state = {
    open: false,
    page: 'Home', // "Home", a category, "All", "Favorites", "Recent", "Settings" or "Keybinds"
    selected: null,
    query: '',
    enabledOnly: false
  };

  function build() {
    host = h('div', { id: 'ovo-client-host', 'data-ovo-ui': '' });
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(h('style', { text: CSS }));
    root = h('div', { class: 'root bw' });
    shadow.appendChild(root);

    var backdrop = h('div', { class: 'backdrop', onclick: function () { setOpen(false); } });

    // sidebar
    var side = h('div', { class: 'side' });
    side.appendChild(h('div', { class: 'brand' }, [
      h('div', { class: 'logo', text: 'OvO' }),
      h('div', null, [h('b', { text: 'OvO Client' }), h('small', { text: 'Mod Loader ' + M.version })])
    ]));
    ['Home', 'Favorites', 'Recent', 'All'].forEach(function (c) { side.appendChild(navButton(c, c === 'All' ? 'All modules' : c, c === 'All' ? 'Bolt' : c)); });
    navWrap = h('div', { class: 'navs' });
    side.appendChild(navWrap);
    syncNav();
    side.appendChild(h('div', { class: 'grow' }));
    side.appendChild(h('div', { class: 'navlbl', text: 'Client' }));
    var kbBtn = h('button', { class: 'nav', onclick: function () { go('Keybinds'); } });
    kbBtn.innerHTML = icon('Keybinds') + '<span>Keybinds</span>';
    navEls.Keybinds = kbBtn;
    side.appendChild(kbBtn);
    var hudBtn = h('button', { class: 'nav', onclick: function () { startHudEdit(); } });
    hudBtn.innerHTML = icon('HUDEdit') + '<span>Edit HUD layout</span>';
    side.appendChild(hudBtn);
    var setBtn = h('button', { class: 'nav', onclick: function () { go('Settings'); } });
    setBtn.innerHTML = icon('Settings') + '<span>Client Settings</span>';
    navEls.Settings = setBtn;
    side.appendChild(setBtn);
    side.appendChild(h('div', { class: 'foot', html: 'Press <b>' + keyName(cfg('menuKey')) + '</b> to open/close.<br>Not affiliated with Dedra Games.' }));

    // main
    var main = h('div', { class: 'main' });
    titleEl = h('h2');
    subEl = h('span', { class: 'sub' });
    var searchWrap = h('label', { class: 'search' });
    searchWrap.innerHTML = icon('Search', 16);
    searchInput = h('input', { type: 'text', placeholder: 'Search modules and settings…  (Ctrl+F)', oninput: function () { state.query = searchInput.value.trim().toLowerCase(); state.selected = null; render(); } });
    // Enter turns the top result on/off (or runs it).
    searchInput.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !state.query) return;
      e.preventDefault();
      var top = searchMods(state.query)[0];
      if (top) activate(top.m);
    });
    searchWrap.appendChild(searchInput);
    var enChip = h('button', { class: 'chip', text: 'Enabled', title: 'Only show enabled modules', onclick: function () { state.enabledOnly = !state.enabledOnly; enChip.classList.toggle('on', state.enabledOnly); render(); } });
    var layoutChip = h('button', { class: 'chip', text: cfg('cardStyle') === 'list' ? 'List' : 'Grid', title: 'Switch between grid and list', onclick: function () { setCfg('cardStyle', cfg('cardStyle') === 'list' ? 'grid' : 'list'); layoutChip.textContent = cfg('cardStyle') === 'list' ? 'List' : 'Grid'; render(); } });
    var closeBtn = h('button', { class: 'iconbtn', title: 'Close', onclick: function () { setOpen(false); } });
    closeBtn.innerHTML = icon('Close', 16);
    main.appendChild(h('div', { class: 'top' }, [h('div', null, [titleEl, subEl]), searchWrap, enChip, layoutChip, closeBtn]));
    bodyEl = h('div', { class: 'body' });
    gridEl = h('div', { class: 'grid' });
    // Clicking empty space next to the cards closes the settings panel.
    gridEl.addEventListener('click', function (e) { if (e.target === gridEl && state.selected) { state.selected = null; render(); } });
    detailEl = h('div', { class: 'detail-pane' });
    bodyEl.appendChild(gridEl);
    bodyEl.appendChild(detailEl);
    main.appendChild(bodyEl);

    win = h('div', { class: 'win', role: 'dialog', 'aria-label': 'OvO Client' }, [side, main]);

    toastsEl = h('div', { class: 'toasts' });
    editbar = h('div', { class: 'editbar' }, [
      h('span', { text: 'Drag HUD elements to move them' }),
      h('button', { class: 'btn', text: 'Reset positions', onclick: function () { store.hud = {}; M._save(); reloadHud(); } }),
      h('button', { class: 'btn pri', text: 'Done', onclick: stopHudEdit })
    ]);
    fab = h('button', { class: 'fab', onclick: function () { setOpen(true); } });
    fab.innerHTML = '<span class="logo" style="width:20px;height:20px;border-radius:6px;font-size:8px">OvO</span>Client <span class="k">' + keyName(cfg('menuKey')) + '</span>';

    root.appendChild(backdrop);
    root.appendChild(win);
    root.appendChild(toastsEl);
    root.appendChild(editbar);
    root.appendChild(fab);

    // The game (and OvO Mod Hub) cancel mouse-down and wheel events on the whole page,
    // which stops sliders, text boxes and scrolling from working. Keep those events
    // inside the menu so the page never sees them.
    ['wheel', 'mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(function (t) {
      root.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true });
    });

    // Keep keys typed in the GUI away from the game.
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      win.addEventListener(t, function (e) { e.stopPropagation(); });
    });

    (document.body || document.documentElement).appendChild(host);
    applyTheme();
    go(state.page, true);
  }

  function navButton(page, label, ic) {
    var b = h('button', { class: 'nav' + (state.page === page ? ' on' : ''), onclick: function () { go(page); } });
    b.innerHTML = icon(ICONS[ic] ? ic : 'Bolt') + '<span>' + escapeHtml(label) + '</span><span class="cnt"></span>';
    navEls[page] = b;
    return b;
  }

  /** Every category that has modules or a page panel, in sidebar order. */
  function categories() {
    var seen = {};
    M.list().forEach(function (m) { if (m.category) seen[m.category] = 1; });
    Object.keys(extras).forEach(function (p) { if (!SPECIAL_PAGES[p]) seen[p] = 1; });
    var out = [], known = {};
    GROUPS.forEach(function (g) {
      var cats = g[1].filter(function (c) { known[c] = 1; return seen[c]; });
      if (g[0] === 'Tools') cats = cats.concat(Object.keys(seen).filter(function (c) { return !known[c]; }).sort());
      if (cats.length) out.push([g[0], cats]);
    });
    return out;
  }
  function categoryList() { var out = []; categories().forEach(function (g) { out = out.concat(g[1]); }); return out; }

  /** Rebuild the grouped category list when categories come or go. */
  function syncNav() {
    if (!navWrap) return;
    var groups = categories();
    var sig = JSON.stringify(groups);
    if (sig === navSig) return;
    navSig = sig;
    Object.keys(navEls).forEach(function (k) { if (navEls[k].parentNode === navWrap) delete navEls[k]; });
    navWrap.textContent = '';
    groups.forEach(function (g) {
      navWrap.appendChild(h('div', { class: 'navlbl', text: g[0] }));
      g[1].forEach(function (c) { navWrap.appendChild(navButton(c, c, c)); });
    });
  }

  function applyTheme() {
    if (!root) return;
    root.style.setProperty('--scale', cfg('guiScale'));
    root.style.setProperty('--dimv', cfg('dim'));
    root.classList.toggle('blur', !!cfg('blur'));
    root.classList.toggle('noanim', !cfg('animations'));
    toastsEl.className = 'toasts ' + cfg('toastPos');
    var hud = M.hudLayer();
    hud.style.setProperty('--ovo-accent', '#000');
    hud.style.setProperty('--ovo-accent2', '#000');
    hud.style.setProperty('--ovo-hud-text', '#000');
    hud.style.setProperty('--ovo-hud-scale', cfg('hudScale'));
    hud.style.setProperty('--ovo-hud-bg', 'rgba(255,255,255,' + Math.max(0.85, cfg('hudOpacity')) + ')');
    hud.style.setProperty('--ovo-hud-radius', cfg('hudRadius') + 'px');
    if (fab) fab.querySelector('.k').textContent = keyName(cfg('menuKey'));
    var foot = root.querySelector('.foot b');
    if (foot) foot.textContent = keyName(cfg('menuKey'));
    // Hide the host site's own mod menu (OvO Mod Hub etc.).
    if (!siteStyle) { siteStyle = document.createElement('style'); siteStyle.setAttribute('data-ovo-ui', ''); (document.head || document.documentElement).appendChild(siteStyle); }
    siteStyle.textContent = cfg('hideSiteMenu')
      ? '#menu-button,#cheat-indicator,#banner-container,#modloader-menu,#modloader-container,.modloader-menu{display:none!important}'
      : '';
  }

  // ---------------------------------------------------------------------------
  // Open / close / navigation
  // ---------------------------------------------------------------------------
  /** Open (on the Home page, or on `page`) or close the menu. */
  function setOpen(open, page) {
    if (!root) return;
    var wasOpen = state.open;
    state.open = open;
    root.classList.toggle('open', open);
    M.pauseKeybinds(open);
    if (open) {
      if (!wasOpen || page) go(page || 'Home');
      else render();
      setTimeout(function () { if (!state.selected) searchInput.focus(); }, 60);
    } else if (host.shadowRoot.activeElement) host.shadowRoot.activeElement.blur();
  }

  function go(page, silent) {
    state.page = page;
    store.menu.page = page; M._save();
    state.selected = null;
    if (!silent) { searchInput.value = ''; state.query = ''; }
    Object.keys(navEls).forEach(function (k) { navEls[k].classList.toggle('on', k === page); });
    render();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function favs() {
    var f = store.favorites;
    // Saved as a list of ids by some setups: an array loses its keys when saved.
    if (Array.isArray(f)) { var o = {}; f.forEach(function (id) { if (typeof id === 'string') o[id] = true; }); store.favorites = f = o; }
    else if (!f || typeof f !== 'object') store.favorites = f = {};
    return f;
  }
  function recent() { if (!Array.isArray(store.recent)) store.recent = []; return store.recent; }
  function modsFor(page) {
    var all = M.list();
    if (page === 'Recent') {
      var byId = {}; all.forEach(function (m) { byId[m.id] = m; });
      all = recent().map(function (id) { return byId[id]; }).filter(Boolean);
    }
    return all.filter(function (m) {
      if (page === 'Favorites') { if (!favs()[m.id]) return false; }
      else if (page !== 'All' && page !== 'Recent' && m.category !== page) return false;
      return !(state.enabledOnly && !m.enabled);
    });
  }

  /**
   * Search names, descriptions, setting labels and categories.
   * Returns [{ m, score, hit }] best first; `hit` is the matching setting label.
   */
  function searchMods(q) {
    var words = q.split(/\s+/).filter(Boolean);
    var out = [];
    M.list().forEach(function (m) {
      if (state.enabledOnly && !m.enabled) return;
      var name = m.name.toLowerCase(), desc = (m.description || '').toLowerCase(), score = 0, hit = '';
      if (name.indexOf(q) === 0) score = 100;
      else if (name.indexOf(q) !== -1) score = 80;
      else if (m.id.indexOf(q) !== -1) score = 60;
      else if (desc.indexOf(q) !== -1) score = 40;
      var keys = Object.keys(m.settings), hay = name + ' ' + desc + ' ' + m.category.toLowerCase();
      keys.forEach(function (k) {
        var s = m.settings[k], lab = String(s.label || '').toLowerCase();
        hay += ' ' + lab + ' ' + String(s.description || '').toLowerCase();
        if (!hit && lab.indexOf(q) !== -1) { hit = s.label; if (score < 30) score = 30; }
      });
      if (!score && keys.some(function (k) { return String(m.settings[k].description || '').toLowerCase().indexOf(q) !== -1; })) score = 20;
      if (!score && m.category.toLowerCase().indexOf(q) !== -1) score = 15;
      if (!score && words.length > 1 && words.every(function (w) { return hay.indexOf(w) !== -1; })) score = 10;
      if (score) out.push({ m: m, score: score, hit: score <= 30 ? hit : '' });
    });
    out.sort(function (a, b) { return b.score - a.score || a.m.name.localeCompare(b.m.name); });
    return out;
  }

  /** Turn a module on/off, or run it if it is an action. */
  function activate(m) {
    if (m.kind === 'action') M.run(m.id); else M.toggle(m.id);
  }

  function updateCounts() {
    var all = M.list();
    ['All', 'Favorites', 'Recent'].concat(categoryList()).forEach(function (c) {
      var list = c === 'All' ? all : c === 'Favorites' ? all.filter(function (m) { return favs()[m.id]; }) : c === 'Recent' ? recent() : all.filter(function (m) { return m.category === c; });
      var on = list.filter(function (m) { return m.enabled; }).length;
      var el = navEls[c] && navEls[c].querySelector('.cnt');
      if (el) el.textContent = c === 'Recent' ? (list.length ? String(list.length) : '') : (on ? on + '/' + list.length : String(list.length));
    });
  }

  function render() {
    if (!root) return;
    syncNav();
    updateCounts();
    if (!state.open) return;
    if (!state.query) {
      if (state.page === 'Settings') return renderSettings();
      if (state.page === 'Keybinds') return renderKeybinds();
    }
    var gridTop = gridEl.scrollTop;
    gridEl.className = 'grid' + (cfg('cardStyle') === 'list' ? ' list' : '');
    if (bodyEl.firstChild !== gridEl) bodyEl.replaceChild(gridEl, bodyEl.firstChild);
    gridEl.textContent = '';
    if (state.query) renderSearch();
    else if (state.page === 'Home') renderHome();
    else renderPage();
    gridEl.scrollTop = gridTop;
    renderDetail();
  }

  function addExtras(page) {
    (extras[page] || []).forEach(function (fn) {
      var box = h('div', { class: 'extra-wide' });
      try { fn(box, ui); } catch (e) { console.error('[OvO Client] page panel failed', e); }
      gridEl.appendChild(box);
    });
  }
  function section(title, note) {
    gridEl.appendChild(h('div', { class: 'gsec' }, [title, note ? h('span', { text: note }) : null]));
  }

  function renderSearch() {
    titleEl.textContent = 'Search';
    var res = searchMods(state.query);
    subEl.textContent = '  ' + res.length + ' result' + (res.length === 1 ? '' : 's') + (res.length ? ' · Enter toggles the first' : '');
    if (!res.length) gridEl.appendChild(h('div', { class: 'empty', html: 'Nothing matches “' + escapeHtml(state.query) + '”.' }));
    res.forEach(function (r) { gridEl.appendChild(card(r.m, { showCat: true, hit: r.hit })); });
  }

  function renderHome() {
    titleEl.textContent = 'Home';
    var all = M.list(), on = all.filter(function (m) { return m.enabled; });
    subEl.textContent = '  ' + on.length + ' of ' + all.length + ' modules on';
    if (on.length) {
      subEl.appendChild(h('button', { class: 'chip', style: 'margin-left:10px;padding:2px 9px;font-size:11px', text: 'Turn all ' + on.length + ' off', onclick: function () { M.disableAll(); M.notify('Panic', 'All modules turned off', 'off'); render(); } }));
    }
    addExtras('Home');
    var keep = function (m) { return m && !(state.enabledOnly && !m.enabled); };
    section('Quick start');
    STARTER.map(function (id) { return M.get(id); }).filter(keep).forEach(function (m) { gridEl.appendChild(card(m, { showCat: true })); });
    STARTER_PAGES.forEach(function (p) {
      if (categoryList().indexOf(p[0]) === -1) return;
      gridEl.appendChild(pageCard(p[0], p[1]));
    });
    var f = modsFor('Favorites');
    section('Favorites', f.length ? '' : 'Click ☆ on any module to pin it here.');
    f.forEach(function (m) { gridEl.appendChild(card(m, { showCat: true })); });
    var r = modsFor('Recent').slice(0, 8);
    section('Recent', r.length ? '' : 'Modules you turn on or run show up here.');
    r.forEach(function (m) { gridEl.appendChild(card(m, { showCat: true })); });
  }

  function renderPage() {
    titleEl.textContent = state.page === 'All' ? 'All modules' : state.page;
    var list = modsFor(state.page);
    subEl.textContent = '  ' + list.length + ' module' + (list.length === 1 ? '' : 's');
    var onHere = list.filter(function (m) { return m.enabled; });
    if (onHere.length) {
      subEl.appendChild(h('button', { class: 'chip', style: 'margin-left:10px;padding:2px 9px;font-size:11px', text: 'Turn all ' + onHere.length + ' off', onclick: function () { onHere.forEach(function (m) { M.disable(m.id, { silent: true }); }); M.notify(state.page, 'Turned ' + onHere.length + ' off', 'off'); render(); } }));
    }
    addExtras(state.page);
    if (!list.length && !(extras[state.page] && extras[state.page].length)) {
      var emptyText = state.enabledOnly ? 'Nothing enabled here yet.' :
        state.page === 'Favorites' ? 'No favorites yet.<br>Click the ☆ on any module to pin it here.' : state.page === 'Recent' ? 'Modules you turn on or run show up here.' : 'No modules in this category.';
      gridEl.appendChild(h('div', { class: 'empty', html: emptyText }));
    }
    list.forEach(function (m) { gridEl.appendChild(card(m, { showCat: state.page === 'All' || state.page === 'Favorites' || state.page === 'Recent' })); });
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function card(m, opt) {
    opt = opt || {};
    var c = h('div', { class: 'card' + (m.enabled ? ' en' : '') + (state.selected === m.id ? ' sel' : ''), tabindex: '0', 'data-id': m.id });
    var control;
    if (m.kind === 'action') {
      control = h('button', { class: 'run', text: 'Run', onclick: function (e) { e.stopPropagation(); M.run(m.id); } });
    } else {
      control = h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', 'aria-label': 'Toggle ' + m.name,
        onclick: function (e) { e.stopPropagation(); M.toggle(m.id); } });
    }
    var star = h('button', { class: 'star' + (favs()[m.id] ? ' on' : ''), title: favs()[m.id] ? 'Remove from favorites' : 'Add to favorites', text: favs()[m.id] ? '★' : '☆',
      onclick: function (e) { e.stopPropagation(); toggleFav(m.id); } });
    c.appendChild(h('div', { class: 'hd' }, [h('div', { class: 'nm', text: m.name }), star, control]));
    c.appendChild(h('div', { class: 'ds', text: m.description, title: m.description }));
    var ft = h('div', { class: 'ft' });
    if (m.keybind) ft.appendChild(h('span', { class: 'kbd', text: keyName(m.keybind) + (m.bindMode === 'hold' ? ' (hold)' : '') }));
    if (opt.hit) ft.appendChild(h('span', { class: 'match', text: '⚙ ' + opt.hit }));
    else if (opt.showCat) ft.appendChild(h('span', { class: 'tag', text: m.category }));
    if (Object.keys(m.settings).length) {
      ft.appendChild(h('button', { class: 'gear', html: icon('Settings', 15), title: 'Settings', 'aria-label': m.name + ' settings', onclick: function (e) { e.stopPropagation(); select(m.id, true); } }));
    }
    c.appendChild(ft);
    if (m.error) c.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));
    c.addEventListener('click', function () { select(m.id); });
    c.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') select(m.id);
      if (e.key === ' ') { e.preventDefault(); activate(m); }
    });
    return c;
  }

  /** A card that opens a page (e.g. Skins) instead of a module. */
  function pageCard(page, desc) {
    var c = h('div', { class: 'card link', tabindex: '0' });
    c.appendChild(h('div', { class: 'hd' }, [h('div', { class: 'nm', text: page }), h('button', { class: 'run', text: 'Open', onclick: function (e) { e.stopPropagation(); go(page); } })]));
    c.appendChild(h('div', { class: 'ds', text: desc }));
    c.appendChild(h('div', { class: 'ft' }, [h('span', { class: 'tag', text: 'Page' })]));
    c.addEventListener('click', function () { go(page); });
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(page); });
    return c;
  }

  function toggleFav(id) {
    if (favs()[id]) delete favs()[id]; else favs()[id] = true;
    M._save(); render();
  }

  function select(id, open) {
    state.selected = state.selected === id && !open ? null : id;
    render();
  }

  function renderDetail() {
    var m = state.selected && M.get(state.selected);
    detailEl.classList.toggle('open', !!m);
    if (!m) return; // keep the old content so the panel can slide out
    var top = detailEl.getAttribute('data-id') === m.id ? detailEl.scrollTop : 0;
    detailEl.setAttribute('data-id', m.id);
    detailEl.textContent = '';
    var dp = h('div', { class: 'dp' });
    var ctrl = m.kind === 'action'
      ? h('button', { class: 'run', text: 'Run', onclick: function () { M.run(m.id); } })
      : h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', onclick: function () { M.toggle(m.id); } });
    var closeX = h('button', { class: 'iconbtn', title: 'Close panel (Esc)', style: 'width:28px;height:28px', onclick: function () { state.selected = null; render(); } });
    closeX.innerHTML = icon('Close', 14);
    dp.appendChild(h('div', { class: 'dp-hd' }, [
      h('div', { style: 'flex:1;min-width:0' }, [h('h3', { text: m.name }), h('p', { text: m.description })]),
      h('button', { class: 'star' + (favs()[m.id] ? ' on' : ''), title: 'Favorite', text: favs()[m.id] ? '★' : '☆', onclick: function () { toggleFav(m.id); } }),
      ctrl, closeX
    ]));
    if (m.error) dp.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));

    // keybind section
    var kb = h('div', { class: 'sect' }, [h('h4', { text: 'Keybind' })]);
    kb.appendChild(h('div', { class: 'row' }, [
      h('div', { class: 'lb', html: m.kind === 'action' ? 'Run with key<small>Backspace clears · Esc cancels</small>' : 'Toggle with key<small>Backspace clears · Esc cancels</small>' }),
      keyButton(m.keybind, function (code) { M.setKeybind(m.id, code); })
    ]));
    if (m.kind === 'toggle') {
      kb.appendChild(h('div', { class: 'row' }, [
        h('div', { class: 'lb', html: 'Bind mode<small>Hold = on only while the key is held</small>' }),
        seg(['toggle', 'hold'], m.bindMode, function (v) { M.setBindMode(m.id, v); }, { toggle: 'Toggle', hold: 'Hold' })
      ]));
    }
    dp.appendChild(kb);

    // settings, grouped
    var keys = Object.keys(m.settings);
    if (keys.length) {
      var groups = {};
      var orderG = [];
      keys.forEach(function (k) {
        var g = m.settings[k].group || 'Settings';
        if (!groups[g]) { groups[g] = []; orderG.push(g); }
        groups[g].push(m.settings[k]);
      });
      orderG.forEach(function (g) {
        var sect = h('div', { class: 'sect' }, [h('h4', { text: g })]);
        var any = false;
        groups[g].forEach(function (s) {
          if (s.showIf && !M.getSetting(m.id, s.showIf)) return;
          sect.appendChild(settingRow(m, s)); any = true;
        });
        if (any) dp.appendChild(sect);
      });
      dp.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: 'Reset all settings', onclick: function () { M.resetSettings(m.id); render(); } })
      ]));
    }
    detailEl.appendChild(dp);
    detailEl.scrollTop = top;
  }

  function seg(values, current, onPick, labels) {
    var wrap = h('div', { class: 'seg' });
    values.forEach(function (v) {
      var val = typeof v === 'object' ? v.value : v;
      var lab = typeof v === 'object' ? v.label : (labels && labels[v]) || v;
      wrap.appendChild(h('button', { class: String(val) === String(current) ? 'on' : '', text: lab, onclick: function () { onPick(val); } }));
    });
    return wrap;
  }

  var listening = null;
  function keyButton(code, onSet) {
    var b = h('button', { class: 'keybtn', text: keyName(code) });
    b.addEventListener('click', function () {
      if (listening) return;
      listening = b;
      b.classList.add('listen');
      b.textContent = 'Press a key…';
      M.pauseKeybinds(true);
      var handler = function (e) {
        e.preventDefault(); e.stopPropagation();
        global.removeEventListener('keydown', handler, true);
        listening = null;
        b.classList.remove('listen');
        if (e.code === 'Escape') { b.textContent = keyName(code); return; }
        var next = (e.code === 'Backspace' || e.code === 'Delete') ? '' : e.code;
        if (next === cfg('menuKey') && onSet !== setMenuKey) { M.notify('Keybind', 'That key opens the menu. Pick another.', 'error'); b.textContent = keyName(code); return; }
        code = next;
        b.textContent = keyName(code);
        onSet(code);
      };
      global.addEventListener('keydown', handler, true);
    });
    return b;
  }

  function sameValue(a, b) {
    if (typeof b === 'number') return Number(a) === b;
    if (typeof b === 'string' && typeof a === 'string') return a.toLowerCase() === b.toLowerCase();
    return a === b || String(a) === String(b);
  }

  /** ↺ button: puts one setting back to its default. Bright only when changed. */
  function resetButton(m, s, v) {
    var b = h('button', { class: 'rst', text: '↺', title: 'Reset to default (' + (s.type === 'slider' || s.type === 'number' ? fmt(s.default, s) : s.type === 'key' ? keyName(s.default) : String(s.default)) + ')',
      'aria-label': 'Reset ' + s.label, onclick: function (e) {
        e.stopPropagation();
        M.setSetting(m.id, s.key, s.default); // tells the module
        // Forget the saved value so a future default change applies.
        var saved = store.settings[m.id];
        if (saved) { delete saved[s.key]; if (!Object.keys(saved).length) delete store.settings[m.id]; M._save(); }
        render();
      } });
    b.sync = function (val) { b.classList.toggle('dirty', !sameValue(val, s.default)); };
    b.sync(v);
    return b;
  }

  function settingRow(m, s) {
    var v = M.getSetting(m.id, s.key);
    var canReset = s.type !== 'button' && s.default !== undefined;
    var rst = canReset ? resetButton(m, s, v) : null;
    var set = function (val) { M.setSetting(m.id, s.key, val); if (rst) rst.sync(M.getSetting(m.id, s.key)); };
    var help = function () { return s.description ? h('span', { class: 'help', text: s.description, title: s.description }) : null; };
    var lb = h('div', { class: 'lb' }, [h('span', { text: s.label }), help()]);
    var row = function (control) { return h('div', { class: 'row' }, [lb, control, rst]); };
    switch (s.type) {
      case 'toggle':
        return row(h('button', { class: 'sw' + (v ? ' on' : ''), role: 'switch', 'aria-checked': v ? 'true' : 'false', 'aria-label': s.label, onclick: function () { set(!v); render(); } }));
      case 'slider':
      case 'number': {
        if (s.type === 'number' && (typeof s.min !== 'number' || typeof s.max !== 'number')) {
          return row(h('div', { class: 'color' }, [h('input', { class: 'inp', style: 'width:110px', type: 'number', value: v, step: s.step || 'any', onchange: function (e) { set(e.target.value); } }), s.unit ? h('span', { class: 'unit', text: s.unit }) : null]));
        }
        var valEl = h('span', { class: 'val', text: fmt(v, s) });
        var r = h('input', { type: 'range', min: s.min, max: s.max, step: s.step || 1, value: v, 'aria-label': s.label });
        var pct = function (x) { r.style.setProperty('--p', ((x - s.min) / (s.max - s.min) * 100) + '%'); };
        pct(v);
        r.addEventListener('input', function () { pct(Number(r.value)); valEl.textContent = fmt(Number(r.value), s); set(r.value); });
        return h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { class: 'grow', text: s.label }), valEl, rst]), r, help()]);
      }
      case 'select': {
        var opts = s.options.map(function (o) { return typeof o === 'object' ? o : { value: o, label: o }; });
        if (opts.length <= 4) {
          return h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { class: 'grow', text: s.label }), rst]), seg(opts, v, function (val) { set(val); render(); }), help()]);
        }
        return row(h('select', { class: 'inp', onchange: function (e) { set(e.target.value); } }, opts.map(function (o) {
          return h('option', { value: o.value, selected: String(o.value) === String(v), text: o.label });
        })));
      }
      case 'color': {
        var code = h('code', { text: v });
        return row(h('div', { class: 'color' }, [code, h('input', { type: 'color', value: v || '#ffffff', 'aria-label': s.label, oninput: function (e) { code.textContent = e.target.value; set(e.target.value); } })]));
      }
      case 'key':
        return row(keyButton(v, set));
      case 'button':
        return row(h('button', { class: 'btn', text: s.default || 'Run', onclick: function () { M.clickSettingButton(m.id, s.key); render(); } }));
      default:
        return row(h('input', { class: 'inp', type: 'text', value: v == null ? '' : v, 'aria-label': s.label, onchange: function (e) { set(e.target.value); } }));
    }
  }

  function fmt(v, s) {
    var n = Number(v);
    var step = s.step || 1;
    var dec = step < 1 ? Math.min(3, String(step).split('.')[1].length) : 0;
    return n.toFixed(dec) + (s.unit || '');
  }

  // ---------------------------------------------------------------------------
  // Keybinds page
  // ---------------------------------------------------------------------------
  var GAME_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, Space: 1 };
  var kbState = { q: '', boundOnly: false };
  function renderKeybinds() {
    titleEl.textContent = 'Keybinds';
    var all = M.list();
    var count = {};
    all.forEach(function (m) { if (m.keybind) count[m.keybind] = (count[m.keybind] || 0) + 1; });
    var conflicts = Object.keys(count).filter(function (k) { return count[k] > 1; });
    subEl.textContent = '  ' + all.filter(function (m) { return m.keybind; }).length + ' keys bound' + (conflicts.length ? ' · ' + conflicts.length + ' clash' + (conflicts.length > 1 ? 'es' : '') : '');
    detailEl.classList.remove('open');
    var page = h('div', { class: 'page', style: 'grid-template-columns:1fr' });
    var q = h('input', { class: 'inp', style: 'width:220px', placeholder: 'Filter…', value: kbState.q, oninput: function (e) { kbState.q = e.target.value.toLowerCase(); renderKeybinds(); var again = bodyEl.querySelector('input.inp'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } } });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Controls' }),
      h('div', { class: 'row' }, [h('div', { class: 'lb', html: 'Menu key<small>Opens and closes OvO Client</small>' }), keyButton(cfg('menuKey'), setMenuKey)]),
      h('div', { class: 'hint', html: 'Dashed border = two modules share a key. Dotted border = the game also uses that key (moving or jumping). Backspace clears a key, Esc cancels.' }),
      h('div', { class: 'btns' }, [
        q,
        h('button', { class: 'chip' + (kbState.boundOnly ? ' on' : ''), text: 'Only bound keys', onclick: function () { kbState.boundOnly = !kbState.boundOnly; renderKeybinds(); } }),
        h('button', { class: 'btn', text: 'Reset to defaults', onclick: function () { if (global.confirm('Put every keybind back to its default?')) { M.resetKeybinds(); M.notify('Keybinds', 'Back to defaults', 'info'); } } }),
        h('button', { class: 'btn bad', text: 'Clear all', onclick: function () { if (global.confirm('Remove every keybind?')) { M.clearKeybinds(); M.notify('Keybinds', 'All cleared', 'info'); } } })
      ])
    ]));
    var table = h('div', { class: 'kbtable' });
    categoryList().forEach(function (cat) {
      var rows = all.filter(function (m) {
        return m.category === cat && (!kbState.boundOnly || m.keybind) && (!kbState.q || (m.name + ' ' + keyName(m.keybind)).toLowerCase().indexOf(kbState.q) !== -1);
      });
      if (!rows.length) return;
      table.appendChild(h('div', { class: 'kbcat', text: cat }));
      rows.forEach(function (m) {
        var cls = 'kbrow' + (m.keybind && count[m.keybind] > 1 ? ' conflict' : m.keybind && GAME_KEYS[m.keybind] ? ' game' : '');
        var mode = m.kind === 'toggle'
          ? seg(['toggle', 'hold'], m.bindMode, function (v) { M.setBindMode(m.id, v); }, { toggle: 'Toggle', hold: 'Hold' })
          : h('span', { class: 'tag act', text: 'Action' });
        table.appendChild(h('div', { class: cls }, [
          h('div', { class: 'nm2', html: escapeHtml(m.name) + (m.keybind && count[m.keybind] > 1 ? '<small style="color:var(--text);text-decoration:underline">Same key as another module</small>' : m.keybind && GAME_KEYS[m.keybind] ? '<small style="color:var(--text);font-style:italic">The game uses this key too</small>' : '') }),
          keyButton(m.keybind, function (code) { M.setKeybind(m.id, code); }),
          mode,
          h('button', { class: 'iconbtn', style: 'width:26px;height:26px', title: 'Clear', html: icon('Close', 12), onclick: function () { M.setKeybind(m.id, ''); } })
        ]));
      });
    });
    page.appendChild(table);
    if (bodyEl.firstChild !== page) bodyEl.replaceChild(page, bodyEl.firstChild);
  }

  // ---------------------------------------------------------------------------
  // Page panels other files can add (Skins gallery, custom maps…)
  // ---------------------------------------------------------------------------
  var extras = {};
  function addExtra(page, fn) { (extras[page] = extras[page] || []).push(fn); queueRender(); }

  // ---------------------------------------------------------------------------
  // Client settings page
  // ---------------------------------------------------------------------------
  function setMenuKey(code) { if (code) setCfg('menuKey', code); }

  function renderSettings() {
    titleEl.textContent = 'Client Settings';
    subEl.textContent = '';
    detailEl.classList.remove('open');
    var page = h('div', { class: 'page' });

    function cRow(label, desc, control) {
      var lb = h('div', { class: 'lb', text: label });
      if (desc) lb.appendChild(h('small', { text: desc }));
      return h('div', { class: 'row' }, [lb, control]);
    }
    function cSw(k) { var on = !!cfg(k); return h('button', { class: 'sw' + (on ? ' on' : ''), onclick: function () { setCfg(k, !on); render(); } }); }
    function cSlider(label, k, min, max, step, unit) {
      var v = cfg(k);
      var valEl = h('span', { class: 'val', text: Number(v).toFixed(step < 1 ? 2 : 0) + (unit || '') });
      var r = h('input', { type: 'range', min: min, max: max, step: step, value: v });
      var pct = function (x) { r.style.setProperty('--p', ((x - min) / (max - min) * 100) + '%'); };
      pct(v);
      r.addEventListener('input', function () { pct(Number(r.value)); valEl.textContent = Number(r.value).toFixed(step < 1 ? 2 : 0) + (unit || ''); setCfg(k, Number(r.value)); });
      return h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: label }), valEl]), r]);
    }
    function cColor(label, k) {
      return cRow(label, '', h('div', { class: 'color' }, [h('input', { type: 'color', value: cfg(k), oninput: function (e) { setCfg(k, e.target.value); } })]));
    }

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Theme' }),
      cSlider('Menu size', 'guiScale', 0.75, 1.25, 0.05, '×'),
      cSlider('Background dim', 'dim', 0, 0.85, 0.05),
      cRow('Animations', '', cSw('animations'))
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Controls' }),
      cRow('Menu key', 'Opens and closes this menu', keyButton(cfg('menuKey'), setMenuKey)),
      cRow('Hide the site’s mod menu', 'Hides OvO Mod Hub’s own menu button', cSw('hideSiteMenu')),
      cRow('Notifications', 'Pop-ups when modules turn on/off', cSw('toasts')),
      h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: 'Notification position' })]),
        seg(['top-left', 'top-right', 'bottom-left', 'bottom-right'], cfg('toastPos'), function (v) { setCfg('toastPos', v); render(); }, { 'top-left': '↖', 'top-right': '↗', 'bottom-left': '↙', 'bottom-right': '↘' })]),
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn bad', text: 'Panic: turn everything off', onclick: function () { M.disableAll(); M.notify('Panic', 'All modules turned off', 'off'); render(); } })
      ])
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'HUD' }),
      cSlider('HUD size', 'hudScale', 0.6, 1.6, 0.05, '×'),
      cSlider('HUD background', 'hudOpacity', 0, 1, 0.02),
      cSlider('HUD corner radius', 'hudRadius', 0, 18, 1, 'px'),
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn pri', text: 'Edit HUD layout', onclick: startHudEdit }),
        h('button', { class: 'btn', text: 'Reset HUD positions', onclick: function () { store.hud = {}; M._save(); reloadHud(); M.notify('HUD', 'Positions reset', 'info'); } })
      ])
    ]));

    var cfgBox = h('textarea', { class: 'inp', placeholder: 'Paste a config here to import it…' });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Config' }),
      h('div', { class: 'hint', text: 'Copy your setup (modules, settings, keybinds, theme) to share it or move it to another browser.' }),
      cfgBox,
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: 'Export', onclick: function () {
          cfgBox.value = M.exportConfig();
          cfgBox.select();
          try { navigator.clipboard.writeText(cfgBox.value); M.notify('Config', 'Copied to clipboard', 'info'); } catch (e) { /* ignore */ }
        } }),
        h('button', { class: 'btn', text: 'Import', onclick: function () {
          try { M.importConfig(cfgBox.value); applyTheme(); M.notify('Config', 'Imported', 'info'); render(); } catch (e) { M.notify('Config', e.message, 'error'); }
        } }),
        h('button', { class: 'btn bad', text: 'Reset everything', onclick: function () {
          if (!global.confirm('Reset all modules, keybinds and theme to defaults?')) return;
          M.resetAll(); applyTheme(); M.notify('Config', 'Everything reset', 'info'); render();
        } })
      ])
    ]));

    var urlInput = h('input', { class: 'inp', style: 'width:100%', placeholder: 'https://…/my-mod.js' });
    var extra = h('div', { class: 'col' });
    M.extraMods.forEach(function (u) {
      extra.appendChild(h('div', { class: 'row' }, [h('div', { class: 'lb', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: u, title: u }),
        h('button', { class: 'btn', text: 'Remove', onclick: function () { M.forgetModUrl(u); M.notify('Mods', 'Removed. Reload to unload it.', 'info'); render(); } })]));
    });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Add a mod from a link' }),
      urlInput,
      h('div', { class: 'btns' }, [h('button', { class: 'btn pri', text: 'Add mod', onclick: function () {
        var u = urlInput.value.trim();
        if (!/^https?:\/\/.+\.js(\?.*)?$/i.test(u)) { M.notify('Mods', 'That doesn’t look like a .js link', 'error'); return; }
        M.loadModFromUrl(u, { remember: true }).then(function () { M.notify('Mods', 'Added', 'info'); render(); }, function (e) { M.notify('Mods', e.message, 'error'); });
      } })]),
      extra
    ]));

    var PROFILE_KEY = 'ovoModLoader:profiles';
    var profiles = {};
    try { profiles = JSON.parse(global.localStorage.getItem(PROFILE_KEY)) || {}; } catch (e) { profiles = {}; }
    function saveProfiles() { try { global.localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); } catch (e) { M.notify('Profiles', 'Could not save', 'error'); } }
    var pname = h('input', { class: 'inp', style: 'flex:1', placeholder: 'Profile name (e.g. Speedrun, Chill)' });
    var plist = h('div', { class: 'col' });
    Object.keys(profiles).sort().forEach(function (name) {
      plist.appendChild(h('div', { class: 'listrow' }, [
        h('div', { class: 'grow' }, [h('b', { text: name })]),
        h('button', { class: 'btn pri', text: 'Load', onclick: function () { try { M.importConfig(profiles[name]); applyTheme(); M.notify('Profile', name + ' loaded', 'info'); render(); } catch (e) { M.notify('Profile', e.message, 'error'); } } }),
        h('button', { class: 'btn bad', text: 'Delete', onclick: function () { delete profiles[name]; saveProfiles(); render(); } })
      ]));
    });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Profiles' }),
      h('div', { class: 'hint', text: 'Save your whole setup (modules, settings, keybinds, theme) under a name and switch between setups in one click.' }),
      h('div', { class: 'row' }, [pname, h('button', { class: 'btn pri', text: 'Save current', onclick: function () {
        var n = pname.value.trim(); if (!n) return M.notify('Profiles', 'Type a name first', 'error');
        profiles[n] = M.exportConfig(); saveProfiles(); M.notify('Profile', n + ' saved', 'info'); render();
      } })]),
      plist
    ]));

    // Panels other files add to Client Settings (e.g. the home screen toggle).
    (extras.Settings || []).forEach(function (fn) {
      var box = h('div', { class: 'sect' });
      try { fn(box, ui); } catch (e) { console.error('[OvO Client] settings panel failed', e); }
      page.appendChild(box);
    });

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: "What's new in " + M.version }),
      h('div', { class: 'hint', html: CHANGELOG.map(function (l) { return '• ' + escapeHtml(l); }).join('<br>') })
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'About' }),
      h('div', { class: 'hint', html: 'OvO Client · Mod Loader ' + M.version + ' · ' + M.list().length + ' modules<br>Game version: ' + escapeHtml(M.game.version || 'unknown') + '<br>Fan-made. Not affiliated with Dedra Games.' })
    ]));

    if (bodyEl.firstChild !== page) bodyEl.replaceChild(page, bodyEl.firstChild);
  }

  // ---------------------------------------------------------------------------
  // HUD editor
  // ---------------------------------------------------------------------------
  function startHudEdit() {
    setOpen(false);
    M.hudLayer().classList.add('editing');
    editbar.classList.add('show');
    root.classList.add('hidefab');
    var any = M.list().some(function (m) { return m.enabled && m.category === 'HUD'; });
    if (!any) M.notify('HUD', 'Turn on some HUD modules first to see them here.', 'info');
  }
  function stopHudEdit() {
    M.hudLayer().classList.remove('editing');
    editbar.classList.remove('show');
    root.classList.remove('hidefab');
  }
  function reloadHud() {
    M.list().forEach(function (m) {
      if (m.enabled && m.category === 'HUD') { M.disable(m.id, { silent: true }); M.enable(m.id, { silent: true }); }
    });
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------
  function toast(title, text, kind) {
    if (!cfg('toasts') || !toastsEl) return;
    var t = h('div', { class: 'toast ' + (kind || 'info') }, [h('div', { class: 'dot' }), h('div', null, [h('b', { text: title }), text ? h('span', { text: text }) : null]), h('i')]);
    toastsEl.appendChild(t);
    while (toastsEl.children.length > 5) toastsEl.removeChild(toastsEl.firstChild);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 260); }, 2400);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  global.addEventListener('keydown', function (e) {
    if (listening) return;
    if (e.code === cfg('menuKey') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (M.hudLayer().classList.contains('editing')) stopHudEdit();
      setOpen(!state.open);
    } else if (e.code === 'Escape' && state.open) {
      e.stopPropagation();
      if (state.selected) { state.selected = null; render(); }
      else if (state.query) { searchInput.value = ''; state.query = ''; render(); }
      else setOpen(false);
    } else if (state.open && (e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
      e.preventDefault(); searchInput.focus(); searchInput.select();
    }
  }, true);

  var renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    global.requestAnimationFrame(function () { renderQueued = false; render(); });
  }
  M.on('modRegistered', queueRender);
  M.on('modChanged', queueRender);
  M.on('keybindChanged', queueRender);
  M.on('configLoaded', function () { applyTheme(); queueRender(); });
  function pushRecent(id) { var r = recent(); var i = r.indexOf(id); if (i >= 0) r.splice(i, 1); r.unshift(id); r.length = Math.min(r.length, 12); M._save(); }
  M.on('modToggled', function (m) { if (m.enabled) pushRecent(m.id); toast(m.name, m.enabled ? 'Enabled' : 'Disabled', m.enabled ? 'on' : 'off'); });
  M.on('modRan', function (m) { pushRecent(m.id); });
  M.on('notify', function (n) { toast(n.title, n.text, n.kind); });

  var ui = { h: h, icon: icon, keyName: keyName, seg: seg, keyButton: keyButton, toast: toast, render: function () { queueRender(); }, escape: escapeHtml };
  M.client = {
    open: function () { setOpen(true); },
    close: function () { setOpen(false); },
    /** Open the menu on a page: 'Home', a category ('Skins', 'Maps', 'Items', 'Multiplayer'…), 'All', 'Favorites', 'Recent', 'Keybinds' or 'Settings'. */
    openPage: function (page) { setOpen(true, page || 'Home'); },
    isOpen: function () { return state.open; },
    render: render, toast: toast, go: go, addExtra: addExtra, ui: ui
  };
  setTimeout(function () {
    if (store.client.lastVersion !== M.version) {
      var first = !store.client.lastVersion;
      store.client.lastVersion = M.version; M._save();
      toast(first ? 'Welcome to OvO Client ' + M.version : 'Updated to ' + M.version, first ? 'Press ' + keyName(cfg('menuKey')) + ' to open the menu' : "See what's new in Client Settings", 'info');
    }
  }, 1500);
  M.menu = M.client; // backward compatibility

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})(window);

})();

// ----- mods/movement.js -----
;(function(){
// OvO Client - Movement modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Movement';
  function beforeTick(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function plat() { return O() && O().platform(); }
  function dt() { var rt = O().rt(); return rt ? (rt.dt || 0) : 0; }

  M.register({
    id: 'speed', name: 'Speed', category: CAT,
    description: 'Run faster (or slower), with a separate multiplier for mid-air.',
    settings: {
      ground: { type: 'slider', label: 'Ground speed', default: 1.6, min: 0.25, max: 5, step: 0.05, unit: '×' },
      air: { type: 'slider', label: 'Air speed', default: 1.6, min: 0.25, max: 5, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var p = plat(); if (!p) return;
        O().scale(p, 'maxspeed', O().onFloor() ? ctx.get('ground') : ctx.get('air'));
      });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'maxspeed'); }
  });

  M.register({
    id: 'jump', name: 'Jump Boost', category: CAT,
    description: 'Jump higher (or lower).',
    settings: { power: { type: 'slider', label: 'Jump power', default: 1.35, min: 0.3, max: 4, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var p = plat(); if (p) O().scale(p, 'jumpStrength', ctx.get('power')); });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'jumpStrength'); }
  });

  M.register({
    id: 'gravity', name: 'Gravity', category: CAT,
    description: 'Change how hard gravity pulls you. 0.3 feels like the moon.',
    settings: { amount: { type: 'slider', label: 'Gravity', default: 0.55, min: 0, max: 3, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var p = plat(); if (p) O().scale(p, 'g', ctx.get('amount')); });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'g'); }
  });

  M.register({
    id: 'noclip', name: 'Noclip', category: CAT, keybind: 'KeyN',
    description: 'Fly freely through walls and floors with the arrow keys / WASD.',
    settings: {
      speed: { type: 'slider', label: 'Speed', default: 700, min: 100, max: 3000, step: 50, unit: ' px/s' },
      fast: { type: 'slider', label: 'Speed while holding Shift', default: 2.5, min: 1, max: 6, step: 0.25, unit: '×' },
      safe: { type: 'toggle', label: 'Ignore spikes and rockets', default: true }
    },
    onEnable: function (ctx) {
      O().lockHazards('noclip', ctx.get('safe'));
      beforeTick(ctx, function () {
        var o = O(), p = o.player(), b = o.platform();
        if (!p || !b) return;
        b.enabled = false;
        b.dx = 0; b.dy = 0;
        var push = o.behavior(p, 'PushOutSolid'); if (push) push.enabled = false;
        var d = dt(); if (!d) return;
        var sp = ctx.get('speed') * (o.down('ShiftLeft', 'ShiftRight') ? ctx.get('fast') : 1);
        var ix = o.inputX(), iy = (o.down('ArrowDown', 'KeyS') ? 1 : 0) - (o.down('ArrowUp', 'KeyW', 'Space') ? 1 : 0);
        if (ix || iy) o.setPos(p, p.x + ix * sp * d, p.y + iy * sp * d);
      });
    },
    onSettingChange: function (ctx, key) { if (key === 'safe') O().lockHazards('noclip', ctx.get('safe')); },
    onDisable: function () {
      var o = O(); o.lockHazards('noclip', false);
      var p = o.player(), b = o.platform();
      if (b) { b.enabled = true; b.dx = 0; b.dy = 0; }
      var push = o.behavior(p, 'PushOutSolid'); if (push) push.enabled = true;
    }
  });

  M.register({
    id: 'fly', name: 'Fly', category: CAT, keybind: 'KeyF',
    description: 'Float with no gravity. Walls still stop you (use Noclip to pass through).',
    settings: { speed: { type: 'slider', label: 'Vertical speed', default: 450, min: 100, max: 2000, step: 25, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        o.override(b, 'g', 0);
        var iy = o.inputY();
        b.dy = iy * ctx.get('speed');
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'g'); b.dy = 0; } }
  });

  M.register({
    id: 'air-jump', name: 'Air Jump', category: CAT,
    description: 'Jump again in mid-air. Set a limit or go infinite.',
    settings: {
      limit: { type: 'slider', label: 'Air jumps (0 = infinite)', default: 0, min: 0, max: 10, step: 1 },
      power: { type: 'slider', label: 'Air jump power', default: 1, min: 0.3, max: 2.5, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      var used = 0;
      beforeTick(ctx, function () { if (O().onFloor()) used = 0; });
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || ['ArrowUp', 'KeyW', 'Space'].indexOf(e.code) === -1) return;
        var o = O(), b = o.platform();
        if (!b || !b.enabled || o.onFloor()) return;
        var lim = ctx.get('limit');
        if (lim && used >= lim) return;
        used++;
        b.dy = -Math.abs(b.jumpStrength) * ctx.get('power');
      }, true);
    }
  });

  M.register({
    id: 'glide', name: 'Glide', category: CAT,
    description: 'Hold jump while falling to drift down slowly.',
    settings: { fall: { type: 'slider', label: 'Glide fall speed', default: 120, min: 0, max: 600, step: 10, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform();
        if (b && !o.onFloor() && o.jumpHeld() && b.dy > ctx.get('fall')) b.dy = ctx.get('fall');
      });
    }
  });

  // Dash: short burst in the direction you're moving.
  var dashUntil = 0, dashDir = 1, dashHooked = false, dashPower = 1400, dashLift = true;
  M.register({
    id: 'dash', name: 'Dash', category: CAT, kind: 'action', keybind: 'KeyQ',
    description: 'Burst forward in the direction you are moving.',
    settings: {
      power: { type: 'slider', label: 'Dash speed', default: 1400, min: 400, max: 4000, step: 50, unit: ' px/s' },
      time: { type: 'slider', label: 'Dash length', default: 0.15, min: 0.05, max: 0.6, step: 0.01, unit: ' s' },
      lift: { type: 'toggle', label: 'Cancel falling while dashing', default: true }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform();
      if (!b) return;
      dashDir = o.inputX() || (b.dx < 0 ? -1 : 1);
      dashPower = ctx.get('power');
      dashUntil = performance.now() + ctx.get('time') * 1000;
      dashLift = !!ctx.get('lift');
      if (!dashHooked) {
        dashHooked = true;
        o.onBeforeTick(function () {
          var bb = O().platform(); if (!bb) return;
          if (performance.now() < dashUntil) {
            O().override(bb, 'maxspeed', dashPower);
            bb.dx = dashDir * dashPower;
            if (dashLift && bb.dy > 0) bb.dy = 0;
          } else {
            O().unset(bb, 'maxspeed');
          }
        });
      }
    }
  });

  M.register({
    id: 'air-brake', name: 'Air Brake', category: CAT, kind: 'action', keybind: '',
    description: 'Instantly stop all movement.',
    onRun: function () { var b = plat(); if (b) { b.dx = 0; b.dy = 0; } }
  });

  M.register({
    id: 'auto-jump', name: 'Auto Jump', category: CAT,
    description: 'Jumps the moment you land (bunny hop).',
    settings: { mode: { type: 'select', label: 'When', default: 'hold', options: [{ value: 'hold', label: 'While holding jump' }, { value: 'always', label: 'Always' }] } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform();
        if (b && b.enabled && o.onFloor() && (ctx.get('mode') === 'always' || o.jumpHeld())) b.simjump = true;
      });
    }
  });

  M.register({
    id: 'auto-walk', name: 'Auto Walk', category: CAT,
    description: 'Keeps running without holding a key.',
    settings: { dir: { type: 'select', label: 'Direction', default: 'right', options: [{ value: 'right', label: 'Right →' }, { value: 'left', label: '← Left' }] } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var b = plat(); if (!b) return;
        if (ctx.get('dir') === 'left') b.simleft = true; else b.simright = true;
      });
    }
  });

  M.register({
    id: 'acceleration', name: 'Acceleration', category: CAT,
    description: 'Reach full speed faster (or slower).',
    settings: { mult: { type: 'slider', label: 'Acceleration', default: 3, min: 0.2, max: 10, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().scale(b, 'acc', ctx.get('mult')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'acc'); }
  });

  M.register({
    id: 'ice', name: 'Ice Physics', category: CAT,
    description: 'Slippery floors: you keep sliding after letting go.',
    settings: { grip: { type: 'slider', label: 'Grip', default: 0.12, min: 0.02, max: 1, step: 0.01, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().scale(b, 'dec', ctx.get('grip')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'dec'); }
  });

  M.register({
    id: 'max-fall', name: 'Fall Speed Limit', category: CAT,
    description: 'Cap (or raise) how fast you can fall.',
    settings: { max: { type: 'slider', label: 'Max fall speed', default: 500, min: 50, max: 4000, step: 50, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().override(b, 'maxFall', ctx.get('max')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'maxFall'); }
  });

  M.register({
    id: 'bounce', name: 'Bounce', category: CAT,
    description: 'Bounce back up when you land hard, like a rubber ball.',
    settings: {
      bounciness: { type: 'slider', label: 'Bounciness', default: 0.7, min: 0.1, max: 1.2, step: 0.05 },
      min: { type: 'slider', label: 'Minimum landing speed', default: 350, min: 50, max: 1500, step: 25, unit: ' px/s' }
    },
    onEnable: function (ctx) {
      var lastDy = 0, wasFloor = true;
      beforeTick(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        var fl = o.onFloor();
        if (fl && !wasFloor && lastDy > ctx.get('min')) b.dy = -lastDy * ctx.get('bounciness');
        wasFloor = fl;
        lastDy = b.dy;
      });
    }
  });

  M.register({
    id: 'step-boost', name: 'Speed Burst', category: CAT, keybind: '',
    description: 'A big speed boost while held. Set its keybind to Hold mode.',
    settings: { mult: { type: 'slider', label: 'Burst speed', default: 2.5, min: 1, max: 6, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      if (!M.getKeybind('step-boost')) ctx.notify('Tip: give this a keybind in Hold mode');
      beforeTick(ctx, function () {
        var b = plat(); if (!b) return;
        O().scale(b, 'maxspeed', ctx.get('mult'));
        O().scale(b, 'acc', ctx.get('mult') * 2);
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'maxspeed'); O().unset(b, 'acc'); } }
  });
})();

})();

// ----- mods/player.js -----
;(function(){
// OvO Client - Player modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Player';

  function stop(b) { if (b) { b.dx = 0; b.dy = 0; } }
  function centerOf(inst) {
    if (inst.update_bbox) inst.update_bbox();
    var bb = inst.bbox;
    return bb ? { x: (bb.left + bb.right) / 2, y: (bb.top + bb.bottom) / 2 } : { x: inst.x, y: inst.y };
  }
  function flag() { return O().instances('flag')[0] || null; }
  function tpToFlag() {
    var o = O(), p = o.player(), f = flag();
    if (!p || !f) return false;
    var c = centerOf(f);
    o.setPos(p, c.x, c.y);
    stop(o.platform());
    return true;
  }

  M.register({
    id: 'god-mode', name: 'God Mode', category: CAT, keybind: 'KeyG',
    description: 'Spikes and rockets can’t kill you.',
    onEnable: function () { O().lockHazards('god-mode', true); },
    onDisable: function () { O().lockHazards('god-mode', false); }
  });

  M.register({
    id: 'tp-flag', name: 'Teleport to Finish', category: CAT, kind: 'action', keybind: 'KeyT',
    description: 'Jump straight to the level’s end flag.',
    onRun: function (ctx) { if (!tpToFlag()) ctx.notify('No end flag in this level', 'error'); }
  });

  M.register({
    id: 'click-tp', name: 'Click Teleport', category: CAT,
    description: 'Click anywhere on the game to teleport there.',
    settings: {
      button: { type: 'select', label: 'Mouse button', default: 'right', options: [{ value: 'right', label: 'Right click' }, { value: 'middle', label: 'Middle click' }, { value: 'shift', label: 'Shift + left' }] }
    },
    onEnable: function (ctx) {
      var cv = O().canvas() || document;
      ctx.listen(cv, 'mousedown', function (e) {
        var mode = ctx.get('button');
        var ok = (mode === 'right' && e.button === 2) || (mode === 'middle' && e.button === 1) || (mode === 'shift' && e.button === 0 && e.shiftKey);
        if (!ok) return;
        var o = O(), p = o.player();
        if (!p) return;
        var pos = o.toLayer(p.layer, e.clientX, e.clientY);
        if (!pos) return;
        e.preventDefault(); e.stopPropagation();
        o.setPos(p, pos.x, pos.y);
        stop(o.platform());
      }, true);
      ctx.listen(cv, 'contextmenu', function (e) { if (ctx.get('button') === 'right') e.preventDefault(); }, true);
    }
  });

  M.register({
    id: 'checkpoint', name: 'Checkpoints', category: CAT,
    description: 'Save your position with one key and jump back to it with another. Great for practice.',
    settings: {
      saveKey: { type: 'key', label: 'Save checkpoint key', default: 'KeyC' },
      loadKey: { type: 'key', label: 'Go to checkpoint key', default: 'KeyV' },
      marker: { type: 'toggle', label: 'Show marker', default: true },
      color: { type: 'color', label: 'Marker color', default: '#22d3ee', showIf: 'marker' }
    },
    onEnable: function (ctx) {
      var saved = {};
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat) return;
        var o = O(), p = o.player(), name = o.layoutName();
        if (!p) return;
        if (e.code === ctx.get('saveKey')) {
          saved[name] = { x: p.x, y: p.y };
          ctx.notify('Checkpoint saved');
        } else if (e.code === ctx.get('loadKey')) {
          var s = saved[name];
          if (!s) return ctx.notify('No checkpoint in this level yet', 'error');
          o.setPos(p, s.x, s.y);
          stop(o.platform());
        }
      }, true);
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!ctx.get('marker') || !info.player) return;
        var s = saved[O().layoutName()];
        if (!s) return;
        var pt = O().toScreen(info.player.layer, s.x, s.y);
        if (!pt) return;
        var c = ctx.get('color');
        g.strokeStyle = c; g.fillStyle = O().hexA(c, 0.25); g.lineWidth = 2;
        g.beginPath(); g.moveTo(pt.x, pt.y + 14); g.lineTo(pt.x, pt.y - 26); g.stroke();
        g.beginPath(); g.moveTo(pt.x, pt.y - 26); g.lineTo(pt.x + 18, pt.y - 20); g.lineTo(pt.x, pt.y - 14); g.closePath(); g.fill(); g.stroke();
      }));
    }
  });

  M.register({
    id: 'restart', name: 'Quick Restart', category: CAT, kind: 'action', keybind: '',
    description: 'Restart the current level instantly.',
    onRun: function (ctx) { if (!O().restart()) ctx.notify('Not in a level', 'error'); }
  });

  // Remember where each level starts.
  var spawn = null;
  M.on('levelStart', function () {
    var p = M.ovo && M.ovo.player();
    spawn = p ? { layout: M.ovo.layoutName(), x: p.x, y: p.y } : null;
  });
  M.register({
    id: 'tp-start', name: 'Teleport to Start', category: CAT, kind: 'action', keybind: '',
    description: 'Go back to where the level started, without restarting it.',
    onRun: function (ctx) {
      var o = O(), p = o.player();
      if (!p || !spawn || spawn.layout !== o.layoutName()) return ctx.notify('No start position yet', 'error');
      o.setPos(p, spawn.x, spawn.y);
      stop(o.platform());
    }
  });

  M.register({
    id: 'ghost', name: 'Ghost', category: CAT,
    description: 'Make your character see-through, or fully invisible.',
    settings: { opacity: { type: 'slider', label: 'Visibility', default: 0.35, min: 0, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        var parts = O().playerParts();
        for (var i = 0; i < parts.length; i++) {
          O().base(parts[i], 'opacity');
          parts[i].opacity = ctx.get('opacity');
          if (touched.indexOf(parts[i]) === -1) touched.push(parts[i]);
        }
      }));
      ctx.onCleanup(function () { touched.forEach(function (p) { O().restore(p, 'opacity'); }); O().redraw(); });
    }
  });

  M.register({
    id: 'anti-void', name: 'Anti-Void', category: CAT,
    description: 'Fall off the map and you’re put back on the last solid ground.',
    settings: { drop: { type: 'slider', label: 'Rescue after falling', default: 900, min: 200, max: 4000, step: 50, unit: ' px' } },
    onEnable: function (ctx) {
      var safe = null, layout = '';
      ctx.onCleanup(O().onAfterTick(function (rt) {
        var o = O(), p = o.player();
        if (!p) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); safe = null; }
        if (o.onFloor()) { safe = { x: p.x, y: p.y }; return; }
        var lh = rt.running_layout ? rt.running_layout.height : Infinity;
        if (safe && (p.y > safe.y + ctx.get('drop') || p.y > lh + 100)) {
          o.setPos(p, safe.x, safe.y - 4);
          stop(o.platform());
          ctx.notify('Saved you from the void');
        }
      }));
    }
  });

  M.register({
    id: 'auto-finish', name: 'Auto Finish', category: CAT,
    description: 'Teleports you to the flag a moment after each level starts.',
    settings: { delay: { type: 'slider', label: 'Delay', default: 1, min: 0.1, max: 10, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var timer = null;
      function schedule() {
        clearTimeout(timer);
        timer = setTimeout(tpToFlag, ctx.get('delay') * 1000);
      }
      ctx.on('levelStart', schedule);
      if (O().inLevel()) schedule();
      ctx.onCleanup(function () { clearTimeout(timer); });
    }
  });

  M.register({
    id: 'freeze', name: 'Freeze Player', category: CAT,
    description: 'Hold your character perfectly still in the air.',
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function () {
        var b = O().platform();
        if (b) { b.enabled = false; stop(b); }
      }));
    },
    onDisable: function () { var b = O().platform(); if (b) b.enabled = true; }
  });
})();

})();

// ----- mods/world.js -----
;(function(){
// OvO Client - World modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'World';

  // --- Hitboxes ----------------------------------------------------------------
  var HB = [
    ['player', 'Player', '#3ee08f', true],
    ['spikes', 'Spikes', '#ff4d6d', true],
    ['rockets', 'Rockets & launchers', '#ff9f43', true],
    ['portals', 'Portals', '#b388ff', true],
    ['flag', 'End flag', '#ffd166', true],
    ['coins', 'Coins', '#fde047', true],
    ['jumpboost', 'Jump boosts', '#22d3ee', true],
    ['gravity', 'Gravity zones', '#60a5fa', false],
    ['solids', 'Solid ground & walls', '#94a3b8', false],
    ['jumpthrough', 'Jump-through platforms', '#a3e635', false],
    ['triggers', 'Triggers & no-entry zones', '#f472b6', false]
  ];
  var hbSettings = {};
  HB.forEach(function (g) {
    hbSettings['show_' + g[0]] = { type: 'toggle', label: g[1], default: g[3], group: 'Show' };
  });
  HB.forEach(function (g) {
    hbSettings['color_' + g[0]] = { type: 'color', label: g[1], default: g[2], group: 'Colors', showIf: 'show_' + g[0] };
  });
  hbSettings.fill = { type: 'slider', label: 'Fill opacity', default: 0.18, min: 0, max: 0.8, step: 0.02, group: 'Style' };
  hbSettings.width = { type: 'slider', label: 'Line width', default: 1.6, min: 0.5, max: 5, step: 0.1, unit: 'px', group: 'Style' };
  hbSettings.glow = { type: 'toggle', label: 'Glow', default: true, group: 'Style' };
  hbSettings.labels = { type: 'toggle', label: 'Name labels', default: false, group: 'Style' };
  hbSettings.center = { type: 'toggle', label: 'Center dots', default: false, group: 'Style' };

  M.register({
    id: 'hitboxes', name: 'Hitboxes', category: CAT, keybind: 'KeyH',
    description: 'See the real collision shapes of spikes, players, portals, coins and more.',
    settings: hbSettings,
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var o = O();
        var fillA = ctx.get('fill'), lw = ctx.get('width'), glow = ctx.get('glow'), labels = ctx.get('labels'), dots = ctx.get('center');
        g.font = '600 10px "Segoe UI",system-ui,sans-serif';
        for (var gi = 0; gi < HB.length; gi++) {
          var key = HB[gi][0];
          if (!ctx.get('show_' + key)) continue;
          var color = ctx.get('color_' + key);
          var list = o.instances(key);
          if (glow) { g.shadowColor = color; g.shadowBlur = 8; } else g.shadowBlur = 0;
          for (var i = 0; i < list.length; i++) {
            var inst = list[i];
            if (inst.layer && inst.layer.visible === false) continue;
            var pts = o.outline(inst);
            if (!pts) continue;
            if (pts.every(function (p) { return p.x < -50 || p.y < -50 || p.x > info.width + 50 || p.y > info.height + 50; })) continue;
            o.drawPoly(g, pts, color, fillA ? o.hexA(color, fillA) : null, lw);
            if (dots || labels) {
              var c = o.center(inst);
              if (c && dots) { g.fillStyle = color; g.beginPath(); g.arc(c.x, c.y, 2.5, 0, 6.283); g.fill(); }
              if (c && labels) { g.shadowBlur = 0; g.fillStyle = color; g.textAlign = 'center'; g.fillText(HB[gi][1].replace(/ .*/, ''), c.x, Math.min.apply(null, pts.map(function (p) { return p.y; })) - 4); if (glow) g.shadowBlur = 8; }
            }
          }
        }
      }, 10));
    }
  });

  // --- Coins ---------------------------------------------------------------------
  function playerCenter() {
    var p = O().player();
    if (!p) return null;
    if (p.update_bbox) p.update_bbox();
    var b = p.bbox;
    return b ? { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 } : { x: p.x, y: p.y };
  }

  M.register({
    id: 'coin-magnet', name: 'Coin Magnet', category: CAT,
    description: 'Coins near you fly into your hands.',
    settings: {
      radius: { type: 'slider', label: 'Range', default: 450, min: 50, max: 3000, step: 25, unit: ' px' },
      speed: { type: 'slider', label: 'Pull speed', default: 900, min: 100, max: 5000, step: 50, unit: ' px/s' },
      ring: { type: 'toggle', label: 'Show range', default: true }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) {
        var c = playerCenter(); if (!c) return;
        var r = ctx.get('radius'), step = ctx.get('speed') * (rt.dt || 0.016);
        O().instances('coins').forEach(function (coin) {
          var dx = c.x - coin.x, dy = c.y - coin.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d > r || d < 1) return;
          var k = Math.min(1, step / d);
          O().setPos(coin, coin.x + dx * k, coin.y + dy * k);
        });
      }));
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!ctx.get('ring') || !info.player) return;
        var c = playerCenter(), o = O();
        var a = o.toScreen(info.player.layer, c.x, c.y), b = o.toScreen(info.player.layer, c.x + ctx.get('radius'), c.y);
        if (!a || !b) return;
        g.strokeStyle = 'rgba(253,224,71,.35)'; g.setLineDash([6, 6]); g.lineWidth = 1.5;
        g.beginPath(); g.arc(a.x, a.y, Math.abs(b.x - a.x), 0, 6.283); g.stroke();
      }));
    }
  });

  M.register({
    id: 'collect-coins', name: 'Collect All Coins', category: CAT, kind: 'action', keybind: '',
    description: 'Pulls every coin in the level to you at once.',
    onRun: function (ctx) {
      var c = playerCenter(); if (!c) return;
      var coins = O().instances('coins');
      coins.forEach(function (coin) { O().setPos(coin, c.x, c.y); });
      ctx.notify(coins.length ? 'Grabbed ' + coins.length + ' coin' + (coins.length > 1 ? 's' : '') : 'No coins left here');
    }
  });

  // --- Level navigation ----------------------------------------------------------
  M.register({
    id: 'next-level', name: 'Next Level', category: CAT, kind: 'action', keybind: 'BracketRight',
    description: 'Skip to the next level.',
    onRun: function (ctx) { if (!O().nextLevel()) ctx.notify('No next level from here', 'error'); }
  });
  M.register({
    id: 'prev-level', name: 'Previous Level', category: CAT, kind: 'action', keybind: 'BracketLeft',
    description: 'Go back one level.',
    onRun: function (ctx) { if (!O().prevLevel()) ctx.notify('No previous level from here', 'error'); }
  });
  M.register({
    id: 'level-warp', name: 'Level Warp', category: CAT, kind: 'action', keybind: '',
    description: 'Jump to any level by number.',
    settings: { level: { type: 'slider', label: 'Level', default: 1, min: 1, max: 100, step: 1 } },
    onRun: function (ctx) {
      var n = ctx.get('level');
      if (!O().goToLevel(n)) ctx.notify('Level ' + n + ' doesn’t exist in this version', 'error');
    }
  });

  // --- Time & camera --------------------------------------------------------------
  M.register({
    id: 'game-speed', name: 'Game Speed', category: CAT, keybind: '',
    description: 'Slow-mo for practice, or speed the whole game up.',
    settings: { speed: { type: 'slider', label: 'Game speed', default: 0.5, min: 0.05, max: 3, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) { O().override(rt, 'timescale', ctx.get('speed')); }));
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale !== 1 && rt.timescale > 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'zoom', name: 'Zoom', category: CAT, keybind: '',
    description: 'Zoom the camera out to see more of the level (or in).',
    settings: { zoom: { type: 'slider', label: 'Zoom', default: 0.6, min: 0.2, max: 2.5, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      // OvO sets the camera scale every frame, so apply ours right before drawing.
      ctx.onCleanup(O().onBeforeDraw(function (rt) {
        var L = rt.running_layout; if (!L) return;
        O().override(L, 'scale', ctx.get('zoom'));
      }));
    },
    onDisable: function () {
      var rt = O().rt(); var L = rt && rt.running_layout;
      if (L) { O().unset(L, 'scale'); if (L.scale !== 1) L.scale = 1; }
      O().redraw();
    }
  });

  // --- Hazards ---------------------------------------------------------------------
  M.register({
    id: 'no-spikes', name: 'No Spikes', category: CAT,
    description: 'Removes spikes: they disappear and can’t hurt you.',
    onEnable: function (ctx) {
      O().lockHazards('no-spikes', true);
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances('spikes').forEach(function (s) { if (s.visible) { s.visible = false; hidden.push(s); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (s) { s.visible = true; }); O().redraw(); });
    },
    onDisable: function () { O().lockHazards('no-spikes', false); }
  });

  M.register({
    id: 'freeze-rockets', name: 'Freeze Rockets', category: CAT,
    description: 'Rockets stop in mid-air and launchers stop firing.',
    settings: { safe: { type: 'toggle', label: 'Also make rockets harmless', default: true } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeTick(function () {
        O().instances('rockets').forEach(function (r) {
          (r.behavior_insts || []).forEach(function (b) {
            var n = b.type && b.type.name;
            if ((n === 'Bullet' || n === 'Turret') && b.enabled !== false) { b.enabled = false; touched.push(b); }
          });
          if (ctx.get('safe') && r.collisionsEnabled) r.collisionsEnabled = false;
        });
      }));
      ctx.onCleanup(function () {
        touched.forEach(function (b) { b.enabled = true; });
        O().instances('rockets').forEach(function (r) { r.collisionsEnabled = true; });
      });
    }
  });

  M.register({
    id: 'no-gravity-zones', name: 'No Gravity Zones', category: CAT,
    description: 'Gravity zones stop flipping or changing your gravity.',
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeTick(function () {
        O().instances('gravity').forEach(function (z) { if (z.collisionsEnabled !== false) { z.collisionsEnabled = false; touched.push(z); } });
      }));
      ctx.onCleanup(function () { touched.forEach(function (z) { z.collisionsEnabled = true; }); });
    }
  });

  M.register({
    id: 'hide-decor', name: 'Hide Decorations', category: CAT,
    description: 'Removes background particles and decorations for a cleaner view.',
    onEnable: function (ctx) {
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances('decor').forEach(function (d) { if (d.visible) { d.visible = false; hidden.push(d); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (d) { d.visible = true; }); O().redraw(); });
    }
  });
})();

})();

// ----- mods/render.js -----
;(function(){
// OvO Client - Render modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Render';

  function pcenter(info) { return info.player ? O().center(info.player) : null; }

  M.register({
    id: 'tracers', name: 'Tracers', category: CAT,
    description: 'Lines from you to the flag, coins and portals.',
    settings: {
      flag: { type: 'toggle', label: 'End flag', default: true, group: 'Targets' },
      coins: { type: 'toggle', label: 'Coins', default: true, group: 'Targets' },
      portals: { type: 'toggle', label: 'Portals', default: true, group: 'Targets' },
      spikes: { type: 'toggle', label: 'Spikes', default: false, group: 'Targets' },
      flagColor: { type: 'color', label: 'Flag color', default: '#ffd166', group: 'Colors', showIf: 'flag' },
      coinColor: { type: 'color', label: 'Coin color', default: '#fde047', group: 'Colors', showIf: 'coins' },
      portalColor: { type: 'color', label: 'Portal color', default: '#b388ff', group: 'Colors', showIf: 'portals' },
      spikeColor: { type: 'color', label: 'Spike color', default: '#ff4d6d', group: 'Colors', showIf: 'spikes' },
      width: { type: 'slider', label: 'Line width', default: 1.5, min: 0.5, max: 5, step: 0.1, unit: 'px', group: 'Style' },
      dashed: { type: 'toggle', label: 'Dashed lines', default: false, group: 'Style' },
      opacity: { type: 'slider', label: 'Opacity', default: 0.8, min: 0.1, max: 1, step: 0.05, group: 'Style' }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var c = pcenter(info); if (!c) return;
        g.globalAlpha = ctx.get('opacity');
        g.lineWidth = ctx.get('width');
        if (ctx.get('dashed')) g.setLineDash([8, 6]);
        [['flag', 'flagColor'], ['coins', 'coinColor'], ['portals', 'portalColor'], ['spikes', 'spikeColor']].forEach(function (t) {
          if (!ctx.get(t[0])) return;
          g.strokeStyle = ctx.get(t[1]);
          O().instances(t[0]).forEach(function (inst) {
            var e = O().center(inst); if (!e) return;
            g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(e.x, e.y); g.stroke();
          });
        });
      }, 5));
    }
  });

  M.register({
    id: 'esp', name: 'ESP Labels', category: CAT,
    description: 'Name and distance tags over important objects.',
    settings: {
      flag: { type: 'toggle', label: 'End flag', default: true },
      coins: { type: 'toggle', label: 'Coins', default: true },
      portals: { type: 'toggle', label: 'Portals', default: true },
      boxes: { type: 'toggle', label: 'Corner boxes', default: true },
      size: { type: 'slider', label: 'Text size', default: 11, min: 8, max: 20, step: 1, unit: 'px' }
    },
    onEnable: function (ctx) {
      var names = { flag: ['Finish', '#ffd166'], coins: ['Coin', '#fde047'], portals: ['Portal', '#b388ff'] };
      ctx.onCleanup(O().onDraw(function (g, info) {
        var p = info.player;
        g.font = '700 ' + ctx.get('size') + 'px "Segoe UI",system-ui,sans-serif';
        g.textAlign = 'center';
        Object.keys(names).forEach(function (k) {
          if (!ctx.get(k)) return;
          O().instances(k).forEach(function (inst) {
            var pts = O().outline(inst); if (!pts) return;
            var xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return q.y; });
            var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
            var col = names[k][1];
            if (ctx.get('boxes')) {
              var L = Math.max(5, Math.min(14, (x1 - x0) / 3));
              g.strokeStyle = col; g.lineWidth = 2;
              g.beginPath();
              g.moveTo(x0, y0 + L); g.lineTo(x0, y0); g.lineTo(x0 + L, y0);
              g.moveTo(x1 - L, y0); g.lineTo(x1, y0); g.lineTo(x1, y0 + L);
              g.moveTo(x1, y1 - L); g.lineTo(x1, y1); g.lineTo(x1 - L, y1);
              g.moveTo(x0 + L, y1); g.lineTo(x0, y1); g.lineTo(x0, y1 - L);
              g.stroke();
            }
            var dist = p ? Math.round(Math.hypot(inst.x - p.x, inst.y - p.y)) : 0;
            var label = names[k][0] + (p ? '  ' + dist + 'px' : '');
            var w = g.measureText(label).width + 10;
            g.fillStyle = 'rgba(10,12,20,.7)';
            g.fillRect((x0 + x1) / 2 - w / 2, y0 - ctx.get('size') - 10, w, ctx.get('size') + 6);
            g.fillStyle = col;
            g.fillText(label, (x0 + x1) / 2, y0 - 8);
          });
        });
      }, 6));
    }
  });

  M.register({
    id: 'flag-compass', name: 'Flag Compass', category: CAT,
    description: 'An arrow at the edge of the screen points to the end flag when it’s off-screen.',
    settings: { color: { type: 'color', label: 'Arrow color', default: '#ffd166' } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var f = O().instances('flag')[0]; if (!f) return;
        var e = O().center(f); if (!e) return;
        var m = 40;
        if (e.x > m && e.y > m && e.x < info.width - m && e.y < info.height - m) return;
        var cx = info.width / 2, cy = info.height / 2, ang = Math.atan2(e.y - cy, e.x - cx);
        var r = Math.min(info.width, info.height) / 2 - m;
        var ax = cx + Math.cos(ang) * r, ay = cy + Math.sin(ang) * r;
        g.translate(ax, ay); g.rotate(ang);
        g.fillStyle = ctx.get('color'); g.shadowColor = ctx.get('color'); g.shadowBlur = 12;
        g.beginPath(); g.moveTo(16, 0); g.lineTo(-10, -11); g.lineTo(-4, 0); g.lineTo(-10, 11); g.closePath(); g.fill();
      }, 7));
    }
  });

  M.register({
    id: 'trail', name: 'Trail', category: CAT,
    description: 'Leaves a glowing trail behind you.',
    settings: {
      length: { type: 'slider', label: 'Length', default: 40, min: 5, max: 200, step: 1, unit: ' pts' },
      width: { type: 'slider', label: 'Width', default: 6, min: 1, max: 24, step: 1, unit: 'px' },
      rainbow: { type: 'toggle', label: 'Rainbow', default: true },
      color: { type: 'color', label: 'Color (when rainbow is off)', default: '#7c5cff' }
    },
    onEnable: function (ctx) {
      var pts = [], layout = '';
      ctx.onCleanup(O().onAfterTick(function () {
        var o = O(), p = o.player(); if (!p) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); pts = []; }
        if (p.update_bbox) p.update_bbox();
        var b = p.bbox;
        pts.push({ x: b ? (b.left + b.right) / 2 : p.x, y: b ? (b.top + b.bottom) / 2 : p.y });
        while (pts.length > ctx.get('length')) pts.shift();
      }));
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!info.player || pts.length < 2) return;
        var L = info.player.layer, w = ctx.get('width'), rb = ctx.get('rainbow'), t = performance.now() / 10;
        g.lineCap = 'round';
        var prev = O().toScreen(L, pts[0].x, pts[0].y);
        for (var i = 1; i < pts.length; i++) {
          var cur = O().toScreen(L, pts[i].x, pts[i].y);
          var k = i / pts.length;
          g.strokeStyle = rb ? 'hsla(' + ((t + i * 8) % 360) + ',95%,62%,' + k + ')' : O().hexA(ctx.get('color'), k);
          g.lineWidth = w * k;
          g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(cur.x, cur.y); g.stroke();
          prev = cur;
        }
      }, 1));
    }
  });

  M.register({
    id: 'velocity-vector', name: 'Velocity Arrow', category: CAT,
    description: 'Draws an arrow showing which way and how fast you’re moving.',
    settings: {
      scale: { type: 'slider', label: 'Arrow length', default: 0.15, min: 0.05, max: 0.6, step: 0.01 },
      color: { type: 'color', label: 'Color', default: '#22d3ee' }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var b = O().platform(), c = pcenter(info); if (!b || !c) return;
        var vx = b.dx * ctx.get('scale'), vy = b.dy * ctx.get('scale');
        if (Math.hypot(vx, vy) < 3) return;
        var ex = c.x + vx, ey = c.y + vy, a = Math.atan2(vy, vx);
        g.strokeStyle = g.fillStyle = ctx.get('color'); g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(ex, ey); g.stroke();
        g.beginPath(); g.moveTo(ex + Math.cos(a) * 8, ey + Math.sin(a) * 8);
        g.lineTo(ex + Math.cos(a + 2.5) * 9, ey + Math.sin(a + 2.5) * 9);
        g.lineTo(ex + Math.cos(a - 2.5) * 9, ey + Math.sin(a - 2.5) * 9); g.closePath(); g.fill();
      }, 8));
    }
  });

  M.register({
    id: 'grid', name: 'Grid', category: CAT,
    description: 'A world-aligned grid for planning routes and measuring jumps.',
    settings: {
      size: { type: 'slider', label: 'Cell size', default: 64, min: 16, max: 256, step: 8, unit: ' px' },
      opacity: { type: 'slider', label: 'Opacity', default: 0.18, min: 0.05, max: 0.8, step: 0.01 },
      coords: { type: 'toggle', label: 'Show coordinates', default: false }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var p = info.player; if (!p) return;
        var o = O(), L = p.layer, cv = o.canvas(); if (!cv) return;
        var r = cv.getBoundingClientRect();
        var a = o.toLayer(L, r.left, r.top), b = o.toLayer(L, r.right, r.bottom); if (!a || !b) return;
        var s = ctx.get('size');
        g.strokeStyle = 'rgba(255,255,255,' + ctx.get('opacity') + ')'; g.lineWidth = 1;
        g.fillStyle = 'rgba(255,255,255,' + Math.min(1, ctx.get('opacity') * 2.5) + ')'; g.font = '9px ui-monospace,Consolas,monospace';
        var x, y, pt;
        for (x = Math.floor(a.x / s) * s; x <= b.x; x += s) {
          pt = o.toScreen(L, x, 0); g.beginPath(); g.moveTo(pt.x, r.top); g.lineTo(pt.x, r.bottom); g.stroke();
          if (ctx.get('coords')) g.fillText(String(x), pt.x + 2, r.top + 10);
        }
        for (y = Math.floor(a.y / s) * s; y <= b.y; y += s) {
          pt = o.toScreen(L, 0, y); g.beginPath(); g.moveTo(r.left, pt.y); g.lineTo(r.right, pt.y); g.stroke();
          if (ctx.get('coords')) g.fillText(String(y), r.left + 2, pt.y - 2);
        }
      }, -5));
    }
  });

  function filterString(ctx) {
    return 'hue-rotate(' + ctx.get('hue') + 'deg) saturate(' + ctx.get('saturation') + ') brightness(' + ctx.get('brightness') + ') contrast(' + ctx.get('contrast') + ')' +
      (ctx.get('grayscale') ? ' grayscale(1)' : '') + (ctx.get('invert') ? ' invert(1)' : '') + (ctx.get('sepia') ? ' sepia(.8)' : '');
  }
  M.register({
    id: 'color-filter', name: 'Color Filter', category: CAT,
    description: 'Recolor the whole game: hue, saturation, brightness, contrast and more.',
    settings: {
      hue: { type: 'slider', label: 'Hue shift', default: 0, min: 0, max: 360, step: 1, unit: '°' },
      saturation: { type: 'slider', label: 'Saturation', default: 1.3, min: 0, max: 3, step: 0.05, unit: '×' },
      brightness: { type: 'slider', label: 'Brightness', default: 1, min: 0.3, max: 2, step: 0.05, unit: '×' },
      contrast: { type: 'slider', label: 'Contrast', default: 1.1, min: 0.3, max: 2.5, step: 0.05, unit: '×' },
      grayscale: { type: 'toggle', label: 'Black & white', default: false },
      invert: { type: 'toggle', label: 'Invert colors', default: false },
      sepia: { type: 'toggle', label: 'Sepia', default: false }
    },
    onEnable: function (ctx) { O().setFilter('color-filter', filterString(ctx)); },
    onSettingChange: function (ctx) { O().setFilter('color-filter', filterString(ctx)); },
    onDisable: function () { O().setFilter('color-filter', null); }
  });

  M.register({
    id: 'rainbow', name: 'Rainbow Mode', category: CAT,
    description: 'Cycles the colors of the whole game.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 60, min: 5, max: 400, step: 5, unit: '°/s' } },
    onEnable: function (ctx) {
      var h = 0;
      ctx.on('tick', function (dt) { h = (h + ctx.get('speed') * dt) % 360; O().setFilter('rainbow', 'hue-rotate(' + h.toFixed(1) + 'deg)'); });
    },
    onDisable: function () { O().setFilter('rainbow', null); }
  });

  M.register({
    id: 'mirror', name: 'Mirror Mode', category: CAT,
    description: 'Flips the screen. Controls stay the same, so it’s a real brain-twister.',
    settings: { axis: { type: 'select', label: 'Flip', default: 'x', options: [{ value: 'x', label: 'Left ↔ right' }, { value: 'y', label: 'Upside down' }, { value: 'xy', label: 'Both' }] } },
    onEnable: function (ctx) { apply(ctx); },
    onSettingChange: function (ctx) { apply(ctx); },
    onDisable: function () { O().setTransform('mirror', null); }
  });
  function apply(ctx) {
    var a = ctx.get('axis');
    O().setTransform('mirror', a === 'x' ? 'scaleX(-1)' : a === 'y' ? 'scaleY(-1)' : 'scale(-1,-1)');
  }

  M.register({
    id: 'crt', name: 'CRT Effect', category: CAT,
    description: 'Retro scanlines and a vignette, like an old TV.',
    settings: {
      lines: { type: 'slider', label: 'Scanlines', default: 0.25, min: 0, max: 0.7, step: 0.01 },
      vignette: { type: 'slider', label: 'Vignette', default: 0.55, min: 0, max: 1, step: 0.01 }
    },
    onEnable: function (ctx) {
      var el = document.createElement('div');
      el.setAttribute('data-ovo-ui', '');
      el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483400';
      ctx.addElement(el);
      ctx.el = el;
      style(ctx);
    },
    onSettingChange: function (ctx) { style(ctx); }
  });
  function style(ctx) {
    ctx.el.style.background =
      'repeating-linear-gradient(0deg,rgba(0,0,0,' + ctx.get('lines') + ') 0 1px,transparent 1px 3px),' +
      'radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,' + ctx.get('vignette') + ') 100%)';
  }

  M.register({
    id: 'hide-titles', name: 'Hide Level Titles', category: CAT,
    description: 'Hides the big level number and subtitle text in the background.',
    onEnable: function (ctx) {
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances(['layoutnumber', 'layoutsubtitle']).forEach(function (d) { if (d.visible) { d.visible = false; hidden.push(d); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (d) { d.visible = true; }); O().redraw(); });
    }
  });
})();

})();

// ----- mods/hud.js -----
;(function(){
// OvO Client - HUD modules (drag them around with "Edit HUD layout")
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'HUD';

  function fmtTime(s, dec) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), sec = s - m * 60;
    var str = sec.toFixed(dec);
    if (sec < 10) str = '0' + str;
    return (m ? m + ':' : '') + str;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // --- Speedrun timer --------------------------------------------------------------
  M.register({
    id: 'timer', name: 'Speedrun Timer', category: CAT, enabledByDefault: false,
    description: 'Per-level timer with your personal bests saved, plus recent splits.',
    hudPos: { x: 1, y: 13 },
    settings: {
      decimals: { type: 'slider', label: 'Decimals', default: 2, min: 0, max: 3, step: 1 },
      showBest: { type: 'toggle', label: 'Show personal best', default: true },
      splits: { type: 'slider', label: 'Recent splits shown', default: 3, min: 0, max: 8, step: 1 },
      resetOnDeath: { type: 'toggle', label: 'Restart timer when you die', default: true },
      big: { type: 'slider', label: 'Timer size', default: 26, min: 14, max: 48, step: 1, unit: 'px' },
      clear: { type: 'button', label: 'Personal bests', default: 'Clear all PBs', onClick: function (ctx) { ctx.data().best = {}; ctx.saveData(); ctx.notify('Personal bests cleared'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var data = ctx.data(); data.best = data.best || {};
      var start = performance.now(), running = O() && O().inLevel(), level = O() ? O().layoutName() : '';
      var splits = [], flash = 0;
      ctx.on('layoutChanged', function (name) { level = name; start = performance.now(); running = O().levelNumber(name) !== null; });
      ctx.on('respawn', function () { if (ctx.get('resetOnDeath')) start = performance.now(); });
      ctx.on('levelComplete', function (name) {
        var t = (performance.now() - start) / 1000;
        var prev = data.best[name];
        var pb = !prev || t < prev;
        if (pb) { data.best[name] = t; ctx.saveData(); flash = performance.now(); }
        splits.unshift({ name: name, t: t, delta: prev ? t - prev : null, pb: pb });
        splits = splits.slice(0, 8);
        running = false;
      });
      ctx.on('tick', function () {
        var dec = ctx.get('decimals');
        var t = running ? (performance.now() - start) / 1000 : (splits[0] ? splits[0].t : 0);
        var best = data.best[level];
        var pbGlow = performance.now() - flash < 1500;
        var html = '<div class="dim" style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">' + esc(level || 'Menu') + (pbGlow ? ' · <span class="acc">NEW PB!</span>' : '') + '</div>' +
          '<div class="mono" style="font-size:' + ctx.get('big') + 'px;font-weight:800;' + (pbGlow ? 'color:var(--ovo-accent2)' : '') + '">' + fmtTime(t, dec) + '</div>';
        if (ctx.get('showBest')) html += '<div class="dim mono" style="font-size:12px">PB ' + (best ? fmtTime(best, dec) : '--') + '</div>';
        var n = ctx.get('splits');
        if (n && splits.length) {
          html += '<div style="margin-top:4px;border-top:2px solid #000;padding-top:4px;font-size:11.5px">';
          splits.slice(0, n).forEach(function (s) {
            var d = s.delta === null ? '' : (s.delta <= 0 ? '<span style="font-weight:900">' : '<span style="text-decoration:underline">+') + s.delta.toFixed(2) + '</span>';
            html += '<div class="mono" style="display:flex;gap:10px;justify-content:space-between"><span class="dim">' + esc(s.name.replace('Level ', 'L')) + '</span><span>' + fmtTime(s.t, dec) + ' ' + d + '</span></div>';
          });
          html += '</div>';
        }
        if (hud.body.innerHTML !== html) hud.body.innerHTML = html;
      });
    }
  });

  // --- Keystrokes --------------------------------------------------------------------
  M.register({
    id: 'keystrokes', name: 'Keystrokes', category: CAT,
    description: 'Shows the keys you’re pressing. Great for videos.',
    hudPos: { x: 1, y: 70 },
    settings: {
      layout: { type: 'select', label: 'Keys', default: 'arrows', options: [{ value: 'arrows', label: 'Arrows' }, { value: 'wasd', label: 'WASD' }, { value: 'both', label: 'Both' }] },
      space: { type: 'toggle', label: 'Show space bar', default: true },
      size: { type: 'slider', label: 'Key size', default: 38, min: 24, max: 70, step: 1, unit: 'px' },
      color: { type: 'color', label: 'Pressed color', default: '#000000' }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud({ bare: true });
      var keys = {}, built = '';
      function key(code, label, w) {
        var s = ctx.get('size');
        var el = document.createElement('div');
        el.textContent = label;
        el.style.cssText = 'display:grid;place-items:center;width:' + (w || s) + 'px;height:' + s + 'px;border-radius:3px;background:#fff;color:#000;border:3px solid #000;font-weight:900;font-size:' + Math.round(s * 0.38) + 'px;transition:background .06s,transform .06s';
        keys[code] = keys[code] || [];
        keys[code].push(el);
        return el;
      }
      function row(items, pad) {
        var r = document.createElement('div');
        r.style.cssText = 'display:flex;gap:4px;justify-content:center;margin-top:4px' + (pad ? ';padding-left:' + pad + 'px' : '');
        items.forEach(function (i) { r.appendChild(i); });
        return r;
      }
      function build() {
        keys = {};
        var b = hud.body; b.textContent = '';
        var s = ctx.get('size'), L = ctx.get('layout');
        var wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:12px;align-items:flex-end';
        if (L !== 'wasd') {
          var g1 = document.createElement('div');
          g1.appendChild(row([key('ArrowUp', '↑')]));
          g1.appendChild(row([key('ArrowLeft', '←'), key('ArrowDown', '↓'), key('ArrowRight', '→')]));
          wrap.appendChild(g1);
        }
        if (L !== 'arrows') {
          var g2 = document.createElement('div');
          g2.appendChild(row([key('KeyW', 'W')]));
          g2.appendChild(row([key('KeyA', 'A'), key('KeyS', 'S'), key('KeyD', 'D')]));
          wrap.appendChild(g2);
        }
        b.appendChild(wrap);
        if (ctx.get('space')) b.appendChild(row([key('Space', '━━', (s * 3 + 8) * (L === 'both' ? 2 : 1) + (L === 'both' ? 12 : 0))]));
      }
      ctx.on('tick', function () {
        var sig = ctx.get('layout') + ctx.get('space') + ctx.get('size');
        if (sig !== built) { built = sig; build(); }
        var col = ctx.get('color');
        var m = /^#?([0-9a-f]{6})$/i.exec(col || ''), lum = m ? (parseInt(m[1].slice(0, 2), 16) * 0.299 + parseInt(m[1].slice(2, 4), 16) * 0.587 + parseInt(m[1].slice(4), 16) * 0.114) : 0, ptxt = lum > 150 ? '#000' : '#fff';
        Object.keys(keys).forEach(function (code) {
          var on = !!O().keys[code];
          keys[code].forEach(function (el) {
            el.style.background = on ? col : '#fff';
            el.style.transform = on ? 'scale(.94)' : 'none';
            el.style.color = on ? ptxt : '#000';
          });
        });
      });
    }
  });

  // --- FPS ------------------------------------------------------------------------------
  M.register({
    id: 'fps', name: 'FPS', category: CAT,
    description: 'Frames per second, with an optional mini graph.',
    hudPos: { x: 22, y: 94 },
    settings: { graph: { type: 'toggle', label: 'Show graph', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var frames = 0, acc = 0, fps = 0, hist = [];
      var cv = document.createElement('canvas'); cv.width = 80; cv.height = 22; cv.style.cssText = 'display:block;margin-top:3px';
      var txt = document.createElement('div'); txt.className = 'mono';
      hud.body.appendChild(txt); hud.body.appendChild(cv);
      ctx.on('tick', function (dt) {
        frames++; acc += dt;
        if (acc >= 0.25) {
          fps = Math.round(frames / acc); frames = 0; acc = 0;
          hist.push(fps); if (hist.length > 40) hist.shift();
          txt.innerHTML = '<b class="acc">' + fps + '</b> <span class="dim">FPS</span>';
          cv.style.display = ctx.get('graph') ? 'block' : 'none';
          if (ctx.get('graph')) {
            var g = cv.getContext('2d'); g.clearRect(0, 0, 80, 22);
            var mx = Math.max.apply(null, hist.concat([60]));
            g.strokeStyle = getComputedStyle(M.hudLayer()).getPropertyValue('--ovo-accent') || '#000'; g.lineWidth = 1.5;
            g.beginPath();
            hist.forEach(function (v, i) { var x = i * 2, y = 21 - v / mx * 20; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
            g.stroke();
          }
        }
      });
    }
  });

  // --- Velocity / coordinates -------------------------------------------------------------
  M.register({
    id: 'velocity', name: 'Speed & Position', category: CAT,
    description: 'Live speed, velocity and coordinates.',
    hudPos: { x: 1, y: 40 },
    settings: {
      speed: { type: 'toggle', label: 'Speed', default: true },
      vel: { type: 'toggle', label: 'Velocity X / Y', default: true },
      pos: { type: 'toggle', label: 'Coordinates', default: true },
      floor: { type: 'toggle', label: 'On ground / in air', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var top = 0;
      ctx.on('tick', function () {
        var o = O(), p = o && o.player(), b = o && o.platform();
        if (!p || !b) { hud.body.innerHTML = '<span class="dim">Not in a level</span>'; return; }
        var sp = Math.round(Math.hypot(b.dx, b.dy));
        top = Math.max(top * 0.995, sp);
        var lines = [];
        if (ctx.get('speed')) lines.push('<b class="acc mono" style="font-size:18px">' + sp + '</b> <span class="dim">px/s</span>');
        if (ctx.get('vel')) lines.push('<span class="dim">vel</span> <span class="mono">' + Math.round(b.dx) + ', ' + Math.round(b.dy) + '</span>');
        if (ctx.get('pos')) lines.push('<span class="dim">pos</span> <span class="mono">' + Math.round(p.x) + ', ' + Math.round(p.y) + '</span>');
        if (ctx.get('floor')) lines.push('<span class="dim">' + (o.onFloor() ? 'on ground' : 'in air') + '</span>');
        hud.body.innerHTML = lines.join('<br>');
      });
    }
  });

  // --- Module list (ArrayList) -----------------------------------------------------------------
  M.register({
    id: 'module-list', name: 'Module List', category: CAT, enabledByDefault: true,
    description: 'The classic client list of every enabled module, in the corner.',
    hudPos: { x: 84, y: 14 },
    settings: {
      hideHud: { type: 'toggle', label: 'Hide HUD modules', default: true },
      sort: { type: 'select', label: 'Sort', default: 'length', options: [{ value: 'length', label: 'Longest first' }, { value: 'alpha', label: 'A → Z' }] },
      rainbow: { type: 'toggle', label: 'Rainbow colors', default: false },
      align: { type: 'select', label: 'Align', default: 'right', options: [{ value: 'right', label: 'Right' }, { value: 'left', label: 'Left' }] },
      bars: { type: 'toggle', label: 'Side bar', default: true },
      bg: { type: 'slider', label: 'Background', default: 0.55, min: 0, max: 1, step: 0.05 }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud({ bare: true });
      var meas = document.createElement('canvas').getContext('2d');
      meas.font = '700 13px "Segoe UI",system-ui,sans-serif';
      ctx.on('tick', function () {
        var list = M.list().filter(function (m) { return m.enabled && m.id !== 'module-list' && !(ctx.get('hideHud') && m.category === 'HUD'); });
        if (ctx.get('sort') === 'alpha') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
        else list.sort(function (a, b) { return meas.measureText(b.name).width - meas.measureText(a.name).width; });
        var right = ctx.get('align') === 'right', t = performance.now() / 20, bg = ctx.get('bg');
        var html = '<div style="display:flex;flex-direction:column;align-items:' + (right ? 'flex-end' : 'flex-start') + '">';
        list.forEach(function (m, i) {
          var col = ctx.get('rainbow') ? 'hsl(' + ((t + i * 18) % 360) + ',90%,40%)' : 'var(--ovo-accent)';
          var bar = ctx.get('bars') ? 'border-' + (right ? 'right' : 'left') + ':3px solid ' + col + ';' : '';
          html += '<div style="background:rgba(255,255,255,' + Math.max(bg, 0.85) + ');' + bar + 'padding:2px 8px;font-weight:700;font-size:13px;color:' + col + '">' + esc(m.name) + '</div>';
        });
        html += '</div>';
        if (hud.body.innerHTML !== html) hud.body.innerHTML = html;
      });
    }
  });

  // --- Watermark ---------------------------------------------------------------------------------
  M.register({
    id: 'watermark', name: 'Watermark', category: CAT, enabledByDefault: true,
    description: 'Client logo with optional FPS and time.',
    hudPos: { x: 1, y: 94 },
    settings: {
      text: { type: 'text', label: 'Text', default: 'OvO Client' },
      fps: { type: 'toggle', label: 'Show FPS', default: true },
      time: { type: 'toggle', label: 'Show time', default: false },
      version: { type: 'toggle', label: 'Show game version', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var frames = 0, acc = 0, fps = 0;
      ctx.on('tick', function (dt) {
        frames++; acc += dt;
        if (acc < 0.5) return;
        fps = Math.round(frames / acc); frames = 0; acc = 0;
        var parts = [];
        if (ctx.get('version') && M.game.version) parts.push('v' + esc(M.game.version));
        if (ctx.get('fps')) parts.push(fps + ' fps');
        if (ctx.get('time')) parts.push(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
        hud.body.innerHTML = '<span style="font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.06em">' + esc(ctx.get('text')) + '</span>' +
          (parts.length ? ' <span class="dim" style="font-size:12px">· ' + parts.join(' · ') + '</span>' : '');
      });
    }
  });

  // --- Level info ------------------------------------------------------------------------------------
  M.register({
    id: 'level-info', name: 'Level Info', category: CAT,
    description: 'Current level, level count and coins left.',
    hudPos: { x: 42, y: 1 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var o = O(); if (!o || !o.ready()) return;
        var name = o.layoutName(), n = o.levelNumber(name), total = o.levels().length;
        var coins = o.instances('coins').length;
        hud.body.innerHTML = '<b>' + esc(name) + '</b>' + (n !== null ? ' <span class="dim">/ ' + total + '</span>' : '') +
          (n !== null ? '<br><span class="dim">Coins left</span> <b class="acc">' + coins + '</b>' : '');
      });
    }
  });

  // --- Death counter --------------------------------------------------------------------------------
  M.register({
    id: 'deaths', name: 'Death Counter', category: CAT,
    description: 'Counts deaths this level, this session and all-time.',
    hudPos: { x: 1, y: 55 },
    settings: {
      reset: { type: 'button', label: 'All-time deaths', default: 'Reset to 0', onClick: function (ctx) { ctx.data().total = 0; ctx.saveData(); ctx.notify('Death counter reset'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var data = ctx.data(); data.total = data.total || 0;
      var level = 0, session = 0;
      ctx.on('layoutChanged', function () { level = 0; });
      ctx.on('respawn', function () { level++; session++; data.total++; ctx.saveData(); });
      ctx.on('tick', function () {
        hud.body.innerHTML = '☠ <b class="acc">' + level + '</b> <span class="dim">this level · ' + session + ' session · ' + data.total + ' all-time</span>';
      });
    }
  });

  // --- Session stats --------------------------------------------------------------------------------
  M.register({
    id: 'session', name: 'Session Stats', category: CAT,
    description: 'Play time, levels finished, deaths, jumps and distance this session.',
    hudPos: { x: 80, y: 70 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var t0 = performance.now(), done = 0, deaths = 0, jumps = 0, dist = 0, last = null, wasFloor = true;
      ctx.on('levelComplete', function () { done++; });
      ctx.on('respawn', function () { deaths++; last = null; });
      ctx.onCleanup(O().onAfterTick(function () {
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        if (last) { var d = Math.hypot(p.x - last.x, p.y - last.y); if (d < 400) dist += d; }
        last = { x: p.x, y: p.y };
        var fl = o.onFloor();
        if (wasFloor && !fl && b.dy < 0) jumps++;
        wasFloor = fl;
      }));
      ctx.on('tick', function () {
        var s = (performance.now() - t0) / 1000;
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">SESSION</div>' +
          '<span class="dim">Time</span> <b class="mono">' + fmtTime(s, 0) + '</b><br>' +
          '<span class="dim">Levels</span> <b>' + done + '</b> &nbsp;<span class="dim">Deaths</span> <b>' + deaths + '</b><br>' +
          '<span class="dim">Jumps</span> <b>' + jumps + '</b> &nbsp;<span class="dim">Distance</span> <b>' + Math.round(dist / 100) + 'm</b>';
      });
    }
  });

  // --- Clock --------------------------------------------------------------------------------------------
  M.register({
    id: 'clock', name: 'Clock', category: CAT,
    description: 'Real-world time on screen.',
    hudPos: { x: 88, y: 88 },
    settings: { h24: { type: 'toggle', label: '24-hour time', default: false }, seconds: { type: 'toggle', label: 'Seconds', default: false } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var opts = { hour: ctx.get('h24') ? '2-digit' : 'numeric', minute: '2-digit', hour12: !ctx.get('h24') };
        if (ctx.get('seconds')) opts.second = '2-digit';
        var s = new Date().toLocaleTimeString([], opts);
        if (hud.body.textContent !== s) hud.body.innerHTML = '<b class="mono">' + s + '</b>';
      });
    }
  });
})();

})();

// ----- mods/skins.js -----
;(function(){
// OvO Client - Skins: equip any OvO skin, plus cosmetics drawn on your character
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Skins';
  function store() { var c = M._store.client; return c; }

  // ---------------------------------------------------------------------------
  // Skin picker backend (used by the Skins page in the menu)
  // ---------------------------------------------------------------------------
  var NAMES = { '': 'Default', 'ovo+': 'OvO+', amongus: 'Among Us', dknight: 'Dark Knight', lknight: 'Light Knight', thefall: 'The Fall', theliljoker: 'The Lil Joker', fl1ckd: 'Fl1ckd', cmg: 'Coolmath', shyguy: 'Shy Guy', ctd: 'CTD', ov: 'OV', materwelon: 'Watermelon', erigato: 'Erigato' };
  function nice(id) { return NAMES.hasOwnProperty(id) ? NAMES[id] : id.charAt(0).toUpperCase() + id.slice(1); }

  M.skins = {
    available: function () { return O() && O().skins.available(); },
    list: function () { return [''].concat(O().skins.list()); },
    name: nice,
    /** Skin picked in OvO Client (null = leave the game's own skin alone). */
    chosen: function () { return store().hasOwnProperty('skin') ? store().skin : null; },
    current: function () { return O().skins.current(); },
    equip: function (id, opts) {
      store().skin = id; M._save();
      var ok = O().skins.equip(id, !!(opts && opts.save));
      M.emit('skinChanged', id);
      return ok;
    },
    reset: function () { delete store().skin; M._save(); O().skins.equip(O().skins.current() || ''); M.emit('skinChanged', null); },
    preview: function (id, part) { return O().skins.preview(id, part); }
  };

  // Re-apply the chosen skin whenever a level (re)starts.
  function reapply() {
    var id = M.skins.chosen();
    if (id === null || !O() || !O().skins.available()) return;
    setTimeout(function () { O().skins.equip(id, false); }, 40);
  }
  M.on('levelStart', reapply);
  M.on('layoutChanged', reapply);

  // ---------------------------------------------------------------------------
  // Helpers for drawing on the player's head
  // ---------------------------------------------------------------------------
  function headBox() {
    var o = O(), h = o.instances(['head'])[0];
    if (!h || !h.layer || h.visible === false) return null;
    if (h.update_bbox) h.update_bbox();
    var b = h.bbox, L = h.layer;
    var tl = o.toScreen(L, b.left, b.top), br = o.toScreen(L, b.right, b.bottom);
    if (!tl || !br) return null;
    return { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2, w: br.x - tl.x, h: br.y - tl.y, top: tl.y, angle: h.angle || 0 };
  }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function shade(hex, k) {
    var n = parseInt(String(hex).replace('#', ''), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    function c(v) { return Math.max(0, Math.min(255, Math.round(v * k))); }
    return 'rgb(' + c(r) + ',' + c(g) + ',' + c(b) + ')';
  }

  var HATS = {
    crown: function (g, s, col) {
      g.fillStyle = col; g.strokeStyle = shade(col, 0.6); g.lineWidth = s * 0.04;
      g.beginPath(); g.moveTo(-s * 0.45, 0); g.lineTo(-s * 0.45, -s * 0.42); g.lineTo(-s * 0.22, -s * 0.2); g.lineTo(0, -s * 0.5); g.lineTo(s * 0.22, -s * 0.2); g.lineTo(s * 0.45, -s * 0.42); g.lineTo(s * 0.45, 0); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#ff4d6d'; g.beginPath(); g.arc(0, -s * 0.14, s * 0.07, 0, 6.283); g.fill();
    },
    tophat: function (g, s, col) {
      g.fillStyle = col; g.fillRect(-s * 0.55, -s * 0.06, s * 1.1, s * 0.1); g.fillRect(-s * 0.35, -s * 0.66, s * 0.7, s * 0.62);
      g.fillStyle = '#ff4d6d'; g.fillRect(-s * 0.35, -s * 0.18, s * 0.7, s * 0.1);
    },
    party: function (g, s, col) {
      g.fillStyle = col; g.beginPath(); g.moveTo(-s * 0.32, 0); g.lineTo(0, -s * 0.8); g.lineTo(s * 0.32, 0); g.closePath(); g.fill();
      g.fillStyle = '#fff'; for (var i = 0; i < 3; i++) { g.beginPath(); g.arc(-s * 0.12 + i * s * 0.1, -s * 0.2 - i * s * 0.18, s * 0.05, 0, 6.283); g.fill(); }
      g.fillStyle = '#ffd166'; g.beginPath(); g.arc(0, -s * 0.82, s * 0.09, 0, 6.283); g.fill();
    },
    halo: function (g, s, col) {
      g.strokeStyle = col; g.lineWidth = s * 0.08; g.shadowColor = col; g.shadowBlur = 12;
      g.beginPath(); g.ellipse(0, -s * 0.3, s * 0.42, s * 0.12, 0, 0, 6.283); g.stroke();
    },
    horns: function (g, s, col) {
      g.fillStyle = col;
      [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(d * s * 0.22, s * 0.05); g.quadraticCurveTo(d * s * 0.55, -s * 0.1, d * s * 0.5, -s * 0.55); g.quadraticCurveTo(d * s * 0.38, -s * 0.15, d * s * 0.08, -s * 0.02); g.closePath(); g.fill(); });
    },
    cap: function (g, s, col) {
      g.fillStyle = col; g.beginPath(); g.arc(0, 0, s * 0.48, Math.PI, 0); g.fill();
      g.fillStyle = shade(col, 0.7); g.fillRect(0, -s * 0.06, s * 0.75, s * 0.1);
    },
    wizard: function (g, s, col) {
      g.fillStyle = col; g.beginPath(); g.moveTo(-s * 0.6, 0); g.lineTo(s * 0.6, 0); g.lineTo(s * 0.1, -s * 0.15); g.lineTo(-s * 0.15, -s * 1); g.lineTo(-s * 0.15, -s * 0.15); g.closePath(); g.fill();
      g.fillStyle = '#ffd166'; g.font = Math.round(s * 0.3) + 'px sans-serif'; g.textAlign = 'center'; g.fillText('★', -s * 0.05, -s * 0.3);
    },
    catears: function (g, s, col) {
      g.fillStyle = col;
      [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(d * s * 0.12, -s * 0.02); g.lineTo(d * s * 0.38, -s * 0.5); g.lineTo(d * s * 0.48, -s * 0.02); g.closePath(); g.fill(); });
      g.fillStyle = '#ffb3c6';
      [-1, 1].forEach(function (d) { g.beginPath(); g.moveTo(d * s * 0.2, -s * 0.05); g.lineTo(d * s * 0.37, -s * 0.36); g.lineTo(d * s * 0.42, -s * 0.05); g.closePath(); g.fill(); });
    },
    propeller: function (g, s, col, t) {
      g.fillStyle = col; g.beginPath(); g.arc(0, 0, s * 0.45, Math.PI, 0); g.fill();
      g.fillStyle = '#444'; g.fillRect(-s * 0.03, -s * 0.62, s * 0.06, s * 0.2);
      var w = Math.cos(t * 25) * s * 0.5;
      g.fillStyle = '#ff4d6d'; g.fillRect(-Math.abs(w), -s * 0.66, Math.abs(w), s * 0.07); g.fillStyle = '#22d3ee'; g.fillRect(0, -s * 0.66, Math.abs(w), s * 0.07);
    },
    santa: function (g, s, col) {
      g.fillStyle = col; g.beginPath(); g.moveTo(-s * 0.45, 0); g.quadraticCurveTo(0, -s * 0.9, s * 0.6, -s * 0.35); g.lineTo(s * 0.45, 0); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(-s * 0.5, -s * 0.08, s * 1, s * 0.14); g.beginPath(); g.arc(s * 0.62, -s * 0.33, s * 0.11, 0, 6.283); g.fill();
    }
  };
  var HAT_DEFAULT_COLORS = { crown: '#ffd166', tophat: '#1f2937', party: '#7c5cff', halo: '#fde68a', horns: '#ef4444', cap: '#3b82f6', wizard: '#6d28d9', catears: '#111827', propeller: '#3b82f6', santa: '#dc2626' };

  M.register({
    id: 'hat', name: 'Hats', category: CAT,
    description: 'Put a hat on your character: crown, top hat, party hat, halo, horns and more.',
    settings: {
      hat: { type: 'select', label: 'Hat', default: 'crown', options: [
        { value: 'crown', label: '👑 Crown' }, { value: 'tophat', label: '🎩 Top hat' }, { value: 'party', label: '🥳 Party hat' }, { value: 'halo', label: '😇 Halo' },
        { value: 'horns', label: '😈 Horns' }, { value: 'cap', label: '🧢 Cap' }, { value: 'wizard', label: '🧙 Wizard hat' }, { value: 'catears', label: '🐱 Cat ears' },
        { value: 'propeller', label: '🚁 Propeller hat' }, { value: 'santa', label: '🎅 Santa hat' }] },
      custom: { type: 'toggle', label: 'Use my own color', default: false },
      color: { type: 'color', label: 'Hat color', default: '#ffd166', showIf: 'custom' },
      size: { type: 'slider', label: 'Size', default: 1, min: 0.5, max: 2.5, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      draw(ctx, function (g) {
        var h = headBox(); if (!h) return;
        var kind = ctx.get('hat'), fn = HATS[kind]; if (!fn) return;
        var s = Math.max(h.w, h.h) * ctx.get('size');
        g.translate(h.x, h.top + h.h * 0.12); g.rotate(h.angle);
        fn(g, s, ctx.get('custom') ? ctx.get('color') : HAT_DEFAULT_COLORS[kind], performance.now() / 1000);
      }, 30);
    }
  });

  M.register({
    id: 'face-acc', name: 'Face Accessories', category: CAT,
    description: 'Sunglasses, a mustache, a monocle or a clown nose.',
    settings: {
      item: { type: 'select', label: 'Accessory', default: 'shades', options: [{ value: 'shades', label: '😎 Sunglasses' }, { value: 'mustache', label: '🥸 Mustache' }, { value: 'monocle', label: '🧐 Monocle' }, { value: 'nose', label: '🤡 Clown nose' }, { value: 'mask', label: '🦹 Hero mask' }] },
      color: { type: 'color', label: 'Color', default: '#111111' },
      size: { type: 'slider', label: 'Size', default: 1, min: 0.5, max: 2, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      draw(ctx, function (g) {
        var h = headBox(); if (!h) return;
        var s = Math.max(h.w, h.h) * ctx.get('size'), col = ctx.get('color'), it = ctx.get('item');
        g.translate(h.x, h.y); g.rotate(h.angle);
        if (it === 'shades') { g.fillStyle = col; g.fillRect(-s * 0.42, -s * 0.12, s * 0.36, s * 0.2); g.fillRect(s * 0.06, -s * 0.12, s * 0.36, s * 0.2); g.fillRect(-s * 0.06, -s * 0.08, s * 0.12, s * 0.05); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-s * 0.38, -s * 0.1, s * 0.1, s * 0.05); }
        else if (it === 'mustache') { g.fillStyle = col; g.beginPath(); g.ellipse(-s * 0.13, s * 0.18, s * 0.16, s * 0.07, 0.3, 0, 6.283); g.ellipse(s * 0.13, s * 0.18, s * 0.16, s * 0.07, -0.3, 0, 6.283); g.fill(); }
        else if (it === 'monocle') { g.strokeStyle = '#d4a017'; g.lineWidth = s * 0.04; g.beginPath(); g.arc(s * 0.16, -s * 0.03, s * 0.14, 0, 6.283); g.stroke(); g.beginPath(); g.moveTo(s * 0.3, 0); g.lineTo(s * 0.34, s * 0.45); g.stroke(); }
        else if (it === 'nose') { g.fillStyle = '#ef4444'; g.beginPath(); g.arc(0, s * 0.06, s * 0.11, 0, 6.283); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(-s * 0.03, s * 0.03, s * 0.03, 0, 6.283); g.fill(); }
        else if (it === 'mask') { g.fillStyle = col; g.beginPath(); g.ellipse(0, -s * 0.04, s * 0.48, s * 0.15, 0, 0, 6.283); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-s * 0.18, -s * 0.04, s * 0.09, s * 0.06, 0, 0, 6.283); g.ellipse(s * 0.18, -s * 0.04, s * 0.09, s * 0.06, 0, 0, 6.283); g.fill(); }
      }, 31);
    }
  });

  M.register({
    id: 'cape', name: 'Cape', category: CAT,
    description: 'A flowing superhero cape that streams behind you as you move.',
    settings: { color: { type: 'color', label: 'Color', default: '#dc2626' }, length: { type: 'slider', label: 'Length', default: 1, min: 0.5, max: 2, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      var sway = 0;
      draw(ctx, function (g, info) {
        var o = O(), h = headBox(), b = o.platform(); if (!h || !b || !info.player) return;
        var c = o.center(info.player); if (!c) return;
        var dir = b.dx > 20 ? -1 : b.dx < -20 ? 1 : (sway < 0 ? -1 : 1);
        sway += ((dir * Math.min(1, Math.abs(b.dx) / 330 + 0.25)) - sway) * 0.1;
        var len = h.h * 2.4 * ctx.get('length'), top = h.top + h.h, t = performance.now() / 200;
        var tipX = c.x + sway * len * 0.9, tipY = top + len * (1 - Math.abs(sway) * 0.45) + Math.sin(t) * 3;
        g.globalAlpha = 0.92; g.fillStyle = ctx.get('color');
        g.beginPath(); g.moveTo(c.x - h.w * 0.35, top); g.lineTo(c.x + h.w * 0.35, top);
        g.quadraticCurveTo(tipX + h.w * 0.6 + Math.sin(t) * 4, (top + tipY) / 2, tipX + h.w * 0.5, tipY);
        g.lineTo(tipX - h.w * 0.5, tipY); g.quadraticCurveTo(tipX - h.w * 0.4, (top + tipY) / 2, c.x - h.w * 0.35, top); g.closePath(); g.fill();
      }, -6);
    }
  });

  M.register({
    id: 'player-outline', name: 'Player Outline', category: CAT,
    description: 'A glowing outline around your whole character, so you never lose track of yourself.',
    settings: { color: { type: 'color', label: 'Color', default: '#22d3ee' }, width: { type: 'slider', label: 'Thickness', default: 2.5, min: 1, max: 8, step: 0.5, unit: 'px' }, rainbow: { type: 'toggle', label: 'Rainbow', default: false } },
    onEnable: function (ctx) {
      draw(ctx, function (g) {
        var o = O(), col = ctx.get('rainbow') ? 'hsl(' + ((performance.now() / 8) % 360) + ',95%,60%)' : ctx.get('color');
        g.shadowColor = col; g.shadowBlur = 10;
        o.playerParts().forEach(function (p) { if (p.visible === false || p.opacity === 0) return; var pts = o.outline(p); if (pts) o.drawPoly(g, pts, col, null, ctx.get('width')); });
      }, 29);
    }
  });

  M.register({
    id: 'skin-cycler', name: 'Skin Cycler', category: CAT,
    description: 'Switches to the next skin every few seconds. Your normal skin comes back when you turn it off.',
    settings: { every: { type: 'slider', label: 'Change every', default: 2, min: 0.25, max: 20, step: 0.25, unit: ' s' } },
    onEnable: function (ctx) {
      var t = 0, i = 0;
      ctx.on('tick', function (dt) {
        t += dt; if (t < ctx.get('every')) return; t = 0;
        var list = M.skins.list(); if (list.length < 2) return;
        i = (i + 1) % list.length; O().skins.equip(list[i], false);
      });
      ctx.onCleanup(function () { var c = M.skins.chosen(); O().skins.equip(c === null ? O().skins.current() : c, false); });
    }
  });

  M.register({
    id: 'random-skin', name: 'Random Skin Each Level', category: CAT,
    description: 'Every level you start wearing a surprise skin.',
    onEnable: function (ctx) {
      function pick() { var list = M.skins.list(); if (list.length) setTimeout(function () { var id = list[(Math.random() * list.length) | 0]; O().skins.equip(id, false); ctx.notify('Skin: ' + nice(id)); }, 80); }
      ctx.on('layoutChanged', pick);
      pick();
      ctx.onCleanup(function () { var c = M.skins.chosen(); O().skins.equip(c === null ? O().skins.current() : c, false); });
    }
  });
})();

// =============================================================================
// Custom skins: paint over body parts, mix parts, add cosmetics, share as a code
// =============================================================================
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var PARTS = ['head', 'body', 'leftarm', 'rightarm', 'lefthand', 'righthand', 'leftleg', 'rightleg', 'leftfoot', 'rightfoot'];
  var PART_NAMES = { head: 'Head', body: 'Body', leftarm: 'L arm', rightarm: 'R arm', lefthand: 'L hand', righthand: 'R hand', leftleg: 'L leg', rightleg: 'R leg', leftfoot: 'L foot', rightfoot: 'R foot' };
  var RES = { head: [48, 48], body: [16, 32] };
  function res(part) { return RES[part] || [8, 16]; }
  function lib() { var d = M._store.data; d.skinLib = d.skinLib || {}; return d.skinLib; }
  function client() { return M._store.client; }

  /** Live body-part instances keyed by part name. */
  function partInstances() {
    var out = {};
    O().playerParts().forEach(function (inst) {
      var b = inst.behaviorSkins && inst.behaviorSkins[0];
      var part = b && b.properties && b.properties[2];
      if (part && PARTS.indexOf(part) !== -1) (out[part] = out[part] || []).push(inst);
    });
    return out;
  }

  // ---------------------------------------------------------------------------
  // Paint layer: draws painted images over body parts, hiding the originals
  // ---------------------------------------------------------------------------
  var paintImgs = {}; // part -> HTMLCanvasElement | HTMLImageElement
  function setPaints(map) {
    paintImgs = {};
    Object.keys(map || {}).forEach(function (part) {
      var v = map[part];
      if (!v) return;
      if (typeof v === 'string') { var im = new Image(); im.src = v; paintImgs[part] = im; }
      else paintImgs[part] = v;
    });
    O() && O().redraw();
  }
  M.skins.setPaints = setPaints;

  var hidden = [];
  function hookPaint() {
    O().onBeforeDraw(function () {
      hidden.forEach(function (i) { O().restore(i, 'opacity'); });
      hidden = [];
      if (!Object.keys(paintImgs).length) return;
      var parts = partInstances();
      Object.keys(paintImgs).forEach(function (part) {
        (parts[part] || []).forEach(function (inst) { O().base(inst, 'opacity'); inst.opacity = 0; hidden.push(inst); });
      });
    });
    O().onDraw(function (g, info) {
      if (!Object.keys(paintImgs).length || !info.player) return;
      var parts = partInstances(), list = [];
      Object.keys(paintImgs).forEach(function (part) { (parts[part] || []).forEach(function (inst) { list.push([part, inst]); }); });
      list.sort(function (a, b) { return a[1].layer.instances.indexOf(a[1]) - b[1].layer.instances.indexOf(b[1]); });
      var dpr = window.devicePixelRatio || 1;
      g.imageSmoothingEnabled = false;
      list.forEach(function (pi) {
        var img = paintImgs[pi[0]], inst = pi[1];
        if (!img || (img.complete === false) || !inst.layer || inst.visible === false) return;
        if (inst.update_bbox) inst.update_bbox();
        var q = inst.bquad, L = inst.layer;
        var tl = O().toScreen(L, q.tlx, q.tly), tr = O().toScreen(L, q.trx, q.try_), bl = O().toScreen(L, q.blx, q.bly);
        if (!tl || !tr || !bl) return;
        var w = img.width, h = img.height;
        g.setTransform(dpr * (tr.x - tl.x) / w, dpr * (tr.y - tl.y) / w, dpr * (bl.x - tl.x) / h, dpr * (bl.y - tl.y) / h, dpr * tl.x, dpr * tl.y);
        g.drawImage(img, 0, 0, w, h);
      });
    }, 27);
  }
  hookPaint();

  // ---------------------------------------------------------------------------
  // Wearing a custom skin
  // ---------------------------------------------------------------------------
  var COSMETIC = {
    hat: function (d) { if (!d) return M.disable('hat', { silent: true }); M.setSetting('hat', 'hat', d.type); M.setSetting('hat', 'custom', true); M.setSetting('hat', 'color', d.color); if (d.size) M.setSetting('hat', 'size', d.size); M.enable('hat', { silent: true }); },
    face: function (d) { if (!d) return M.disable('face-acc', { silent: true }); M.setSetting('face-acc', 'item', d.item); M.setSetting('face-acc', 'color', d.color); M.enable('face-acc', { silent: true }); },
    cape: function (d) { if (!d) return M.disable('cape', { silent: true }); M.setSetting('cape', 'color', d.color); M.enable('cape', { silent: true }); },
    outline: function (d) { if (!d) return M.disable('player-outline', { silent: true }); M.setSetting('player-outline', 'color', d.color); M.setSetting('player-outline', 'rainbow', !!d.rainbow); M.enable('player-outline', { silent: true }); }
  };
  function partsMap(def) {
    var map = {}, any = false;
    PARTS.forEach(function (p) { map[p] = (def.parts && def.parts[p]) || ''; if (map[p]) any = true; });
    return any ? map : '';
  }
  function wear(def, opts) {
    client().skin = partsMap(def);
    client().paints = def.paints || {};
    client().customSkin = def.name || 'Custom';
    M._save();
    O().skins.equip(client().skin, false);
    setPaints(def.paints);
    if (!(opts && opts.keepCosmetics)) Object.keys(COSMETIC).forEach(function (k) { COSMETIC[k](def[k] || null); });
    M.emit('skinChanged', def);
  }
  M.skins.wearCustom = wear;
  M.skins.customName = function () { return client().customSkin || null; };
  var baseEquip = M.skins.equip;
  M.skins.equip = function (id, opts) { client().paints = {}; delete client().customSkin; setPaints({}); return baseEquip(id, opts); };
  var baseReset = M.skins.reset;
  M.skins.reset = function () { client().paints = {}; delete client().customSkin; M._save(); setPaints({}); return baseReset(); };

  // restore paints after reload
  M.on('ovoReady', function () { setPaints(client().paints || {}); });
  if (O().hooked()) setPaints(client().paints || {});

  M.skins.library = function () { return lib(); };
  M.skins.save = function (def) { def.id = def.id || ('s' + Date.now().toString(36)); lib()[def.id] = def; M._save(); return def.id; };
  M.skins.remove = function (id) { delete lib()[id]; M._save(); };
  M.skins.toCode = function (def) { var d = Object.assign({}, def); delete d.id; return M.codec.encode('skin', d); };
  M.skins.fromCode = function (code) {
    var r = M.codec.decode(code);
    if (r.kind !== 'skin') throw new Error('That is a ' + r.kind + ' code, not a skin code.');
    var d = r.data || {}; d.name = String(d.name || 'Imported skin').slice(0, 40);
    return d;
  };

  // ---------------------------------------------------------------------------
  // Skins page: gallery + my skins + skin maker (paint / mix / extras)
  // ---------------------------------------------------------------------------
  var editing = null;   // def being edited
  var canvases = {};    // part -> working canvas
  var ed = { part: 'head', tool: 'brush', size: 1, color: '#ff4d6d', mirror: false, tab: 'paint', undo: [] };
  var PALETTE = ['#000000', '#ffffff', '#9ca3af', '#4b5563', '#ff4d6d', '#ff9f43', '#ffd166', '#a3e635', '#3ee08f', '#22d3ee', '#3b82f6', '#7c5cff', '#d946ef', '#f472b6', '#8b5a2b', '#fcd5b5'];
  var HAT_OPTS = [['', 'None'], ['crown', '👑 Crown'], ['tophat', '🎩 Top hat'], ['party', '🥳 Party'], ['halo', '😇 Halo'], ['horns', '😈 Horns'], ['cap', '🧢 Cap'], ['wizard', '🧙 Wizard'], ['catears', '🐱 Cat ears'], ['propeller', '🚁 Propeller'], ['santa', '🎅 Santa']];
  var FACE_OPTS = [['', 'None'], ['shades', '😎 Sunglasses'], ['mustache', '🥸 Mustache'], ['monocle', '🧐 Monocle'], ['nose', '🤡 Clown nose'], ['mask', '🦹 Hero mask']];

  function baseFor(part) {
    var r = res(part), cv = document.createElement('canvas');
    cv.width = r[0]; cv.height = r[1];
    var g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    var inst = (partInstances()[part] || [])[0];
    var f = inst && inst.curFrame;
    if (f && f.texture_img) { try { g.drawImage(f.texture_img, f.offx || 0, f.offy || 0, f.width, f.height, 0, 0, r[0], r[1]); } catch (e) { /* ignore */ } }
    return cv;
  }
  function canvasFor(part) {
    if (canvases[part]) return canvases[part];
    var r = res(part), cv = document.createElement('canvas');
    cv.width = r[0]; cv.height = r[1];
    var g = cv.getContext('2d');
    var src = editing.paints && editing.paints[part];
    if (src) { var im = new Image(); im.onload = function () { g.clearRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height); M.client.ui.render(); }; im.src = src; }
    else g.drawImage(baseFor(part), 0, 0);
    canvases[part] = cv;
    return cv;
  }
  function livePreview() {
    var paints = {};
    Object.keys(canvases).forEach(function (p) { if (editing.painted && editing.painted[p]) paints[p] = canvases[p]; });
    Object.keys(editing.paints || {}).forEach(function (p) { if (!paints[p] && editing.painted && editing.painted[p]) paints[p] = editing.paints[p]; });
    setPaints(paints);
  }
  function commitPaints() {
    editing.paints = editing.paints || {};
    Object.keys(canvases).forEach(function (p) { if (editing.painted && editing.painted[p]) editing.paints[p] = canvases[p].toDataURL('image/png'); });
    Object.keys(editing.paints).forEach(function (p) { if (!editing.painted || !editing.painted[p]) delete editing.paints[p]; });
  }
  function startEdit(def) {
    editing = JSON.parse(JSON.stringify(def || { name: 'My skin', parts: {}, paints: {}, hat: null, face: null, cape: null, outline: null }));
    editing.painted = {};
    Object.keys(editing.paints || {}).forEach(function (p) { editing.painted[p] = true; });
    canvases = {}; ed.undo = [];
    O().skins.equip(partsMap(editing), false);
    livePreview();
  }
  function stopEdit() {
    editing = null; canvases = {};
    var c = client();
    O().skins.equip(c.skin !== undefined ? c.skin : O().skins.current(), false);
    setPaints(c.paints || {});
  }

  function preview(id) {
    var cv = document.createElement('canvas'); cv.width = 56; cv.height = 56;
    var g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    var body = M.skins.preview(id, 'body'), head = M.skins.preview(id, 'head');
    try {
      if (body) g.drawImage(body.img, body.sx, body.sy, body.sw, body.sh, 23, 30, 10, 22);
      if (head) g.drawImage(head.img, head.sx, head.sy, head.sw, head.sh, 12, 2, 32, 32);
    } catch (e) { /* not loaded yet */ }
    return cv;
  }

  function panel(box, ui) {
    var h = ui.h;
    if (!M.skins.available()) {
      box.appendChild(h('div', { class: 'sect' }, [h('h4', { text: 'Skins' }), h('div', { class: 'hint', text: 'Start a level so OvO’s skins can load, then come back here.' })]));
      return;
    }
    if (editing) return maker(box, ui);
    var chosen = M.skins.chosen(), custom = M.skins.customName();
    // gallery
    var tiles = h('div', { class: 'tiles' });
    M.skins.list().forEach(function (id) {
      var on = !custom && chosen === id;
      var t = h('button', { class: 'tile' + (on ? ' on' : ''), title: 'Wear ' + M.skins.name(id), onclick: function () { M.skins.equip(id); M.notify('Skin', M.skins.name(id), 'info'); ui.render(); } }, [preview(id), h('span', { text: M.skins.name(id) })]);
      tiles.appendChild(t);
    });
    box.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'OvO skins' }),
      h('div', { class: 'hint', text: 'Click a skin to wear it (every skin, even locked ones). It’s only changed in OvO Client, your game save stays the same.' }),
      tiles,
      h('div', { class: 'btns' }, [h('button', { class: 'btn', text: 'Use my normal in-game skin', onclick: function () { M.skins.reset(); setPaints({}); ui.render(); } })])
    ]));
    // my skins
    var rows = h('div', { class: 'col' });
    var L = lib(), ids = Object.keys(L);
    if (!ids.length) rows.appendChild(h('div', { class: 'hint', text: 'No custom skins yet. Make one, or paste a code below.' }));
    ids.forEach(function (id) {
      var d = L[id];
      rows.appendChild(h('div', { class: 'listrow' }, [
        h('div', { class: 'grow' }, [h('b', { text: d.name }), h('small', { text: Object.keys(d.paints || {}).length + ' painted part(s)' + (d.hat ? ' · hat' : '') + (d.cape ? ' · cape' : '') })]),
        h('button', { class: 'btn pri', text: custom === d.name ? 'Wearing' : 'Wear', onclick: function () { wear(d); M.notify('Skin', d.name, 'info'); ui.render(); } }),
        h('button', { class: 'btn', text: 'Edit', onclick: function () { startEdit(d); ui.render(); } }),
        h('button', { class: 'btn', text: 'Copy code', onclick: function () { var c = M.skins.toCode(d); try { navigator.clipboard.writeText(c); M.notify('Skin code copied', d.name, 'info'); } catch (e) { window.prompt('Copy this code:', c); } } }),
        h('button', { class: 'btn bad', text: 'Delete', onclick: function () { if (window.confirm('Delete ' + d.name + '?')) { M.skins.remove(id); ui.render(); } } })
      ]));
    });
    var codeIn = h('input', { class: 'inp', style: 'flex:1;width:auto', placeholder: 'Paste a skin code (OVOSKIN-…)' });
    box.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'My custom skins' }),
      rows,
      h('div', { class: 'btns' }, [h('button', { class: 'btn pri', text: '+ New custom skin (paint)', onclick: function () { startEdit(null); ui.render(); } })]),
      h('div', { class: 'row' }, [codeIn, h('button', { class: 'btn', text: 'Import', onclick: function () {
        try { var d = M.skins.fromCode(codeIn.value); M.skins.save(d); wear(d); M.notify('Skin imported', d.name, 'on'); ui.render(); } catch (e) { M.notify('Import failed', e.message, 'error'); }
      } })])
    ]));
  }

  function maker(box, ui) {
    var h = ui.h;
    var name = h('input', { class: 'inp', style: 'flex:1;width:auto', value: editing.name, oninput: function (e) { editing.name = e.target.value.slice(0, 40); } });
    var tabs = ui.seg([{ value: 'paint', label: 'Paint' }, { value: 'mix', label: 'Mix parts' }, { value: 'extras', label: 'Extras' }], ed.tab, function (v) { ed.tab = v; ui.render(); });
    box.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Skin maker' }),
      h('div', { class: 'row' }, [name]),
      tabs
    ]));
    if (ed.tab === 'paint') paintTab(box, ui);
    else if (ed.tab === 'mix') mixTab(box, ui);
    else extrasTab(box, ui);
    box.appendChild(h('div', { class: 'btns' }, [
      h('button', { class: 'btn pri', text: 'Save & wear', onclick: function () {
        commitPaints(); var def = JSON.parse(JSON.stringify(editing)); delete def.painted;
        M.skins.save(def); editing = null; canvases = {}; wear(def); M.notify('Skin saved', def.name, 'on'); ui.render();
      } }),
      h('button', { class: 'btn', text: 'Copy code', onclick: function () {
        commitPaints(); var def = JSON.parse(JSON.stringify(editing)); delete def.painted; delete def.id;
        var c = M.skins.toCode(def); try { navigator.clipboard.writeText(c); M.notify('Skin code copied', c.length + ' characters', 'info'); } catch (e) { window.prompt('Copy this code:', c); }
      } }),
      h('button', { class: 'btn bad', text: 'Cancel', onclick: function () { stopEdit(); ui.render(); } })
    ]));
  }

  function paintTab(box, ui) {
    var h = ui.h, part = ed.part, cv = canvasFor(part), r = res(part);
    var zoom = Math.max(4, Math.floor(Math.min(300 / r[0], 300 / r[1])));
    var view = document.createElement('canvas');
    view.width = r[0] * zoom; view.height = r[1] * zoom;
    view.style.cssText = 'border-radius:0;border:3px solid #000;cursor:crosshair;touch-action:none;image-rendering:pixelated;background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/16px 16px';
    var vg = view.getContext('2d');
    function redraw() {
      vg.imageSmoothingEnabled = false;
      vg.clearRect(0, 0, view.width, view.height);
      vg.drawImage(cv, 0, 0, view.width, view.height);
      vg.strokeStyle = 'rgba(0,0,0,.12)'; vg.lineWidth = 1;
      for (var x = 0; x <= r[0]; x++) { vg.beginPath(); vg.moveTo(x * zoom + 0.5, 0); vg.lineTo(x * zoom + 0.5, view.height); vg.stroke(); }
      for (var y = 0; y <= r[1]; y++) { vg.beginPath(); vg.moveTo(0, y * zoom + 0.5); vg.lineTo(view.width, y * zoom + 0.5); vg.stroke(); }
    }
    redraw();
    var g = cv.getContext('2d');
    function pushUndo() { ed.undo.push({ part: part, data: g.getImageData(0, 0, r[0], r[1]) }); if (ed.undo.length > 40) ed.undo.shift(); }
    function plot(px, py) {
      var s = ed.size, pts = [[px, py]];
      if (ed.mirror) pts.push([r[0] - 1 - px - (s - 1), py]);
      pts.forEach(function (p) {
        for (var dx = 0; dx < s; dx++) for (var dy = 0; dy < s; dy++) {
          var x = p[0] + dx, y = p[1] + dy;
          if (x < 0 || y < 0 || x >= r[0] || y >= r[1]) continue;
          if (ed.tool === 'eraser') g.clearRect(x, y, 1, 1);
          else { g.fillStyle = ed.color; g.fillRect(x, y, 1, 1); }
        }
      });
    }
    function fill(px, py) {
      var img = g.getImageData(0, 0, r[0], r[1]), d = img.data, i0 = (py * r[0] + px) * 4;
      var target = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
      var n = parseInt(ed.color.slice(1), 16), col = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
      if (target.join() === col.join()) return;
      var stack = [[px, py]], seen = {};
      while (stack.length) {
        var p = stack.pop(), x = p[0], y = p[1], k = y * r[0] + x;
        if (x < 0 || y < 0 || x >= r[0] || y >= r[1] || seen[k]) continue;
        seen[k] = 1;
        var i = k * 4;
        if (d[i] !== target[0] || d[i + 1] !== target[1] || d[i + 2] !== target[2] || d[i + 3] !== target[3]) continue;
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      g.putImageData(img, 0, 0);
    }
    function cell(e) { var b = view.getBoundingClientRect(); return [Math.floor((e.clientX - b.left) / b.width * r[0]), Math.floor((e.clientY - b.top) / b.height * r[1])]; }
    var down = false, lastCell = null;
    function act(e, first) {
      var c = cell(e);
      if (ed.tool === 'picker') {
        var px = g.getImageData(c[0], c[1], 1, 1).data;
        if (px[3]) { ed.color = '#' + [px[0], px[1], px[2]].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''); ed.tool = 'brush'; ui.render(); }
        return;
      }
      if (first) { pushUndo(); lastCell = null; }
      if (ed.tool === 'fill') { if (first) fill(c[0], c[1]); }
      else {
        // draw a connected line from the last point, so fast strokes have no gaps
        var a = lastCell || c, steps = Math.max(Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1]), 1);
        for (var k = 0; k <= steps; k++) plot(Math.round(a[0] + (c[0] - a[0]) * k / steps), Math.round(a[1] + (c[1] - a[1]) * k / steps));
        lastCell = c;
      }
      editing.painted[part] = true;
      redraw(); livePreview();
    }
    view.addEventListener('pointerdown', function (e) { down = true; view.setPointerCapture(e.pointerId); act(e, true); });
    view.addEventListener('pointermove', function (e) { if (down) act(e, false); });
    view.addEventListener('pointerup', function () { down = false; lastCell = null; });

    var partBtns = h('div', { class: 'seg' });
    PARTS.forEach(function (p) {
      partBtns.appendChild(h('button', { class: p === part ? 'on' : '', text: PART_NAMES[p] + (editing.painted[p] ? ' •' : ''), onclick: function () { ed.part = p; ui.render(); } }));
    });
    var tools = ui.seg([{ value: 'brush', label: '🖌 Brush' }, { value: 'eraser', label: '🧽 Eraser' }, { value: 'fill', label: '🪣 Fill' }, { value: 'picker', label: '💧 Pick' }], ed.tool, function (v) { ed.tool = v; ui.render(); });
    var sizes = ui.seg([{ value: 1, label: '1px' }, { value: 2, label: '2px' }, { value: 3, label: '3px' }], ed.size, function (v) { ed.size = Number(v); ui.render(); });
    var pal = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' });
    PALETTE.forEach(function (c) {
      pal.appendChild(h('button', { title: c, style: 'width:22px;height:22px;border-radius:0;cursor:pointer;background:' + c + ';border:' + (c === ed.color ? '4px' : '2px') + ' solid #000;outline:' + (c === ed.color ? '2px solid #fff;outline-offset:-6px' : 'none'), onclick: function () { ed.color = c; if (ed.tool === 'eraser' || ed.tool === 'picker') ed.tool = 'brush'; ui.render(); } }));
    });
    pal.appendChild(h('input', { type: 'color', value: ed.color, style: 'width:34px;height:24px;border:3px solid #000;border-radius:0;background:none;padding:1px', oninput: function (e) { ed.color = e.target.value; } }));

    var left = h('div', { style: 'display:grid;gap:8px;justify-items:start' }, [view]);
    var right = h('div', { style: 'display:grid;gap:10px;align-content:start;min-width:220px;flex:1' }, [
      tools, sizes, pal,
      h('div', { class: 'row' }, [h('div', { class: 'lb', html: 'Mirror<small>Paint both sides at once</small>' }), h('button', { class: 'sw' + (ed.mirror ? ' on' : ''), onclick: function () { ed.mirror = !ed.mirror; ui.render(); } })]),
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: '↶ Undo', onclick: function () { var u = ed.undo.pop(); if (!u) return; canvasFor(u.part).getContext('2d').putImageData(u.data, 0, 0); editing.painted[u.part] = true; livePreview(); ui.render(); } }),
        h('button', { class: 'btn', text: 'Back to skin', title: 'Undo all painting on this part', onclick: function () { pushUndo(); g.clearRect(0, 0, r[0], r[1]); g.drawImage(baseFor(part), 0, 0); delete editing.painted[part]; livePreview(); ui.render(); } }),
        h('button', { class: 'btn bad', text: 'Clear part', title: 'Make this part see-through', onclick: function () { pushUndo(); g.clearRect(0, 0, r[0], r[1]); editing.painted[part] = true; livePreview(); ui.render(); } })
      ]),
      h('div', { class: 'hint', text: 'Your painting shows on your character right away. Parts you haven’t painted keep their normal look.' })
    ]);
    box.appendChild(h('div', { class: 'sect' }, [h('h4', { text: 'Paint' }), partBtns, h('div', { style: 'display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start' }, [left, right])]));
  }

  function mixTab(box, ui) {
    var h = ui.h, skins = M.skins.list();
    function sel(value, onPick) {
      return h('select', { class: 'inp', onchange: function (e) { onPick(e.target.value); } }, skins.map(function (id) { return h('option', { value: id, selected: id === value, text: M.skins.name(id) }); }));
    }
    var rows = [h('h4', { text: 'Mix parts from different skins' }),
      h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'Set every part to' }), sel('', function (v) { PARTS.forEach(function (p) { editing.parts[p] = v; }); O().skins.equip(partsMap(editing), false); canvases = {}; ui.render(); })])];
    PARTS.forEach(function (p) {
      rows.push(h('div', { class: 'row' }, [h('div', { class: 'lb', text: PART_NAMES[p] }), sel(editing.parts[p] || '', function (v) {
        editing.parts[p] = v; O().skins.equip(partsMap(editing), false);
        if (!editing.painted[p]) delete canvases[p];
        ui.render();
      })]));
    });
    rows.push(h('div', { class: 'hint', text: 'Tip: pick the parts first, then paint on top of them.' }));
    box.appendChild(h('div', { class: 'sect' }, rows));
  }

  function extrasTab(box, ui) {
    var h = ui.h;
    function pick(opts, value, onPick) { return h('select', { class: 'inp', onchange: function (e) { onPick(e.target.value); } }, opts.map(function (o) { return h('option', { value: o[0], selected: o[0] === value, text: o[1] }); })); }
    function color(value, onPick) { return h('input', { type: 'color', value: value, style: 'width:40px;height:26px;border:3px solid #000;border-radius:0;background:none;padding:1px', oninput: function (e) { onPick(e.target.value); } }); }
    function apply() { Object.keys(COSMETIC).forEach(function (k) { COSMETIC[k](editing[k] || null); }); }
    var hat = editing.hat || { type: '', color: '#ffd166' }, face = editing.face || { item: '', color: '#111111' };
    box.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Extras' }),
      h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'Hat' }), pick(HAT_OPTS, hat.type, function (v) { editing.hat = v ? { type: v, color: hat.color } : null; apply(); ui.render(); }), color(hat.color, function (c) { if (editing.hat) { editing.hat.color = c; apply(); } else hat.color = c; })]),
      h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'Face' }), pick(FACE_OPTS, face.item, function (v) { editing.face = v ? { item: v, color: face.color } : null; apply(); ui.render(); }), color(face.color, function (c) { if (editing.face) { editing.face.color = c; apply(); } else face.color = c; })]),
      h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'Cape' }), h('button', { class: 'sw' + (editing.cape ? ' on' : ''), onclick: function () { editing.cape = editing.cape ? null : { color: '#dc2626' }; apply(); ui.render(); } }), editing.cape ? color(editing.cape.color, function (c) { editing.cape.color = c; apply(); }) : null]),
      h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'Glowing outline' }), h('button', { class: 'sw' + (editing.outline ? ' on' : ''), onclick: function () { editing.outline = editing.outline ? null : { color: '#22d3ee' }; apply(); ui.render(); } }), editing.outline ? color(editing.outline.color, function (c) { editing.outline.color = c; apply(); }) : null])
    ]));
  }

  if (M.client && M.client.addExtra) M.client.addExtra('Skins', panel);
})();

})();

// ----- mods/glitch.js -----
;(function(){
// OvO Client - Glitch Lab: tools for finding and testing glitches
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Glitch';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function r1(n) { return Math.round(n * 10) / 10; }
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function center() { return F().playerCenter(); }
  function bbox(i) { if (i.update_bbox) i.update_bbox(); return i.bbox; }
  function lastDt1() { var rt = O().rt(); return rt ? Math.max(0.001, rt.dt1 || 0.016) : 0.016; }

  // =========================================================================
  // Time control
  // =========================================================================
  var frameState = { steps: 0, paused: false, frame: 0 };
  M.register({
    id: 'frame-advance', name: 'Frame Advance', category: CAT, keybind: 'Comma',
    description: 'Freezes the game. Tap the step key to move exactly one frame at a time.',
    hudPos: { x: 40, y: 8 },
    settings: {
      stepKey: { type: 'key', label: 'Step key', default: 'Period' },
      fps: { type: 'select', label: 'Frame length', default: '60', options: [{ value: '30', label: '1/30 s' }, { value: '60', label: '1/60 s' }, { value: '120', label: '1/120 s' }] },
      holdRate: { type: 'slider', label: 'Hold step key: frames per second', default: 10, min: 1, max: 60, step: 1 }
    },
    onEnable: function (ctx) {
      frameState.steps = 0; frameState.frame = 0;
      var hud = ctx.createHud();
      var holdTimer = null;
      function step() { frameState.steps++; }
      ctx.listen(window, 'keydown', function (e) {
        if (e.code !== ctx.get('stepKey') || e.repeat) return;
        e.preventDefault(); step();
        clearInterval(holdTimer);
        holdTimer = setInterval(step, 1000 / ctx.get('holdRate'));
      }, true);
      ctx.listen(window, 'keyup', function (e) { if (e.code === ctx.get('stepKey')) clearInterval(holdTimer); }, true);
      ctx.onCleanup(function () { clearInterval(holdTimer); });
      bt(ctx, function (rt) {
        if (frameState.steps > 0) {
          frameState.steps--; frameState.frame++;
          O().override(rt, 'timescale', (1 / Number(ctx.get('fps'))) / lastDt1());
        } else {
          O().override(rt, 'timescale', 0);
        }
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<b class="acc">⏸ FRAME ADVANCE</b> <span class="dim">frame</span> <b class="mono">' + frameState.frame + '</b><br><span class="dim">Step: ' + esc(ctx.get('stepKey').replace('Key', '')) + ' · hold to auto-step</span>';
      });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale === 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'fixed-timestep', name: 'Fixed Timestep', category: CAT,
    description: 'Every frame lasts exactly the same time, so physics behave the same each try (great for testing setups).',
    settings: { fps: { type: 'select', label: 'Physics rate', default: '60', options: ['30', '60', '120', '240'] } },
    onEnable: function (ctx) {
      bt(ctx, function (rt) { O().override(rt, 'timescale', (1 / Number(ctx.get('fps'))) / lastDt1()); });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); rt.timescale = 1; } }
  });

  M.register({
    id: 'lag-sim', name: 'Lag Spikes', category: CAT,
    description: 'Fakes lag: some frames suddenly last much longer. Lag can let you clip through thin walls.',
    settings: {
      every: { type: 'slider', label: 'Lag frame every', default: 30, min: 2, max: 240, step: 1, unit: ' frames' },
      length: { type: 'slider', label: 'Lag frame length', default: 0.12, min: 0.03, max: 0.5, step: 0.01, unit: ' s' },
      random: { type: 'toggle', label: 'Random timing', default: true }
    },
    onEnable: function (ctx) {
      var n = 0;
      bt(ctx, function (rt) {
        n++;
        var hit = ctx.get('random') ? Math.random() < 1 / ctx.get('every') : n % ctx.get('every') === 0;
        if (hit) O().override(rt, 'timescale', ctx.get('length') / lastDt1());
        else O().unset(rt, 'timescale');
      });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); rt.timescale = 1; } }
  });

  M.register({
    id: 'frame-counter', name: 'Frame Counter', category: CAT,
    description: 'Counts game frames since the level started, plus the length of each frame.',
    hudPos: { x: 40, y: 18 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frames = 0, total = 0, lastMs = 0;
      ctx.on('levelStart', function () { frames = 0; });
      at(ctx, function (rt) { frames++; total++; lastMs = (rt.dt || 0) * 1000; });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Level frame</span> <b class="mono acc">' + frames + '</b><br><span class="dim">Frame time</span> <span class="mono">' + lastMs.toFixed(2) + ' ms</span> <span class="dim">· total ' + total + '</span>';
      });
    }
  });

  // =========================================================================
  // Data & readouts
  // =========================================================================
  var logRows = [];
  M.register({
    id: 'data-logger', name: 'Data Logger', category: CAT,
    description: 'Records position and speed every frame. Copy it as CSV for a spreadsheet.',
    hudPos: { x: 80, y: 40 },
    settings: {
      max: { type: 'slider', label: 'Max rows', default: 5000, min: 500, max: 50000, step: 500 },
      copy: { type: 'button', label: 'Recorded data', default: 'Copy CSV', onClick: function (ctx) {
        var csv = 'time,frame,layout,x,y,dx,dy,onFloor\n' + logRows.map(function (r) { return r.join(','); }).join('\n');
        try { navigator.clipboard.writeText(csv); ctx.notify('Copied ' + logRows.length + ' rows'); } catch (e) { ctx.notify('Could not copy', 'error'); }
      } },
      clear: { type: 'button', label: 'Start over', default: 'Clear', onClick: function (ctx) { logRows = []; ctx.notify('Log cleared'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frame = 0;
      at(ctx, function () {
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        frame++;
        logRows.push([o.levelTime().toFixed(4), frame, '"' + o.layoutName() + '"', r1(p.x), r1(p.y), r1(b.dx), r1(b.dy), o.onFloor() ? 1 : 0]);
        if (logRows.length > ctx.get('max')) logRows.shift();
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span class="acc">● REC</span> <b class="mono">' + logRows.length + '</b> <span class="dim">rows</span>'; });
    }
  });

  var KEYS_TL = [['ArrowLeft', '←'], ['ArrowRight', '→'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['Space', '␣']];
  M.register({
    id: 'input-timeline', name: 'Input Timeline', category: CAT,
    description: 'A scrolling chart of every key you press, frame by frame.',
    hudPos: { x: 30, y: 80 },
    settings: { seconds: { type: 'slider', label: 'Seconds shown', default: 3, min: 1, max: 10, step: 0.5, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var W = 300, H = KEYS_TL.length * 12 + 2;
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; hud.body.appendChild(cv);
      var g = cv.getContext('2d'), hist = [];
      at(ctx, function () { hist.push(KEYS_TL.map(function (k) { return !!(O().keys[k[0]] || (k[0] === 'ArrowUp' && O().keys.KeyW) || (k[0] === 'ArrowLeft' && O().keys.KeyA) || (k[0] === 'ArrowRight' && O().keys.KeyD) || (k[0] === 'ArrowDown' && O().keys.KeyS)); })); if (hist.length > 2400) hist.shift(); });
      ctx.on('tick', function () {
        var n = Math.round(ctx.get('seconds') * 60), data = hist.slice(-n), cw = (W - 16) / n;
        g.clearRect(0, 0, W, H);
        var acc = getComputedStyle(M.hudLayer()).getPropertyValue('--ovo-accent') || '#7c5cff';
        KEYS_TL.forEach(function (k, row) {
          g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '10px sans-serif'; g.fillText(k[1], 2, row * 12 + 10);
          g.fillStyle = acc;
          data.forEach(function (f, i) { if (f[row]) g.fillRect(16 + i * cw, row * 12 + 2, Math.max(1, cw), 9); });
        });
      });
    }
  });

  M.register({
    id: 'jump-timing', name: 'Frame-Perfect Checker', category: CAT,
    description: 'Tells you how many frames after landing you jumped, and catches late “coyote” jumps.',
    hudPos: { x: 40, y: 28 },
    settings: { popups: { type: 'toggle', label: 'Floating text', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frame = 0, landF = null, leftF = null, wasFloor = true, last = 'Jump to measure…', best = null;
      at(ctx, function () {
        frame++;
        var fl = O().onFloor(), b = O().platform(); if (!b) return;
        if (!wasFloor && fl) landF = frame;
        if (wasFloor && !fl) leftF = frame;
        wasFloor = fl;
      });
      ctx.on('playerJump', function () {
        if (landF === null) return;
        var d = Math.max(0, frame - landF);
        var coyote = leftF !== null && frame - leftF > 0 && frame - leftF < 10 ? frame - leftF : 0;
        last = d <= 1 ? '<b style="color:#3ee08f">FRAME PERFECT</b> (' + d + 'f)' : '<b>' + d + '</b> frames after landing';
        if (best === null || d < best) best = d;
        if (ctx.get('popups')) F().textAtPlayer(d <= 1 ? 'FRAME PERFECT!' : d + 'f', { color: d <= 1 ? '#3ee08f' : '#fff', size: 16 });
        if (coyote) last += ' · <span class="acc">coyote ' + coyote + 'f</span>';
      });
      ctx.on('tick', function () { hud.body.innerHTML = last + '<br><span class="dim">Best this session: ' + (best === null ? '--' : best + 'f') + '</span>'; });
    }
  });

  M.register({
    id: 'physics-inspector', name: 'Physics Inspector', category: CAT,
    description: 'Every movement value of the player, live: speed, gravity, acceleration, floor and wall contact.',
    hudPos: { x: 80, y: 20 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var o = O(), p = o.player(), b = o.platform(), rt = o.rt();
        if (!p || !b) { hud.body.innerHTML = '<span class="dim">Not in a level</span>'; return; }
        var wallL = false, wallR = false;
        try { wallL = !!b.isByWall(0); wallR = !!b.isByWall(1); } catch (e) { /* older builds */ }
        var rows = [['x / y', r1(p.x) + ' / ' + r1(p.y)], ['dx / dy', r1(b.dx) + ' / ' + r1(b.dy)], ['max speed', r1(b.maxspeed)], ['accel / decel', r1(b.acc) + ' / ' + r1(b.dec)],
          ['jump', r1(b.jumpStrength)], ['gravity', r1(b.g)], ['max fall', r1(b.maxFall)], ['on floor', o.onFloor() ? 'yes' : 'no'], ['wall L / R', (wallL ? 'yes' : 'no') + ' / ' + (wallR ? 'yes' : 'no')],
          ['in solid', o.inSolid(p) ? '<b style="color:#ff6b6b">YES</b>' : 'no'], ['timescale', r1(rt.timescale * 100) / 100], ['frame dt', ((rt.dt1 || 0) * 1000).toFixed(2) + ' ms']];
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">PHYSICS</div><table style="border-spacing:8px 0;margin-left:-8px;font-size:12px">' +
          rows.map(function (r) { return '<tr><td class="dim">' + r[0] + '</td><td class="mono">' + r[1] + '</td></tr>'; }).join('') + '</table>';
      });
    }
  });

  M.register({
    id: 'jump-meter', name: 'Jump Meter', category: CAT,
    description: 'Measures each jump: height, distance and air time. Keeps your best.',
    hudPos: { x: 80, y: 56 },
    settings: { popups: { type: 'toggle', label: 'Floating results', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), cur = null, last = null, best = { h: 0, d: 0 };
      ctx.on('playerJump', function () { var p = O().player(); if (p) cur = { x: p.x, y: p.y, top: p.y, t: performance.now() }; });
      at(ctx, function () { var p = O().player(); if (cur && p) cur.top = Math.min(cur.top, p.y); });
      ctx.on('playerLand', function () {
        var p = O().player(); if (!cur || !p) return;
        last = { h: Math.round(cur.y - cur.top), d: Math.round(Math.abs(p.x - cur.x)), t: (performance.now() - cur.t) / 1000 };
        best.h = Math.max(best.h, last.h); best.d = Math.max(best.d, last.d);
        if (ctx.get('popups')) F().textAtPlayer('↑' + last.h + ' →' + last.d, { size: 14, color: '#22d3ee' });
        cur = null;
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">JUMP</div>' +
          (last ? '<span class="dim">Height</span> <b class="mono">' + last.h + '</b> <span class="dim">Dist</span> <b class="mono">' + last.d + '</b> <span class="dim">Air</span> <b class="mono">' + last.t.toFixed(2) + 's</b>' : '<span class="dim">Jump to measure</span>') +
          '<br><span class="dim">Best height ' + best.h + ' · best distance ' + best.d + '</span>';
      });
    }
  });

  function graphModule(id, name, desc, pos, series) {
    M.register({
      id: id, name: name, category: CAT, description: desc, hudPos: pos,
      settings: { seconds: { type: 'slider', label: 'Seconds shown', default: 4, min: 1, max: 15, step: 0.5, unit: ' s' } },
      onEnable: function (ctx) {
        var hud = ctx.createHud();
        var title = document.createElement('div'); title.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:.08em'; title.className = 'acc'; hud.body.appendChild(title);
        var gr = F().graph(hud.body, 220, 60), data = series.map(function () { return []; });
        at(ctx, function () {
          var vals = series.map(function (s) { return s.get(); });
          if (vals[0] === null) return;
          vals.forEach(function (v, i) { data[i].push(v); if (data[i].length > 2000) data[i].shift(); });
        });
        ctx.on('tick', function () {
          var n = Math.round(ctx.get('seconds') * 60);
          title.innerHTML = name.toUpperCase() + ' ' + series.map(function (s, i) { var d = data[i]; return '<span style="color:' + s.color + '">' + s.label + ' ' + (d.length ? Math.round(d[d.length - 1]) : '--') + '</span>'; }).join(' ');
          gr.draw(series.map(function (s, i) { return { data: data[i].slice(-n), color: s.color }; }), { zero: true });
        });
      }
    });
  }
  graphModule('speed-graph', 'Speed Graph', 'Live graph of horizontal and vertical speed.', { x: 60, y: 80 }, [
    { label: 'dx', color: '#7c5cff', get: function () { var b = O().platform(); return b ? b.dx : null; } },
    { label: 'dy', color: '#22d3ee', get: function () { var b = O().platform(); return b ? -b.dy : null; } }
  ]);
  graphModule('height-graph', 'Height Graph', 'Live graph of how high you are.', { x: 60, y: 66 }, [
    { label: 'height', color: '#3ee08f', get: function () { var p = O().player(); return p ? -p.y : null; } }
  ]);

  // =========================================================================
  // Save states, replays, rewind
  // =========================================================================
  M.register({
    id: 'save-states', name: 'Save States', category: CAT,
    description: 'Save your exact position and speed in slots. Shift+number saves, number loads.',
    settings: {
      slots: { type: 'slider', label: 'Slots (keys 1–N)', default: 3, min: 1, max: 9, step: 1 },
      keepSpeed: { type: 'toggle', label: 'Restore speed too', default: true },
      clear: { type: 'button', label: 'All slots', default: 'Clear slots', onClick: function (ctx) { ctx.data().slots = {}; ctx.saveData(); ctx.notify('Slots cleared'); } }
    },
    onEnable: function (ctx) {
      var data = ctx.data(); data.slots = data.slots || {};
      var pending = null;
      ctx.listen(window, 'keydown', function (e) {
        var m = /^Digit([1-9])$/.exec(e.code); if (!m || e.repeat || e.ctrlKey || e.altKey) return;
        var n = Number(m[1]); if (n > ctx.get('slots')) return;
        var o = O();
        if (e.shiftKey) {
          var s = o.saveState(); if (!s) return;
          data.slots[n] = s; ctx.saveData();
          ctx.notify('Saved slot ' + n + ' · ' + s.layout);
        } else {
          var st = data.slots[n]; if (!st) return ctx.notify('Slot ' + n + ' is empty', 'error');
          if (!ctx.get('keepSpeed')) st = Object.assign({}, st, { dx: 0, dy: 0 });
          if (st.layout === o.layoutName()) { o.loadState(st); F().burstAtPlayer({ count: 14, color: '#22d3ee', speed: 160, gravity: 0, life: 0.4 }); }
          else { pending = st; o.goTo(st.layout); }
        }
      }, true);
      ctx.on('levelStart', function () {
        if (!pending) return;
        var st = pending; pending = null;
        setTimeout(function () { O().loadState(st); }, 80);
      });
    }
  });

  var REPLAY_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyZ', 'KeyX'];
  M.register({
    id: 'input-replay', name: 'Input Recorder', category: CAT,
    description: 'Record your key presses in a level, then replay them. Turn on Fixed Timestep for the most accurate replays.',
    hudPos: { x: 40, y: 38 },
    settings: {
      recKey: { type: 'key', label: 'Start / stop recording', default: 'F6' },
      playKey: { type: 'key', label: 'Play recording', default: 'F7' },
      restart: { type: 'toggle', label: 'Restart the level when starting', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), data = ctx.data(); data.runs = data.runs || {};
      var mode = 'idle', frame = 0, rec = [], play = null, idx = 0, unblock = null, held = {};
      function stopPlay() { mode = 'idle'; if (unblock) { unblock(); unblock = null; } Object.keys(held).forEach(function (k) { if (held[k]) O().fakeKey(k, false); }); held = {}; }
      function begin(m) { mode = m; frame = 0; idx = 0; if (ctx.get('restart')) O().restart(); }
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat) return;
        if (e.code === ctx.get('recKey')) {
          e.preventDefault();
          if (mode === 'rec') { data.runs[O().layoutName()] = rec; ctx.saveData(); mode = 'idle'; ctx.notify('Saved ' + rec.length + ' inputs'); }
          else { stopPlay(); rec = []; begin('rec'); }
        } else if (e.code === ctx.get('playKey')) {
          e.preventDefault();
          var run = data.runs[O().layoutName()];
          if (!run) return ctx.notify('No recording for this level', 'error');
          stopPlay(); play = run; begin('play');
          unblock = O().blockKeys(function (ev) { return REPLAY_KEYS.indexOf(ev.code) !== -1; });
        } else if (mode === 'rec' && !e.__ovoFake && REPLAY_KEYS.indexOf(e.code) !== -1) rec.push([frame, e.code, 1]);
      }, true);
      ctx.listen(window, 'keyup', function (e) { if (mode === 'rec' && !e.__ovoFake && REPLAY_KEYS.indexOf(e.code) !== -1) rec.push([frame, e.code, 0]); }, true);
      ctx.on('levelStart', function (name, info) { if (info && info.restart && mode !== 'idle') frame = 0; });
      bt(ctx, function () {
        if (mode !== 'play' || !play) return;
        while (idx < play.length && play[idx][0] <= frame) {
          var ev = play[idx++]; held[ev[1]] = !!ev[2]; O().fakeKey(ev[1], !!ev[2]);
        }
        if (idx >= play.length) { stopPlay(); ctx.notify('Replay finished'); }
      });
      at(ctx, function () { if (mode !== 'idle') frame++; });
      ctx.onCleanup(stopPlay);
      ctx.on('tick', function () {
        var has = !!data.runs[O().layoutName()];
        hud.body.innerHTML = mode === 'rec' ? '<b>● RECORDING</b> <span class="mono">' + rec.length + '</span>' :
          mode === 'play' ? '<b class="acc">▶ REPLAYING</b> <span class="mono">' + idx + '/' + play.length + '</span>' :
          '<span class="dim">Recorder: ' + esc(ctx.get('recKey')) + ' rec · ' + esc(ctx.get('playKey')) + ' play' + (has ? ' · <span class="acc">saved run</span>' : '') + '</span>';
      });
    }
  });

  M.register({
    id: 'ghost-run', name: 'PB Ghost', category: CAT,
    description: 'Race a see-through ghost of your best run on each level.',
    settings: {
      color: { type: 'color', label: 'Ghost color', default: '#22d3ee' },
      label: { type: 'toggle', label: 'Show “PB” tag', default: true },
      clear: { type: 'button', label: 'Saved ghosts', default: 'Delete all ghosts', onClick: function (ctx) { ctx.data().ghosts = {}; ctx.saveData(); ctx.notify('Ghosts deleted'); } }
    },
    onEnable: function (ctx) {
      var data = ctx.data(); data.ghosts = data.ghosts || {};
      var path = [], lastSample = -1;
      ctx.on('levelStart', function () { path = []; lastSample = -1; });
      at(ctx, function () {
        var o = O(), p = o.player(); if (!p || o.levelNumber() === null) return;
        var t = o.levelTime();
        if (t - lastSample >= 0.05) { path.push([Math.round(t * 100) / 100, Math.round(p.x), Math.round(p.y)]); lastSample = t; }
      });
      ctx.on('levelComplete', function (name, secs) {
        var g = data.ghosts[name];
        if (!g || secs < g.time) { data.ghosts[name] = { time: secs, path: path.slice() }; ctx.saveData(); ctx.notify('New ghost saved (' + secs.toFixed(2) + 's)'); }
      });
      draw(ctx, function (g, info) {
        var o = O(), gh = data.ghosts[o.layoutName()]; if (!gh || !info.player) return;
        var t = o.levelTime(), pts = gh.path, i = 0;
        while (i < pts.length - 1 && pts[i + 1][0] < t) i++;
        var a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)], k = b[0] > a[0] ? Math.min(1, (t - a[0]) / (b[0] - a[0])) : 0;
        var x = a[1] + (b[1] - a[1]) * k, y = a[2] + (b[2] - a[2]) * k;
        var L = info.player.layer, tl = o.toScreen(L, x - 16, y - 32), br = o.toScreen(L, x + 16, y + 32);
        if (!tl || !br) return;
        var col = ctx.get('color');
        g.fillStyle = o.hexA(col, 0.28); g.strokeStyle = o.hexA(col, 0.8); g.lineWidth = 2;
        g.beginPath(); if (g.roundRect) g.roundRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y, 8); else g.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y); g.fill(); g.stroke();
        if (ctx.get('label')) { g.fillStyle = col; g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('PB ' + gh.time.toFixed(2), (tl.x + br.x) / 2, tl.y - 5); }
      }, 3);
    }
  });

  M.register({
    id: 'rewind', name: 'Rewind', category: CAT,
    description: 'Hold the rewind key to run time backwards, like a racing game.',
    hudPos: { x: 45, y: 50 },
    settings: {
      key: { type: 'key', label: 'Rewind key', default: 'KeyB' },
      seconds: { type: 'slider', label: 'How far back', default: 5, min: 1, max: 20, step: 1, unit: ' s' },
      speed: { type: 'slider', label: 'Rewind speed', default: 1, min: 1, max: 4, step: 1, unit: '×' }
    },
    onEnable: function (ctx) {
      var buf = [], layout = '', rewinding = false;
      var tint = document.createElement('div');
      tint.setAttribute('data-ovo-ui', '');
      tint.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483300;display:none;background:radial-gradient(ellipse at center,transparent 50%,rgba(34,211,238,.25));box-shadow:inset 0 0 0 4px rgba(34,211,238,.6)';
      ctx.addElement(tint);
      var was = false;
      bt(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); buf = []; }
        rewinding = !!o.keys[ctx.get('key')] && buf.length > 0;
        tint.style.display = rewinding ? 'block' : 'none';
        if (rewinding) {
          var s = null;
          for (var i = 0; i < ctx.get('speed') && buf.length; i++) s = buf.pop();
          if (s) { o.loadState(s); b.enabled = false; }
        } else {
          if (was) { b.enabled = true; b.dx = 0; b.dy = 0; }
          var st = o.saveState(); if (st) { buf.push(st); if (buf.length > ctx.get('seconds') * 60) buf.shift(); }
        }
        was = rewinding;
      });
      ctx.onCleanup(function () { var b = O().platform(); if (b && was) b.enabled = true; });
    }
  });

  M.register({
    id: 'practice-respawn', name: 'Practice Respawn', category: CAT,
    description: 'When you die, you come back on the last ground you stood on instead of the level start.',
    onEnable: function (ctx) {
      var last = null, layout = '', acc = 0;
      at(ctx, function (rt) {
        var o = O(); if (o.layoutName() !== layout) { layout = o.layoutName(); last = null; }
        acc += rt.dt || 0;
        if (o.onFloor() && acc > 0.25 && !o.touching('spikes').length) { acc = 0; last = o.saveState(); if (last) { last.dx = 0; last.dy = 0; } }
      });
      ctx.on('respawn', function () { var s = last; if (s) setTimeout(function () { if (O().loadState(s)) F().burstAtPlayer({ count: 16, color: '#3ee08f', gravity: 0, speed: 180, life: 0.5 }); }, 60); });
    }
  });

  // =========================================================================
  // Positioning
  // =========================================================================
  M.register({
    id: 'set-position', name: 'Set Position', category: CAT, kind: 'action',
    description: 'Teleport to exact coordinates (or move by an amount).',
    settings: {
      x: { type: 'number', label: 'X', default: 0 },
      y: { type: 'number', label: 'Y', default: 0 },
      relative: { type: 'toggle', label: 'Move by this amount instead', default: false },
      stop: { type: 'toggle', label: 'Stop all speed', default: true }
    },
    onRun: function (ctx) {
      var o = O(), p = o.player(), b = o.platform(); if (!p) return;
      var x = Number(ctx.get('x')), y = Number(ctx.get('y'));
      if (ctx.get('relative')) { x += p.x; y += p.y; }
      o.setPos(p, x, y);
      if (b && ctx.get('stop')) { b.dx = 0; b.dy = 0; }
    }
  });

  M.register({
    id: 'copy-position', name: 'Copy Position', category: CAT, kind: 'action',
    description: 'Copies your exact x, y and fills them into Set Position.',
    onRun: function (ctx) {
      var p = O().player(); if (!p) return;
      var x = r1(p.x), y = r1(p.y);
      M.setSetting('set-position', 'x', x); M.setSetting('set-position', 'y', y); M.setSetting('set-position', 'relative', false);
      try { navigator.clipboard.writeText(x + ', ' + y); } catch (e) { /* ignore */ }
      ctx.notify(x + ', ' + y + ' copied');
    }
  });

  M.register({
    id: 'pixel-nudge', name: 'Pixel Nudge', category: CAT,
    description: 'Move the player by exact pixel steps with I J K L, for lining up precise setups.',
    settings: {
      step: { type: 'slider', label: 'Step', default: 1, min: 0.1, max: 32, step: 0.1, unit: ' px' },
      stop: { type: 'toggle', label: 'Freeze speed when nudging', default: true }
    },
    onEnable: function (ctx) {
      var dirs = { KeyJ: [-1, 0], KeyL: [1, 0], KeyI: [0, -1], KeyK: [0, 1] };
      ctx.listen(window, 'keydown', function (e) {
        var d = dirs[e.code]; if (!d) return;
        var o = O(), p = o.player(), b = o.platform(); if (!p) return;
        e.preventDefault();
        var s = ctx.get('step') * (e.shiftKey ? 10 : 1);
        o.setPos(p, p.x + d[0] * s, p.y + d[1] * s);
        if (b && ctx.get('stop')) { b.dx = 0; b.dy = 0; }
      }, true);
    }
  });

  M.register({
    id: 'velocity-injector', name: 'Velocity Injector', category: CAT, kind: 'action',
    description: 'Set or add an exact speed to the player, to test what happens at any velocity.',
    settings: {
      dx: { type: 'number', label: 'dx (right +)', default: 800 },
      dy: { type: 'number', label: 'dy (down +)', default: -600 },
      mode: { type: 'select', label: 'Mode', default: 'set', options: [{ value: 'set', label: 'Set' }, { value: 'add', label: 'Add' }] },
      unclamp: { type: 'toggle', label: 'Let it go past max speed (1 s)', default: true }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform(); if (!b) return;
      var dx = Number(ctx.get('dx')), dy = Number(ctx.get('dy'));
      if (ctx.get('mode') === 'add') { dx += b.dx; dy += b.dy; }
      b.dx = dx; b.dy = dy;
      if (ctx.get('unclamp')) {
        var until = performance.now() + 1000;
        var off = o.onBeforeTick(function () { var bb = o.platform(); if (!bb) return; if (performance.now() < until) o.override(bb, 'maxspeed', Math.max(Math.abs(dx), 330)); else { o.unset(bb, 'maxspeed'); off(); } });
      }
    }
  });

  // =========================================================================
  // Collision & clipping
  // =========================================================================
  M.register({
    id: 'clip-detector', name: 'Clip Detector', category: CAT,
    description: 'Alerts you whenever the player ends up inside a wall or floor (a clip).',
    hudPos: { x: 40, y: 60 },
    settings: { sound: { type: 'toggle', label: 'Beep on clip', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), count = 0, inside = false, log = [];
      at(ctx, function () {
        var o = O(), p = o.player(); if (!p) return;
        var now = o.inSolid(p);
        if (now && !inside) {
          count++; log.unshift(o.layoutName().replace('Level ', 'L') + ' @ ' + Math.round(p.x) + ',' + Math.round(p.y) + ' (' + o.levelTime().toFixed(2) + 's)'); log = log.slice(0, 5);
          if (ctx.get('sound')) F().sfx.blip();
          F().textAtPlayer('CLIP!', { color: '#ff6b6b', size: 18 });
        }
        inside = now;
      });
      draw(ctx, function (g, info) { if (inside && info.player) { var pts = O().outline(info.player); O().drawPoly(g, pts, '#ff3b3b', 'rgba(255,59,59,.3)', 3); } }, 12);
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Clips</span> <b class="acc mono">' + count + '</b>' + (inside ? ' <b style="text-decoration:underline">INSIDE SOLID</b>' : '') +
          (log.length ? '<div class="dim mono" style="font-size:11px;margin-top:2px">' + log.map(esc).join('<br>') + '</div>' : '');
      });
    }
  });

  M.register({
    id: 'clip-launcher', name: 'Clip Launcher', category: CAT, kind: 'action',
    description: 'Fires you at a wall at extreme speed for a few frames, to test if it can be clipped through.',
    settings: {
      speed: { type: 'slider', label: 'Speed', default: 6000, min: 500, max: 30000, step: 500, unit: ' px/s' },
      frames: { type: 'slider', label: 'Frames', default: 2, min: 1, max: 10, step: 1 },
      dir: { type: 'select', label: 'Direction', default: 'facing', options: [{ value: 'facing', label: 'Facing' }, { value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }] }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform(); if (!b) return;
      var left = ctx.get('frames'), sp = ctx.get('speed'), d = ctx.get('dir'), face = o.inputX() || (b.dx < 0 ? -1 : 1);
      var off = o.onBeforeTick(function () {
        var bb = o.platform(); if (!bb) return off();
        if (left-- > 0) {
          o.override(bb, 'maxspeed', sp); o.override(bb, 'maxFall', sp);
          if (d === 'facing') bb.dx = face * sp; else { bb.dy = d === 'up' ? -sp : sp; bb.dx = 0; }
        } else { o.unset(bb, 'maxspeed'); o.unset(bb, 'maxFall'); bb.dx = 0; if (d !== 'facing') bb.dy = 0; off(); }
      });
    }
  });

  var TOUCH_GROUPS = [['spikes', 'Spike'], ['rockets', 'Rocket'], ['portals', 'Portal'], ['flag', 'Flag'], ['coins', 'Coin'], ['jumpboost', 'Jump boost'], ['gravity', 'Gravity zone'], ['triggers', 'Trigger'], ['jumpthrough', 'Platform']];
  M.register({
    id: 'collision-log', name: 'Collision Log', category: CAT,
    description: 'Lists everything you are touching, and a log of every new contact with timestamps.',
    hudPos: { x: 80, y: 4 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), was = {}, log = [];
      at(ctx, function () {
        var o = O(); if (!o.player()) return;
        TOUCH_GROUPS.forEach(function (g) {
          var t = o.touching(g[0]).length > 0;
          if (t && !was[g[0]]) { log.unshift(o.levelTime().toFixed(2) + 's ' + g[1]); log = log.slice(0, 6); }
          was[g[0]] = t;
        });
        if (o.inSolid(o.player())) { if (!was.solid) { log.unshift(o.levelTime().toFixed(2) + 's INSIDE SOLID'); log = log.slice(0, 6); } was.solid = true; } else was.solid = false;
      });
      ctx.on('tick', function () {
        var now = TOUCH_GROUPS.filter(function (g) { return was[g[0]]; }).map(function (g) { return g[1]; });
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">TOUCHING</div>' + (now.length ? esc(now.join(', ')) : '<span class="dim">nothing</span>') +
          (log.length ? '<div class="dim mono" style="font-size:11px;margin-top:3px">' + log.map(esc).join('<br>') + '</div>' : '');
      });
    }
  });

  function rectDist(a, b) {
    var dx = Math.max(a.left - b.right, b.left - a.right, 0), dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
    return Math.sqrt(dx * dx + dy * dy);
  }
  M.register({
    id: 'near-miss', name: 'Near-Miss Meter', category: CAT,
    description: 'How close you got to a spike without dying. Pixel-perfect dodges get a shout-out.',
    hudPos: { x: 40, y: 70 },
    settings: { close: { type: 'slider', label: '“Close call” distance', default: 4, min: 0, max: 30, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), now = Infinity, best = Infinity, cool = 0;
      ctx.on('levelStart', function () { best = Infinity; });
      at(ctx, function (rt) {
        var o = O(), p = o.player(); if (!p) return;
        var pb = bbox(p); now = Infinity;
        o.instances(['spike', 'spike2']).forEach(function (s) { now = Math.min(now, rectDist(pb, bbox(s))); });
        if (now < best) best = now;
        cool -= rt.dt || 0;
        if (now <= ctx.get('close') && now > 0 && cool <= 0) { cool = 1; F().textAtPlayer('CLOSE CALL ' + now.toFixed(1) + 'px', { color: '#ffd166', size: 15 }); }
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Nearest spike</span> <b class="mono acc">' + (isFinite(now) ? now.toFixed(1) + 'px' : '--') + '</b><br><span class="dim">Closest this try</span> <b class="mono">' + (isFinite(best) ? best.toFixed(1) + 'px' : '--') + '</b>';
      });
    }
  });

  M.register({
    id: 'corner-markers', name: 'Corner Markers', category: CAT,
    description: 'Marks every wall and floor corner. Corners are where most clips happen.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff9f43' }, size: { type: 'slider', label: 'Dot size', default: 4, min: 2, max: 10, step: 1, unit: 'px' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var o = O(), L = info.player.layer, sz = ctx.get('size');
        g.fillStyle = ctx.get('color');
        o.instances('solids').forEach(function (s) {
          var b = bbox(s); if (!b) return;
          [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]].forEach(function (c) {
            var q = o.toScreen(L, c[0], c[1]);
            if (q && q.x > -10 && q.y > -10 && q.x < info.width + 10 && q.y < info.height + 10) g.fillRect(q.x - sz / 2, q.y - sz / 2, sz, sz);
          });
        });
      }, 9);
    }
  });

  M.register({
    id: 'contact-sensors', name: 'Contact Sensors', category: CAT,
    description: 'Four sensor boxes around the player that light up when a wall, floor or ceiling is within a few pixels.',
    settings: { reach: { type: 'slider', label: 'Sensor reach', default: 2, min: 1, max: 20, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var p = info.player; if (!p) return;
        var o = O(), r = ctx.get('reach'), b = bbox(p), L = p.layer;
        [[-r, 0, 'left'], [r, 0, 'right'], [0, r, 'down'], [0, -r, 'up']].forEach(function (d) {
          var hit = o.solidAt(p, p.x + d[0], p.y + d[1]);
          var x0 = d[0] < 0 ? b.left - 6 : d[0] > 0 ? b.right : b.left, y0 = d[1] > 0 ? b.bottom : d[1] < 0 ? b.top - 6 : b.top;
          var w = d[0] ? 6 : b.right - b.left, h = d[1] ? 6 : b.bottom - b.top;
          var a = o.toScreen(L, x0, y0), c = o.toScreen(L, x0 + w, y0 + h); if (!a || !c) return;
          g.fillStyle = hit ? 'rgba(62,224,143,.7)' : 'rgba(255,255,255,.12)';
          g.fillRect(a.x, a.y, c.x - a.x, c.y - a.y);
        });
      }, 11);
    }
  });

  M.register({
    id: 'pushout-detector', name: 'Push-Out Detector', category: CAT,
    description: 'Shows when the game shoves the player out of a wall (moves you more than your speed explains).',
    settings: { min: { type: 'slider', label: 'Minimum shove', default: 3, min: 1, max: 40, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      var before = null, marks = [];
      bt(ctx, function () { var p = O().player(), b = O().platform(); before = p && b ? { x: p.x, y: p.y, dx: b.dx, dy: b.dy } : null; });
      at(ctx, function (rt) {
        var p = O().player(); if (!p || !before) return;
        var dt = rt.dt || 0, ex = before.x + before.dx * dt, ey = before.y + before.dy * dt;
        var off = Math.hypot(p.x - ex, p.y - ey);
        if (off > ctx.get('min') && off < 400) marks.push({ x1: ex, y1: ey, x2: p.x, y2: p.y, t: performance.now() });
        if (marks.length > 40) marks.shift();
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var o = O(), L = info.player.layer, now = performance.now();
        marks = marks.filter(function (m) { return now - m.t < 1500; });
        g.strokeStyle = '#ff6bd6'; g.lineWidth = 2;
        marks.forEach(function (m) {
          var a = o.toScreen(L, m.x1, m.y1), b = o.toScreen(L, m.x2, m.y2); if (!a || !b) return;
          g.globalAlpha = 1 - (now - m.t) / 1500;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          g.beginPath(); g.arc(b.x, b.y, 3, 0, 6.283); g.stroke();
        });
      }, 12);
    }
  });

  M.register({
    id: 'phase-floors', name: 'Phase Through Floors', category: CAT,
    description: 'All solids stop being solid while this is on. Best on a Hold keybind.',
    onEnable: function (ctx) {
      var touched = [];
      bt(ctx, function () {
        O().instances('solids').forEach(function (s) { if (s.extra && s.extra.solidEnabled) { s.extra.solidEnabled = false; touched.push(s); } });
      });
      ctx.onCleanup(function () { touched.forEach(function (s) { if (s.extra) s.extra.solidEnabled = true; }); });
    }
  });

  function simulate(p, x, y, vx, vy, g, maxFall, steps, dt, stopOnSolid) {
    var o = O(), pts = [];
    for (var i = 0; i < steps; i++) {
      vy = Math.min(vy + g * dt, maxFall);
      x += vx * dt; y += vy * dt;
      pts.push({ x: x, y: y });
      if (stopOnSolid && i > 1 && o.solidAt(p, x, y)) return { pts: pts, hit: { x: x, y: y, t: (i + 1) * dt } };
    }
    return { pts: pts, hit: null };
  }
  M.register({
    id: 'trajectory', name: 'Jump Arc Preview', category: CAT,
    description: 'Draws the path a jump would take if you jumped right now.',
    settings: {
      color: { type: 'color', label: 'Color', default: '#ffd166' },
      collide: { type: 'toggle', label: 'Stop the arc at walls', default: true }
    },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, b = o.platform(); if (!p || !b) return;
        var dir = o.inputX() || (b.dx < 0 ? -1 : b.dx > 0 ? 1 : 0);
        var vx = dir ? dir * Math.max(Math.abs(b.dx), b.maxspeed) : 0;
        var sim = simulate(p, p.x, p.y, vx, -b.jumpStrength, b.g, b.maxFall, 90, 1 / 60, ctx.get('collide'));
        g.fillStyle = ctx.get('color');
        sim.pts.forEach(function (q, i) { if (i % 2) return; var s = o.toScreen(p.layer, q.x, q.y + p.height / 2); if (s) { g.beginPath(); g.arc(s.x, s.y, 2.2, 0, 6.283); g.fill(); } });
      }, 8);
    }
  });

  M.register({
    id: 'landing-predictor', name: 'Landing Predictor', category: CAT,
    description: 'While you’re in the air, marks exactly where you’ll land and how long until you do.',
    settings: { color: { type: 'color', label: 'Color', default: '#3ee08f' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, b = o.platform(); if (!p || !b || o.onFloor()) return;
        var sim = simulate(p, p.x, p.y, b.dx, b.dy, b.g, b.maxFall, 180, 1 / 60, true);
        var col = ctx.get('color');
        g.strokeStyle = o.hexA(col, 0.5); g.setLineDash([4, 5]); g.lineWidth = 1.5; g.beginPath();
        sim.pts.forEach(function (q, i) { var s = o.toScreen(p.layer, q.x, q.y + p.height / 2); if (!s) return; if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
        g.stroke(); g.setLineDash([]);
        if (sim.hit) {
          var s = o.toScreen(p.layer, sim.hit.x, sim.hit.y + p.height / 2); if (!s) return;
          g.strokeStyle = col; g.lineWidth = 3;
          g.beginPath(); g.moveTo(s.x - 8, s.y - 8); g.lineTo(s.x + 8, s.y + 8); g.moveTo(s.x + 8, s.y - 8); g.lineTo(s.x - 8, s.y + 8); g.stroke();
          g.fillStyle = col; g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(sim.hit.t.toFixed(2) + 's', s.x, s.y - 12);
        }
      }, 8);
    }
  });

  M.register({
    id: 'overlap-highlight', name: 'Overlap Highlighter', category: CAT,
    description: 'Lights up every object you are currently touching.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff4dff' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(); if (!info.player) return;
        var col = ctx.get('color');
        g.shadowColor = col; g.shadowBlur = 14;
        ['spikes', 'rockets', 'portals', 'flag', 'coins', 'jumpboost', 'gravity', 'triggers', 'jumpthrough'].forEach(function (gr) {
          o.touching(gr).forEach(function (i) { o.drawPoly(g, o.outline(i), col, o.hexA(col, 0.25), 3); });
        });
      }, 13);
    }
  });

  M.register({
    id: 'bounds-viewer', name: 'Level Bounds', category: CAT,
    description: 'Outlines the edges of the level and shades everything outside them (out of bounds).',
    settings: { color: { type: 'color', label: 'Edge color', default: '#ff4d6d' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, rt = info.rt; if (!p || !rt.running_layout) return;
        var L = rt.running_layout, a = o.toScreen(p.layer, 0, 0), b = o.toScreen(p.layer, L.width, L.height); if (!a || !b) return;
        g.fillStyle = 'rgba(255,40,80,.12)';
        g.fillRect(0, 0, info.width, Math.max(0, a.y)); g.fillRect(0, b.y, info.width, info.height - b.y);
        g.fillRect(0, a.y, Math.max(0, a.x), b.y - a.y); g.fillRect(b.x, a.y, info.width - b.x, b.y - a.y);
        g.strokeStyle = ctx.get('color'); g.setLineDash([10, 6]); g.lineWidth = 2; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }, -4);
    }
  });

  M.register({
    id: 'freecam', name: 'Free Camera', category: CAT,
    description: 'Detach the camera and fly it around the level with I J K L to scout routes.',
    settings: {
      speed: { type: 'slider', label: 'Camera speed', default: 900, min: 100, max: 4000, step: 50, unit: ' px/s' },
      freeze: { type: 'toggle', label: 'Freeze the player meanwhile', default: true }
    },
    onEnable: function (ctx) {
      var cam = null;
      ctx.on('tick', function (dt) {
        var o = O(), rt = o.rt(); if (!rt || !rt.running_layout) return;
        var L = rt.running_layout;
        if (!cam) cam = { x: L.scrollX, y: L.scrollY };
        var s = ctx.get('speed') * dt * (o.down('ShiftLeft', 'ShiftRight') ? 3 : 1);
        if (o.keys.KeyJ) cam.x -= s; if (o.keys.KeyL) cam.x += s; if (o.keys.KeyI) cam.y -= s; if (o.keys.KeyK) cam.y += s;
      });
      ctx.on('layoutChanged', function () { cam = null; });
      ctx.onCleanup(O().onBeforeDraw(function (rt) { var L = rt.running_layout; if (cam && L) { L.scrollX = cam.x; L.scrollY = cam.y; } }));
      bt(ctx, function () { var b = O().platform(); if (b && ctx.get('freeze')) { b.enabled = false; b.dx = 0; b.dy = 0; } else if (b) b.enabled = true; });
      ctx.onCleanup(function () { var b = O().platform(); if (b) b.enabled = true; });
    }
  });

  M.register({
    id: 'hitbox-scale', name: 'Hitbox Resizer', category: CAT,
    description: 'Shrink or stretch the player’s real collision box (the character art stays the same). Tiny boxes fit through gaps.',
    settings: {
      w: { type: 'slider', label: 'Width', default: 0.5, min: 0.1, max: 3, step: 0.05, unit: '×' },
      h: { type: 'slider', label: 'Height', default: 0.5, min: 0.1, max: 3, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      bt(ctx, function () {
        var p = O().player(); if (!p) return;
        O().scale(p, 'width', ctx.get('w')); O().scale(p, 'height', ctx.get('h')); p.set_bbox_changed();
      });
    },
    onDisable: function () { var p = O().player(); if (p) { O().unset(p, 'width'); O().unset(p, 'height'); p.set_bbox_changed(); } }
  });
})();

})();

// ----- mods/fun.js -----
;(function(){
// OvO Client - Fun: chaos physics and silly stuff
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Fun';
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function unclamp(b, v) { O().override(b, 'maxspeed', Math.max(b.maxspeed, Math.abs(v))); }

  // =========================================================================
  // Chaos physics
  // =========================================================================
  M.register({
    id: 'random-gravity', name: 'Random Gravity', category: CAT,
    description: 'Gravity changes to a random strength every few seconds.',
    settings: {
      every: { type: 'slider', label: 'Change every', default: 4, min: 1, max: 20, step: 0.5, unit: ' s' },
      min: { type: 'slider', label: 'Weakest', default: 0.15, min: 0, max: 1, step: 0.05, unit: '×' },
      max: { type: 'slider', label: 'Strongest', default: 2.2, min: 1, max: 4, step: 0.1, unit: '×' }
    },
    onEnable: function (ctx) {
      var mult = 1, t = 0;
      ctx.on('tick', function (dt) {
        t += dt;
        if (t >= ctx.get('every')) { t = 0; mult = rnd(ctx.get('min'), ctx.get('max')); F().textAtPlayer('GRAVITY ' + mult.toFixed(2) + '×', { color: mult < 1 ? '#22d3ee' : '#ff9f43', size: 16 }); }
      });
      bt(ctx, function () { var b = plat(); if (b) O().scale(b, 'g', mult); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'g'); }
  });

  M.register({
    id: 'earthquake', name: 'Earthquake', category: CAT,
    description: 'The screen shakes and the ground keeps bumping you around.',
    settings: { power: { type: 'slider', label: 'Strength', default: 5, min: 1, max: 20, step: 1 } },
    onEnable: function (ctx) {
      ctx.on('tick', function () { F().shake(ctx.get('power')); });
      bt(ctx, function () {
        var b = plat(); if (!b || Math.random() > 0.04) return;
        b.dx += rnd(-1, 1) * ctx.get('power') * 40;
        if (O().onFloor()) b.dy = -ctx.get('power') * 25;
      });
    }
  });

  M.register({
    id: 'trampoline', name: 'Trampoline Floors', category: CAT,
    description: 'Every floor is bouncy. Land and you fly back up.',
    settings: { power: { type: 'slider', label: 'Bounce power', default: 1.1, min: 0.5, max: 2.5, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      ctx.on('playerLand', function (dy) {
        var b = plat(); if (!b || dy < 120) return;
        b.dy = -Math.max(b.jumpStrength * ctx.get('power'), dy * 0.92);
        F().burstAtPlayer({ count: 8, color: '#a3e635', speed: 140, angle: Math.PI / 2, spread: 2, life: 0.4 });
      });
    }
  });

  M.register({
    id: 'moon-mode', name: 'Moon Mode', category: CAT,
    description: 'Low gravity, floaty jumps and slow falls, like walking on the moon.',
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (!b) return; O().scale(b, 'g', 0.22); O().scale(b, 'jumpStrength', 0.75); O().scale(b, 'maxFall', 0.35); });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'g'); O().unset(b, 'jumpStrength'); O().unset(b, 'maxFall'); } }
  });

  M.register({
    id: 'charge-jump', name: 'Charge Jump', category: CAT,
    description: 'Hold the charge key, then let go for a super jump. The longer you hold, the higher you go.',
    settings: {
      key: { type: 'key', label: 'Charge key', default: 'KeyU' },
      max: { type: 'slider', label: 'Max power', default: 2.6, min: 1.2, max: 5, step: 0.1, unit: '×' },
      time: { type: 'slider', label: 'Time to full charge', default: 1.2, min: 0.3, max: 4, step: 0.1, unit: ' s' },
      air: { type: 'toggle', label: 'Works in mid-air', default: false }
    },
    onEnable: function (ctx) {
      var charge = 0, held = false;
      ctx.on('tick', function (dt) {
        var down = !!O().keys[ctx.get('key')];
        if (down) { charge = Math.min(1, charge + dt / ctx.get('time')); held = true; }
        else if (held) {
          held = false;
          var b = plat();
          if (b && (O().onFloor() || ctx.get('air'))) {
            b.dy = -b.jumpStrength * (1 + (ctx.get('max') - 1) * charge);
            F().burstAtPlayer({ count: Math.round(10 + 30 * charge), color: '#ffd166', speed: 260, angle: Math.PI / 2, spread: 1.4, life: 0.5 });
            if (charge > 0.95) F().textAtPlayer('MAX!', { color: '#ffd166' });
          }
          charge = 0;
        }
      });
      draw(ctx, function (g, info) {
        if (!held || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(c.x - 22, c.y - 52, 44, 7);
        g.fillStyle = charge > 0.95 ? '#ff4d6d' : '#ffd166'; g.fillRect(c.x - 21, c.y - 51, 42 * charge, 5);
      }, 14);
    }
  });

  M.register({
    id: 'rocket-boots', name: 'Rocket Boots', category: CAT,
    description: 'Hold the boost key to fly upward on rocket power. Fuel refills on the ground.',
    settings: {
      key: { type: 'key', label: 'Boost key', default: 'KeyE' },
      thrust: { type: 'slider', label: 'Thrust', default: 2600, min: 800, max: 8000, step: 100 },
      fuel: { type: 'slider', label: 'Fuel', default: 1.5, min: 0.3, max: 10, step: 0.1, unit: ' s' }
    },
    onEnable: function (ctx) {
      var fuel = ctx.get('fuel');
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0.016;
        if (O().onFloor()) fuel = Math.min(ctx.get('fuel'), fuel + dt * 2);
        if (O().keys[ctx.get('key')] && fuel > 0) {
          fuel -= dt;
          b.dy = Math.max(b.dy - ctx.get('thrust') * dt, -b.jumpStrength * 1.2);
          var c = F().playerCenter();
          if (c) F().burst(c.x, c.bottom, { count: 3, colors: ['#ff9f43', '#ffd166', '#ff4d6d'], speed: 260, angle: Math.PI / 2, spread: 0.6, life: 0.35, gravity: -200, size: 6 });
        }
      });
      draw(ctx, function (g, info) {
        if (!info.player || fuel >= ctx.get('fuel')) return;
        var c = O().center(info.player); if (!c) return;
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(c.x + 22, c.y - 30, 6, 60);
        var k = Math.max(0, fuel / ctx.get('fuel'));
        g.fillStyle = k > 0.3 ? '#ff9f43' : '#ff4d6d'; g.fillRect(c.x + 23, c.y + 29 - 58 * k, 4, 58 * k);
      }, 14);
    }
  });

  M.register({
    id: 'grapple', name: 'Grappling Hook', category: CAT,
    description: 'Hold the mouse button on a spot to shoot a rope and swing toward it.',
    settings: {
      button: { type: 'select', label: 'Mouse button', default: 'left', options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }] },
      range: { type: 'slider', label: 'Rope range', default: 700, min: 150, max: 3000, step: 50, unit: ' px' },
      pull: { type: 'slider', label: 'Pull strength', default: 2800, min: 500, max: 10000, step: 100 },
      color: { type: 'color', label: 'Rope color', default: '#e5e7eb' }
    },
    onEnable: function (ctx) {
      var anchor = null;
      var cv = O().canvas() || document;
      var btn = function () { return ctx.get('button') === 'right' ? 2 : 0; };
      ctx.listen(cv, 'mousedown', function (e) {
        if (e.button !== btn()) return;
        var p = O().player(); if (!p) return;
        var w = O().toLayer(p.layer, e.clientX, e.clientY); if (!w) return;
        if (Math.hypot(w.x - p.x, w.y - p.y) > ctx.get('range')) { F().textAtPlayer('too far', { size: 12 }); return; }
        anchor = w; e.preventDefault(); e.stopPropagation();
        F().sfx.whoosh();
      }, true);
      ctx.listen(window, 'mouseup', function (e) { if (e.button === btn()) anchor = null; }, true);
      ctx.listen(cv, 'contextmenu', function (e) { if (ctx.get('button') === 'right') e.preventDefault(); }, true);
      ctx.on('layoutChanged', function () { anchor = null; });
      bt(ctx, function (rt) {
        var p = O().player(), b = plat(); if (!p || !b) return;
        if (!anchor) { O().unset(b, 'maxspeed'); return; }
        var dt = rt.dt || 0.016, dx = anchor.x - p.x, dy = anchor.y - p.y, d = Math.hypot(dx, dy) || 1;
        b.dx += dx / d * ctx.get('pull') * dt; b.dy += dy / d * ctx.get('pull') * dt;
        O().override(b, 'maxspeed', 1400);
      });
      draw(ctx, function (g, info) {
        if (!anchor || !info.player) return;
        var a = O().toScreen(info.player.layer, anchor.x, anchor.y), c = O().center(info.player); if (!a || !c) return;
        g.strokeStyle = ctx.get('color'); g.lineWidth = 2.5; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(a.x, a.y); g.stroke();
        g.fillStyle = ctx.get('color'); g.beginPath(); g.arc(a.x, a.y, 5, 0, 6.283); g.fill();
      }, 14);
      ctx.onCleanup(function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); });
    }
  });

  M.register({
    id: 'wind', name: 'Wind', category: CAT,
    description: 'A strong wind with gusts pushes you sideways.',
    settings: {
      force: { type: 'slider', label: 'Wind strength', default: 500, min: 50, max: 3000, step: 50 },
      dir: { type: 'select', label: 'Blows', default: 'left', options: [{ value: 'left', label: '← Left' }, { value: 'right', label: 'Right →' }, { value: 'switch', label: 'Switches' }] },
      gusts: { type: 'toggle', label: 'Gusts', default: true }
    },
    onEnable: function (ctx) {
      var t = 0;
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0.016; t += dt;
        var d = ctx.get('dir') === 'left' ? -1 : ctx.get('dir') === 'right' ? 1 : (Math.sin(t * 0.4) > 0 ? 1 : -1);
        var gust = ctx.get('gusts') ? 0.6 + 0.8 * Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.63)) : 1;
        b.dx += d * ctx.get('force') * gust * dt * 3;
        if (Math.random() < 0.3) { var c = F().playerCenter(); if (c) F().burst(c.x - d * 400 + rnd(-50, 50), c.y + rnd(-200, 200), { count: 1, color: 'rgba(200,220,255,.7)', speed: 600 * gust, angle: d > 0 ? 0 : Math.PI, spread: 0.1, gravity: 0, life: 0.9, size: 3 }); }
      });
    }
  });

  M.register({
    id: 'reverse-controls', name: 'Reverse Controls', category: CAT, keybind: '',
    description: 'Left goes right and right goes left. Good luck.',
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (!b) return; var l = b.simleft; b.simleft = b.simright; b.simright = l; });
    }
  });

  M.register({
    id: 'sonic', name: 'Sonic Mode', category: CAT,
    description: 'Gotta go fast: huge speed, instant acceleration and a blue speed trail.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 2.8, min: 1.5, max: 6, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      bt(ctx, function () {
        var b = plat(); if (!b) return;
        O().scale(b, 'maxspeed', ctx.get('speed')); O().scale(b, 'acc', 4);
        if (Math.abs(b.dx) > 500) { var c = F().playerCenter(); if (c) F().burst(c.x, c.y, { count: 2, colors: ['#3b82f6', '#60a5fa', '#e0f2fe'], speed: 30, gravity: 0, life: 0.35, size: 7, jitter: 30 }); }
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'maxspeed'); O().unset(b, 'acc'); } }
  });

  M.register({
    id: 'chaos-teleport', name: 'Chaos Teleport', category: CAT,
    description: 'Every few seconds you get teleported a short random distance.',
    settings: {
      every: { type: 'slider', label: 'Every', default: 5, min: 1, max: 30, step: 0.5, unit: ' s' },
      range: { type: 'slider', label: 'Range', default: 180, min: 30, max: 1000, step: 10, unit: ' px' }
    },
    onEnable: function (ctx) {
      var t = 0;
      ctx.on('tick', function (dt) {
        t += dt; if (t < ctx.get('every')) return; t = 0;
        var o = O(), p = o.player(); if (!p) return;
        for (var i = 0; i < 15; i++) {
          var x = p.x + rnd(-1, 1) * ctx.get('range'), y = p.y + rnd(-1, 0.3) * ctx.get('range');
          if (!o.solidAt(p, x, y)) {
            F().burstAtPlayer({ count: 16, color: '#b388ff', speed: 200, gravity: 0, life: 0.4 });
            o.setPos(p, x, y);
            F().burstAtPlayer({ count: 16, color: '#b388ff', speed: 200, gravity: 0, life: 0.4 });
            return;
          }
        }
      });
    }
  });

  M.register({
    id: 'spring-walls', name: 'Bouncy Walls', category: CAT,
    description: 'Run into a wall and you bounce off it like a pinball.',
    settings: { bounce: { type: 'slider', label: 'Bounciness', default: 0.9, min: 0.3, max: 1.5, step: 0.05 } },
    onEnable: function (ctx) {
      var prev = 0;
      bt(ctx, function () { var b = plat(); if (b) prev = b.dx; });
      at(ctx, function () {
        var b = plat(), p = O().player(); if (!b || !p) return;
        if (Math.abs(prev) > 220 && Math.abs(b.dx) < 20 && O().solidAt(p, p.x + (prev > 0 ? 2 : -2), p.y)) {
          b.dx = -prev * ctx.get('bounce'); unclamp(b, b.dx);
          if (!O().onFloor()) b.dy = Math.min(b.dy, -250);
          F().burstAtPlayer({ count: 8, color: '#f472b6', speed: 150, life: 0.3 });
        } else if (Math.abs(b.dx) < 340) O().unset(b, 'maxspeed');
      });
    }
  });

  M.register({
    id: 'knockback-spikes', name: 'Knockback Spikes', category: CAT,
    description: 'Spikes don’t kill you, they launch you away instead.',
    settings: { power: { type: 'slider', label: 'Launch power', default: 650, min: 200, max: 2000, step: 50 } },
    onEnable: function (ctx) {
      O().lockHazards('knockback-spikes', true);
      var cool = 0;
      at(ctx, function (rt) {
        cool -= rt.dt || 0; if (cool > 0) return;
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        var pb = p.bbox;
        o.instances(['spike', 'spike2', 'rocket']).forEach(function (s) {
          if (cool > 0) return;
          if (s.update_bbox) s.update_bbox();
          var sb = s.bbox;
          if (!(pb.right > sb.left && pb.left < sb.right && pb.bottom > sb.top && pb.top < sb.bottom)) return;
          var dir = p.x >= s.x ? 1 : -1;
          b.dx = dir * ctx.get('power'); unclamp(b, b.dx); b.dy = -ctx.get('power') * 0.8;
          F().shake(8); F().burstAtPlayer({ count: 14, color: '#ff4d6d', speed: 220, life: 0.4 }); cool = 0.35;
        });
      });
    },
    onDisable: function () { O().lockHazards('knockback-spikes', false); var b = plat(); if (b) O().unset(b, 'maxspeed'); }
  });

  M.register({
    id: 'black-hole', name: 'Black Hole', category: CAT,
    description: 'Drop a black hole at your mouse that sucks in you and the coins.',
    settings: {
      key: { type: 'key', label: 'Place at mouse', default: 'KeyY' },
      strength: { type: 'slider', label: 'Pull', default: 2200, min: 300, max: 8000, step: 100 },
      radius: { type: 'slider', label: 'Radius', default: 500, min: 100, max: 2000, step: 25, unit: ' px' }
    },
    onEnable: function (ctx) {
      var hole = null, mouse = { x: 0, y: 0 };
      ctx.listen(window, 'mousemove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, true);
      ctx.listen(window, 'keydown', function (e) {
        if (e.code !== ctx.get('key') || e.repeat) return;
        var p = O().player(); if (!p) return;
        hole = hole ? null : O().toLayer(p.layer, mouse.x, mouse.y);
        if (hole) F().sfx.boom();
      }, true);
      ctx.on('layoutChanged', function () { hole = null; });
      bt(ctx, function (rt) {
        if (!hole) return;
        var o = O(), p = o.player(), b = o.platform(), dt = rt.dt || 0.016, R = ctx.get('radius');
        if (p && b) {
          var dx = hole.x - p.x, dy = hole.y - p.y, d = Math.hypot(dx, dy);
          if (d < R && d > 5) { var k = ctx.get('strength') * (1 - d / R) * dt; b.dx += dx / d * k; b.dy += dy / d * k; o.override(b, 'maxspeed', 900); }
          else o.unset(b, 'maxspeed');
        }
        o.instances('coins').forEach(function (c) { var dx = hole.x - c.x, dy = hole.y - c.y, d = Math.hypot(dx, dy); if (d < R && d > 4) o.setPos(c, c.x + dx / d * 220 * dt, c.y + dy / d * 220 * dt); });
      });
      draw(ctx, function (g, info) {
        if (!hole || !info.player) return;
        var s = O().toScreen(info.player.layer, hole.x, hole.y); if (!s) return;
        var t = performance.now() / 300;
        var gr = g.createRadialGradient(s.x, s.y, 2, s.x, s.y, 46);
        gr.addColorStop(0, '#000'); gr.addColorStop(0.55, 'rgba(60,0,90,.9)'); gr.addColorStop(1, 'rgba(124,92,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 46, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(180,140,255,.7)'; g.lineWidth = 2;
        for (var i = 0; i < 3; i++) { g.beginPath(); g.arc(s.x, s.y, 20 + i * 9, t + i, t + i + 2.2); g.stroke(); }
      }, 2);
      ctx.onCleanup(function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); });
    }
  });

  M.register({
    id: 'speed-ramp', name: 'Momentum', category: CAT,
    description: 'The longer you keep running without stopping, the faster you get.',
    hudPos: { x: 45, y: 88 },
    settings: { max: { type: 'slider', label: 'Top multiplier', default: 2.5, min: 1.2, max: 5, step: 0.1, unit: '×' }, rate: { type: 'slider', label: 'Build-up speed', default: 0.4, min: 0.05, max: 2, step: 0.05, unit: '×/s' } },
    onEnable: function (ctx) {
      var mult = 1, hud = ctx.createHud();
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        if (Math.abs(b.dx) > b.maxspeed * 0.8 || Math.abs(b.dx) > 300) mult = Math.min(ctx.get('max'), mult + ctx.get('rate') * (rt.dt || 0.016));
        else if (Math.abs(b.dx) < 60) mult = 1;
        O().scale(b, 'maxspeed', mult);
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span class="dim">Momentum</span> <b class="acc mono">' + mult.toFixed(2) + '×</b>'; });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); }
  });

  M.register({
    id: 'pogo', name: 'Pogo Stick', category: CAT,
    description: 'You can’t stop bouncing. Boing boing boing.',
    settings: { height: { type: 'slider', label: 'Bounce height', default: 0.7, min: 0.3, max: 1.6, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (b && b.enabled && O().onFloor() && b.dy >= 0) b.dy = -b.jumpStrength * ctx.get('height'); });
    }
  });

  M.register({
    id: 'ground-slam', name: 'Ground Slam', category: CAT,
    description: 'Press down in mid-air to smash into the ground with a shockwave.',
    settings: { speed: { type: 'slider', label: 'Slam speed', default: 1800, min: 600, max: 5000, step: 100 } },
    onEnable: function (ctx) {
      var slamming = false;
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || (e.code !== 'ArrowDown' && e.code !== 'KeyS')) return;
        var b = plat(); if (!b || O().onFloor()) return;
        slamming = true; b.dx = 0;
      }, true);
      bt(ctx, function () { var b = plat(); if (b && slamming) { O().override(b, 'maxFall', ctx.get('speed')); b.dy = ctx.get('speed'); } });
      ctx.on('playerLand', function () {
        if (!slamming) return;
        slamming = false; var b = plat(); if (b) O().unset(b, 'maxFall');
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom, { count: 40, colors: ['#fff', '#cbd5e1', '#94a3b8'], speed: 420, angle: -Math.PI / 2, spread: Math.PI, gravity: 900, life: 0.6, size: 5 });
        F().shake(14); F().sfx.boom();
      });
    }
  });

  // =========================================================================
  // Silly stuff
  // =========================================================================
  M.register({
    id: 'retro-sfx', name: 'Retro Sound Effects', category: CAT,
    description: '8-bit sounds for jumping, landing, coins, dying and finishing.',
    settings: {
      volume: { type: 'slider', label: 'Volume', default: 0.25, min: 0.02, max: 1, step: 0.01 },
      jump: { type: 'toggle', label: 'Jump', default: true }, land: { type: 'toggle', label: 'Land', default: true },
      coin: { type: 'toggle', label: 'Coins', default: true }, death: { type: 'toggle', label: 'Death', default: true }, win: { type: 'toggle', label: 'Level complete', default: true }
    },
    onEnable: function (ctx) {
      var s = F().sfx;
      ctx.on('tick', function () { F().volume = ctx.get('volume'); });
      ctx.on('playerJump', function () { if (ctx.get('jump')) s.jump(); });
      ctx.on('playerLand', function (dy) { if (ctx.get('land') && dy > 200) s.land(); });
      ctx.on('coinCollected', function () { if (ctx.get('coin')) s.coin(); });
      ctx.on('respawn', function () { if (ctx.get('death')) s.death(); });
      ctx.on('levelComplete', function () { if (ctx.get('win')) s.win(); });
    }
  });

  M.register({
    id: 'party-mode', name: 'Party Mode', category: CAT,
    description: 'Confetti explodes every time you jump.',
    onEnable: function (ctx) {
      ctx.on('playerJump', function () {
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom, { count: 26, color: 'rainbow', speed: 320, angle: -Math.PI / 2, spread: 2.2, shape: 'square', life: 1.1, gravity: 700, size: 7 });
      });
    }
  });

  M.register({
    id: 'emoji-trail', name: 'Emoji Trail', category: CAT,
    description: 'Leave a trail of emoji wherever you run.',
    settings: { emoji: { type: 'text', label: 'Emoji (any, separated by spaces)', default: '⭐ 🔥 💨 ✨' }, rate: { type: 'slider', label: 'Amount', default: 0.25, min: 0.05, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      at(ctx, function () {
        var b = plat(); if (!b || Math.hypot(b.dx, b.dy) < 60 || Math.random() > ctx.get('rate')) return;
        var list = String(ctx.get('emoji')).split(/\s+/).filter(Boolean); if (!list.length) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.y, { count: 1, shape: 'text', text: list[(Math.random() * list.length) | 0], speed: 40, gravity: -40, life: 1.1, size: 5 });
      });
    }
  });

  function partsTransform(ctx, fn) {
    var touched = [];
    ctx.onCleanup(O().onBeforeDraw(function () {
      var t = performance.now() / 1000;
      O().playerParts().forEach(function (p) {
        if (touched.indexOf(p) === -1) { touched.push(p); O().base(p, 'angle'); O().base(p, 'width'); O().base(p, 'height'); }
        fn(p, t);
        p.set_bbox_changed();
      });
    }));
    ctx.onCleanup(function () { touched.forEach(function (p) { O().restore(p, 'angle'); O().restore(p, 'width'); O().restore(p, 'height'); if (p.set_bbox_changed) p.set_bbox_changed(); }); O().redraw(); });
  }
  M.register({
    id: 'wobble', name: 'Wobble', category: CAT,
    description: 'Your character wobbles like jelly.',
    settings: { amount: { type: 'slider', label: 'Wobble', default: 0.35, min: 0.05, max: 1.2, step: 0.05 }, speed: { type: 'slider', label: 'Speed', default: 8, min: 1, max: 25, step: 1 } },
    onEnable: function (ctx) {
      partsTransform(ctx, function (p, t) { p.angle = O().base(p, 'angle') + Math.sin(t * ctx.get('speed') + p.uid) * ctx.get('amount'); });
    }
  });
  M.register({
    id: 'spin', name: 'Spin', category: CAT,
    description: 'Every part of your character spins around.',
    settings: { speed: { type: 'slider', label: 'Spin speed', default: 6, min: 1, max: 30, step: 1 } },
    onEnable: function (ctx) { partsTransform(ctx, function (p, t) { p.angle = O().base(p, 'angle') + t * ctx.get('speed'); }); }
  });
  M.register({
    id: 'squash-stretch', name: 'Squash & Stretch', category: CAT,
    description: 'Cartoon physics: you stretch when you jump and squish when you land.',
    settings: { amount: { type: 'slider', label: 'Amount', default: 0.35, min: 0.1, max: 0.8, step: 0.05 } },
    onEnable: function (ctx) {
      var s = 0;
      ctx.on('playerJump', function () { s = ctx.get('amount'); });
      ctx.on('playerLand', function (dy) { if (dy > 150) s = -ctx.get('amount'); });
      ctx.on('tick', function (dt) { s *= Math.pow(0.002, dt); });
      partsTransform(ctx, function (p) { p.width = O().base(p, 'width') * (1 - s * 0.6); p.height = O().base(p, 'height') * (1 + s); });
    }
  });

  M.register({
    id: 'hype-text', name: 'Hype Text', category: CAT,
    description: 'Pop-up shouts for big jumps, high speed, coins and hard landings.',
    onEnable: function (ctx) {
      var cool = 0, words = { jump: ['WOW!', 'SICK!', 'YEET!', 'HUGE!'], fast: ['ZOOM!', 'SPEEDY!', 'NYOOM!'], coin: ['+1!', 'CHA-CHING!', 'SHINY!'], land: ['OOF!', 'BONK!', 'CRUNCH!'] };
      function say(kind, color) { if (cool > 0) return; cool = 0.6; var w = words[kind]; F().textAtPlayer(w[(Math.random() * w.length) | 0], { color: color, size: 22 }); }
      ctx.on('tick', function (dt) { cool -= dt; var b = plat(); if (b && Math.abs(b.dx) > 700) say('fast', '#22d3ee'); });
      ctx.on('playerJump', function (dy) { if (dy < -900) say('jump', '#ffd166'); });
      ctx.on('coinCollected', function () { cool = 0; say('coin', '#fde047'); });
      ctx.on('playerLand', function (dy) { if (dy > 950) say('land', '#ff6b6b'); });
    }
  });

  M.register({
    id: 'pet', name: 'Pet Buddy', category: CAT,
    description: 'A little blob buddy floats along behind you.',
    settings: { color: { type: 'color', label: 'Color', default: '#7c5cff' }, name: { type: 'text', label: 'Name', default: 'Blob' }, size: { type: 'slider', label: 'Size', default: 14, min: 6, max: 30, step: 1, unit: 'px' } },
    onEnable: function (ctx) {
      var pos = null;
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var t = performance.now() / 1000, target = { x: c.x - 40, y: c.y - 46 + Math.sin(t * 3) * 6 };
        if (!pos) pos = { x: target.x, y: target.y };
        pos.x += (target.x - pos.x) * 0.08; pos.y += (target.y - pos.y) * 0.08;
        var r = ctx.get('size'), col = ctx.get('color');
        g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 12;
        g.beginPath(); g.ellipse(pos.x, pos.y, r, r * (0.9 + Math.sin(t * 6) * 0.06), 0, 0, 6.283); g.fill();
        g.shadowBlur = 0; g.fillStyle = '#fff';
        var blink = (t % 3) > 2.85 ? 0.15 : 1, look = c.x > pos.x ? 1 : -1;
        g.beginPath(); g.ellipse(pos.x - r * 0.3 + look * 2, pos.y - r * 0.15, r * 0.2, r * 0.26 * blink, 0, 0, 6.283); g.ellipse(pos.x + r * 0.3 + look * 2, pos.y - r * 0.15, r * 0.2, r * 0.26 * blink, 0, 0, 6.283); g.fill();
        g.fillStyle = '#111'; g.beginPath(); g.arc(pos.x - r * 0.3 + look * 3.5, pos.y - r * 0.12, r * 0.09, 0, 6.283); g.arc(pos.x + r * 0.3 + look * 3.5, pos.y - r * 0.12, r * 0.09, 0, 6.283); g.fill();
        if (ctx.get('name')) { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 10px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(ctx.get('name'), pos.x, pos.y - r - 6); }
      }, 15);
    }
  });

  M.register({
    id: 'commentator', name: 'Commentator', category: CAT,
    description: 'Your character comments on what’s happening in a speech bubble.',
    onEnable: function (ctx) {
      var line = '', until = 0;
      var lines = {
        death: ['Ouch.', 'That spike came out of nowhere!', 'I meant to do that.', 'Again!', 'Lag. Definitely lag.'],
        win: ['Too easy.', 'GG!', 'Next!', 'Speedrunner moment.'],
        coin: ['Mine now.', 'Shiny!', 'Ka-ching!'],
        start: ['Let’s go!', 'Here we go…', 'Focus.', 'This one looks rough.'],
        idle: ['…hello?', 'Are we waiting for something?', '*taps foot*']
      };
      function say(k) { var l = lines[k]; line = l[(Math.random() * l.length) | 0]; until = performance.now() + 2200; }
      var idle = 0;
      ctx.on('respawn', function () { say('death'); });
      ctx.on('levelComplete', function () { say('win'); });
      ctx.on('coinCollected', function () { say('coin'); });
      ctx.on('levelStart', function (n, info) { if (!info || !info.restart) say('start'); });
      ctx.on('tick', function (dt) { var b = plat(); if (b && Math.abs(b.dx) + Math.abs(b.dy) < 5) { idle += dt; if (idle > 8) { idle = 0; say('idle'); } } else idle = 0; });
      draw(ctx, function (g, info) {
        if (performance.now() > until || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.font = '600 13px system-ui,sans-serif';
        var w = g.measureText(line).width + 18, x = c.x + 14, y = c.y - 78;
        g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2;
        g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, 28, 10); else g.rect(x, y, w, 28); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(x + 10, y + 28); g.lineTo(x + 2, y + 40); g.lineTo(x + 22, y + 28); g.fill();
        g.fillStyle = '#111'; g.textAlign = 'left'; g.fillText(line, x + 9, y + 18);
      }, 16);
    }
  });

  M.register({
    id: 'death-flip', name: 'Dramatic Deaths', category: CAT,
    description: 'Dying flips the screen and plays a sad trombone.',
    onEnable: function (ctx) {
      var timer = null;
      ctx.on('respawn', function () {
        O().setTransform('death-flip', 'rotate(180deg)');
        [392, 370, 349, 294].forEach(function (f, i) { setTimeout(function () { F().tone(f, i === 3 ? 0.6 : 0.22, 'sawtooth', i === 3 ? 260 : null, 0.5); }, i * 230); });
        clearTimeout(timer); timer = setTimeout(function () { O().setTransform('death-flip', null); }, 900);
      });
      ctx.onCleanup(function () { clearTimeout(timer); O().setTransform('death-flip', null); });
    }
  });

  M.register({
    id: 'name-tag', name: 'Name Tag', category: CAT,
    description: 'A floating name above your character, great for videos.',
    settings: { text: { type: 'text', label: 'Name', default: 'Player' }, color: { type: 'color', label: 'Color', default: '#ffffff' }, size: { type: 'slider', label: 'Size', default: 14, min: 9, max: 32, step: 1, unit: 'px' }, bg: { type: 'toggle', label: 'Dark background', default: true } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var p = info.player; if (!p) return;
        var b = p.bbox, top = O().toScreen(p.layer, (b.left + b.right) / 2, b.top); if (!top) return;
        g.font = '800 ' + ctx.get('size') + 'px system-ui,sans-serif'; g.textAlign = 'center';
        var txt = ctx.get('text'), w = g.measureText(txt).width + 12, y = top.y - 14;
        if (ctx.get('bg')) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(top.x - w / 2, y - ctx.get('size'), w, ctx.get('size') + 7); }
        g.fillStyle = ctx.get('color'); g.fillText(txt, top.x, y);
      }, 16);
    }
  });

  M.register({
    id: 'cursor-trail', name: 'Cursor Sparkles', category: CAT,
    description: 'Your mouse pointer leaves a trail of sparkles.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffd166' }, rainbow: { type: 'toggle', label: 'Rainbow', default: true } },
    onEnable: function (ctx) {
      ctx.listen(window, 'mousemove', function (e) {
        if (Math.random() > 0.6) return;
        F().burst(e.clientX, e.clientY, { count: 1, screen: true, color: ctx.get('rainbow') ? 'rainbow' : ctx.get('color'), shape: 'star', speed: 40, gravity: 80, life: 0.7, size: 7 });
      }, true);
    }
  });
})();

})();

// ----- mods/effects.js -----
;(function(){
// OvO Client - Effects: visual flair
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Effects';
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function speed() { var b = plat(); return b ? Math.hypot(b.dx, b.dy) : 0; }
  function overlayDiv(ctx, css) {
    var d = document.createElement('div');
    d.setAttribute('data-ovo-ui', '');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483300;' + (css || '');
    ctx.addElement(d);
    return d;
  }

  M.register({
    id: 'sparkle-trail', name: 'Sparkle Trail', category: CAT,
    description: 'Glittering stars stream off you as you move.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffd166' }, rainbow: { type: 'toggle', label: 'Rainbow', default: false }, amount: { type: 'slider', label: 'Amount', default: 2, min: 1, max: 8, step: 1 } },
    onEnable: function (ctx) {
      at(ctx, function () {
        if (speed() < 40) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.y, { count: ctx.get('amount'), color: ctx.get('rainbow') ? 'rainbow' : ctx.get('color'), shape: 'star', speed: 50, gravity: 60, life: 0.6, size: 6, jitter: 24 });
      });
    }
  });

  M.register({
    id: 'impact-shake', name: 'Impact Shake', category: CAT,
    description: 'The screen shakes when you land hard.',
    settings: { power: { type: 'slider', label: 'Strength', default: 1, min: 0.2, max: 3, step: 0.1, unit: '×' } },
    onEnable: function (ctx) { ctx.on('playerLand', function (dy) { if (dy > 500) F().shake(Math.min(18, (dy - 400) / 60) * ctx.get('power')); }); }
  });

  M.register({
    id: 'disco', name: 'Disco', category: CAT,
    description: 'Spinning colored lights sweep across the level.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 1, min: 0.2, max: 4, step: 0.1, unit: '×' }, strength: { type: 'slider', label: 'Light strength', default: 0.28, min: 0.05, max: 0.6, step: 0.01 } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var t = performance.now() / 1000 * ctx.get('speed'), cx = info.width / 2, cy = -60;
        g.globalCompositeOperation = 'lighter';
        for (var i = 0; i < 6; i++) {
          var a = Math.PI / 2 + Math.sin(t * 0.9 + i * 1.7) * 0.9, len = info.height * 1.6;
          var col = 'hsla(' + ((i * 60 + t * 80) % 360) + ',95%,60%,' + ctx.get('strength') + ')';
          var gr = g.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          gr.addColorStop(0, col); gr.addColorStop(1, 'transparent');
          g.fillStyle = gr; g.beginPath(); g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a - 0.09) * len, cy + Math.sin(a - 0.09) * len); g.lineTo(cx + Math.cos(a + 0.09) * len, cy + Math.sin(a + 0.09) * len); g.closePath(); g.fill();
        }
        g.globalCompositeOperation = 'source-over';
        var r = 26, by = 30;
        var ball = g.createRadialGradient(cx - 8, by - 8, 2, cx, by, r);
        ball.addColorStop(0, '#fff'); ball.addColorStop(1, '#8b8fa3');
        g.fillStyle = ball; g.beginPath(); g.arc(cx, by, r, 0, 6.283); g.fill();
      }, -2);
    }
  });

  function fireworks(n) {
    var w = innerWidth, h = innerHeight;
    for (var i = 0; i < n; i++) {
      (function (i) {
        setTimeout(function () {
          var x = w * (0.2 + Math.random() * 0.6), y = h * (0.15 + Math.random() * 0.35);
          F().burst(x, y, { screen: true, count: 70, color: 'hsl(' + ((Math.random() * 360) | 0) + ',95%,62%)', speed: 330, gravity: 160, drag: 1.2, life: 1.3, size: 4 });
          F().tone(200 + Math.random() * 200, 0.25, 'triangle', 60, 0.4); F().noise(0.2, 0.25);
        }, i * 260);
      })(i);
    }
  }
  M.register({
    id: 'fireworks', name: 'Victory Fireworks', category: CAT,
    description: 'Fireworks go off every time you finish a level.',
    settings: { count: { type: 'slider', label: 'Fireworks', default: 6, min: 1, max: 20, step: 1 }, test: { type: 'button', label: 'Preview', default: 'Launch!', onClick: function (ctx) { fireworks(ctx.get('count')); } } },
    onEnable: function (ctx) { ctx.on('levelComplete', function () { fireworks(ctx.get('count')); }); }
  });

  function confetti(n) {
    for (var i = 0; i < n; i++) F().burst(Math.random() * innerWidth, -10, { screen: true, count: 1, color: 'rainbow', shape: 'square', speed: 80, angle: Math.PI / 2, spread: 1.2, gravity: 260, drag: 0.4, life: 3.5, size: 9 });
  }
  M.register({
    id: 'confetti', name: 'Confetti', category: CAT,
    description: 'Confetti rains down when you finish a level or set a new best.',
    settings: { amount: { type: 'slider', label: 'Amount', default: 140, min: 20, max: 500, step: 10 }, test: { type: 'button', label: 'Preview', default: 'Throw confetti', onClick: function (ctx) { confetti(ctx.get('amount')); } } },
    onEnable: function (ctx) { ctx.on('levelComplete', function () { confetti(ctx.get('amount')); }); }
  });

  M.register({
    id: 'speed-lines', name: 'Speed Lines', category: CAT,
    description: 'Anime-style streaks race across the screen when you go fast.',
    settings: { threshold: { type: 'slider', label: 'Start at speed', default: 450, min: 100, max: 1500, step: 25 } },
    onEnable: function (ctx) {
      var lines = [];
      draw(ctx, function (g, info) {
        var b = plat(); if (!b) return;
        var sp = speed(), k = Math.min(1, Math.max(0, (sp - ctx.get('threshold')) / 600));
        if (k > 0 && Math.random() < k * 1.5) lines.push({ y: Math.random() * info.height, x: b.dx > 0 ? info.width + 50 : -50, len: 80 + Math.random() * 220, v: (b.dx > 0 ? -1 : 1) * (2000 + Math.random() * 1500), life: 0.35 });
        var dt = F()._dt || 0.016;
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
        lines = lines.filter(function (l) { l.life -= dt; l.x += l.v * dt; return l.life > 0; });
        lines.forEach(function (l) { g.globalAlpha = Math.min(1, l.life * 4); g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(l.x - Math.sign(l.v) * l.len, l.y); g.stroke(); });
      }, 18);
    }
  });

  M.register({
    id: 'motion-blur', name: 'Motion Blur', category: CAT,
    description: 'The screen blurs a little when you move fast.',
    settings: { max: { type: 'slider', label: 'Max blur', default: 2, min: 0.5, max: 5, step: 0.5, unit: 'px' } },
    onEnable: function (ctx) {
      var cur = 0;
      ctx.on('tick', function () {
        var target = Math.min(1, Math.max(0, (speed() - 400) / 800)) * ctx.get('max');
        cur += (target - cur) * 0.15;
        O().setFilter('motion-blur', cur > 0.1 ? 'blur(' + cur.toFixed(2) + 'px)' : null);
      });
    },
    onDisable: function () { O().setFilter('motion-blur', null); }
  });

  M.register({
    id: 'flashlight', name: 'Flashlight', category: CAT,
    description: 'The level goes dark except a circle of light around you.',
    settings: { radius: { type: 'slider', label: 'Light radius', default: 220, min: 60, max: 800, step: 10, unit: ' px' }, dark: { type: 'slider', label: 'Darkness', default: 0.93, min: 0.3, max: 1, step: 0.01 }, flicker: { type: 'toggle', label: 'Flicker', default: false } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var r = ctx.get('radius') * (ctx.get('flicker') ? 0.94 + Math.random() * 0.08 : 1);
        g.fillStyle = 'rgba(0,0,0,' + ctx.get('dark') + ')'; g.fillRect(0, 0, info.width, info.height);
        g.globalCompositeOperation = 'destination-out';
        var gr = g.createRadialGradient(c.x, c.y, r * 0.35, c.x, c.y, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
        g.globalCompositeOperation = 'source-over';
      }, -20);
    }
  });

  function filterModule(id, name, desc, css) {
    M.register({ id: id, name: name, category: CAT, description: desc,
      onEnable: function () { O().setFilter(id, css); }, onDisable: function () { O().setFilter(id, null); } });
  }
  filterModule('gameboy', 'Game Boy', 'Green four-shade colors like a 1989 Game Boy.', 'grayscale(1) sepia(1) hue-rotate(40deg) saturate(2.4) contrast(1.15) brightness(.85)');
  filterModule('noir', 'Film Noir', 'High-contrast black and white movie style.', 'grayscale(1) contrast(1.6) brightness(.95)');
  filterModule('thermal', 'Thermal Vision', 'Inverted heat-camera colors.', 'invert(1) hue-rotate(180deg) saturate(3) contrast(1.2)');

  M.register({
    id: 'vaporwave', name: 'Vaporwave', category: CAT,
    description: 'Pink and purple retro aesthetic with a sunset glow.',
    onEnable: function (ctx) {
      O().setFilter('vaporwave', 'hue-rotate(275deg) saturate(1.7) contrast(1.05)');
      overlayDiv(ctx, 'background:linear-gradient(180deg,rgba(255,64,200,.18),rgba(80,40,255,.10) 60%,rgba(255,150,60,.16));mix-blend-mode:screen');
    },
    onDisable: function () { O().setFilter('vaporwave', null); }
  });

  M.register({
    id: 'glitch-screen', name: 'Glitchy Screen', category: CAT,
    description: 'The screen randomly glitches out: jolts, color splits and static.',
    settings: { amount: { type: 'slider', label: 'How often', default: 0.5, min: 0.1, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      var until = 0, bars = [];
      ctx.on('tick', function () {
        var now = performance.now();
        if (now > until && Math.random() < 0.02 * ctx.get('amount')) until = now + 80 + Math.random() * 220;
        if (now < until) {
          O().setTransform('glitch-screen', 'translate(' + ((Math.random() - 0.5) * 24).toFixed(0) + 'px,0) skewX(' + ((Math.random() - 0.5) * 6).toFixed(1) + 'deg)');
          O().setFilter('glitch-screen', 'hue-rotate(' + ((Math.random() * 360) | 0) + 'deg) saturate(3)');
          bars = []; for (var i = 0; i < 6; i++) bars.push([Math.random(), 2 + Math.random() * 14]);
        } else { O().setTransform('glitch-screen', null); O().setFilter('glitch-screen', null); bars = []; }
      });
      draw(ctx, function (g, info) {
        bars.forEach(function (b) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,255,255,.25)' : 'rgba(255,0,128,.25)'; g.fillRect(0, b[0] * info.height, info.width, b[1]); });
      }, 19);
    },
    onDisable: function () { O().setTransform('glitch-screen', null); O().setFilter('glitch-screen', null); }
  });

  M.register({
    id: 'big-head', name: 'Big Head Mode', category: CAT,
    description: 'Classic cheat code: a giant head.',
    settings: { size: { type: 'slider', label: 'Head size', default: 2, min: 1.2, max: 4, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances(['head']).forEach(function (h) {
          if (touched.indexOf(h) === -1) { touched.push(h); O().base(h, 'width'); O().base(h, 'height'); }
          h.width = O().base(h, 'width') * ctx.get('size'); h.height = O().base(h, 'height') * ctx.get('size'); h.set_bbox_changed();
        });
      }));
      ctx.onCleanup(function () { touched.forEach(function (h) { O().restore(h, 'width'); O().restore(h, 'height'); if (h.set_bbox_changed) h.set_bbox_changed(); }); O().redraw(); });
    }
  });

  M.register({
    id: 'aura', name: 'Aura', category: CAT,
    description: 'A glowing, pulsing aura around your character.',
    settings: { color: { type: 'color', label: 'Color', default: '#7c5cff' }, size: { type: 'slider', label: 'Size', default: 70, min: 30, max: 200, step: 5, unit: ' px' }, rainbow: { type: 'toggle', label: 'Rainbow', default: false } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var t = performance.now() / 1000, r = ctx.get('size') * (1 + Math.sin(t * 4) * 0.08);
        var col = ctx.get('rainbow') ? 'hsl(' + ((t * 90) % 360) + ',95%,60%)' : ctx.get('color');
        var gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
        gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.45;
        g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
      }, -1);
    }
  });

  M.register({
    id: 'camera-lean', name: 'Camera Lean', category: CAT,
    description: 'The camera tilts into your movement, like a racing game.',
    settings: { amount: { type: 'slider', label: 'Lean', default: 3, min: 1, max: 10, step: 0.5, unit: '°' } },
    onEnable: function (ctx) {
      var cur = 0;
      ctx.on('tick', function () { var b = plat(); var target = b ? Math.max(-1, Math.min(1, b.dx / 700)) * ctx.get('amount') : 0; cur += (target - cur) * 0.08; O().setTransform('camera-lean', 'rotate(' + cur.toFixed(2) + 'deg) scale(1.04)'); });
    },
    onDisable: function () { O().setTransform('camera-lean', null); }
  });

  M.register({
    id: 'dynamic-zoom', name: 'Speed Zoom', category: CAT,
    description: 'The camera pulls back the faster you go.',
    settings: { amount: { type: 'slider', label: 'Max zoom-out', default: 0.35, min: 0.1, max: 0.7, step: 0.05 } },
    onEnable: function (ctx) {
      var cur = 1;
      ctx.onCleanup(O().onBeforeDraw(function (rt) {
        var L = rt.running_layout; if (!L) return;
        var target = 1 - Math.min(1, speed() / 1200) * ctx.get('amount');
        cur += (target - cur) * 0.05;
        O().scale(L, 'scale', cur);
      }));
    },
    onDisable: function () { var rt = O().rt(); var L = rt && rt.running_layout; if (L) { O().unset(L, 'scale'); } }
  });

  M.register({
    id: 'afterimages', name: 'Afterimages', category: CAT,
    description: 'Fading copies of you trail behind, like a speedster.',
    settings: { color: { type: 'color', label: 'Color', default: '#22d3ee' }, count: { type: 'slider', label: 'Copies', default: 6, min: 2, max: 16, step: 1 } },
    onEnable: function (ctx) {
      var hist = [], n = 0;
      at(ctx, function () { var p = O().player(); if (!p) return; if (++n % 3) return; hist.push({ x: p.x, y: p.y }); while (hist.length > ctx.get('count')) hist.shift(); });
      ctx.on('layoutChanged', function () { hist = []; });
      draw(ctx, function (g, info) {
        var p = info.player; if (!p || speed() < 80) return;
        var col = ctx.get('color'), w = p.width / 2, h = p.height / 2;
        hist.forEach(function (q, i) {
          var a = O().toScreen(p.layer, q.x - w, q.y - h), b = O().toScreen(p.layer, q.x + w, q.y + h); if (!a || !b) return;
          g.fillStyle = O().hexA(col, 0.08 + 0.3 * i / hist.length);
          g.beginPath(); if (g.roundRect) g.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 6); else g.rect(a.x, a.y, b.x - a.x, b.y - a.y); g.fill();
        });
      }, 0);
    }
  });

  M.register({
    id: 'jump-rings', name: 'Jump Rings', category: CAT,
    description: 'A shockwave ring pops out under you every time you jump.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffffff' } },
    onEnable: function (ctx) {
      var rings = [];
      ctx.on('playerJump', function () { var c = F().playerCenter(); if (c) rings.push({ x: c.x, y: c.bottom, t: 0 }); });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var dt = F()._dt || 0.016;
        rings = rings.filter(function (r) { r.t += dt; return r.t < 0.45; });
        rings.forEach(function (r) {
          var s = O().toScreen(info.player.layer, r.x, r.y); if (!s) return;
          var k = r.t / 0.45;
          g.strokeStyle = O().hexA(ctx.get('color'), 1 - k); g.lineWidth = 3 * (1 - k) + 1;
          g.beginPath(); g.ellipse(s.x, s.y, 10 + 60 * k, 3 + 14 * k, 0, 0, 6.283); g.stroke();
        });
      }, 4);
    }
  });

  M.register({
    id: 'dust', name: 'Footstep Dust', category: CAT,
    description: 'Little dust clouds kick up when you run and land.',
    onEnable: function (ctx) {
      at(ctx, function () {
        var b = plat(); if (!b || !O().onFloor() || Math.abs(b.dx) < 120 || Math.random() > 0.35) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x - Math.sign(b.dx) * 10, c.bottom - 2, { count: 1, colors: ['#cbd5e1', '#94a3b8'], speed: 60, angle: b.dx > 0 ? -2.6 : -0.5, spread: 0.6, gravity: -30, drag: 2, life: 0.45, size: 7 });
      });
      ctx.on('playerLand', function (dy) {
        if (dy < 300) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom - 2, { count: 14, colors: ['#cbd5e1', '#94a3b8'], speed: 140, angle: -Math.PI / 2, spread: Math.PI, gravity: 50, drag: 3, life: 0.5, size: 8 });
      });
    }
  });

  M.register({
    id: 'death-flash', name: 'Death Flash', category: CAT,
    description: 'The screen flashes red when you die.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff2d55' } },
    onEnable: function (ctx) {
      var d = overlayDiv(ctx, 'opacity:0;transition:opacity .5s ease');
      ctx.on('respawn', function () {
        d.style.background = 'radial-gradient(ellipse at center,transparent 30%,' + ctx.get('color') + ')';
        d.style.transition = 'none'; d.style.opacity = '0.85';
        requestAnimationFrame(function () { requestAnimationFrame(function () { d.style.transition = 'opacity .6s ease'; d.style.opacity = '0'; }); });
      });
    }
  });
})();

})();

// ----- mods/challenges.js -----
;(function(){
// OvO Client - Challenges & mini-games
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Challenges';
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(s) { var m = Math.floor(s / 60), r = s - m * 60; return (m ? m + ':' + (r < 10 ? '0' : '') : '') + r.toFixed(2); }
  function fail(msg) { F().textAtPlayer(msg, { color: '#ff6b6b', size: 20 }); F().sfx.death(); O().restart(); }
  var JUMP_KEYS = ['ArrowUp', 'KeyW', 'Space'];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function title(t) { return '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">' + t + '</div>'; }

  M.register({
    id: 'hardcore', name: 'Hardcore Lives', category: CAT,
    description: 'You get a few lives. Lose them all and it’s back to the starting level.',
    hudPos: { x: 42, y: 7 },
    settings: { lives: { type: 'slider', label: 'Lives', default: 3, min: 1, max: 10, step: 1 }, start: { type: 'slider', label: 'Game over sends you to level', default: 1, min: 1, max: 50, step: 1 } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), lives = ctx.get('lives');
      ctx.on('respawn', function () {
        lives--;
        if (lives <= 0) { lives = ctx.get('lives'); ctx.notify('GAME OVER', 'error'); F().sfx.death(); O().goToLevel(ctx.get('start')); }
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span style="font-size:18px;letter-spacing:2px;color:#000">' + new Array(Math.max(0, lives) + 1).join('❤') + '<span style="opacity:.25">' + new Array(Math.max(0, ctx.get('lives') - lives) + 1).join('❤') + '</span></span>'; });
    }
  });

  M.register({
    id: 'no-jump', name: 'No Jumping', category: CAT,
    description: 'Jump keys are disabled. Find another way.',
    onEnable: function (ctx) { ctx.onCleanup(O().blockKeys(function (e) { return JUMP_KEYS.indexOf(e.code) !== -1; })); }
  });

  M.register({
    id: 'one-way', name: 'One Way Only', category: CAT,
    description: 'You can only run in one direction.',
    settings: { dir: { type: 'select', label: 'Allowed', default: 'right', options: [{ value: 'right', label: 'Right only' }, { value: 'left', label: 'Left only' }] } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().blockKeys(function (e) { return ctx.get('dir') === 'right' ? (e.code === 'ArrowLeft' || e.code === 'KeyA') : (e.code === 'ArrowRight' || e.code === 'KeyD'); }));
    }
  });

  M.register({
    id: 'time-attack', name: 'Time Attack', category: CAT,
    description: 'Beat each level before the clock runs out, or it restarts.',
    hudPos: { x: 44, y: 14 },
    settings: { seconds: { type: 'slider', label: 'Time per level', default: 20, min: 3, max: 120, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        if (!O().inLevel()) { hud.body.innerHTML = '<span class="dim">Time Attack ready</span>'; return; }
        var left = ctx.get('seconds') - O().levelTime();
        if (left <= 0) { fail('TIME UP!'); return; }
        hud.body.innerHTML = '<b class="mono" style="font-size:26px;color:' + (left < 5 ? '#000;text-decoration:underline' : 'inherit') + '">' + left.toFixed(1) + '</b>';
      });
    }
  });

  M.register({
    id: 'coin-hunt', name: 'Coin Hunt', category: CAT,
    description: 'The finish flag won’t let you through until every coin is collected.',
    onEnable: function (ctx) {
      var safe = null, cool = 0;
      bt(ctx, function (rt) {
        var o = O(), p = o.player(); if (!p) return;
        cool -= rt.dt || 0;
        var left = o.instances('coins').length, flag = o.instances('flag')[0];
        if (left && flag && o.overlap(p, flag)) {
          if (safe) o.setPos(p, safe.x - (p.x > flag.x ? -40 : 40), safe.y);
          var b = o.platform(); if (b) { b.dx = -b.dx; }
          if (cool <= 0) { cool = 1; F().textAtPlayer(left + ' coin' + (left > 1 ? 's' : '') + ' left!', { color: '#fde047', size: 18 }); }
        } else safe = { x: p.x, y: p.y };
      });
    }
  });

  var ROULETTE = ['moon-mode', 'reverse-controls', 'wind', 'earthquake', 'random-gravity', 'sonic', 'mirror', 'rainbow', 'trampoline', 'pogo', 'game-speed', 'ice', 'big-head', 'flashlight', 'spin', 'zoom'];
  M.register({
    id: 'chaos-roulette', name: 'Chaos Roulette', category: CAT,
    description: 'Every few seconds a random crazy modifier turns on (mirror, moon gravity, wind, ice…).',
    hudPos: { x: 42, y: 22 },
    settings: { every: { type: 'slider', label: 'New modifier every', default: 10, min: 3, max: 60, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), t = 0, current = null;
      function stop() { if (current) { M.disable(current, { silent: true }); current = null; } }
      function spin() {
        stop();
        var pool = ROULETTE.filter(function (id) { return M.get(id) && !M.isEnabled(id); });
        if (!pool.length) return;
        current = pool[(Math.random() * pool.length) | 0];
        M.enable(current, { silent: true });
        F().textAtPlayer(M.get(current).name.toUpperCase() + '!', { color: '#b388ff', size: 20 }); F().sfx.blip();
      }
      ctx.on('tick', function (dt) {
        t += dt; if (t >= ctx.get('every')) { t = 0; spin(); }
        hud.body.innerHTML = title('CHAOS ROULETTE') + '<b>' + (current ? esc(M.get(current).name) : '…') + '</b> <span class="dim mono">' + Math.ceil(ctx.get('every') - t) + 's</span>';
      });
      ctx.onCleanup(stop);
    }
  });

  M.register({
    id: 'floor-is-lava', name: 'The Floor Is Lava', category: CAT,
    description: 'Stand on the ground too long and you burn. Keep jumping!',
    settings: { grace: { type: 'slider', label: 'Time allowed on the ground', default: 1, min: 0.2, max: 5, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var heat = 0;
      ctx.on('levelStart', function () { heat = -1.5; });
      ctx.on('tick', function (dt) {
        if (!O().inLevel()) return;
        if (O().onFloor()) heat += dt; else heat = Math.min(heat, 0);
        if (heat >= ctx.get('grace')) { heat = -1.5; fail('BURNED!'); }
        if (O().onFloor() && Math.random() < 0.5) { var c = F().playerCenter(); if (c) F().burst(c.x, c.bottom, { count: 1, colors: ['#ff4d00', '#ff9f43', '#ffd166'], speed: 90, angle: -Math.PI / 2, spread: 1, gravity: -300, life: 0.5, size: 6, jitter: 24 }); }
      });
      draw(ctx, function (g, info) {
        var k = Math.max(0, heat / ctx.get('grace'));
        var gr = g.createLinearGradient(0, info.height, 0, info.height * 0.7);
        gr.addColorStop(0, 'rgba(255,70,0,' + (0.35 + 0.4 * k) + ')'); gr.addColorStop(1, 'rgba(255,70,0,0)');
        g.fillStyle = gr; g.fillRect(0, info.height * 0.7, info.width, info.height * 0.3);
      }, -3);
    }
  });

  M.register({
    id: 'keep-moving', name: 'Keep Moving', category: CAT,
    description: 'Stop moving for too long and the level restarts.',
    settings: { grace: { type: 'slider', label: 'Time allowed standing still', default: 1.5, min: 0.3, max: 8, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var still = 0;
      ctx.on('levelStart', function () { still = -1; });
      ctx.on('tick', function (dt) {
        var b = plat(); if (!b || !O().inLevel()) return;
        if (Math.abs(b.dx) < 30) still += dt; else still = Math.min(still, 0);
        if (still >= ctx.get('grace')) { still = -1; fail('TOO SLOW!'); }
      });
      draw(ctx, function (g, info) {
        if (still <= 0 || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.strokeStyle = '#ff4d6d'; g.lineWidth = 4;
        g.beginPath(); g.arc(c.x, c.y - 56, 12, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, still / ctx.get('grace'))); g.stroke();
      }, 14);
    }
  });

  M.register({
    id: 'jump-limit', name: 'Jump Limit', category: CAT,
    description: 'Only a few jumps per level. Spend them wisely.',
    hudPos: { x: 44, y: 30 },
    settings: { jumps: { type: 'slider', label: 'Jumps per level', default: 5, min: 1, max: 30, step: 1 } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), used = 0;
      ctx.on('levelStart', function () { used = 0; });
      ctx.on('playerJump', function () { used++; });
      ctx.onCleanup(O().blockKeys(function (e) { return used >= ctx.get('jumps') && JUMP_KEYS.indexOf(e.code) !== -1 && e.type === 'keydown'; }));
      ctx.on('tick', function () { var left = Math.max(0, ctx.get('jumps') - used); hud.body.innerHTML = '<span class="dim">Jumps left</span> <b class="mono" style="font-size:18px;color:' + (left ? 'var(--ovo-accent)' : '#ff4d6d') + '">' + left + '</b>'; });
    }
  });

  M.register({
    id: 'orb-collector', name: 'Orb Collector', category: CAT,
    description: 'Mini-game: glowing orbs appear around the level. Grab them all as fast as you can.',
    hudPos: { x: 80, y: 30 },
    settings: { count: { type: 'slider', label: 'Orbs', default: 8, min: 3, max: 30, step: 1 }, newRound: { type: 'button', label: 'Round', default: 'New round', onClick: function () { M.emit('orbs:new'); } } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), orbs = [], start = 0, done = null, data = ctx.data();
      function round() {
        var o = O(), p = o.player(), rt = o.rt(); orbs = []; done = null; start = performance.now();
        if (!p || !rt || !rt.running_layout) return;
        var L = rt.running_layout;
        for (var tries = 0; orbs.length < ctx.get('count') && tries < 400; tries++) {
          var x = rnd(60, L.width - 60), y = rnd(60, L.height - 60);
          if (!o.solidAt(p, x, y) && o.solidAt(p, x, y + 140)) orbs.push({ x: x, y: y - 10 });
        }
      }
      ctx.on('orbs:new', round);
      ctx.on('layoutChanged', round);
      round();
      at(ctx, function () {
        var c = F().playerCenter(); if (!c || done) return;
        orbs = orbs.filter(function (q) {
          if (Math.hypot(q.x - c.x, q.y - c.y) < 44) { F().burst(q.x, q.y, { count: 18, colors: ['#22d3ee', '#a5f3fc', '#fff'], speed: 200, gravity: 0, life: 0.5 }); F().tone(880 + Math.random() * 400, 0.08, 'square', null, 0.4); return false; }
          return true;
        });
        if (!orbs.length && start) {
          done = (performance.now() - start) / 1000;
          var k = O().layoutName(); data.best = data.best || {};
          if (!data.best[k] || done < data.best[k]) { data.best[k] = done; ctx.saveData(); }
          F().sfx.win(); ctx.notify('All orbs in ' + fmt(done) + 's');
        }
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var t = performance.now() / 1000;
        orbs.forEach(function (q, i) {
          var s = O().toScreen(info.player.layer, q.x, q.y + Math.sin(t * 3 + i) * 6); if (!s) return;
          var gr = g.createRadialGradient(s.x, s.y, 1, s.x, s.y, 18);
          gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#22d3ee'); gr.addColorStop(1, 'rgba(34,211,238,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 18, 0, 6.283); g.fill();
        });
      }, 6);
      ctx.on('tick', function () {
        var best = (data.best || {})[O().layoutName()];
        hud.body.innerHTML = title('ORBS') + (done !== null ? '<b>Done in ' + fmt(done) + 's</b>' : '<b class="mono">' + orbs.length + '</b> <span class="dim">left · ' + fmt((performance.now() - start) / 1000) + 's</span>') +
          '<br><span class="dim">Best here: ' + (best ? fmt(best) + 's' : '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'meteor-dodge', name: 'Meteor Shower', category: CAT,
    description: 'Mini-game: meteors rain from the sky. Get hit and the level restarts.',
    hudPos: { x: 80, y: 40 },
    settings: { rate: { type: 'slider', label: 'Meteors per second', default: 1.2, min: 0.2, max: 6, step: 0.1 }, speed: { type: 'slider', label: 'Meteor speed', default: 520, min: 150, max: 1500, step: 10 }, mercy: { type: 'toggle', label: 'Knock back instead of restarting', default: false } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), meteors = [], acc = 0, alive = 0, best = ctx.data().best || 0;
      ctx.on('layoutChanged', function () { meteors = []; alive = 0; });
      ctx.on('respawn', function () { meteors = []; alive = 0; });
      bt(ctx, function (rt) {
        var c = F().playerCenter(), dt = rt.dt || 0; if (!c || !O().inLevel()) return;
        alive += dt; if (alive > best) { best = alive; ctx.data().best = best; }
        acc += dt * ctx.get('rate');
        while (acc >= 1) { acc--; meteors.push({ x: c.x + rnd(-500, 500), y: c.y - rnd(500, 800), vx: rnd(-120, 120), vy: ctx.get('speed') }); }
        meteors = meteors.filter(function (m) {
          m.x += m.vx * dt; m.y += m.vy * dt;
          if (Math.random() < 0.5) F().burst(m.x, m.y, { count: 1, colors: ['#ff9f43', '#ff4d00', '#ffd166'], speed: 40, gravity: -50, life: 0.35, size: 7 });
          if (Math.abs(m.x - c.x) < 26 && Math.abs(m.y - c.y) < 40) {
            F().burst(m.x, m.y, { count: 30, colors: ['#ff9f43', '#ff4d00', '#555'], speed: 300, life: 0.6 }); F().shake(10); F().sfx.boom();
            if (ctx.get('mercy')) { var b = plat(); if (b) { b.dy = -500; b.dx = (c.x > m.x ? 1 : -1) * 500; } } else { ctx.saveData(); fail('HIT!'); }
            return false;
          }
          if (O().solidAt(O().player(), m.x, m.y)) { F().burst(m.x, m.y, { count: 12, colors: ['#ff9f43', '#666'], speed: 180, life: 0.4 }); return false; }
          return m.y < c.y + 1500;
        });
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        meteors.forEach(function (m) {
          var s = O().toScreen(info.player.layer, m.x, m.y); if (!s) return;
          var gr = g.createRadialGradient(s.x, s.y, 2, s.x, s.y, 15);
          gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.4, '#ff9f43'); gr.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 15, 0, 6.283); g.fill();
        });
      }, 6);
      ctx.on('tick', function () { hud.body.innerHTML = title('METEORS') + '<span class="dim">Survived</span> <b class="mono">' + fmt(alive) + 's</b><br><span class="dim">Best ' + fmt(best) + 's</span>'; });
    }
  });

  M.register({
    id: 'randomizer', name: 'Level Randomizer', category: CAT,
    description: 'After you beat a level, you’re sent to a random one instead of the next.',
    onEnable: function (ctx) {
      var pending = false;
      ctx.on('levelComplete', function () { pending = true; });
      ctx.on('layoutChanged', function (name) {
        if (!pending || O().levelNumber(name) === null) return;
        pending = false;
        var list = O().levels(), pick = list[(Math.random() * list.length) | 0];
        setTimeout(function () { O().goTo(pick); ctx.notify('Random: ' + pick); }, 30);
      });
    }
  });

  M.register({
    id: 'marathon', name: 'Marathon', category: CAT,
    description: 'Times a full run across many levels in a row, with your best total saved.',
    hudPos: { x: 80, y: 48 },
    settings: { target: { type: 'slider', label: 'Levels to finish', default: 10, min: 2, max: 100, step: 1 }, reset: { type: 'button', label: 'Current run', default: 'Restart run', onClick: function () { M.emit('marathon:reset'); } } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), total = 0, done = 0, finished = false, data = ctx.data();
      function reset() { total = 0; done = 0; finished = false; }
      ctx.on('marathon:reset', reset);
      ctx.on('tick', function (dt) { if (!finished && O().inLevel()) total += dt; });
      ctx.on('levelComplete', function () {
        if (finished) return;
        done++;
        if (done >= ctx.get('target')) {
          finished = true;
          var key = 't' + ctx.get('target');
          data.best = data.best || {};
          if (!data.best[key] || total < data.best[key]) { data.best[key] = total; ctx.saveData(); ctx.notify('New marathon record! ' + fmt(total) + 's'); }
          F().sfx.win();
        }
      });
      ctx.on('tick', function () {
        var best = (data.best || {})['t' + ctx.get('target')];
        hud.body.innerHTML = title('MARATHON') + '<b class="mono" style="font-size:20px">' + fmt(total) + '</b> <span class="dim">' + done + '/' + ctx.get('target') + '</span>' +
          (finished ? ' <b style="color:#3ee08f">DONE</b>' : '') + '<br><span class="dim">Best ' + (best ? fmt(best) + 's' : '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'style-score', name: 'Style Score', category: CAT,
    description: 'Earn points for air time, speed, coins and clean landings. Combos multiply them.',
    hudPos: { x: 80, y: 13 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), score = 0, combo = 1, data = ctx.data(); data.best = data.best || {};
      ctx.on('levelStart', function (n, info) { if (!info || !info.restart) score = 0; combo = 1; });
      at(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0;
        if (!O().onFloor()) score += dt * 20 * combo;
        score += Math.max(0, Math.abs(b.dx) - 300) * dt * 0.05 * combo;
      });
      ctx.on('playerJump', function () { combo = Math.min(10, combo + 0.25); });
      ctx.on('playerLand', function (dy) { if (dy > 700) { score += 50 * combo; F().textAtPlayer('+' + Math.round(50 * combo), { color: '#ffd166', size: 15 }); } });
      ctx.on('coinCollected', function () { score += 100 * combo; F().textAtPlayer('+' + Math.round(100 * combo), { color: '#fde047', size: 16 }); });
      ctx.on('respawn', function () { combo = 1; score = Math.max(0, score - 200); });
      ctx.on('levelComplete', function (name) { if (!data.best[name] || score > data.best[name]) { data.best[name] = Math.round(score); ctx.saveData(); } });
      ctx.on('tick', function (dt) {
        var b = plat(); if (b && Math.abs(b.dx) < 20 && O().onFloor()) combo = Math.max(1, combo - dt * 0.8);
        var best = data.best[O().layoutName()];
        hud.body.innerHTML = title('STYLE') + '<b class="mono" style="font-size:22px">' + Math.round(score) + '</b> <b class="acc">×' + combo.toFixed(2) + '</b><br><span class="dim">Best here ' + (best || '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'blind-run', name: 'Blind Run', category: CAT,
    description: 'You see the level for a few seconds, then it goes dark. Play from memory.',
    settings: { peek: { type: 'slider', label: 'Look time at start', default: 3, min: 0.5, max: 10, step: 0.5, unit: ' s' }, flash: { type: 'slider', label: 'Flash of light every', default: 6, min: 0, max: 20, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        if (!O().inLevel()) return;
        var t = O().levelTime(), fl = ctx.get('flash'), lit = t < ctx.get('peek') || (fl > 0 && (t % fl) < 0.25);
        if (lit) return;
        g.fillStyle = 'rgba(0,0,0,.97)'; g.fillRect(0, 0, info.width, info.height);
        var c = info.player && O().center(info.player);
        if (c) { g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(c.x, c.y, 5, 0, 6.283); g.fill(); }
      }, -30);
    }
  });

  var MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space'];
  M.register({
    id: 'delayed-input', name: 'Input Delay', category: CAT,
    description: 'Every key press reaches the game late. Feel the lag.',
    settings: { ms: { type: 'slider', label: 'Delay', default: 200, min: 30, max: 1000, step: 10, unit: ' ms' } },
    onEnable: function (ctx) {
      var timers = [];
      ctx.onCleanup(O().blockKeys(function (e) {
        if (MOVE_KEYS.indexOf(e.code) === -1 || e.repeat) return MOVE_KEYS.indexOf(e.code) !== -1;
        var code = e.code, down = e.type === 'keydown';
        timers.push(setTimeout(function () { O().fakeKey(code, down); }, ctx.get('ms')));
        return true;
      }));
      ctx.onCleanup(function () { timers.forEach(clearTimeout); MOVE_KEYS.forEach(function (k) { O().fakeKey(k, false); }); });
    }
  });

  M.register({
    id: 'random-keys', name: 'Scrambled Keys', category: CAT,
    description: 'The arrow keys get shuffled every few seconds. Watch the HUD to see which is which.',
    hudPos: { x: 44, y: 38 },
    settings: { every: { type: 'slider', label: 'Shuffle every', default: 12, min: 3, max: 60, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var dirs = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
      var map = {}, t = 0, hud = ctx.createHud(), held = {};
      function shuffle() {
        Object.keys(held).forEach(function (k) { if (held[k]) O().fakeKey(held[k], false); }); held = {};
        var s = dirs.slice().sort(function () { return Math.random() - 0.5; });
        dirs.forEach(function (d, i) { map[d] = s[i]; });
        F().textAtPlayer('SHUFFLED!', { color: '#b388ff' });
      }
      shuffle();
      ctx.onCleanup(O().blockKeys(function (e) {
        var src = e.code === 'KeyA' ? 'ArrowLeft' : e.code === 'KeyD' ? 'ArrowRight' : e.code === 'KeyW' ? 'ArrowUp' : e.code === 'KeyS' ? 'ArrowDown' : e.code;
        if (!map[src]) return false;
        if (e.repeat) return true;
        var down = e.type === 'keydown';
        held[src] = down ? map[src] : null;
        O().fakeKey(map[src], down);
        return true;
      }));
      ctx.on('tick', function (dt) {
        t += dt; if (t >= ctx.get('every')) { t = 0; shuffle(); }
        hud.body.innerHTML = title('YOUR KEYS') + dirs.map(function (d) { return arrows[d] + '→<b class="acc">' + arrows[map[d]] + '</b>'; }).join(' &nbsp;');
      });
      ctx.onCleanup(function () { dirs.forEach(function (d) { O().fakeKey(d, false); }); });
    }
  });

  M.register({
    id: 'spike-rain', name: 'Spike Surprise', category: CAT,
    description: 'Real spikes pop out of the ground near you (with a warning first). Don’t stand still!',
    settings: { every: { type: 'slider', label: 'New spike every', default: 2, min: 0.5, max: 10, step: 0.5, unit: ' s' }, ahead: { type: 'toggle', label: 'Spawn ahead of you', default: true } },
    onEnable: function (ctx) {
      var t = 0, warn = [];
      function groundBelow(x, y) {
        var o = O(), p = o.player();
        for (var dy = 0; dy < 600; dy += 8) if (o.solidAt(p, x, y + dy)) return y + dy + p.height / 2 - 1;
        return null;
      }
      ctx.on('tick', function (dt) {
        if (!O().inLevel()) return;
        t += dt;
        if (t >= ctx.get('every')) {
          t = 0;
          var p = O().player(), b = plat(); if (!p || !b) return;
          var x = p.x + (ctx.get('ahead') ? (b.dx >= 0 ? 1 : -1) * rnd(90, 260) : rnd(-260, 260));
          var gy = groundBelow(x, p.y - 40);
          if (gy !== null) warn.push({ x: x, y: gy - 16, at: performance.now() + 700 });
        }
        var now = performance.now();
        warn = warn.filter(function (w) {
          if (now >= w.at) { O().spawn('spike', w.x, w.y, 32, 32, 0); F().sfx.blip(); return false; }
          return true;
        });
      });
      ctx.on('layoutChanged', function () { warn = []; });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        warn.forEach(function (w) {
          var s = O().toScreen(info.player.layer, w.x, w.y); if (!s) return;
          g.fillStyle = 'rgba(255,77,109,' + (0.35 + 0.35 * Math.sin(performance.now() / 50)) + ')';
          g.beginPath(); g.moveTo(s.x - 16, s.y + 16); g.lineTo(s.x, s.y - 16); g.lineTo(s.x + 16, s.y + 16); g.closePath(); g.fill();
        });
      }, 6);
    }
  });
})();

})();

// ----- mods/mapparts.js -----
;(function(){
// OvO Client - Map parts: the catalogue of every part the map editor can place
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var HALF_PI = Math.PI / 2;

  // t = piece type, tex = the game's image name (null = no image), kind = how the editor places it:
  // 'drag' draws a box, 'click' drops one item. defaults = settings a new piece starts with.
  var LIST = [
    { t: 'solid', tex: 'solid', name: 'Solid', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'solid2', tex: 'solid2', name: 'Solid 2', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'solid3', tex: 'solid3', name: 'Solid 3', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'jumpthrough', tex: 'jumpthrough', name: 'Jump-through', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 16 } },
    { t: 'groundpoundsolid', tex: 'groundpoundsolid', name: 'Breakable', group: 'Blocks', kind: 'drag', defaults: { w: 96, h: 32 } },
    { t: 'spike', tex: 'spike', name: 'Spike', group: 'Danger', kind: 'click', defaults: {} },
    { t: 'spike2', tex: 'spike2', name: 'Spike 2', group: 'Danger', kind: 'click', defaults: {} },
    { t: 'rocketlauncher', tex: 'rocketlauncher', name: 'Rocket launcher', group: 'Danger', kind: 'click', defaults: { range: 300, rate: 1 } },
    { t: 'jumpboost', tex: 'jumpboost', name: 'Jump boost', group: 'Movement', kind: 'click', defaults: { s: 0.7 } },
    { t: 'portal', tex: 'portal', name: 'Portal', group: 'Movement', kind: 'click', defaults: {} },
    { t: 'gravityzone', tex: 'gravityzone', name: 'Gravity zone', group: 'Movement', kind: 'drag', defaults: { w: 160, h: 160, dir: 'up' } },
    { t: 'solidmove', tex: 'solidmove', name: 'Moving block', group: 'Movement', kind: 'drag', defaults: { w: 128, h: 32, s: 120, mode: 'bounce', pause: 0.5 } },
    { t: 'start', tex: null, name: 'Start', group: 'Goal', kind: 'click', defaults: {}, emoji: '🚩' },
    { t: 'flag', tex: 'endflag', name: 'Flag', group: 'Goal', kind: 'click', defaults: {} },
    { t: 'checkpoint', tex: null, name: 'Checkpoint', group: 'Goal', kind: 'click', defaults: {}, emoji: '⚑' },
    { t: 'coin', tex: 'coin', name: 'Coin', group: 'Goal', kind: 'click', defaults: {} },
    { t: 'gem', tex: null, name: 'Gem', group: 'Goal', kind: 'click', defaults: {}, emoji: '💎' },
    { t: 'sign', tex: null, name: 'Sign', group: 'Text', kind: 'click', defaults: { w: 200, h: 40, text: 'Hello!', size: 1 }, emoji: '🪧' },
    { t: 'popup', tex: null, name: 'Pop-up area', group: 'Text', kind: 'drag', defaults: { w: 200, h: 120, text: 'Message', once: true }, emoji: '💬' }
  ];
  var BY = Object.create(null);
  LIST.forEach(function (e) { BY[e.t] = e; });
  // Entries that are only palette items (goal markers); they are never stored as pieces.
  var EDITOR_ONLY = ['start', 'flag', 'checkpoint', 'coin', 'gem'];

  function get(t) { return typeof t === 'string' && BY[t] ? BY[t] : null; }
  /** True for types that may appear in a map's pieces[]. */
  function isPiece(t) { return !!get(t) && EDITOR_ONLY.indexOf(t) === -1; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  /** Positive number or the default (range, rate, jump strength). */
  function pos(v, d) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : d; }
  /** Angle snapped to the nearest quarter turn: 0 right, 1 down, 2 left, 3 up. */
  function quarter(a) { var q = Math.round(num(a, 0) / HALF_PI) % 4; return q < 0 ? q + 4 : q; }

  /** Map-space bounding box of a piece: {x1,y1,x2,y2}. */
  function box(pc) {
    var x = pc.x, y = pc.y, w = num(pc.w, 32), h = num(pc.h, 32);
    switch (pc.t) {
      case 'spike': case 'spike2': case 'jumpboost':
        return { x1: x - 16, y1: y - 16, x2: x + 16, y2: y + 16 };
      case 'portal':
        return quarter(pc.a) % 2 ? { x1: x - 32, y1: y - 4, x2: x + 32, y2: y + 4 } : { x1: x - 4, y1: y - 32, x2: x + 4, y2: y + 32 };
      case 'rocketlauncher':
        switch (quarter(pc.a)) {
          case 1: return { x1: x - 16, y1: y - 8, x2: x + 16, y2: y + 56 };
          case 2: return { x1: x - 56, y1: y - 16, x2: x + 8, y2: y + 16 };
          case 3: return { x1: x - 16, y1: y - 56, x2: x + 16, y2: y + 8 };
          default: return { x1: x - 8, y1: y - 16, x2: x + 56, y2: y + 16 };
        }
      default:
        return { x1: x, y1: y, x2: x + w, y2: y + h };
    }
  }

  // --- images ------------------------------------------------------------------------
  /** The loaded game image for a texture name and frame: {img, sx, sy, w, h} or null. */
  function frame(tex, i) {
    var t = tex && O() && O().spawnType(tex);
    if (!t) return null;
    var f = t.animations && t.animations[0] && t.animations[0].frames[i || 0];
    var img = f ? f.texture_img : t.texture_img;
    if (!img || !(img.width || img.naturalWidth)) return null;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (f && f.width && f.height) return { img: img, sx: f.offx || 0, sy: f.offy || 0, w: f.width, h: f.height };
    return { img: img, sx: 0, sy: 0, w: iw, h: ih };
  }
  /** Draw a game image with its top-left at (sx, sy) on screen, scaled. Returns true if drawn. */
  function drawImage(g, tex, frameIndex, sx, sy, scale, alpha) {
    var f = frame(tex, frameIndex);
    if (!f) return false;
    var sc = scale || 1, prev = g.globalAlpha;
    g.globalAlpha = prev * (alpha == null ? 1 : alpha);
    try { g.drawImage(f.img, f.sx, f.sy, f.w, f.h, sx, sy, f.w * sc, f.h * sc); } catch (e) { g.globalAlpha = prev; return false; }
    g.globalAlpha = prev;
    return true;
  }

  /** Size of a game image frame: {w, h} or null. */
  function frameSize(tex, i) { var f = frame(tex, i); return f ? { w: f.w, h: f.h } : null; }
  /** Number of frames in a game image's first animation (0 if unknown). */
  function frameCount(tex) { var t = tex && O() && O().spawnType(tex); return t && t.animations && t.animations[0] ? t.animations[0].frames.length : 0; }

  var icons = {};
  /** Small data URL picture for a catalogue type: the game's own image, or an emoji if it has none. */
  function icon(t) {
    if (icons[t]) return icons[t];
    var e = BY[t], c = document.createElement('canvas'), g;
    c.width = c.height = 48; g = c.getContext('2d');
    var f = e && e.tex ? frame(e.tex, 0) : null;
    if (f) {
      var s = Math.min(44 / f.w, 44 / f.h, 4);
      g.drawImage(f.img, f.sx, f.sy, f.w, f.h, 24 - f.w * s / 2, 24 - f.h * s / 2, f.w * s, f.h * s);
    } else {
      g.font = '32px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((e && e.emoji) || '?', 24, 26);
    }
    var url = c.toDataURL();
    if (f) icons[t] = url; // emoji icons are stable; image icons wait until the game's image has loaded
    else if (!(e && e.tex)) icons[t] = url;
    return url;
  }

  // --- spawning ----------------------------------------------------------------------
  function turret(inst) {
    var b = inst.behavior_insts || [];
    for (var i = 0; i < b.length; i++) if (/Turret/.test(b[i].type && b[i].type.name)) return b[i];
    return null;
  }

  /**
   * Create the game object for a piece. origin = where map (0,0) is in the level.
   * opts.editing: don't arm launchers. Returns the instance, or null (signs/pop-ups/coins etc. spawn nothing here).
   */
  function spawn(pc, origin, opts) {
    var o = O(), x = origin.x + pc.x, y = origin.y + pc.y, a = num(pc.a, 0), inst = null, w = num(pc.w, 32), h = num(pc.h, 32);
    switch (pc.t) {
      case 'solid': case 'solid2': case 'solid3': case 'jumpthrough': case 'groundpoundsolid': case 'solidmove':
        return o.spawn(pc.t, x, y, w, h, a);
      case 'spike': case 'spike2':
        return o.spawn(pc.t, x, y, 32, 32, a);
      case 'jumpboost':
        inst = o.spawn('jumpboost', x, y, 32, 32, a);
        if (inst) inst.instance_vars[0] = pos(pc.s, 0.7);
        return inst;
      case 'portal':
        inst = o.spawn('portal', x, y, 8, 64, a);
        if (inst) { inst.instance_vars[0] = num(pc.id, 0); inst.instance_vars[1] = typeof pc.link === 'number' ? pc.link : -1; }
        return inst;
      case 'rocketlauncher':
        inst = o.spawn('rocketlauncher', x, y, 64, 32, a);
        if (inst) {
          var tb = turret(inst);
          if (tb) {
            tb.range = pos(pc.range, 300); tb.rateOfFire = pos(pc.rate, 1);
            var p = o.player();
            if (!(opts && opts.editing) && p) {
              try { cr.behaviors.Turret.prototype.acts.AddTarget.call(tb, p.type); } catch (e) { /* no turret behaviour */ }
            }
          }
        }
        return inst;
      case 'gravityzone':
        var dir = pc.dir || 'up';
        if (dir === 'down') return o.spawn('gravityzone', x, y, w, h, 0);
        if (dir === 'left') return o.spawn('gravityzone', x + w, y, h, w, HALF_PI);
        if (dir === 'right') return o.spawn('gravityzone', x, y + h, h, w, -HALF_PI);
        return o.spawn('gravityzone', x + w, y + h, w, h, Math.PI);
      case 'sign':
        // The text wraps and centres across the sign's width. The game skips lines that don't fit the
        // height, so make it tall enough for every line (the text is top-aligned, so this moves nothing).
        var txt = String(pc.text || ''), sz = num(pc.size, 1), lh = 16 * sz, cpl = Math.max(1, Math.floor(w / lh));
        var lines = Math.ceil(txt.length / cpl) + txt.split('\n').length + 1;
        inst = o.spawn('layoutsubtitle', x, y, w, Math.max(h, lines * lh), 0);
        if (inst) { inst.text = txt; inst.text_changed = true; inst.characterScale = sz; inst.halign = 1; }
        return inst;
      default:
        return null; // popup, coin, start, flag, checkpoint, gem are drawn/handled by the mod
    }
  }

  M.mapParts = { isPiece: isPiece, pieceTypes: function () { return LIST.filter(function (e) { return isPiece(e.t); }).map(function (e) { return e.t; }); }, list: function () { return LIST.slice(); }, get: get, box: box, icon: icon, spawn: spawn, drawImage: drawImage, frameSize: frameSize, frameCount: frameCount };
})();

})();

// ----- mods/maps.js -----
;(function(){
// OvO Client - Maps: "Only Up" style climbing towers built inside OvO
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Maps';
  var HOST = 'Level 1';

  // --- seeded random ------------------------------------------------------------
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // --- jump physics (OvO 1.4.x: jump 650, gravity 1500, run 330, accel 1500) ------
  var JUMP = 650, G = 1500, RUN = 330, ACC = 1500;
  /** Horizontal distance covered in t seconds, starting at speed v0 and accelerating to RUN. */
  function airDist(v0, t) {
    var tf = (RUN - v0) / ACC;
    if (t <= tf) return v0 * t + 0.5 * ACC * t * t;
    return v0 * tf + 0.5 * ACC * tf * tf + RUN * (t - tf);
  }
  /** Speed you can build up running across `runup` px. */
  function takeoff(runup) { return Math.min(RUN, Math.sqrt(2 * ACC * Math.max(0, runup))); }
  /** Furthest gap you can clear while rising `rise` px, after `runup` px of run-up. vj = launch speed (default: a normal jump). */
  function reachV(rise, runup, vj) {
    var disc = vj * vj - 2 * G * rise;
    if (disc <= 0) return 0;
    return airDist(takeoff(runup), (vj + Math.sqrt(disc)) / G) - 34;
  }
  function reach(rise, runup) { return reachV(rise, runup, JUMP); }
  /** Minimum gap so your head doesn't hit the next solid platform while rising. */
  function headroomV(rise, runup, vj) {
    var disc = vj * vj - 2 * G * (rise + 70);
    if (disc <= 0) return 9999;
    return airDist(takeoff(runup), (vj - Math.sqrt(disc)) / G) + 20;
  }
  function headroom(rise, runup) { return headroomV(rise, runup, JUMP); }

  // Jump boost (measured live in OvO 1.4.5, strength 0.7): launches straight up at 1050 px/s (about 367 px of rise).
  // The player is launched about 68 px before the far edge of the platform when the boost sits 40 px from that edge.
  var BOOST_V = 1050, BOOST_LEAD = 68, BOOST_EDGE = 40;
  var MOVER_W = 96, MOVER_H = 16, MOVER_SPEED = 100, MOVER_PAUSE = 1.6;

  /**
   * Builds a route of platforms going up.
   * cfg: steps, seed, rise [min,max], width [min,max], gapFactor [min,max] of max reach,
   *      spikeChance, midSpikes, thruChance, wander (how far the tower drifts sideways), coinEvery, checkEvery,
   *      movers (count of shuttle blocks that replace a gap), boosts (count of jump boosts before a big rise),
   *      boostRise [min,max], sign (start sign text)
   * Returns {pieces, gems, coins, goal, checkpoints, route}. route is the list of stops the player uses:
   * {kind:'plat'|'mover', x, y, w, dir (way you arrive), out (way you leave), boost?, thru?}; movers also have x1 (the far end of the path).
   */
  function generateOnce(cfg) {
    var r = rng(cfg.seed), pieces = [], route = [], coins = [];
    var x = -500, y = 0, w = 1000, dir = 1;
    pieces.push({ t: 'solid', x: -500, y: 0, w: 1000, h: 12 });
    route.push({ kind: 'plat', x: -500, y: 0, w: 1000, dir: 1, pi: 0 });
    // Which steps are special: movers and boosts alternate, spread evenly up the tower.
    var special = {}, seq = [], nM = cfg.movers || 0, nB = cfg.boosts || 0, mi = 0, bi = 0, sk;
    while (mi < nM || bi < nB) { if (mi < nM) { seq.push('mover'); mi++; } if (bi < nB) { seq.push('boost'); bi++; } }
    for (sk = 0; sk < seq.length; sk++) special[Math.round(cfg.steps * (sk + 1) / (seq.length + 1))] = seq[sk];
    function pickGap(maxGap, minHead, thru) {
      var minGap = thru ? 24 : Math.min(maxGap * 0.85, minHead);
      var gap = Math.max(minGap, maxGap * (cfg.gapFactor[0] + r() * (cfg.gapFactor[1] - cfg.gapFactor[0])));
      return Math.max(10, Math.min(gap, maxGap));
    }
    for (var i = 0; i < cfg.steps; i++) {
      var kind = special[i];
      var rise = cfg.rise[0] + r() * (cfg.rise[1] - cfg.rise[0]);
      var nw = Math.round(cfg.width[0] + r() * (cfg.width[1] - cfg.width[0]));
      var thru = r() < cfg.thruChance;
      if (special[i + 1] === 'boost') { nw = Math.max(nw, 200); thru = false; } // the platform that will carry a boost
      if (kind === 'mover') thru = false;
      if (kind !== 'boost' && (r() < 0.25 || (dir > 0 && x > cfg.wander) || (dir < 0 && x < -cfg.wander))) dir = -dir;
      var runup = Math.min(w / 2, 400), nx, ny, from = route[route.length - 1];
      if (kind === 'mover') {
        // A -> shuttle block (waiting at A's end of its path) ... block rides to the far end ... -> B. Each hop is a normal jump.
        var D = Math.round(150 + r() * 100), r1 = Math.round(rise * 0.5), r2 = Math.round(rise - r1), mrun = MOVER_W / 2;
        var g1 = pickGap(reach(r1, runup), headroom(r1, runup), false);
        var g2 = pickGap(reach(r2, mrun), headroom(r2, mrun), false);
        var mx0 = dir > 0 ? x + w + g1 : x - g1 - MOVER_W, mx1 = mx0 + dir * D, my = y - r1;
        nx = dir > 0 ? mx1 + MOVER_W + g2 : mx1 - g2 - nw;
        ny = my - r2;
        from.out = dir;
        route.push({ kind: 'mover', x: mx0, x1: mx1, y: my, w: MOVER_W, dir: dir, out: dir, pi: pieces.length });
        pieces.push({ t: 'solidmove', x: mx0, y: my, w: MOVER_W, h: MOVER_H, s: MOVER_SPEED, mode: 'bounce', pause: MOVER_PAUSE, path: [{ x: dir * D, y: 0 }] });
      } else if (kind === 'boost') {
        rise = (cfg.boostRise || [190, 250])[0] + r() * ((cfg.boostRise || [190, 250])[1] - (cfg.boostRise || [190, 250])[0]);
        var bRun = Math.min(w - 70, 400);
        var bGap = pickGap(reachV(rise, bRun, BOOST_V) - BOOST_LEAD, headroomV(rise, bRun, BOOST_V) - BOOST_LEAD, false);
        var edge = dir > 0 ? x + w : x, bx = edge - dir * BOOST_EDGE;
        pieces.push({ t: 'jumpboost', x: Math.round(bx), y: y - 16, s: 0.7 });
        from.boost = { x: Math.round(bx) };
        from.out = dir;
        nx = dir > 0 ? x + w + bGap : x - bGap - nw;
        ny = y - rise;
      } else {
        var maxGap = reach(rise, runup);
        var gap = pickGap(maxGap, headroom(rise, runup), thru);
        from.out = dir;
        nx = dir > 0 ? x + w + gap : x - gap - nw;
        ny = y - rise;
      }
      route.push({ kind: 'plat', x: nx, y: ny, w: nw, i: i + 1, dir: dir, thru: thru, pi: pieces.length });
      pieces.push({ t: thru ? 'jumpthrough' : 'solid', x: nx, y: ny, w: nw, h: thru ? 8 : 12 });
      if (cfg.coinEvery && (i + 1) % cfg.coinEvery === 0) coins.push({ x: Math.round(nx + nw / 2), y: Math.round(ny - 110) });
      x = nx; y = ny; w = nw;
    }
    // Spikes, placed once we know which way you leave each platform:
    //  - on the far edge only when the route turns back (punishes overshooting, never blocks the takeoff)
    //  - in the middle of wide platforms (hop over it) when midSpikes is on
    // Never on a boost platform (the boost needs a clear run) and never on a moving block.
    for (var k = 1; k < route.length - 1; k++) {
      var pl = route[k], come = pl.dir, go = pl.out;
      if (pl.kind !== 'plat' || pl.boost) continue;
      if (go === -come && pl.w >= 80 && r() < cfg.spikeChance) {
        var fx = come > 0 ? pl.x + pl.w - 16 : pl.x + 16;
        pieces.push({ t: 'spike', x: fx, y: pl.y - 16, w: 32, h: 32 });
      } else if (cfg.midSpikes && go === come && pl.w >= 200 && r() < cfg.spikeChance) {
        pieces.push({ t: 'spike', x: pl.x + pl.w / 2, y: pl.y - 16, w: 32, h: 32 });
      }
    }
    if (cfg.sign) pieces.push({ t: 'sign', x: -210, y: -175, w: 420, h: 40, text: cfg.sign, size: 2 });
    var top = route[route.length - 1];
    var checkpoints = route.filter(function (r) { return r.i && cfg.checkEvery && r.i % cfg.checkEvery === 0; }).map(function (r) { return { x: r.x, y: r.y, w: r.w }; });
    return { pieces: pieces, gems: [], coins: coins, goal: { x: top.x + top.w / 2, y: top.y - 60 }, checkpoints: checkpoints, route: route };
  }

  /**
   * Static physics check of a route: every jump (from where you stand to the next stop) must be within reach and
   * leave headroom. Movers are checked at the end of their path nearest the jump (they wait there). Boosted jumps
   * use the measured boost launch. Also checks that no moving block sweeps through another piece.
   * Returns {jumps, passed, fails:[text]}.
   */
  function verify(def) {
    var route = def.route || [], fails = [], jumps = 0, passed = 0;
    for (var i = 0; i + 1 < route.length; i++) {
      var a = route[i], b = route[i + 1], d = a.out, name = 'jump ' + i + ' (' + a.kind + '->' + b.kind + ')';
      var ax = a.kind === 'mover' ? a.x1 : a.x, bx = b.x;
      var gap = d > 0 ? bx - (ax + a.w) : ax - (bx + b.w), rise = a.y - b.y;
      var vj = a.boost ? BOOST_V : JUMP, lead = a.boost ? BOOST_LEAD : 0;
      var runup = a.kind === 'mover' ? a.w / 2 : Math.min(a.boost ? a.w - 70 : a.w / 2, 400);
      var maxGap = reachV(rise, runup, vj) - lead, minGap = b.thru ? 0 : Math.min(maxGap * 0.85, headroomV(rise, runup, vj) - lead), ok = true;
      jumps++;
      if (!(gap <= maxGap + 0.5)) { ok = false; fails.push(name + ': gap ' + gap.toFixed(1) + ' > reach ' + maxGap.toFixed(1)); }
      if (!(gap >= minGap - 0.5)) { ok = false; fails.push(name + ': gap ' + gap.toFixed(1) + ' < headroom ' + minGap.toFixed(1)); }
      if (gap < 4 || rise <= 0) { ok = false; fails.push(name + ': bad geometry gap ' + gap.toFixed(1) + ' rise ' + rise.toFixed(1)); }
      if (a.boost && (rise > 280 || a.w < 200)) { ok = false; fails.push(name + ': boost rise/width out of range'); }
      if (ok) passed++;
    }
    // a boosted jump rises ~367 px: its whole arc (full speed and slower) must not hit the underside of any solid
    route.forEach(function (a, ai) {
      if (!a.boost || ai + 1 >= route.length) return;
      var b = route[ai + 1], d = a.out, x0 = a.boost.x - d * 28;
      [330, 220].forEach(function (vx) {
        for (var t = 0.02, vy = 0; t < 3; t += 0.01) {
          vy = -BOOST_V + G * t;
          var px = x0 + d * vx * t, feet = a.y - BOOST_V * t + 0.5 * G * t * t, desc = vy > 0;
          if (desc && feet >= b.y) break;
          for (var q = 0; q < (def.pieces || []).length; q++) {
            var pc = def.pieces[q];
            if (q === a.pi || (desc && q === b.pi) || (pc.t !== 'solid' && pc.t !== 'solidmove')) continue;
            var x1 = pc.x, x2 = pc.x + pc.w;
            if (pc.t === 'solidmove' && pc.path && pc.path[0]) { x1 = Math.min(x1, x1 + pc.path[0].x); x2 = Math.max(pc.x + pc.w, pc.x + pc.w + pc.path[0].x); }
            if (px + 9 > x1 && px - 9 < x2 && feet > pc.y && feet - 64 < pc.y + pc.h) { fails.push('boost arc ' + ai + ' (vx ' + vx + ') hits ' + pc.t + ' at ' + Math.round(pc.x) + ',' + Math.round(pc.y)); t = 99; break; }
          }
        }
      });
    });
    // moving blocks must not sweep through other pieces
    function rect(pc) {
      if (pc.t === 'spike' || pc.t === 'jumpboost') return { x1: pc.x - 16, y1: pc.y - 16, x2: pc.x + 16, y2: pc.y + 16 };
      return { x1: pc.x, y1: pc.y, x2: pc.x + (pc.w || 32), y2: pc.y + (pc.h || 32) };
    }
    (def.pieces || []).forEach(function (m) {
      if (m.t !== 'solidmove') return;
      var off = m.path && m.path[0] ? m.path[0].x : 0;
      var sw = { x1: Math.min(m.x, m.x + off), x2: Math.max(m.x, m.x + off) + m.w, y1: m.y - 4, y2: m.y + m.h + 4 };
      (def.pieces || []).forEach(function (q) {
        if (q === m || q.t === 'sign' || q.t === 'popup') return;
        var bb = rect(q);
        if (bb.x1 < sw.x2 && bb.x2 > sw.x1 && bb.y1 < sw.y2 && bb.y2 > sw.y1) fails.push('mover at ' + m.x + ',' + m.y + ' sweeps through ' + q.t + ' at ' + q.x + ',' + q.y);
      });
    });
    return { jumps: jumps, passed: passed, fails: fails };
  }


  /** Builds a route, retrying with a nearby seed until the static check (jumps, boost arcs, mover sweeps) passes. */
  function generate(cfg) {
    var d, v, c = {}, k;
    for (var attempt = 0; attempt < 80; attempt++) {
      for (k in cfg) c[k] = cfg[k];
      c.seed = cfg.seed + attempt * 7919;
      d = generateOnce(c);
      v = verify({ route: d.route, pieces: d.pieces });
      if (!v.fails.length) { d.attempt = attempt; return d; }
    }
    throw new Error('Only Up generator: no valid route for seed ' + cfg.seed + ' (' + v.fails[0] + ')');
  }

  var MAPS = {
    'map-sky-stairs': { name: 'Only Up: Sky Stairs', diff: 'Easy', color: '#3ee08f',
      desc: 'A gentle zig-zag staircase into the clouds. Wide platforms, no spikes.',
      cfg: { seed: 1101, steps: 40, rise: [70, 95], width: [150, 230], gapFactor: [0.3, 0.55], spikeChance: 0, midSpikes: false, thruChance: 0.35, wander: 500, coinEvery: 5, sign: 'SKY STAIRS', checkEvery: 10 } },
    'map-spike-spire': { name: 'Only Up: Spike Spire', diff: 'Medium', color: '#ffd166',
      desc: 'Narrower ledges with spikes guarding the edges. Watch your landings.',
      cfg: { seed: 2207, steps: 55, rise: [80, 108], width: [90, 210], gapFactor: [0.45, 0.7], spikeChance: 0.6, midSpikes: false, thruChance: 0.2, wander: 650, coinEvery: 6, sign: 'SPIKE SPIRE', checkEvery: 12 } },
    'map-floating-isles': { name: 'Only Up: Floating Isles', diff: 'Hard', color: '#ff9f43',
      desc: 'Tiny floating islands with big gaps, moving blocks to ride and jump boosts to launch you. One slip and you fall a long way.',
      cfg: { seed: 3313, steps: 65, rise: [85, 115], width: [48, 120], gapFactor: [0.58, 0.8], spikeChance: 0.5, midSpikes: false, thruChance: 0.3, wander: 800, coinEvery: 8, movers: 3, boosts: 2, sign: 'FLOATING ISLES', checkEvery: 15 } },
    'map-chaos-tower': { name: 'Only Up: Chaos Tower', diff: 'Expert', color: '#ff4d6d',
      desc: 'Pixel-tight jumps, near-max heights, spike traps, moving blocks and big jump boosts. Only for the best.',
      cfg: { seed: 4421, steps: 80, rise: [92, 118], width: [40, 240], gapFactor: [0.68, 0.88], spikeChance: 0.6, midSpikes: true, thruChance: 0.15, wander: 900, coinEvery: 10, movers: 4, boosts: 3, sign: 'CHAOS TOWER', checkEvery: 20 } }
  };
  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id], d = generate(m.cfg);
    m.id = id; m.pieces = d.pieces; m.gems = d.gems; m.coins = d.coins; m.route = d.route; m.goal = d.goal; m.checkpoints = d.checkpoints;
  });

  // --- map helpers ------------------------------------------------------------------
  function bounds(def) {
    var b = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    function add(x, y) { b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y); }
    var parts = M.mapParts;
    (def.pieces || []).forEach(function (p) {
      if (!parts.isPiece(p.t)) return;
      var bx = parts.box(p); add(bx.x1, bx.y1); add(bx.x2, bx.y2);
    });
    (def.coins || []).forEach(function (c) { add(c.x, c.y); });
    if (def.goal) add(def.goal.x, def.goal.y - 100);
    (def.gems || []).forEach(function (g) { add(g.x, g.y); });
    return b;
  }
  function lib() { var d = M._store.data; d.mapLib = d.mapLib || {}; return d.mapLib; }
  function store() { var s = M._store.data; s.maps = s.maps || { best: {}, won: {} }; s.maps.best = s.maps.best || {}; s.maps.won = s.maps.won || {}; s.maps.ghosts = s.maps.ghosts || {}; return s.maps; }
  /** Clean copy of a map for saving/sharing (only the fields a map needs). */
  function clean(def) {
    var r = function (n) { return Math.round(n); };
    var n = function (v) { return typeof v === 'number' && isFinite(v); };
    var DIRS = ['up', 'down', 'left', 'right'], MODES = ['loop', 'bounce'];
    function piece(p) {
      var d = M.mapParts && M.mapParts.get(p.t), dw = d && d.defaults.w || 32, dh = d && d.defaults.h || 32;
      var o = { t: p.t, x: r(p.x), y: r(p.y), w: n(p.w) ? r(p.w) : dw, h: n(p.h) ? r(p.h) : dh };
      if (n(p.a) && p.a) o.a = Math.round(p.a * 10000) / 10000;
      ['id', 'link'].forEach(function (k) { if (n(p[k])) o[k] = r(p[k]); });
      ['s', 'rate', 'range'].forEach(function (k) { if (n(p[k]) && p[k] > 0) o[k] = Math.round(p[k] * 1000) / 1000; });
      ['pause', 'size'].forEach(function (k) { if (n(p[k])) o[k] = Math.round(p[k] * 1000) / 1000; });
      if (MODES.indexOf(p.mode) !== -1) o.mode = p.mode;
      if (DIRS.indexOf(p.dir) !== -1) o.dir = p.dir;
      if (typeof p.once === 'boolean') o.once = p.once;
      if (typeof p.text === 'string') o.text = p.text.slice(0, 200);
      if (Array.isArray(p.path)) o.path = p.path.filter(function (q) { return q && n(q.x) && n(q.y); }).map(function (q) { return { x: r(q.x), y: r(q.y) }; });
      return o;
    }
    var out = {
      v: 2, name: String(def.name || 'My map').slice(0, 40), diff: def.diff || 'Custom', color: def.color || '#22d3ee',
      pieces: (def.pieces || []).filter(function (p) { return p && M.mapParts.isPiece(p.t); }).map(piece),
      goal: def.goal ? { x: r(def.goal.x), y: r(def.goal.y) } : null,
      gems: (def.gems || []).map(function (g) { return { x: r(g.x), y: r(g.y) }; }),
      coins: (def.coins || []).map(function (c) { return { x: r(c.x), y: r(c.y) }; }),
      checkpoints: (def.checkpoints || []).map(function (c) { return { x: r(c.x), y: r(c.y), w: r(c.w || 64) }; })
    }, g = cleanGhost(def.ghost);
    if (g) out.ghost = g;
    return out;
  }

  // --- ghost data: { hz:15, t:finishSeconds|null, d:[x0,y0,dx,dy,...] } (map-local integer centre positions) ---
  var GHZ = 15, GCAP = 4500;
  /** Validated copy of ghost data, or null when it isn't usable. */
  function cleanGhost(g) {
    if (!g || typeof g !== 'object' || !Array.isArray(g.d)) return null;
    var d = [], len = Math.min(g.d.length, GCAP * 2);
    len -= len % 2;
    for (var i = 0; i < len; i++) {
      var v = g.d[i];
      if (typeof v !== 'number' || !isFinite(v)) return null;
      d.push(Math.max(-1000000, Math.min(1000000, Math.round(v))));
    }
    if (d.length < 2) return null;
    return { hz: GHZ, t: typeof g.t === 'number' && isFinite(g.t) && g.t >= 0 ? Math.round(g.t * 100) / 100 : null, d: d };
  }
  /** Absolute [x0,y0,x1,y1,...] positions from delta data. */
  function ghostAbs(g) {
    if (!g) return null;
    var a = [], x = 0, y = 0;
    for (var i = 0; i + 1 < g.d.length; i += 2) { x += g.d[i]; y += g.d[i + 1]; a.push(x, y); }
    return a;
  }
  function ghostFromPts(pts, t) {
    var d = [], px = 0, py = 0;
    for (var i = 0; i < pts.length; i += 2) { d.push(pts[i] - px, pts[i + 1] - py); px = pts[i]; py = pts[i + 1]; }
    return { hz: GHZ, t: t, d: d };
  }
  function ghostKey(def) { return def.id || ('custom:' + def.name); }
  function getGhost(key) { var s = store(); return s.ghosts && s.ghosts[key] ? cleanGhost(s.ghosts[key]) : null; }

  // --- runtime ------------------------------------------------------------------------
  var active = null, hudEl = null;
  var CLEAR = ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid', 'jumpthrough', 'spike', 'spike2', 'rocket', 'rocketlauncher', 'coin', 'jumpboost', 'portal', 'gravityzone',
    'buttontrigger', 'triggerarea', 'noentry', 'cameratrigger', 'movearea', 'decor', 'decor2', 'layoutnumber', 'layoutsubtitle', 'bgparticles'];

  function clearLevel(p) {
    var o = O(), keep = o.playerParts();
    p.layer.instances.slice().forEach(function (inst) {
      if (inst === p || keep.indexOf(inst) !== -1) return;
      var tex = o.texName(inst.type);
      if (tex === 'endflag') { o.setPos(inst, -99999, -99999); return; }
      if (CLEAR.indexOf(tex) !== -1) o.destroy(inst);
      else if (tex !== 'collider') inst.visible = false;
    });
  }
  var movers = [];
  /** Registers a moving block: it starts at its own x,y and walks the path offsets (loop or bounce). */
  function addMover(inst, pc) {
    var path = (pc.path || []).filter(function (q) { return q && isFinite(q.x) && isFinite(q.y); });
    if (!path.length) return;
    var sx = inst.x, sy = inst.y, pts = [{ x: sx, y: sy }];
    path.forEach(function (q) { pts.push({ x: sx + q.x, y: sy + q.y }); });
    movers.push({
      inst: inst, pts: pts, i: 0, dir: 1, wait: 0,
      speed: pc.s > 0 ? pc.s : 120, loop: pc.mode === 'loop', pause: pc.pause >= 0 ? pc.pause : 0.5
    });
  }
  function stepMover(m, dt) {
    var pts = m.pts, left = dt, guard = 0;
    while (left > 0 && guard++ < 16) {
      if (m.wait > 0) { var w = Math.min(m.wait, left); m.wait -= w; left -= w; if (m.wait > 0) break; continue; }
      var next = m.i + m.dir;
      if (m.loop) next = (m.i + 1) % pts.length;
      var a = pts[m.i], b = pts[next], dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
      var cx = m.inst.x - a.x, cy = m.inst.y - a.y, done = Math.sqrt(cx * cx + cy * cy), remain = len - done;
      var move = m.speed * left;
      if (move < remain) {
        var f = (done + move) / (len || 1);
        m.inst.x = a.x + dx * f; m.inst.y = a.y + dy * f; m.inst.set_bbox_changed();
        break;
      }
      m.inst.x = b.x; m.inst.y = b.y; m.inst.set_bbox_changed();
      left -= m.speed > 0 ? remain / m.speed : left;
      m.i = next;
      if (!m.loop && (m.i === pts.length - 1 || m.i === 0)) m.dir = m.i === 0 ? 1 : -1;
      m.wait = m.pause;
    }
  }
  function tickMovers(rt) {
    if (!movers.length || !active) return;
    var o = O(), dt = rt && rt.dt > 0 ? Math.min(rt.dt, 0.1) : 0;
    if (!dt) return;
    movers = movers.filter(function (m) { return o.alive(m.inst); });
    movers.forEach(function (m) { stepMover(m, dt); });
  }

  /**
   * Clears the host level, enlarges it to fit `def`, spawns its pieces.
   * Returns the origin (where map coordinate 0,0 is in the level). Used by the player and the editor.
   */
  function stage(def, fixed, opts) {
    var o = O(), p = o.player(), rt = o.rt();
    if (!p || !rt || o.layoutName() !== HOST) return null;
    var L = rt.running_layout;
    if (!M.maps._saved) M.maps._saved = { w: L.width, h: L.height };
    var b = bounds(def), origin;
    if (fixed) { L.width = fixed.w; L.height = fixed.h; origin = { x: fixed.ox, y: fixed.oy }; }
    else {
      L.width = Math.max(M.maps._saved.w, Math.round(b.maxX - b.minX + 3600));
      L.height = Math.round(b.maxY - b.minY + 2600);
      origin = { x: Math.round(-b.minX + 1800), y: Math.round(-b.minY + 1000) };
    }
    L.unbounded_scrolling = true;
    clearLevel(p);
    movers = [];
    var made = [];
    (def.pieces || []).forEach(function (pc) {
      var inst = M.mapParts.spawn(pc, origin, opts);
      if (inst) made.push(inst);
      if (inst && pc.t === 'solidmove' && !fixed && !(opts && opts.editing)) addMover(inst, pc);
    });
    return { origin: origin, made: made, bounds: b };
  }
  function restoreLayout() {
    var rt = O().rt(), s = M.maps._saved;
    if (s && rt && rt.running_layout && rt.running_layout.name === HOST) { rt.running_layout.width = s.w; rt.running_layout.height = s.h; M.maps._saved = null; }
  }

  function build() {
    if (!active) return;
    var o = O(), p = o.player();
    var st = stage(active.map);
    if (!st) return;
    active.origin = st.origin; active.bounds = st.bounds;
    var spot = active.checkpoint || { x: 0, y: 0 };
    o.setPos(p, st.origin.x + spot.x, st.origin.y + spot.y - p.height / 2 - 2);
    var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; b.enabled = true; }
  }

  function play(def, opts) {
    var o = O();
    M.maps.editor && M.maps.editor.close && M.maps.editor.close(true);
    active = { id: def.id || null, map: def, t0: performance.now(), checkpoint: null, gems: (def.gems || []).map(function (g) { return { x: g.x, y: g.y, got: false }; }), coins: (def.coins || []).map(function (c) { return { x: c.x, y: c.y, got: false }; }), popSeen: {}, popIn: {}, maxH: 0, won: false, origin: null, test: !!(opts && opts.test), gt: 0, rec: null, manual: false, playGhost: null };
    startRecording(false);
    loadPlayGhost();
    ensureHud();
    if (o.layoutName() === HOST) o.restart(); else o.goTo(HOST);
    M.notify(def.name, def.goal ? 'Reach the flag!' : 'No goal set: just explore', 'info');
  }
  function stop(restart) {
    if (active) restoreLayout();
    var wasTest = active && active.test;
    active = null; movers = []; if (hudEl) hudEl.style.display = 'none'; hidePop();
    if (restart) O().restart();
    return wasTest;
  }

  M.on('levelStart', function (name) {
    if (!active) return;
    if (name !== HOST) { stop(false); return; }
    active.origin = null; // stale until build() has staged the map again
    setTimeout(build, 60);
  });

  function tickMap() {
    if (!active || !active.origin || O().layoutName() !== HOST) return;
    var o = O(), p = o.player(); if (!p) return;
    var ox = active.origin.x, oy = active.origin.y, lx = p.x - ox, ly = p.y + p.height / 2 - oy;
    active.maxH = Math.max(active.maxH, -ly);
    var d = active.map;
    recordTick(p.x - ox, p.y - oy);
    if (o.onFloor()) {
      (d.checkpoints || []).forEach(function (c, i) {
        if (Math.abs(ly - c.y) < 8 && lx > c.x - 4 && lx < c.x + (c.w || 64) + 4 && (!active.checkpoint || active.checkpoint.i !== i)) {
          active.checkpoint = { x: c.x + (c.w || 64) / 2, y: c.y, i: i };
          F().textAtPlayer('CHECKPOINT', { color: '#22d3ee', size: 18 }); F().sfx.blip();
        }
      });
    }
    active.gems.forEach(function (g) {
      if (!g.got && Math.abs(lx - g.x) < 40 && Math.abs(ly - p.height / 2 - g.y) < 50) { g.got = true; F().burst(ox + g.x, oy + g.y, { count: 22, colors: ['#b388ff', '#fff', '#22d3ee'], speed: 220, gravity: 0, life: 0.6 }); F().sfx.coin(); }
    });
    active.coins.forEach(function (c) {
      if (!c.got && Math.abs(lx - c.x) < 36 && Math.abs(ly - p.height / 2 - c.y) < 46) { c.got = true; F().burst(ox + c.x, oy + c.y, { count: 14, colors: ['#ffd166', '#fff', '#ffb703'], speed: 180, gravity: 0, life: 0.5 }); F().sfx.coin(); }
    });
    tickPopups(lx, ly);
    if (d.goal && !active.won && Math.abs(lx - d.goal.x) <= 50 && ly >= d.goal.y - 200 && ly - p.height <= d.goal.y + 20) {
      active.won = true;
      var t = (performance.now() - active.t0) / 1000, s = store(), key = active.id || ('custom:' + d.name), prev = s.best[key];
      if (!active.test && (!prev || t < prev)) s.best[key] = t;
      s.won[key] = true; M._save();
      F().sfx.win(); F().shake(6);
      for (var k = 0; k < 6; k++) (function (k) { setTimeout(function () { F().burst(innerWidth * (0.2 + Math.random() * 0.6), innerHeight * (0.2 + Math.random() * 0.3), { screen: true, count: 70, color: 'rainbow', speed: 330, gravity: 160, drag: 1.2, life: 1.3 }); }, k * 250); })(k);
      finishRecording(key);
      M.notify(d.name, 'Finished in ' + t.toFixed(2) + 's' + (!active.test && (!prev || t < prev) ? ' · NEW BEST' : ''), 'on');
    }
    if (active.bounds && ly > active.bounds.maxY + 900) {
      var spot = active.checkpoint || { x: 0, y: 0 };
      o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
      var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    }
  }

  // --- ghost recording and playback ------------------------------------------------------
  function loadPlayGhost() {
    var g = getGhost(ghostKey(active.map)) || cleanGhost(active.map.ghost);
    active.playGhost = g ? { abs: ghostAbs(g), t: g.t } : null;
  }
  /** Starts a recording on game time. Manual ones are always saved when they stop. */
  function startRecording(manual) {
    if (!active) return;
    active.manual = !!manual;
    active.rec = (manual || !active.test) ? { pts: [], manual: !!manual } : null;
  }
  /** Called every tick while the map is staged: advances game time and samples at 15 Hz. */
  function recordTick(cx, cy) {
    var rt = O().rt(), dt = rt && rt.dt > 0 ? Math.min(rt.dt, 0.1) : 0;
    if (!active.won) active.gt += dt;
    var r = active.rec; if (!r || active.won) return;
    while (r.pts.length / 2 <= active.gt * GHZ && r.pts.length < GCAP * 2) r.pts.push(Math.round(cx), Math.round(cy));
  }
  function saveGhost(key, rec, t) {
    if (!rec || rec.pts.length < 2) return;
    store().ghosts[key] = ghostFromPts(rec.pts, t === null ? null : Math.round(t * 100) / 100);
    M._save();
  }
  function finishRecording(key) {
    var r = active.rec; if (!r) return;
    var t = active.gt, old = getGhost(key);
    if (r.manual || !old || old.t === null || t < old.t) saveGhost(key, r, t);
    active.rec = null;
  }
  function toggleRecord() {
    if (!active) { M.notify('Ghost', 'Start a map first', 'error'); return false; }
    var key = ghostKey(active.map);
    if (active.rec && active.rec.manual) {
      saveGhost(key, active.rec, active.won ? active.gt : null);
      M.notify('Ghost', 'Ghost saved (' + Math.round(active.rec.pts.length / 2) + ' samples)', 'on');
      active.rec = null; active.manual = false;
      return false;
    }
    // restart the map from the start with a fresh timer
    active.checkpoint = null; active.won = false; active.gt = 0; active.t0 = performance.now(); active.maxH = 0;
    active.gems.forEach(function (g) { g.got = false; }); active.coins.forEach(function (c) { c.got = false; });
    active.popSeen = {}; active.popIn = {};
    startRecording(true);
    active.origin = null;
    var o = O(); if (o.layoutName() === HOST) o.restart(); else o.goTo(HOST);
    M.notify('Ghost', 'Recording from the start', 'info');
    return true;
  }
  function drawGhost(g, L) {
    var pg = active.playGhost;
    if (!pg || !M.isEnabled('map-ghost')) return;
    var a = pg.abs, n = a.length / 2, f = active.gt * GHZ, i = Math.floor(f);
    if (i >= n || i < 0) return;
    var x = a[i * 2], y = a[i * 2 + 1], vx = 0;
    if (i + 1 < n) {
      var nx = a[i * 2 + 2], ny = a[i * 2 + 3];
      if (Math.abs(nx - x) < 400 && Math.abs(ny - y) < 400) { var k = f - i; vx = (nx - x) * GHZ; x += (nx - x) * k; y += (ny - y) * k; }
    }
    var o = O(), s = o.toScreen(L, active.origin.x + x, active.origin.y + y); if (!s) return;
    var sc = viewScale(o, L, active.origin.x + x, active.origin.y + y);
    var swing = Math.sin(active.gt * 14) * Math.min(1, Math.abs(vx) / 200) * 9 * sc, u = 10 * sc;
    g.save();
    g.globalAlpha = 0.4; g.strokeStyle = g.fillStyle = M.getSetting('map-ghost', 'color') || '#22d3ee';
    g.lineWidth = 3 * sc; g.lineCap = 'round';
    g.beginPath(); g.arc(s.x, s.y - 2.2 * u, 1.1 * u, 0, 6.283); g.fill();
    g.beginPath();
    g.moveTo(s.x, s.y - 1.1 * u); g.lineTo(s.x, s.y + 0.9 * u);               // body
    g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - swing, s.y + 2.3 * u);       // legs
    g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + swing, s.y + 2.3 * u);
    g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + swing * 0.8, s.y + 0.6 * u); // arms
    g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - swing * 0.8, s.y + 0.6 * u);
    g.stroke();
    g.restore();
  }

  // --- pop-up areas: a banner at the top centre when the player enters a pop-up box ---
  var popEl = null, popTimer = 0;
  function hidePop() { clearTimeout(popTimer); if (popEl) { popEl.style.opacity = '0'; popEl.style.display = 'none'; } }
  function showPop(text) {
    if (!popEl) {
      popEl = document.createElement('div');
      popEl.className = 'ovo-hud';
      popEl.setAttribute('data-mod', 'maps-popup');
      popEl.style.cssText = 'left:50%;top:14%;transform:translateX(-50%);max-width:60%;text-align:center;font-size:18px;font-weight:600;padding:10px 18px;white-space:pre-wrap;pointer-events:none;transition:opacity .4s';
      M.hudLayer().appendChild(popEl);
    }
    popEl.textContent = text;
    popEl.style.display = ''; popEl.style.opacity = '1';
    clearTimeout(popTimer);
    popTimer = setTimeout(function () { popEl.style.opacity = '0'; popTimer = setTimeout(function () { popEl.style.display = 'none'; }, 450); }, 3000);
  }
  function tickPopups(lx, ly) {
    var cy = ly - O().player().height / 2;
    ((active.map.pieces) || []).forEach(function (pc, i) {
      if (pc.t !== 'popup') return;
      var b = M.mapParts.box(pc), inside = lx >= b.x1 && lx <= b.x2 && cy >= b.y1 && cy <= b.y2;
      if (inside && !active.popIn[i]) {
        if (!(pc.once && active.popSeen[i])) { active.popSeen[i] = true; if (pc.text) showPop(String(pc.text)); }
      }
      active.popIn[i] = inside;
    });
  }

  function ensureHud() {
    if (hudEl) { hudEl.style.display = ''; return; }
    hudEl = document.createElement('div');
    hudEl.className = 'ovo-hud';
    hudEl.setAttribute('data-mod', 'maps-hud');
    var pos = M._store.hud['maps-hud'] || { x: 38, y: 2 };
    hudEl.style.left = pos.x + '%'; hudEl.style.top = pos.y + '%';
    hudEl.innerHTML = '<div class="ovo-hud-label">Map</div><div class="b"></div>';
    M.hudLayer().appendChild(hudEl);
  }
  function renderHud() {
    if (!active || !hudEl) return;
    var d = active.map, o = O(), p = o.player();
    var lx = p && active.origin ? p.x - active.origin.x : 0, ly = p && active.origin ? p.y + p.height / 2 - active.origin.y : 0;
    var pct = 0;
    if (d.goal) { var full = Math.hypot(d.goal.x, d.goal.y) || 1; pct = Math.max(0, Math.min(100, (1 - Math.hypot(d.goal.x - lx, d.goal.y - ly) / full) * 100)); }
    var key = active.id || ('custom:' + d.name), best = store().best[key];
    var t = active.won ? '<b>DONE!</b>' : ((performance.now() - active.t0) / 1000).toFixed(1) + 's';
    var gems = active.gems.filter(function (g) { return g.got; }).length;
    hudEl.querySelector('.b').innerHTML =
      '<div style="display:flex;gap:10px;align-items:baseline"><b style="text-transform:uppercase">' + M.client.ui.escape(d.name) + '</b><span class="dim">' + M.client.ui.escape(active.test ? 'Test play' : (d.diff || '')) + '</span></div>' +
      '<div style="margin:5px 0 3px;width:220px;height:10px;border-radius:0;border:2px solid #000;background:#fff;overflow:hidden"><div style="height:100%;width:' + pct.toFixed(1) + '%;background:#000"></div></div>' +
      '<span class="mono">' + Math.max(0, Math.round(-ly / 10)) + 'm</span> <span class="dim">high · best ' + Math.round(active.maxH / 10) + 'm</span><br>' +
      '<span class="mono">' + t + '</span> <span class="dim">· PB ' + (best ? best.toFixed(2) + 's' : '--') + (active.gems.length ? ' · 💎 ' + gems + '/' + active.gems.length : '') + (active.coins.length ? ' · 🪙 ' + active.coins.filter(function (c) { return c.got; }).length + '/' + active.coins.length : '') + (active.checkpoint ? ' · ⚑' : '') + '</span>' +
      (active.rec && active.rec.manual ? ' · <b>⏺ REC</b>' : '') + (active.test ? '<br><span class="acc">Press ' + M.client.ui.keyName('Escape') + ' or “Leave Map” to go back to the editor</span>' : '');
  }

  /** Screen pixels per game pixel at a layer point. */
  function viewScale(o, L, x, y) {
    var a = o.toScreen(L, x, y), b = o.toScreen(L, x + 100, y);
    return a && b ? (b.x - a.x) / 100 || 1 : 1;
  }

  /** Draw a map's markers (goal flag, checkpoints, coins, gems). Shared with the editor. */
  function drawMarkers(g, L, origin, d, state) {
    var o = O(), t = performance.now() / 1000;
    if (d.goal) {
      var gs = o.toScreen(L, origin.x + d.goal.x, origin.y + d.goal.y);
      if (gs) {
        var sc = viewScale(o, L, origin.x + d.goal.x, origin.y + d.goal.y);
        var fl = M.mapParts.frameSize('endflag', 0);
        // The flag stands on the goal point: bottom of the image at goal.y, centred on goal.x.
        if (!fl || !M.mapParts.drawImage(g, 'endflag', 0, gs.x - fl.w * sc / 2, gs.y - fl.h * sc, sc, 1)) {
          g.font = '44px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText('🏁', gs.x, gs.y);
        }
      }
    }
    (d.checkpoints || []).forEach(function (c, i) {
      var s = o.toScreen(L, origin.x + c.x + (c.w || 64) / 2, origin.y + c.y); if (!s) return;
      var on = state && state.checkpoint && state.checkpoint.i >= i;
      g.strokeStyle = on ? '#22d3ee' : 'rgba(80,80,80,.8)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 40); g.stroke();
      g.fillStyle = on ? '#22d3ee' : 'rgba(120,120,120,.9)'; g.beginPath(); g.moveTo(s.x, s.y - 40); g.lineTo(s.x + 20, s.y - 33); g.lineTo(s.x, s.y - 26); g.fill();
    });
    (state ? state.coins : (d.coins || [])).forEach(function (c) {
      if (c.got) return;
      var s = o.toScreen(L, origin.x + c.x, origin.y + c.y); if (!s) return;
      var cf = M.mapParts.frameSize('coin', 0), n = M.mapParts.frameCount('coin') || 7;
      var sc = viewScale(o, L, origin.x + c.x, origin.y + c.y), idx = Math.floor(t * 15) % n;
      if (!cf || !M.mapParts.drawImage(g, 'coin', idx, s.x - cf.w * sc / 2, s.y - cf.h * sc / 2, sc, 1)) {
        g.fillStyle = '#ffd166'; g.beginPath(); g.arc(s.x, s.y, 10, 0, 6.283); g.fill();
      }
    });
    (state ? state.gems : (d.gems || [])).forEach(function (gm, i) {
      if (gm.got) return;
      var s = o.toScreen(L, origin.x + gm.x, origin.y + gm.y + Math.sin(t * 3 + i) * 5); if (!s) return;
      g.save(); g.translate(s.x, s.y); g.rotate(Math.PI / 4);
      g.fillStyle = '#b388ff'; g.shadowColor = '#b388ff'; g.shadowBlur = 14; g.fillRect(-8, -8, 16, 16);
      g.restore();
    });
  }

  O().onAfterTick(tickMap);
  O().onBeforeTick(tickMovers);
  O().onDraw(function (g, info) {
    if (!active || !active.origin || !info.player || O().layoutName() !== HOST) return;
    drawMarkers(g, info.player.layer, active.origin, active.map, active);
    drawGhost(g, info.player.layer);
    renderHud();
  }, 1);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Escape' && active && active.test && !(M.client && document.querySelector('#ovo-client-host') && document.querySelector('#ovo-client-host').shadowRoot.querySelector('.root.open'))) {
      var def = active.map; stop(false); M.maps.editor.open(def);
    }
  }, true);

  // --- public API (used by the Maps page and the editor) ----------------------------
  M.maps = {
    HOST: HOST, builtins: MAPS, verify: verify, play: play, stop: stop, stage: stage, restoreLayout: restoreLayout, drawMarkers: drawMarkers, clean: clean, bounds: bounds, parts: M.mapParts,
    active: function () { return active; },
    library: lib,
    save: function (def) { var c = clean(def); c.id = def.id && String(def.id).indexOf('u') === 0 ? def.id : ('u' + Date.now().toString(36)); lib()[c.id] = c; M._save(); return c; },
    remove: function (id) { delete lib()[id]; M._save(); },
    best: function (key) { return store().best[key]; },
    toCode: function (def) {
      var c = clean(def), g = getGhost(ghostKey(def));
      if (g) c.ghost = g;
      return M.codec.encode('map', c);
    },
    ghost: { recording: function () { return !!(active && active.rec && active.rec.manual); }, toggleRecord: toggleRecord, get: getGhost },
    fromCode: function (code) {
      var r = M.codec.decode(code);
      if (r.kind !== 'map') throw new Error('That is a ' + r.kind + ' code, not a map code.');
      var d = clean(r.data || {});
      if (!d.pieces.length) throw new Error('That map is empty.');
      d.pieces = d.pieces.slice(0, 2000);
      return d;
    }
  };

  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id];
    M.register({
      id: id, name: m.name, category: CAT, kind: 'action',
      description: m.diff + ' · ' + Math.round(-m.goal.y / 10) + 'm tall · ' + verify(m).jumps + ' jumps' + (m.cfg.movers ? ' · ' + m.cfg.movers + ' moving blocks' : '') + (m.cfg.boosts ? ' · ' + m.cfg.boosts + ' jump boosts' : '') + ' · coins. ' + m.desc,
      onRun: function () { play(m); }
    });
  });

  M.register({
    id: 'map-ghost', name: 'Map Ghost', category: CAT, enabledByDefault: true,
    description: 'Shows a see-through runner replaying your saved ghost (or the one in an imported map) while you play a map.',
    settings: { color: { type: 'color', label: 'Colour', default: '#22d3ee' } },
    onEnable: function () {}
  });
  M.register({
    id: 'map-ghost-rec', name: 'Record Ghost', category: CAT, kind: 'action', keybind: 'F8',
    description: 'Restart the map and record a ghost run from the start. Press again (or finish) to stop and save it as the ghost.',
    onRun: function (ctx) { if (!active) return ctx.notify('No map running', 'error'); toggleRecord(); }
  });

  M.register({
    id: 'map-leave', name: 'Leave Map', category: CAT, kind: 'action',
    description: 'Stop the current map and reload the normal level.',
    onRun: function (ctx) {
      if (!active) return ctx.notify('No map running', 'error');
      var d = active.map, test = stop(true);
      if (test) setTimeout(function () { M.maps.editor.open(d); }, 50);
    }
  });
})();

})();

// ----- mods/mapeditor.js -----
;(function(){
// OvO Client - Map editor: build your own maps inside OvO, test them, share them as a code.
// This file is the core (state, input, drawing, Maps page panel). mapeditor-shapes.js adds the
// shape tools and mapeditor-ui.js the top bar, part palette and settings box; they talk through
// the internal object M.maps.editor._ (called I below).
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var P = function () { return M.mapParts; };
  var CAT = 'Maps';
  var FIXED = { w: 24000, h: 20000, ox: 12000, oy: 14000 };
  // While editing, the player waits here (far from the map) so hazards, portals and zones leave it alone.
  var PARK = { x: FIXED.ox - 11000, y: FIXED.oy + 5000 };
  var KEYS = { Digit1: 'move', Digit2: 'solid', Digit3: 'jumpthrough', Digit4: 'spike', Digit5: 'checkpoint', Digit6: 'coin', Digit7: 'start', Digit8: 'flag', Digit9: 'erase' };
  var FIXED_H = { jumpthrough: 8, groundpoundsolid: 9 };          // drawn at this height
  var MIN_H = { solid: 12, solid2: 12, solid3: 12, solidmove: 12 }; // drawn at least this high
  var STAND = ['solid', 'solid2', 'solid3', 'jumpthrough', 'groundpoundsolid', 'solidmove'];
  var AREA = ['gravityzone', 'popup'];                                // big boxes: hit-tested last
  var ANGLED = ['spike', 'spike2', 'portal', 'rocketlauncher'];

  var I = {};       // internal API shared with the ui / shapes files
  var ed = null;    // editor state while open
  function snap(v) { var g = ed.grid; return Math.round(v / g) * g; }
  function snapDown(v) { var g = ed.grid; return Math.floor(v / g) * g; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isBox(t) { var e = P().get(t); return !!(e && e.defaults.w != null); }
  function ui() { return I.ui; }

  // ---------------------------------------------------------------------------
  // Open / close
  // ---------------------------------------------------------------------------
  var session = null; // editor state kept while ▶ Test runs
  function open(def) {
    if (M.maps.active()) M.maps.stop(false);
    // Coming back from ▶ Test: restore the whole editing session (undo, tool, camera...).
    var back = session && def && def._editToken === session.token ? session : null;
    session = null;
    if (back && !ed) {
      ed = back.ed; ed.offs = []; ed.staged = null; ed.drag = null;
      var o0 = O();
      if (o0.layoutName() === M.maps.HOST) o0.restart(); else o0.goTo(M.maps.HOST);
      ensureSurface(); ui() && ui().ensure(); M.client && M.client.close();
      return;
    }
    var d = def ? clone(def) : { name: 'My map', pieces: [{ t: 'solid', x: -160, y: 0, w: 320, h: 12 }], goal: { x: 0, y: -260 }, gems: [], checkpoints: [], coins: [] };
    d.pieces = d.pieces || []; d.gems = d.gems || []; d.checkpoints = d.checkpoints || []; d.coins = d.coins || [];
    // A different map: start a fresh undo history so undo can't bring back the old map (or its id).
    if (ed) { ed.def = d; ed.sel = null; ed.path = null; ed.portalA = null; ed.drag = null; ed.undo = []; ed.merge = null; }
    else ed = { def: d, tool: 'solid', shape: 'stairs', grid: 16, zoom: 1, cam: null, undo: [], drag: null, sel: null, staged: null, offs: [], hover: null, path: null, portalA: null, merge: null };
    if (def && def.id && String(def.id).indexOf('u') === 0) ed.def.id = def.id;
    var o = O();
    if (o.layoutName() === M.maps.HOST) o.restart(); else o.goTo(M.maps.HOST);
    ensureSurface();
    ui() && ui().ensure();
    M.client && M.client.close();
    M.notify('Map editor', 'Right-drag or WASD to move around, wheel to zoom', 'info');
  }
  function close(keepState) {
    if (!ed) return;
    ed.offs.forEach(function (f) { f(); }); ed.offs = [];
    ui() && ui().remove();
    if (surface) { surface.remove(); surface = null; }
    var rt = O().rt(), L = rt && rt.running_layout;
    if (L) { O().unset(L, 'scale'); if (L.scale !== 1) L.scale = 1; }
    var b = O().platform(); if (b) b.enabled = true;
    M.maps.restoreLayout();
    var last = ed.def;
    ed = null;
    M.maps._lastEdit = last;
    if (!keepState) O().restart();
  }

  /** Moves the player far off the map and keeps it frozen there. */
  function park() {
    var p = O().player(); if (p) O().setPos(p, PARK.x, PARK.y);
    var b = O().platform(); if (b) { b.enabled = false; b.dx = 0; b.dy = 0; }
  }
  function stageEditor() {
    if (!ed) return;
    var st = M.maps.stage(ed.def, FIXED, { editing: true });
    if (!st) return;
    ed.staged = st;
    if (!ed.cam) ed.cam = { x: FIXED.ox, y: FIXED.oy - 180 };
    park();
    hookEditor();
    updateUi();
  }
  function rebuild() { if (ed) { ed.staged = M.maps.stage(ed.def, FIXED, { editing: true }); park(); } }
  /**
   * Every edit goes through here so it can be undone. opts.merge: edits with the same key in a row
   * share one undo step (typing in a field). opts.quiet: don't redraw the settings box (keeps focus).
   */
  function change(fn, opts) {
    opts = opts || {};
    if (!opts.merge || ed.merge !== opts.merge) { ed.undo.push(JSON.stringify(ed.def)); if (ed.undo.length > 80) ed.undo.shift(); }
    ed.merge = opts.merge || null;
    fn();
    rebuild();
    updateUi(opts.quiet);
  }
  function updateUi(quiet) { if (ed && ui()) ui().update(quiet); }

  M.on('levelStart', function (name) {
    if (!ed) return;
    if (name !== M.maps.HOST) { close(true); return; }
    setTimeout(stageEditor, 60);
  });

  // ---------------------------------------------------------------------------
  // Engine hooks while editing: freeze the player, own the camera, block game keys
  // ---------------------------------------------------------------------------
  var MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
  function hookEditor() {
    if (ed.offs.length) return;
    ed.offs.push(O().onBeforeTick(function () {
      var b = O().platform(); if (b) { b.enabled = false; b.dx = 0; b.dy = 0; }
    }));
    ed.offs.push(O().onBeforeDraw(function (rt) {
      var L = rt.running_layout; if (!L || !ed || !ed.cam) return;
      O().override(L, 'scale', ed.zoom);
      L.scrollX = ed.cam.x; L.scrollY = ed.cam.y;
    }));
    ed.offs.push(O().blockKeys(function (e) { return MOVE_KEYS.indexOf(e.code) !== -1 && !isTyping(e); }));
    var onTick = M.on('tick', function (dt) {
      if (!ed || !ed.cam || typingEl(document.activeElement)) return;
      var k = O().keys, s = 900 * dt / ed.zoom * (k.ShiftLeft || k.ShiftRight ? 2.5 : 1);
      if (k.KeyA || k.ArrowLeft) ed.cam.x -= s; if (k.KeyD || k.ArrowRight) ed.cam.x += s;
      if (k.KeyW || k.ArrowUp) ed.cam.y -= s; if (k.KeyS || k.ArrowDown) ed.cam.y += s;
    });
    ed.offs.push(onTick);
    ed.offs.push(O().onDraw(drawEditor, 40));
  }
  function typingEl(t) { return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')); }
  function isTyping(e) { return typingEl(e.target); }

  // ---------------------------------------------------------------------------
  // Selection helpers
  // ---------------------------------------------------------------------------
  /** The object a selection points at (a piece, the goal, a gem/coin/checkpoint), or null. */
  function target(s) {
    var d = ed && ed.def; if (!s || !d) return null;
    switch (s.kind) {
      case 'goal': return d.goal || null;
      case 'gem': return d.gems[s.i] || null;
      case 'coin': return d.coins[s.i] || null;
      case 'checkpoint': return d.checkpoints[s.i] || null;
      case 'piece': return d.pieces[s.i] || null;
    }
    return null;
  }
  function select(s) { ed.sel = s; ed.merge = null; updateUi(); }
  /** Removes what a hit/selection points at. Portals that pointed at a deleted portal lose their link. */
  function removeAt(h) {
    var d = ed.def;
    if (h.kind === 'goal') d.goal = null;
    else if (h.kind === 'gem') d.gems.splice(h.i, 1);
    else if (h.kind === 'coin') d.coins.splice(h.i, 1);
    else if (h.kind === 'checkpoint') d.checkpoints.splice(h.i, 1);
    else {
      var pc = d.pieces[h.i]; d.pieces.splice(h.i, 1);
      if (pc && pc.t === 'portal' && typeof pc.id === 'number') d.pieces.forEach(function (q) { if (q.t === 'portal' && q.link === pc.id) delete q.link; });
    }
  }
  function removeSel() {
    var h = ed.sel; if (!h || !target(h)) return;
    ed.sel = null; ed.path = null;
    change(function () { removeAt(h); });
  }

  // ---------------------------------------------------------------------------
  // Moving-block path mode
  // ---------------------------------------------------------------------------
  function pathPiece() {
    if (ed.path == null) return null;
    var pc = ed.def.pieces[ed.path];
    if (!pc || pc.t !== 'solidmove') { ed.path = null; return null; }
    pc.path = Array.isArray(pc.path) ? pc.path : [];
    return pc;
  }
  function startPath(i) { ed.path = i; ed.sel = { kind: 'piece', i: i }; ed.portalA = null; ed.merge = null; pathPiece(); updateUi(); }
  function endPath() { if (ed.path == null) return; ed.path = null; updateUi(); }
  /** Map point where the block's centre is when it reaches path point k (-1 = its start). */
  function pathPoint(pc, k) {
    var q = k < 0 ? { x: 0, y: 0 } : pc.path[k];
    return { x: pc.x + q.x + pc.w / 2, y: pc.y + q.y + pc.h / 2 };
  }
  function pathDotAt(pc, m) {
    var r = 10 / ed.zoom, found = -1;
    (pc.path || []).forEach(function (q, k) { var c = pathPoint(pc, k); if (Math.abs(c.x - m.x) <= r && Math.abs(c.y - m.y) <= r) found = k; });
    return found;
  }
  /** Offset that puts the block's centre at (snapped) map point m. */
  function pathOffset(pc, m) { return { x: snap(m.x - pc.w / 2) - pc.x, y: snap(m.y - pc.h / 2) - pc.y }; }

  // ---------------------------------------------------------------------------
  // Mouse → map coordinates and hit testing
  // ---------------------------------------------------------------------------
  function toMap(cx, cy) {
    var p = O().player(); if (!p) return null;
    var w = O().toLayer(p.layer, cx, cy); if (!w) return null;
    return { x: w.x - FIXED.ox, y: w.y - FIXED.oy };
  }
  function hitPiece(pc, i, m) {
    var b = P().box(pc), tol = 4 / ed.zoom, ty = tol + Math.max(0, (14 - (b.y2 - b.y1)) / 2);
    if (m.x < b.x1 - tol || m.x > b.x2 + tol || m.y < b.y1 - ty || m.y > b.y2 + ty) return null;
    var h = { kind: 'piece', i: i };
    if (isBox(pc.t)) {
      var ew = Math.min(8 / ed.zoom, (b.x2 - b.x1) / 3), eh = Math.min(8 / ed.zoom, (b.y2 - b.y1) / 3);
      if (m.x > b.x2 - ew) h.ew = true;
      if (!FIXED_H[pc.t] && m.y > b.y2 - eh && b.y2 - b.y1 >= 12) h.eh = true;
    }
    return h;
  }
  function hit(m) {
    var d = ed.def, i, h;
    for (i = d.coins.length - 1; i >= 0; i--) if (Math.abs(m.x - d.coins[i].x) < 16 && Math.abs(m.y - d.coins[i].y) < 16) return { kind: 'coin', i: i };
    for (i = d.gems.length - 1; i >= 0; i--) if (Math.abs(m.x - d.gems[i].x) < 16 && Math.abs(m.y - d.gems[i].y) < 16) return { kind: 'gem', i: i };
    for (i = d.checkpoints.length - 1; i >= 0; i--) { var cp = d.checkpoints[i], cx = cp.x + (cp.w || 64) / 2; if (Math.abs(m.x - cx) < 18 && m.y > cp.y - 46 && m.y < cp.y + 4) return { kind: 'checkpoint', i: i }; }
    for (i = d.pieces.length - 1; i >= 0; i--) if (AREA.indexOf(d.pieces[i].t) === -1 && (h = hitPiece(d.pieces[i], i, m))) return h;
    if (d.goal && Math.abs(m.x - d.goal.x) < 40 && m.y > d.goal.y - 190 && m.y < d.goal.y + 10) return { kind: 'goal' };
    for (i = d.pieces.length - 1; i >= 0; i--) if (AREA.indexOf(d.pieces[i].t) !== -1 && (h = hitPiece(d.pieces[i], i, m))) return h;
    return null;
  }
  /** The highest platform top just below m (within `below` px). */
  function platformAt(m, below) {
    var best = null;
    ed.def.pieces.forEach(function (pc) {
      if (STAND.indexOf(pc.t) === -1) return;
      if (m.x < pc.x - 4 || m.x > pc.x + pc.w + 4) return;
      var dy = pc.y - m.y;
      if (dy >= -10 && dy <= (below || 60) && (!best || dy < best.dy)) best = { pc: pc, dy: dy };
    });
    return best && best.pc;
  }

  // ---------------------------------------------------------------------------
  // Placing parts
  // ---------------------------------------------------------------------------
  /** Box a 'drag' part gets when dragged from a (snapped) to b. */
  function rectFor(t, a, b) {
    var g = ed.grid, bx = snap(b.x), by = snap(b.y);
    var x1 = Math.min(a.x, bx), x2 = Math.max(a.x + g, bx), y1 = Math.min(a.y, by), y2 = Math.max(a.y, by);
    if (FIXED_H[t]) return { x: x1, y: a.y, w: Math.max(g, x2 - x1), h: FIXED_H[t] };
    return { x: x1, y: y1, w: Math.max(g, x2 - x1), h: Math.max(MIN_H[t] || g, y2 - y1) };
  }
  function newPiece(t, extra) {
    var e = P().get(t), pc = { t: t }, k;
    var def = clone(e ? e.defaults : {});
    for (k in def) pc[k] = def[k];
    for (k in extra) pc[k] = extra[k];
    if (t === 'solidmove') pc.path = pc.path || [];
    if (t === 'popup') { pc.text = 'Hello!'; pc.once = true; }
    return pc;
  }
  function maxPortalId() {
    var n = 0;
    ed.def.pieces.forEach(function (q) { if (q.t === 'portal' && typeof q.id === 'number' && q.id > n) n = q.id; });
    return n;
  }
  function portalById(id) { return ed.def.pieces.filter(function (q) { return q.t === 'portal' && q.id === id; })[0] || null; }
  /** What a click with a 'click' tool would add at m (without adding it). */
  function planClick(t, m) {
    var g = ed.grid, pl, x;
    switch (t) {
      case 'spike': case 'spike2': case 'jumpboost':
        pl = platformAt(m, 60); x = snapDown(m.x) + g / 2;
        return { kind: 'piece', pc: newPiece(t, { x: Math.round(x), y: pl ? pl.y - 16 : snap(m.y) - 16, w: 32, h: 32 }) };
      case 'rocketlauncher':
        pl = platformAt(m, 60);
        return { kind: 'piece', pc: newPiece(t, { x: snapDown(m.x) + 8, y: pl ? pl.y - 16 : snap(m.y) - 16, w: 64, h: 32 }) };
      case 'portal':
        pl = platformAt(m, 80);
        return { kind: 'piece', pc: newPiece(t, { x: snap(m.x), y: pl ? pl.y - 32 : snap(m.y), w: 8, h: 64 }) };
      case 'sign':
        return { kind: 'piece', pc: newPiece(t, { x: snap(m.x) - 100, y: snap(m.y) - 16, w: 200, h: 32, text: 'Text', size: 1 }) };
      case 'coin': return { kind: 'coin', x: snap(m.x), y: snap(m.y) };
      case 'gem': return { kind: 'gem', x: snap(m.x), y: snap(m.y) };
      case 'flag': return { kind: 'goal', x: snap(m.x), y: snap(m.y) };
      case 'checkpoint':
        pl = platformAt(m, 80);
        return { kind: 'checkpoint', c: pl ? { x: pl.x, y: pl.y, w: pl.w } : { x: snap(m.x) - 32, y: snap(m.y), w: 64 } };
      case 'start':
        var sx = snap(m.x), sy = snap(m.y), p2 = platformAt({ x: sx, y: sy }, 80);
        return { kind: 'start', x: sx, y: p2 ? p2.y : sy };
    }
    return null;
  }
  function placeClick(t, m) {
    var plan = planClick(t, m), d = ed.def; if (!plan) return;
    if (plan.kind === 'piece' && t === 'portal') {
      var A = ed.portalA != null ? portalById(ed.portalA) : null, id = maxPortalId() + 1;
      ed.sel = null;
      change(function () { plan.pc.id = id; if (A) { plan.pc.link = A.id; A.link = id; } d.pieces.push(plan.pc); });
      ed.portalA = A ? null : id;
      updateUi();
      return;
    }
    if (plan.kind === 'piece') {
      ed.sel = null;
      change(function () { d.pieces.push(plan.pc); });
      if (t === 'sign') { ed.sel = { kind: 'piece', i: d.pieces.length - 1 }; updateUi(); ui() && ui().focus('text'); }
      return;
    }
    if (plan.kind === 'coin') change(function () { d.coins.push({ x: plan.x, y: plan.y }); });
    else if (plan.kind === 'gem') change(function () { d.gems.push({ x: plan.x, y: plan.y }); });
    else if (plan.kind === 'goal') change(function () { d.goal = { x: plan.x, y: plan.y }; });
    else if (plan.kind === 'checkpoint') change(function () { d.checkpoints.push(plan.c); });
    else if (plan.kind === 'start') {
      var sx = plan.x, sy = plan.y;
      ed.sel = null;
      change(function () {
        [d.pieces, d.gems, d.coins, d.checkpoints].forEach(function (list) { list.forEach(function (p) { p.x -= sx; p.y -= sy; }); });
        if (d.goal) { d.goal.x -= sx; d.goal.y -= sy; }
      });
      ed.cam.x -= sx; ed.cam.y -= sy;
    }
  }

  // ---------------------------------------------------------------------------
  // Pointer input on the editor surface
  // ---------------------------------------------------------------------------
  function onDown(e) {
    if (!ed || !ed.staged) return;
    e.preventDefault(); e.stopPropagation();
    if (typingEl(document.activeElement)) document.activeElement.blur();
    ed.merge = null;
    var m = toMap(e.clientX, e.clientY); if (!m) return;
    try { surface.setPointerCapture(e.pointerId); } catch (err) { /* synthetic event */ }
    var pp = pathPiece(), d = ed.def, k;
    if (e.button === 2 && pp && (k = pathDotAt(pp, m)) >= 0) { change(function () { pp.path.splice(k, 1); }); return; }
    if (e.button === 1 || e.button === 2) { ed.drag = { pan: true, sx: e.clientX, sy: e.clientY, cx: ed.cam.x, cy: ed.cam.y }; return; }
    if (pp) {
      k = pathDotAt(pp, m);
      if (k >= 0) ed.drag = { dot: k, before: JSON.stringify(d) };
      else { var off = pathOffset(pp, m); change(function () { pp.path.push(off); }); }
      return;
    }
    var t = ed.tool, cat = P().get(t);
    if (t === 'move') {
      var h = hit(m); ed.sel = h;
      if (h) ed.drag = { move: true, h: h, start: m, before: JSON.stringify(d), orig: clone(target(h)) };
      updateUi(); return;
    }
    if (t === 'erase') {
      var he = hit(m); if (!he) return;
      ed.sel = null; ed.path = null;
      change(function () { removeAt(he); });
      return;
    }
    if (t === 'shape') { ed.drag = { shape: true, a: { x: snap(m.x), y: snap(m.y) }, b: m }; return; }
    if (cat && cat.kind === 'drag') { ed.drag = { draw: true, t: t, a: { x: snapDown(m.x), y: snap(m.y) }, b: m }; return; }
    placeClick(t, m);
  }
  function onMove(e) {
    if (!ed) return;
    var m = toMap(e.clientX, e.clientY); ed.hover = m;
    var dr = ed.drag; if (!dr) return;
    if (dr.pan) { ed.cam.x = dr.cx - (e.clientX - dr.sx) / ed.zoom; ed.cam.y = dr.cy - (e.clientY - dr.sy) / ed.zoom; return; }
    if (!m) return;
    if (dr.draw || dr.shape) { dr.b = m; return; }
    if (dr.dot != null) {
      var pp = pathPiece(); if (!pp || !pp.path[dr.dot]) return;
      var off = pathOffset(pp, m), q = pp.path[dr.dot];
      if (q.x !== off.x || q.y !== off.y) { q.x = off.x; q.y = off.y; dr.moved = true; }
      return;
    }
    if (dr.move) {
      var h = dr.h, dx = snap(m.x - dr.start.x), dy = snap(m.y - dr.start.y), o = dr.orig, tg = target(h);
      if (!tg) return;
      if (h.ew || h.eh) {
        if (h.ew) tg.w = Math.max(ed.grid, o.w + dx);
        if (h.eh) tg.h = Math.max(MIN_H[tg.t] || 8, o.h + dy);
      } else { tg.x = o.x + dx; tg.y = o.y + dy; }
      if (dx || dy) dr.moved = true;
    }
  }
  function onUp() {
    if (!ed || !ed.drag) return;
    var dr = ed.drag, d = ed.def; ed.drag = null;
    if (dr.draw) {
      var pc = newPiece(dr.t, rectFor(dr.t, dr.a, dr.b));
      ed.sel = null;
      change(function () { d.pieces.push(pc); });
      if (dr.t === 'solidmove') startPath(d.pieces.length - 1);
      else if (dr.t === 'popup') select({ kind: 'piece', i: d.pieces.length - 1 });
    } else if (dr.shape) {
      var made = I.shapes ? I.shapes.build(ed.shape, dr.a, dr.b, shapeCtx()) : [];
      if (made.length) change(function () { made.forEach(function (p) { d.pieces.push(p); }); });
    } else if ((dr.move || dr.dot != null) && dr.moved) {
      ed.undo.push(dr.before); if (ed.undo.length > 80) ed.undo.shift();
      rebuild(); updateUi();
    }
  }
  function shapeCtx() { return { grid: ed.grid, snap: snap, platformAt: platformAt, newPiece: newPiece }; }
  function onWheel(e) {
    if (!ed || !ed.cam) return;
    e.preventDefault(); e.stopPropagation();
    var before = toMap(e.clientX, e.clientY);
    ed.zoom = Math.max(0.2, Math.min(2.5, ed.zoom * (e.deltaY > 0 ? 0.88 : 1.14)));
    var rt = O().rt(); if (rt && rt.running_layout) rt.running_layout.scale = ed.zoom;
    var after = toMap(e.clientX, e.clientY);
    if (before && after) { ed.cam.x += before.x - after.x; ed.cam.y += before.y - after.y; }
    updateUi(true);
  }

  // ---------------------------------------------------------------------------
  // Drawing (grid, start, part overlays, paths, previews, selection)
  // ---------------------------------------------------------------------------
  var ARROW = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  function drawEditor(g, info) {
    if (!ed || !ed.staged || !info.player) return;
    var o = O(), L = info.player.layer, ox = FIXED.ox, oy = FIXED.oy, z = ed.zoom, d = ed.def;
    function S(x, y) { return o.toScreen(L, ox + x, oy + y); }
    function R(b) { var a = S(b.x1, b.y1), c = S(b.x2, b.y2); return a && c ? { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y } : null; }
    function boxOf(x, y, w, h) { return { x1: x, y1: y, x2: x + w, y2: y + h }; }
    function label(text, x, y, color, align) { g.font = '700 11px system-ui,sans-serif'; g.textAlign = align || 'center'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(text, x, y); g.fillStyle = color || '#000'; g.fillText(text, x, y); }
    var tl = o.toLayer(L, 0, 0), br = o.toLayer(L, info.width, info.height);
    if (tl && br) {
      var step = ed.grid; while (step * z < 12) step *= 2;
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1;
      for (var x = Math.floor((tl.x - ox) / step) * step; x <= br.x - ox; x += step) { var s = o.toScreen(L, ox + x, 0); g.beginPath(); g.moveTo(s.x, 0); g.lineTo(s.x, info.height); g.stroke(); }
      for (var y = Math.floor((tl.y - oy) / step) * step; y <= br.y - oy; y += step) { var s2 = o.toScreen(L, 0, oy + y); g.beginPath(); g.moveTo(0, s2.y); g.lineTo(info.width, s2.y); g.stroke(); }
    }
    // start marker: a player-sized dashed box standing on map (0,0)
    var st = R(boxOf(-16, -64, 32, 64));
    if (st) {
      g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(st.x, st.y, st.w, st.h);
      g.strokeStyle = '#000'; g.lineWidth = 2; g.setLineDash([5, 4]); g.strokeRect(st.x, st.y, st.w, st.h); g.setLineDash([]);
      label('START', st.x + st.w / 2, st.y - 6, '#000');
    }
    M.maps.drawMarkers(g, L, { x: ox, y: oy }, d, null);
    // overlays for parts that are hard (or impossible) to see while editing
    d.pieces.forEach(function (pc, i) {
      var r = R(P().box(pc)); if (!r) return;
      if (pc.t === 'jumpthrough') { g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); g.setLineDash([]); }
      else if (pc.t === 'gravityzone') {
        g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(r.x, r.y, r.w, r.h);
        g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1.5; g.strokeRect(r.x, r.y, r.w, r.h);
        var v = ARROW[pc.dir] || ARROW.up, cx = r.x + r.w / 2, cy = r.y + r.h / 2, len = Math.max(10, Math.min(r.w, r.h) * 0.3);
        g.strokeStyle = '#000'; g.fillStyle = '#000'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(cx - v[0] * len, cy - v[1] * len); g.lineTo(cx + v[0] * len, cy + v[1] * len); g.stroke();
        var tx = cx + v[0] * len, ty = cy + v[1] * len, hs = 9;
        g.beginPath(); g.moveTo(tx + v[0] * hs, ty + v[1] * hs); g.lineTo(tx - v[1] * hs, ty + v[0] * hs); g.lineTo(tx + v[1] * hs, ty - v[0] * hs); g.closePath(); g.fill();
        label('Gravity ' + (pc.dir || 'up'), cx, r.y + 14, '#000');
      } else if (pc.t === 'popup') {
        g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(r.x, r.y, r.w, r.h);
        g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.strokeRect(r.x, r.y, r.w, r.h); g.setLineDash([]);
        var txt = String(pc.text || ''); if (txt.length > 28) txt = txt.slice(0, 27) + '…';
        label('💬 ' + txt, r.x + 6, r.y + 15, '#000', 'left');
      } else if (pc.t === 'sign') { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.strokeRect(r.x, r.y, r.w, r.h); g.setLineDash([]); }
      else if (pc.t === 'portal') label('#' + (pc.id != null ? pc.id : '?') + (typeof pc.link === 'number' ? ' → ' + pc.link : ''), r.x + r.w / 2, r.y - 5, '#000');
      if (pc.t === 'portal' && ed.portalA === pc.id) { g.strokeStyle = '#000'; g.lineWidth = 4; g.setLineDash([6, 4]); g.strokeRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12); g.setLineDash([]); label('A', r.x + r.w / 2, r.y - 18, '#000'); }
      else if (pc.t === 'solidmove') drawPath(pc, ed.path === i || (ed.sel && ed.sel.kind === 'piece' && ed.sel.i === i));
    });
    // selection
    var sel = ed.sel, tg = target(sel);
    if (tg) {
      var sb = sel.kind === 'piece' ? P().box(tg) : sel.kind === 'goal' ? boxOf(tg.x - 40, tg.y - 190, 80, 200) : sel.kind === 'checkpoint' ? boxOf(tg.x, tg.y - 44, tg.w || 64, 48) : boxOf(tg.x - 16, tg.y - 16, 32, 32);
      var sr = R(sb);
      if (sr) {
        g.strokeStyle = '#000'; g.lineWidth = 2.5; g.strokeRect(sr.x - 3, sr.y - 3, sr.w + 6, sr.h + 6);
        if (sel.kind === 'piece' && isBox(tg.t)) {
          g.fillStyle = '#000';
          g.fillRect(sr.x + sr.w - 1, sr.y + sr.h / 2 - 5, 6, 10);
          if (!FIXED_H[tg.t]) g.fillRect(sr.x + sr.w / 2 - 5, sr.y + sr.h - 1, 10, 6);
        }
        if (sel.kind === 'piece' && tg.t === 'portal' && typeof tg.link === 'number') {
          var other = portalById(tg.link), a1 = S(tg.x, tg.y), a2 = other && S(other.x, other.y);
          if (a1 && a2) { g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(a2.x, a2.y); g.stroke(); g.setLineDash([]); }
        }
        if (sel.kind === 'piece' && tg.t === 'rocketlauncher') {
          var c0 = S(tg.x, tg.y); if (c0) { g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5; g.setLineDash([4, 6]); g.beginPath(); g.arc(c0.x, c0.y, (tg.range || 300) * z, 0, 6.283); g.stroke(); g.setLineDash([]); }
        }
      }
    }
    // previews
    var dr = ed.drag;
    if (dr && dr.draw) {
      var rc = rectFor(dr.t, dr.a, dr.b), pr = R(boxOf(rc.x, rc.y, rc.w, rc.h));
      if (pr) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(pr.x, pr.y, pr.w, pr.h); label(rc.w + '×' + rc.h, pr.x + pr.w + 6, pr.y + pr.h, '#000', 'left'); }
    }
    if (dr && dr.shape && I.shapes) {
      var made = I.shapes.build(ed.shape, dr.a, dr.b, shapeCtx());
      g.fillStyle = 'rgba(0,0,0,.5)';
      made.forEach(function (p) { var r2 = R(P().box(p)); if (r2) g.fillRect(r2.x, r2.y, r2.w, r2.h); });
      var lb = S(snap(dr.b.x), snap(dr.b.y)); if (lb) label(made.length + ' pieces', lb.x + 8, lb.y - 8, '#000', 'left');
    }
    if (!dr && ed.hover && ed.path == null) {
      var plan = P().get(ed.tool) && P().get(ed.tool).kind === 'click' ? planClick(ed.tool, ed.hover) : null;
      if (plan && plan.kind === 'piece') { var hr = R(P().box(plan.pc)); if (hr) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(hr.x, hr.y, hr.w, hr.h); g.strokeStyle = '#000'; g.lineWidth = 2; g.setLineDash([5, 4]); g.strokeRect(hr.x, hr.y, hr.w, hr.h); g.setLineDash([]); } }
      else if (plan) {
        var hp = plan.kind === 'checkpoint' ? S(plan.c.x + plan.c.w / 2, plan.c.y) : S(plan.x, plan.y);
        if (hp) { g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.beginPath(); g.arc(hp.x, hp.y, 6, 0, 6.283); g.fill(); g.globalAlpha = 1; }
      }
    }
    function drawPath(pc, strong) {
      var path = Array.isArray(pc.path) ? pc.path : [];
      if (!path.length && !strong) return;
      var pts = [pathPoint(pc, -1)].concat(path.map(function (q, k) { return pathPoint(pc, k); })).map(function (p) { return S(p.x, p.y); });
      if (pts.some(function (p) { return !p; })) return;
      g.strokeStyle = strong ? '#000' : 'rgba(0,0,0,.45)'; g.lineWidth = strong ? 2.5 : 1.5;
      g.beginPath(); pts.forEach(function (p, k) { if (k) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.stroke();
      if (pc.mode === 'loop' && pts.length > 2) { g.setLineDash([5, 5]); g.beginPath(); g.moveTo(pts[pts.length - 1].x, pts[pts.length - 1].y); g.lineTo(pts[0].x, pts[0].y); g.stroke(); g.setLineDash([]); }
      path.forEach(function (q, k) {
        var p = pts[k + 1];
        if (strong) {
          var gr = R(boxOf(pc.x + q.x, pc.y + q.y, pc.w, pc.h));
          if (gr) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1; g.setLineDash([4, 4]); g.strokeRect(gr.x, gr.y, gr.w, gr.h); g.setLineDash([]); }
        }
        g.fillStyle = '#000'; g.beginPath(); g.arc(p.x, p.y, strong ? 9 : 4, 0, 6.283); g.fill();
        if (strong) { g.fillStyle = '#fff'; g.font = '800 11px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1), p.x, p.y + 0.5); g.textBaseline = 'alphabetic'; }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Input surface (the panels live in mapeditor-ui.js)
  // ---------------------------------------------------------------------------
  var surface = null;
  function ensureSurface() {
    if (surface) return;
    surface = document.createElement('div');
    surface.setAttribute('data-ovo-ui', '');
    surface.style.cssText = 'position:fixed;inset:0;z-index:2147483550;cursor:crosshair;touch-action:none';
    surface.addEventListener('pointerdown', onDown);
    surface.addEventListener('pointermove', onMove);
    surface.addEventListener('pointerup', onUp);
    surface.addEventListener('wheel', onWheel, { passive: false });
    surface.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    ['mousedown', 'mouseup', 'click'].forEach(function (t) { surface.addEventListener(t, function (e) { e.stopPropagation(); }); });
    document.body.appendChild(surface);
  }

  // ---------------------------------------------------------------------------
  // Commands (top bar / keys)
  // ---------------------------------------------------------------------------
  function setTool(t) {
    if (!ed) return;
    ed.tool = t; ed.portalA = null; ed.path = null; ed.merge = null;
    if (t !== 'move') ed.sel = null;
    updateUi();
  }
  function setShape(s) { if (!ed) return; ed.shape = s; ed.tool = 'shape'; ed.portalA = null; ed.path = null; ed.sel = null; updateUi(); }
  function undo() {
    if (!ed || !ed.undo.length) return;
    ed.def = JSON.parse(ed.undo.pop()); ed.merge = null; ed.portalA = null;
    if (!target(ed.sel)) ed.sel = null;
    pathPiece();
    rebuild(); updateUi();
  }
  function clearAll() {
    if (!window.confirm('Clear the whole map?')) return;
    ed.sel = null; ed.path = null; ed.portalA = null;
    change(function () { ed.def.pieces = []; ed.def.gems = []; ed.def.checkpoints = []; ed.def.coins = []; ed.def.goal = null; });
  }
  function save() {
    if (!ed.def.goal) M.notify('Map editor', 'Tip: add a flag so the map can be finished', 'info');
    var saved = M.maps.save(ed.def); ed.def.id = saved.id;
    M.notify('Map saved', saved.name + ' · find it in Maps → My maps', 'on');
    return saved;
  }
  function copyCode() {
    var c = M.maps.toCode(ed.def);
    try { navigator.clipboard.writeText(c); M.notify('Map code copied', c.length + ' characters', 'info'); } catch (e) { window.prompt('Copy this code:', c); }
  }
  function test() {
    var d = M.maps.clean(ed.def); d.id = ed.def.id;
    if (!d.pieces.length) return M.notify('Map editor', 'Add a platform first', 'error');
    M.maps._lastEdit = ed.def;
    var token = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    d._editToken = token;
    session = { token: token, ed: ed };
    M.maps.play(d, { test: true });
  }
  /** Help line under the top bar. */
  function status() {
    if (!ed) return '';
    if (ed.path != null) return 'Path: click to add a point · drag a dot to move it · right-click a dot to delete it · Enter, Esc or Done to finish';
    if (ed.portalA != null) return 'Click where the other portal goes (Esc to stop)';
    var e = P().get(ed.tool), help;
    if (ed.tool === 'move') help = 'Click to select · drag to move · drag the right or bottom edge to resize';
    else if (ed.tool === 'erase') help = 'Click anything to delete it';
    else if (ed.tool === 'shape') help = I.shapes ? I.shapes.help(ed.shape) : '';
    else if (ed.tool === 'portal') help = 'Click to place a portal, then click again for its partner';
    else if (ed.tool === 'solidmove') help = 'Drag to draw a moving block, then click to add its path';
    else if (ed.tool === 'start') help = 'Click where the player should start';
    else if (e) help = (e.kind === 'drag' ? 'Drag to draw: ' : 'Click to place: ') + e.name;
    return help + ' · Right-drag / WASD: move · Wheel: zoom (' + Math.round(ed.zoom * 100) + '%) · ' + ed.def.pieces.length + ' pieces';
  }

  window.addEventListener('keydown', function (e) {
    if (!ed || isTyping(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'NumpadEnter') {
      if (ed.path != null) { endPath(); e.preventDefault(); e.stopPropagation(); return; }
      if (e.code === 'Escape' && ed.portalA != null) { ed.portalA = null; updateUi(); e.stopPropagation(); return; }
      if (e.code === 'Escape' && ed.sel) { select(null); e.stopPropagation(); return; }
      return;
    }
    var t = KEYS[e.code];
    if (t && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { setTool(t); e.stopPropagation(); return; }
    if ((e.code === 'Delete' || e.code === 'Backspace') && ed.sel) { e.preventDefault(); removeSel(); }
  }, true);

  // Internal API for mapeditor-ui.js and mapeditor-shapes.js
  I.ed = function () { return ed; };
  I.FIXED = FIXED; I.PARK = PARK; I.KEYS = KEYS; I.ANGLED = ANGLED; I.FIXED_H = FIXED_H;
  I.change = change; I.target = target; I.select = select; I.removeSel = removeSel; I.isBox = isBox;
  I.setTool = setTool; I.setShape = setShape; I.undo = undo; I.clearAll = clearAll; I.save = save; I.copyCode = copyCode; I.test = test;
  I.startPath = startPath; I.endPath = endPath; I.status = status; I.portalById = portalById; I.updateUi = updateUi;
  I.hit = hit; I.toMap = toMap; I.rectFor = rectFor; I.planClick = planClick; I.platformAt = platformAt; I.shapeCtx = shapeCtx;
  I.close = function () { close(false); };

  M.maps.editor = { open: open, close: close, isOpen: function () { return !!ed; }, _: I };

  M.register({
    id: 'map-editor', name: 'Map Editor', category: CAT, kind: 'action',
    description: 'Build your own map with every OvO part: blocks, spikes, launchers, portals, gravity zones, moving blocks, coins, signs and pop-ups. Test it, save it, share it as a code.',
    onRun: function () { open(M.maps._lastEdit || null); }
  });

  // ---------------------------------------------------------------------------
  // Maps page panel: My maps, import, remix built-ins
  // ---------------------------------------------------------------------------
  function panel(box, ui2) {
    var h = ui2.h;
    var rows = h('div', { class: 'col' });
    var L = M.maps.library(), ids = Object.keys(L);
    if (!ids.length) rows.appendChild(h('div', { class: 'hint', text: 'No maps yet. Make one with the editor, or paste a map code below.' }));
    ids.forEach(function (id) {
      var d = L[id], best = M.maps.best(id);
      rows.appendChild(h('div', { class: 'listrow' }, [
        h('div', { class: 'grow' }, [h('b', { text: d.name }), h('small', { text: d.pieces.length + ' pieces' + (d.goal ? '' : ' · no goal') + (best ? ' · PB ' + best.toFixed(2) + 's' : '') })]),
        h('button', { class: 'btn pri', text: '▶ Play', onclick: function () { M.client.close(); var c = clone(d); c.id = id; M.maps.play(c); } }),
        h('button', { class: 'btn', text: 'Edit', onclick: function () { var c = clone(d); c.id = id; open(c); } }),
        h('button', { class: 'btn', text: 'Copy code', onclick: function () { var c = M.maps.toCode(d); try { navigator.clipboard.writeText(c); M.notify('Map code copied', d.name, 'info'); } catch (e) { window.prompt('Copy this code:', c); } } }),
        h('button', { class: 'btn bad', text: 'Delete', onclick: function () { if (window.confirm('Delete ' + d.name + '?')) { M.maps.remove(id); ui2.render(); } } })
      ]));
    });
    var codeIn = h('input', { class: 'inp', style: 'flex:1;width:auto', placeholder: 'Paste a map code (OVOMAP-…)' });
    var remix = h('div', { class: 'btns' });
    Object.keys(M.maps.builtins).forEach(function (id) {
      var b = M.maps.builtins[id];
      remix.appendChild(h('button', { class: 'btn', text: 'Remix ' + b.name.replace('Only Up: ', ''), title: 'Open a copy of this map in the editor', onclick: function () { var c = M.maps.clean(b); c.name = b.name.replace('Only Up: ', '') + ' (remix)'; open(c); } }));
    });
    box.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'My maps' }),
      rows,
      h('div', { class: 'btns' }, [h('button', { class: 'btn pri', text: '+ New map', onclick: function () { open(null); } })]),
      h('div', { class: 'row' }, [codeIn,
        h('button', { class: 'btn', text: 'Import & play', onclick: function () {
          try { var d = M.maps.fromCode(codeIn.value); var saved = M.maps.save(d); M.notify('Map imported', saved.name, 'on'); M.client.close(); M.maps.play(saved); } catch (e) { M.notify('Import failed', e.message, 'error'); }
        } })]),
      h('div', { class: 'hint', text: 'Remix a built-in tower in the editor:' }),
      remix
    ]));
  }
  if (M.client && M.client.addExtra) M.client.addExtra('Maps', panel);
})();

})();

// ----- mods/mapeditor-shapes.js -----
;(function(){
// OvO Client - Map editor shapes: stairs, box room, ring, spike row and jump-through stairs.
// Each shape is made of ordinary pieces and is added in one edit (one undo step).
(function () {
  'use strict';
  var M = OvOMods;
  var I = M.maps && M.maps.editor && M.maps.editor._;
  if (!I) return;

  var LIST = [
    { id: 'stairs', icon: '📶', name: 'Stairs', help: 'Drag diagonally: solid steps rising toward where you let go' },
    { id: 'room', icon: '⬜', name: 'Box room', help: 'Drag a rectangle: a hollow box with 16 px walls' },
    { id: 'ring', icon: '⭕', name: 'Ring', help: 'Drag out from the centre to set the size of the ring' },
    { id: 'spikes', icon: '▲', name: 'Spike row', help: 'Drag along a platform: a spike every 32 px on top of it' },
    { id: 'thrustairs', icon: '┅', name: 'Jump-through stairs', help: 'Drag diagonally: jump-through steps rising toward where you let go' }
  ];
  var MAX = 300;

  /** Steps of one grid cell rise, going from a toward b (snapped points). */
  function stairs(t, h, a, b, c) {
    var g = c.grid, bx = c.snap(b.x), by = c.snap(b.y);
    var W = Math.abs(bx - a.x), H = Math.abs(by - a.y), sx = bx >= a.x ? 1 : -1, up = by <= a.y;
    var n = Math.max(1, Math.min(MAX, Math.round(H / g)));
    var sw = Math.max(g, Math.round(W / n / g) * g), out = [];
    for (var i = 0; i < n; i++) {
      out.push(c.newPiece(t, {
        x: sx > 0 ? a.x + i * sw : a.x - (i + 1) * sw,
        y: up ? a.y - (i + 1) * g : a.y + i * g,
        w: sw, h: h || g
      }));
    }
    return out;
  }
  function room(a, b, c) {
    var bx = c.snap(b.x), by = c.snap(b.y), T = 16;
    var x1 = Math.min(a.x, bx), y1 = Math.min(a.y, by), W = Math.max(T * 3, Math.abs(bx - a.x)), H = Math.max(T * 3, Math.abs(by - a.y));
    return [
      c.newPiece('solid', { x: x1, y: y1, w: W, h: T }),
      c.newPiece('solid', { x: x1, y: y1 + H - T, w: W, h: T }),
      c.newPiece('solid', { x: x1, y: y1 + T, w: T, h: H - 2 * T }),
      c.newPiece('solid', { x: x1 + W - T, y: y1 + T, w: T, h: H - 2 * T })
    ];
  }
  function ring(a, b, c) {
    var r = Math.max(24, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
    var n = Math.max(6, Math.min(MAX, Math.round(2 * Math.PI * r / 24))), out = [];
    for (var i = 0; i < n; i++) {
      var th = i / n * 2 * Math.PI;
      out.push(c.newPiece('solid', { x: Math.round(a.x + r * Math.cos(th) - 8), y: Math.round(a.y + r * Math.sin(th) - 8), w: 16, h: 16 }));
    }
    return out;
  }
  function spikes(a, b, c) {
    var bx = c.snap(b.x), x1 = Math.min(a.x, bx), x2 = Math.max(a.x, bx);
    var pl = c.platformAt(a, 60), y = pl ? pl.y - 16 : a.y - 16;
    if (pl) { x1 = Math.max(x1, pl.x); x2 = Math.min(x2, pl.x + pl.w); }
    var n = Math.max(1, Math.min(MAX, Math.floor((x2 - x1) / 32))), out = [];
    for (var k = 0; k < n; k++) out.push(c.newPiece('spike', { x: x1 + 16 + k * 32, y: y, w: 32, h: 32 }));
    return out;
  }

  /** Pieces for a shape dragged from a (snapped) to b (raw mouse point). */
  function build(kind, a, b, c) {
    switch (kind) {
      case 'stairs': return stairs('solid', 0, a, b, c);
      case 'thrustairs': return stairs('jumpthrough', 8, a, b, c);
      case 'room': return room(a, b, c);
      case 'ring': return ring(a, b, c);
      case 'spikes': return spikes(a, b, c);
    }
    return [];
  }
  function help(kind) { var s = LIST.filter(function (x) { return x.id === kind; })[0]; return s ? s.name + ': ' + s.help : ''; }

  I.shapes = { list: function () { return LIST.slice(); }, build: build, help: help };
})();

})();

// ----- mods/mapeditor-ui.js -----
;(function(){
// OvO Client - Map editor panels: the top bar, the part palette (left) and the settings box (right).
(function () {
  'use strict';
  var M = OvOMods;
  var I = M.maps && M.maps.editor && M.maps.editor._;
  if (!I) return;
  var P = function () { return M.mapParts; };

  var GLASS = 'background:#fff;border:4px solid #000;border-radius:3px;box-shadow:4px 4px 0 #000;color:#000;font:700 12px system-ui,sans-serif';
  var ACTIVE = 'background:#000;color:#fff;';
  var FIELD = 'box-sizing:border-box;width:100%;background:#fff;border:3px solid #000;color:#000;border-radius:3px;padding:4px 6px;font:700 12px system-ui,sans-serif';
  var GROUPS = ['Blocks', 'Danger', 'Movement', 'Goal', 'Text'];
  var TOOL_BTNS = [['move', '✥', 'Move', 'Move / resize / select'], ['erase', '⌫', 'Erase', 'Erase'], ['shape', '◇', 'Shapes', 'Shapes: stairs, box room, ring, spike row']];
  var STOP = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'pointermove', 'wheel', 'keydown', 'keyup', 'keypress', 'contextmenu'];

  var bar = null, tip = null, pal = null, box = null, nameIn = null, gridSel = null, palKey = '';

  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function shield(e) { e.setAttribute('data-ovo-ui', ''); STOP.forEach(function (t) { e.addEventListener(t, function (ev) { ev.stopPropagation(); }); }); return e; }
  function btn(label, title, onclick, extra) {
    var b = el('button', 'padding:5px 9px;font-size:12px;white-space:nowrap;' + (extra || ''), label); b.className = 'ovo-btn';
    b.title = title || '';
    b.addEventListener('click', function (e) { e.stopPropagation(); onclick(); });
    return b;
  }
  function keyOf(t) { var k = Object.keys(I.KEYS).filter(function (c) { return I.KEYS[c] === t; })[0]; return k ? k.replace('Digit', '') : ''; }

  // ---------------------------------------------------------------------------
  // Build / remove
  // ---------------------------------------------------------------------------
  function ensure() {
    if (bar) return update();
    bar = shield(el('div', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483620;display:flex;flex-direction:column;gap:6px;align-items:center;width:max-content;max-width:96vw;font:700 13px system-ui,sans-serif;color:#000'));
    var row = el('div', GLASS + ';display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;padding:8px 10px');
    nameIn = el('input', 'width:130px;background:#fff;border:3px solid #000;color:#000;border-radius:3px;padding:5px 8px;font:700 12px system-ui');
    nameIn.placeholder = 'Map name';
    nameIn.addEventListener('input', function () { var ed = I.ed(); if (ed) ed.def.name = nameIn.value.slice(0, 40); });
    row.appendChild(nameIn);
    gridSel = el('select', 'background:#fff;border:3px solid #000;color:#000;border-radius:3px;padding:4px;font:700 12px system-ui');
    [8, 16, 32, 64].forEach(function (g) { var o = el('option', '', 'Grid ' + g); o.value = g; gridSel.appendChild(o); });
    gridSel.addEventListener('change', function () { var ed = I.ed(); if (ed) ed.grid = Number(gridSel.value); });
    row.appendChild(gridSel);
    row.appendChild(btn('↶', 'Undo (Ctrl+Z)', I.undo));
    row.appendChild(btn('▶ Test', 'Play your map (Esc comes back here)', I.test, ACTIVE));
    row.appendChild(btn('Save', 'Save to My maps', I.save));
    row.appendChild(btn('Code', 'Copy a share code', I.copyCode));
    row.appendChild(btn('Clear', 'Delete everything', I.clearAll));
    row.appendChild(btn('✕ Exit', 'Leave the editor', I.close));
    bar.appendChild(row);
    tip = el('div', 'background:#fff;border:3px solid #000;border-radius:3px;padding:3px 10px;font-size:11.5px;font-weight:700;color:#000;text-align:center;max-width:480px');
    bar.appendChild(tip);
    document.body.appendChild(bar);

    pal = shield(el('div', GLASS + ';position:fixed;left:10px;top:96px;z-index:2147483620;width:250px;max-height:calc(100vh - 108px);overflow-y:auto;overflow-x:hidden;padding:8px 10px;box-sizing:border-box'));
    document.body.appendChild(pal);
    box = shield(el('div', GLASS + ';position:fixed;right:10px;top:96px;z-index:2147483620;width:236px;max-height:calc(100vh - 108px);overflow-y:auto;padding:10px;box-sizing:border-box;display:none'));
    document.body.appendChild(box);
    palKey = '';
    update();
  }
  function remove() {
    [bar, pal, box].forEach(function (e) { if (e) e.remove(); });
    bar = tip = pal = box = nameIn = gridSel = null; palKey = '';
  }
  /** Refresh the panels. quiet: leave the settings box alone (the user is typing in it). */
  function update(quiet) {
    var ed = I.ed(); if (!ed || !bar) return;
    if (document.activeElement !== nameIn) nameIn.value = ed.def.name || '';
    gridSel.value = String(ed.grid);
    renderTip();
    var k = ed.tool + '|' + ed.shape;
    if (k !== palKey) { palKey = k; renderPalette(); }
    if (!quiet) renderBox();
  }
  function renderTip() {
    var ed = I.ed(); tip.textContent = I.status();
    if (ed.path != null) tip.appendChild(btn('✓ Done', 'Finish the path (Enter)', I.endPath, 'margin-left:8px;padding:2px 8px;' + ACTIVE));
  }

  // ---------------------------------------------------------------------------
  // Left palette
  // ---------------------------------------------------------------------------
  function partBtn(id, img, emoji, label, title, on, onclick) {
    var b = el('button', 'width:50px;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:3px 2px;border-radius:3px;cursor:pointer;' + (on ? ACTIVE : ''));
    b.className = 'ovo-btn';
    b.title = title; b.setAttribute('data-tool', id);
    if (img) { var i = el('img', 'width:26px;height:26px;object-fit:contain;pointer-events:none;background:#fff;border-radius:2px;padding:1px'); i.src = img; i.alt = ''; b.appendChild(i); }
    else b.appendChild(el('span', 'font-size:20px;line-height:28px;height:28px', emoji));
    b.appendChild(el('span', 'font:600 9px system-ui,sans-serif;max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', label));
    b.addEventListener('click', function (e) { e.stopPropagation(); onclick(); });
    return b;
  }
  function group(title) {
    pal.appendChild(el('div', 'font:700 10px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#000;margin:6px 0 4px', title));
    var g = el('div', 'display:grid;grid-template-columns:repeat(4,50px);gap:4px'); pal.appendChild(g); return g;
  }
  function renderPalette() {
    var ed = I.ed(); pal.textContent = '';
    var g = group('Tools');
    TOOL_BTNS.forEach(function (t) {
      var k = keyOf(t[0]);
      g.appendChild(partBtn(t[0], null, t[1], t[2], t[3] + (k ? ' (' + k + ')' : ''), ed.tool === t[0], function () { I.setTool(t[0]); }));
    });
    if (ed.tool === 'shape' && I.shapes) {
      var sg = el('div', 'display:grid;grid-template-columns:repeat(4,50px);gap:4px;margin-top:4px;padding-top:4px;border-top:3px solid #000');
      I.shapes.list().forEach(function (s) { sg.appendChild(partBtn('shape:' + s.id, null, s.icon, s.name, s.name + ': ' + s.help, ed.shape === s.id, function () { I.setShape(s.id); })); });
      pal.appendChild(sg);
    }
    var list = P().list();
    GROUPS.forEach(function (name) {
      var gg = group(name);
      list.filter(function (e) { return e.group === name; }).forEach(function (e) {
        var k = keyOf(e.t);
        gg.appendChild(partBtn(e.t, P().icon(e.t), e.emoji, e.name, e.name + (k ? ' (' + k + ')' : ''), ed.tool === e.t, function () { I.setTool(e.t); }));
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Right settings box
  // ---------------------------------------------------------------------------
  var DEG = [0, 90, 180, 270];
  function renderBox() {
    var ed = I.ed(), sel = ed.sel, tg = I.target(sel);
    box.textContent = '';
    if (!tg) { box.style.display = 'none'; return; }
    box.style.display = '';
    var t = sel.kind === 'piece' ? tg.t : sel.kind === 'goal' ? 'flag' : sel.kind;
    var e = P().get(t), head = el('div', 'display:flex;align-items:center;gap:8px;margin-bottom:8px');
    var ic = P().icon(t); if (ic) { var im = el('img', 'width:28px;height:28px;object-fit:contain;background:#fff;border-radius:2px;padding:1px'); im.src = ic; head.appendChild(im); }
    head.appendChild(el('b', 'font:700 13px system-ui,sans-serif', e ? e.name : t));
    box.appendChild(head);
    var key = sel.kind + ':' + (sel.i == null ? '' : sel.i) + ':', dest = box;
    // helpers ---------------------------------------------------------------
    function row(label, input) { var r = el('label', 'display:block;margin:0 0 7px'); r.appendChild(el('div', 'font:800 10.5px system-ui,sans-serif;text-transform:uppercase;color:#000;margin-bottom:3px', label)); r.appendChild(input); dest.appendChild(r); return input; }
    function pair(a, b) { var r = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px'); box.appendChild(r); dest = r; try { a(); b(); } finally { dest = box; } }
    function live(field, fn) { I.change(function () { fn(I.target(sel)); }, { merge: key + field, quiet: true }); }
    function num(label, field, opt) {
      opt = opt || {};
      var i = el('input', FIELD); i.type = 'number'; i.step = opt.step || 1; if (opt.min != null) i.min = opt.min;
      i.value = tg[field] != null ? tg[field] : (opt.def != null ? opt.def : '');
      i.setAttribute('data-field', field);
      i.addEventListener('input', function () {
        var v = parseFloat(i.value); if (!isFinite(v)) return;
        if (opt.int) v = Math.round(v);
        if (opt.min != null && v < opt.min) return;
        live(field, function (o) { o[field] = v; });
      });
      i.addEventListener('blur', function () { I.ed() && (I.ed().merge = null); });
      return row(label, i);
    }
    function pick(label, field, options, get, set) {
      var s = el('select', FIELD); s.setAttribute('data-field', field);
      options.forEach(function (op) { var o = el('option', '', op[1]); o.value = String(op[0]); s.appendChild(o); });
      s.value = String(get());
      s.addEventListener('change', function () { I.change(function () { set(I.target(sel), s.value); }); });
      return row(label, s);
    }
    function text(label, field, max) {
      var a = el('textarea', FIELD + ';resize:vertical;min-height:54px;font-weight:500'); a.maxLength = max; a.value = tg[field] || '';
      a.setAttribute('data-field', field);
      a.addEventListener('input', function () { var v = a.value.slice(0, max); live(field, function (o) { o[field] = v; }); });
      a.addEventListener('blur', function () { I.ed() && (I.ed().merge = null); });
      return row(label, a);
    }
    function action(label, fn, extra) { var b = btn(label, '', fn, 'width:100%;margin-top:4px;' + (extra || '')); box.appendChild(b); return b; }
    // fields ----------------------------------------------------------------
    pair(function () { num('X', 'x', { int: true }); }, function () { num('Y', 'y', { int: true }); });
    if (sel.kind === 'piece' && I.isBox(t)) pair(function () { num('W', 'w', { int: true, min: 4 }); }, function () { num('H', 'h', { int: true, min: 4 }); });
    if (sel.kind === 'checkpoint') num('Width', 'w', { int: true, min: 8, def: 64 });
    if (sel.kind === 'piece') {
      if (I.ANGLED.indexOf(t) !== -1) {
        pick('Angle', 'a', DEG.map(function (d) { return [d, d + '°']; }),
          function () { var q = Math.round((tg.a || 0) / (Math.PI / 2)) % 4; return DEG[q < 0 ? q + 4 : q]; },
          function (o, v) { o.a = Number(v) * Math.PI / 180; });
      }
      if (t === 'jumpboost') num('Strength', 's', { step: 0.1, min: 0.05, def: 0.7 });
      if (t === 'portal') {
        box.appendChild(el('div', 'font:700 12px system-ui,sans-serif;margin:2px 0 7px;color:#000', 'Portal #' + (tg.id != null ? tg.id : '?')));
        var others = I.ed().def.pieces.filter(function (q) { return q.t === 'portal' && q !== tg && typeof q.id === 'number'; });
        pick('Goes to', 'link', [['', 'None']].concat(others.map(function (q) { return [q.id, 'Portal #' + q.id]; })),
          function () { return typeof tg.link === 'number' ? tg.link : ''; },
          function (o, v) { if (v === '') delete o.link; else o.link = Number(v); });
      }
      if (t === 'gravityzone') pick('Direction', 'dir', [['up', 'Up ↑'], ['down', 'Down ↓'], ['left', 'Left ←'], ['right', 'Right →']], function () { return tg.dir || 'up'; }, function (o, v) { o.dir = v; });
      if (t === 'rocketlauncher') { num('Range', 'range', { min: 1, def: 300 }); num('Seconds between shots', 'rate', { step: 0.1, min: 0.05, def: 1 }); }
      if (t === 'solidmove') {
        num('Speed (px/s)', 's', { min: 1, def: 120 });
        pick('Mode', 'mode', [['bounce', 'Back and forth'], ['loop', 'Loop']], function () { return tg.mode || 'bounce'; }, function (o, v) { o.mode = v; });
        num('Pause (s)', 'pause', { step: 0.1, min: 0, def: 0.5 });
        var n = (tg.path || []).length;
        box.appendChild(el('div', 'font-size:11px;color:#555;margin:2px 0 4px', n + ' path point' + (n === 1 ? '' : 's') + (n < 2 ? (n ? ' (add one more for a route)' : ' (it stays still)') : '')));
        if (I.ed().path === sel.i) action('✓ Done', I.endPath, ACTIVE);
        else action('✏️ Edit path', function () { I.startPath(sel.i); });
        action('Clear path', function () { I.change(function () { I.target(sel).path = []; }); });
      }
      if (t === 'sign') {
        text('Text', 'text', 200);
        pick('Size', 'size', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], function () { return tg.size || 1; }, function (o, v) { o.size = Number(v); });
      }
      if (t === 'popup') {
        text('Message', 'text', 200);
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = tg.once !== false; cb.setAttribute('data-field', 'once');
        cb.addEventListener('change', function () { I.change(function () { I.target(sel).once = cb.checked; }); });
        var lab = el('label', 'display:flex;align-items:center;gap:6px;margin:0 0 7px;cursor:pointer'); lab.appendChild(cb); lab.appendChild(el('span', '', 'Show only once'));
        box.appendChild(lab);
      }
    }
    action('Delete', I.removeSel, '');
  }
  /** Focus a settings field (e.g. a new sign's text) and select its contents. */
  function focus(field) {
    if (!box) return;
    var f = box.querySelector('[data-field="' + field + '"]');
    if (f) { f.focus(); if (f.select) f.select(); }
  }

  I.ui = { ensure: ensure, remove: remove, update: update, focus: focus };
})();

})();

// ----- mods/home.js -----
;(function(){
// OvO Client - Home screen: a full-screen menu over the game's title screen ("Main Menu" layout).
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var TITLE = 'Main Menu';          // the game's title layout
  var LEVELS = 'Level Menu';        // the game's own level select
  var SETTINGS = 'Options Menu';    // the game's own settings screen
  var Z = 1000;                     // below the Mod Hub menu (1001) and the OvO Client (2147483640+)

  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  function clientOpen() {
    var host = document.getElementById('ovo-client-host');
    var root = host && host.shadowRoot && host.shadowRoot.querySelector('.root');
    return !!(root && root.classList.contains('open'));
  }
  function hubOpen() { return !!document.getElementById('menu-bg'); }
  /** Run fn after the game has ticked a few times: the click that pressed our button is still queued in the game and
   *  would otherwise land on whatever sits under the mouse in the layout we are about to open. */
  function later(fn) {
    var rt = O().rt(), start = rt ? rt.tickcount : 0, t0 = performance.now(), done = false;
    function go() { if (done) return; done = true; clearInterval(iv); fn(); }
    var iv = setInterval(function () { if ((rt && rt.tickcount >= start + 3 && performance.now() - t0 > 100) || performance.now() - t0 > 1500) go(); }, 30);
  }
  function page(name) {
    var c = M.client;
    if (!c) return;
    if (typeof c.openPage === 'function') c.openPage(name); else c.open();
  }

  /** Click the game's own title button (by its label var) through the canvas, so the game's own logic runs. */
  function clickGameButton(label) {
    var rt = O().rt(), cv = O().canvas();
    if (!rt || !cv || !rt.running_layout) return false;
    var hit = null;
    Object.keys(rt.types).forEach(function (k) {
      var t = rt.types[k];
      if (!t.behaviors || !t.behaviors.some(function (b) { return b.name === 'Button'; })) return;
      t.instances.forEach(function (i) {
        if (hit || !i.layer || i.layer.layout !== rt.running_layout || !i.visible) return;
        if (i.instance_vars && i.instance_vars[4] === label) hit = i;
      });
    });
    if (!hit) return false;
    var x = hit.layer.layerToCanvas(hit.x, hit.y, true), y = hit.layer.layerToCanvas(hit.x, hit.y, false);
    var r = cv.getBoundingClientRect();
    var o = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + x * r.width / cv.width, clientY: r.top + y * r.height / cv.height };
    function fire(types, buttons) {
      types.forEach(function (t) {
        var d = Object.assign({ buttons: buttons }, o);
        cv.dispatchEvent(t.indexOf('pointer') === 0 ? new PointerEvent(t, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, d)) : new MouseEvent(t, d));
      });
    }
    fire(['pointerdown', 'mousedown'], 1);
    setTimeout(function () { fire(['pointerup', 'mouseup'], 0); }, 80);
    return true;
  }

  /** The title logo drawn from the game's own texture (null if it isn't loaded yet). */
  function logoCanvas() {
    var t = O().spawnType && O().spawnType('titlelogo');
    if (!t) return null;
    var f = t.animations && t.animations[0] && t.animations[0].frames[0];
    var img = f ? f.texture_img : t.texture_img;
    if (!img || !(img.width || img.naturalWidth)) return null;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var sx = f && f.width ? f.offx || 0 : 0, sy = f && f.height ? f.offy || 0 : 0;
    var w = f && f.width ? f.width : iw, h = f && f.height ? f.height : ih;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    try { c.getContext('2d').drawImage(img, sx, sy, w, h, 0, 0, w, h); } catch (e) { return null; }
    c.style.cssText = 'display:block;width:min(420px,62vw);height:auto;margin:0 auto;filter:invert(1)';
    return c;
  }

  M.register({
    id: 'home-screen', name: 'Home Screen', category: 'Misc', enabledByDefault: true,
    description: 'A big menu over the OvO title screen: Play, Levels, Skins, Maps, Map Editor, Multiplayer, Items, Mods and Settings. Turn off to get the original title screen back.',
    onEnable: function (ctx) {
      var root = null, buttons = [], sel = 0, logoHolder = null, shown = false;

      var items = [
        { label: 'Play', sub: 'Continue where you left off', big: true, run: function () { later(function () { if (!clickGameButton('play')) O().goToLevel(1); }); } },
        { label: 'Levels', icon: '☰', run: function () { if (M.gameui && M.gameui.openLevels) M.gameui.openLevels(); else later(function () { O().goTo(LEVELS); }); } },
        { label: 'Skins', icon: '🎨', run: function () { page('Skins'); } },
        { label: 'Maps', icon: '🗺', run: function () { page('Maps'); } },
        { label: 'Map Editor', icon: '🛠', run: function () { if (M.maps && M.maps.editor) M.maps.editor.open(); else page('Maps'); } },
        { label: 'Multiplayer', icon: '👥', run: function () { page('Multiplayer'); } },
        { label: 'Items', icon: '🎒', run: function () { page('Items'); } },
        { label: 'Mods', icon: '⚙', run: function () { page('Home'); } },
        { label: 'Settings', icon: '🔧', run: function () { if (M.gameui && M.gameui.openOptions) M.gameui.openOptions(); else later(function () { O().goTo(SETTINGS); }); } }
      ];

      function select(i) {
        sel = (i + buttons.length) % buttons.length;
        buttons.forEach(function (b, k) { b.setAttribute('data-sel', k === sel ? '1' : '0'); b.style.outline = k === sel ? '3px solid #000' : 'none'; b.style.outlineOffset = k === sel ? '3px' : '0'; });
      }

      function build() {
        root = el('div', 'position:fixed;inset:0;z-index:' + Z + ';display:none;align-items:center;justify-content:center;background:#fff;font:700 14px system-ui,sans-serif;color:#000');
        root.setAttribute('data-ovo-ui', '');
        var panel = el('div', 'width:min(520px,92vw);max-height:96vh;overflow:auto;box-sizing:border-box;padding:22px 24px 20px;border-radius:4px;background:#fff;border:5px solid #000;box-shadow:6px 6px 0 #000');
        logoHolder = el('div', 'min-height:40px;margin-bottom:6px');
        logoHolder.appendChild(el('div', 'text-align:center;font:900 44px system-ui;letter-spacing:.1em;color:#000', 'OvO'));
        panel.appendChild(logoHolder);
        panel.appendChild(el('div', 'text-align:center;color:#000;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;margin-bottom:16px', 'OvO Client'));
        var grid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px');
        items.forEach(function (it, i) {
          var b = el('button', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 10px;font-size:15px;' +
            (it.big ? 'grid-column:1/3;font-size:26px;padding:18px 10px;border-width:5px;letter-spacing:.1em' : ''));
          b.className = 'ovo-btn';
          var t = el('span', '');
          t.appendChild(document.createTextNode(it.label));
          if (it.sub) t.appendChild(el('div', 'font:700 11px system-ui;text-transform:none;letter-spacing:0;margin-top:2px', it.sub));
          b.appendChild(t);
          b.addEventListener('mouseenter', function () { select(i); });
          b.addEventListener('click', function (e) { e.stopPropagation(); it.run(); });
          buttons.push(b); grid.appendChild(b);
        });
        panel.appendChild(grid);
        root.appendChild(panel);
        // Keep the Mod Hub reachable (its own button hides on the title screen, behind this overlay).
        var hubLink = el('button', 'position:absolute;left:14px;top:14px;padding:6px 12px;font-size:12px', '☰ Mod Hub'); hubLink.className = 'ovo-btn';
        hubLink.title = 'Open the OvO Mod Hub menu';
        hubLink.addEventListener('click', function (e) {
          e.stopPropagation();
          var mb = document.getElementById('menu-button');
          if (mb) mb.click();
        });
        root.appendChild(hubLink);
        var stop = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'touchstart', 'touchend'];
        stop.forEach(function (t) { root.addEventListener(t, function (e) { e.stopPropagation(); }); });
        ctx.addElement(root);
        select(0);
      }

      function fillLogo() {
        if (!logoHolder || logoHolder.getAttribute('data-logo')) return;
        var c = logoCanvas();
        if (!c) return;
        logoHolder.textContent = '';
        logoHolder.appendChild(c);
        logoHolder.setAttribute('data-logo', '1');
      }

      function want() {
        var o = O();
        if (!o || !o.ready()) return false;
        if (o.layoutName() !== TITLE) return false;
        if (hubOpen() || clientOpen() || (M.gameui && M.gameui.isOpen && M.gameui.isOpen())) return false;
        if (M.maps && M.maps.editor && M.maps.editor.isOpen && M.maps.editor.isOpen()) return false;
        return true;
      }

      function update() {
        if (!root) return;
        var w = want();
        if (w === shown) return;
        shown = w;
        root.style.display = w ? 'flex' : 'none';
        if (w) { fillLogo(); select(sel); }
      }

      build();
      update();
      ctx.on('layoutChanged', update);
      ctx.on('tick', update);
      var iv = setInterval(update, 250);
      ctx.onCleanup(function () { clearInterval(iv); });

      ctx.listen(window, 'keydown', function (e) {
        if (!shown || (M.gameui && M.gameui.isOpen && M.gameui.isOpen())) return;
        var k = e.key;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].indexOf(k) === -1) return;
        var t = e.target;
        if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
        e.preventDefault(); e.stopPropagation();
        if (k === 'Enter' || k === ' ') { if (!e.repeat) items[sel].run(); return; }
        // Layout: item 0 spans both columns, then two columns of buttons.
        var cur = sel, n = buttons.length;
        if (k === 'ArrowLeft') cur = cur <= 1 ? 0 : (cur % 2 === 0 ? cur - 1 : cur);
        else if (k === 'ArrowRight') cur = cur === 0 ? 1 : (cur % 2 === 1 && cur + 1 < n ? cur + 1 : cur);
        else if (k === 'ArrowUp') cur = cur <= 2 ? 0 : cur - 2;
        else if (k === 'ArrowDown') cur = cur === 0 ? 1 : (cur + 2 < n ? cur + 2 : cur);
        select(cur);
      }, true);

      // Keep clicks on the overlay away from the game underneath (capture phase, before the game's own listeners).
      ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend'].forEach(function (t) {
        ctx.listen(window, t, function (e) { if (shown && root && root.contains(e.target)) e.stopPropagation(); }, true);
      });

      ctx.onCleanup(function () { root = null; buttons = []; shown = false; });
    }
  });
})();

})();

// ----- mods/gameui.js -----
;(function(){
// OvO Client - Game UI: replaces the game's own in-level buttons/timer, title buttons, pause, level select and
// options with OvO Client's black & white screens. Turn the "Game UI" module off to get the game's own GUI back.
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var Z_HUD = 900;       // above the game, below the home screen (1000), the Mod Hub (1001) and the client
  var Z_SCREEN = 1002;   // pause menu, level select, options (above the home screen)

  // B&W look. Uses the shared theme tokens when they exist (M.ui.theme), else these.
  function th() {
    var t = (M.ui && M.ui.theme) || {};
    return { bg: t.bg || '#fff', fg: t.fg || '#000', border: t.border || '3px solid #000', font: 'font-family:system-ui,sans-serif;font-weight:800' };
  }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  /** A B&W button: white, thick black border, bold uppercase text; hover = black fill + white text. */
  function btn(label, onClick, o) {
    o = o || {};
    var T = th();
    var b = el('div', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;cursor:pointer;user-select:none;-webkit-user-select:none;' +
      'background:' + T.bg + ';color:' + T.fg + ';border:' + T.border + ';' + T.font + ';text-transform:uppercase;letter-spacing:.06em;' +
      'padding:' + (o.pad || '12px 22px') + ';font-size:' + (o.size || 18) + 'px;' + (o.css || ''), label);
    b.setAttribute('role', 'button');
    function on() { b.style.background = T.fg; b.style.color = T.bg; }
    function off() { b.style.background = T.bg; b.style.color = T.fg; }
    b.addEventListener('mouseenter', on); b.addEventListener('mouseleave', off);
    b.addEventListener('click', function (e) { e.stopPropagation(); off(); if (onClick) onClick(e); });
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick', 'contextmenu'].forEach(function (t) { b.addEventListener(t, function (e) { e.stopPropagation(); }); });
    b._set = function (txt) { b.textContent = txt; };
    return b;
  }

  /** The game's save: the SyncStorage plugin instance's data (Levels = highest unlocked level, Music, Sounds, CoinlevelN ...). */
  function saveData() {
    var rt = O() && O().rt();
    if (!rt || !global_cr()) return null;
    var P = global_cr().plugins_ && global_cr().plugins_.SyncStorage;
    if (!P) return null;
    var keys = Object.keys(rt.types);
    for (var i = 0; i < keys.length; i++) {
      var t = rt.types[keys[i]];
      if (t.plugin instanceof P && t.instances[0] && t.instances[0].data) return t.instances[0].data;
    }
    return null;
  }
  function global_cr() { return window.cr; }

  M.register({
    id: 'game-ui', name: 'Game UI', category: 'Misc', enabledByDefault: true,
    description: 'Replaces the game\'s own buttons, timer, pause menu, level select and options with OvO Client black and white screens. Turn off to get the game\'s own GUI back.',
    onEnable: function (ctx) {
      var rt0 = O() && O().rt();
      var paused = false, screen = null, screenKind = '', screenFrom = '';
      var hud, hudL, hudR, timerEl, pauseBtn;
      var pauseRoot = null;
      var hid = [];            // [{layer, buttons:[{inst, enabled}]}] game in-level GUI we hid
      var titleList = [], titleLayout = '', titleScan = 0, titleSaved = [];
      var timerInst = null, lastTimer = '';

      function inLevel() { var o = O(); return !!(o && o.ready() && o.levelNumber() !== null); }
      function typing(e) { var t = e && e.target; return !!(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range'); }
      function overlayBusy() {
        var host = document.getElementById('ovo-client-host');
        var root = host && host.shadowRoot && host.shadowRoot.querySelector('.root');
        return !!(document.getElementById('menu-bg') || (root && root.classList.contains('open')) || (M.maps && M.maps.editor && M.maps.editor.isOpen && M.maps.editor.isOpen()));
      }

      // ---------------------------------------------------------------- in-level HUD (ours)
      function buildHud() {
        hud = el('div', 'position:fixed;left:0;top:0;right:0;height:0;z-index:' + Z_HUD + ';pointer-events:none;display:none');
        hud.setAttribute('data-ovo-ui', '');
        hudL = el('div', 'position:absolute;left:10px;top:10px;display:flex;gap:8px;pointer-events:none');
        hudL.appendChild(btn('Restart', function () { restart(); }, { pad: '6px 12px', size: 13, css: 'pointer-events:auto' }));
        pauseBtn = btn('Pause', function () { togglePause(); }, { pad: '6px 12px', size: 13, css: 'pointer-events:auto' });
        hudL.appendChild(pauseBtn);
        var T = th();
        hudR = el('div', 'position:absolute;right:10px;top:10px;pointer-events:none');
        timerEl = el('div', 'background:' + T.bg + ';color:' + T.fg + ';border:' + T.border + ';' + T.font + ';font-size:20px;padding:4px 12px;font-variant-numeric:tabular-nums;letter-spacing:.06em', '0:00.00');
        hudR.appendChild(timerEl);
        hud.appendChild(hudL); hud.appendChild(hudR);
        ctx.addElement(hud);
      }
      function fmt(sec) {
        sec = Math.max(0, sec);
        var m = Math.floor(sec / 60), s = Math.floor(sec % 60), c = Math.floor((sec * 100) % 100);
        return m + ':' + (s < 10 ? '0' : '') + s + '.' + (c < 10 ? '0' : '') + c;
      }
      /** The game's own timer text ("mm:ss:cc") lives on its Overlay layer. */
      function findTimer() {
        var rt = O().rt();
        var keys = Object.keys(rt.types);
        for (var i = 0; i < keys.length; i++) {
          var t = rt.types[keys[i]];
          if (t.is_family || !t.instances.length) continue;
          for (var j = 0; j < t.instances.length; j++) {
            var n = t.instances[j];
            if (n.layer && n.layer.name === 'Overlay' && n.layer.layout === rt.running_layout && typeof n.text === 'string' && /^\d\d:\d\d:\d\d$/.test(n.text)) return n;
          }
        }
        return null;
      }
      function updateTimer() {
        var o = O(), rt = o.rt(), txt = null;
        if (!timerInst || !o.alive(timerInst) || timerInst.layer.layout !== rt.running_layout) timerInst = findTimer();
        if (timerInst) {
          var m = String(timerInst.text).match(/^(\d\d):(\d\d):(\d\d)$/);
          if (m) txt = Number(m[1]) + ':' + m[2] + '.' + m[3];
        }
        if (txt === null) txt = fmt(o.levelTime());
        if (txt !== lastTimer) { lastTimer = txt; timerEl.textContent = txt; }
      }

      // ---------------------------------------------------------------- hide the game's own GUI
      function buttonsOf(layer) {
        var rt = O().rt(), out = [];
        Object.keys(rt.types).forEach(function (k) {
          var t = rt.types[k];
          if (t.is_family || !t.behaviors || !t.behaviors.some(function (b) { return b.name === 'Button'; })) return;
          t.instances.forEach(function (i) {
            if (i.layer !== layer) return;
            (i.behavior_insts || []).forEach(function (bi) { if (bi.type && bi.type.name === 'Button') out.push({ bi: bi, enabled: bi.isEnabled }); });
          });
        });
        return out;
      }
      function hideLevelGui() {
        var rt = O().rt();
        if (!rt.running_layout) return;
        var layer = null, ls = rt.running_layout.layers;
        for (var i = 0; i < ls.length; i++) if (ls[i].name === 'Overlay') layer = ls[i];
        if (!layer) return;
        var rec = null;
        for (var h = 0; h < hid.length; h++) if (hid[h].layer === layer) rec = hid[h];
        if (!rec) { rec = { layer: layer, buttons: buttonsOf(layer) }; hid.push(rec); if (hid.length > 6) hid.shift(); }
        layer.visible = false;
        rec.buttons.forEach(function (b) { b.bi.isEnabled = false; });
        O().redraw();
      }
      function restoreLevelGui() {
        hid.forEach(function (r) {
          r.layer.visible = true;
          r.buttons.forEach(function (b) { b.bi.isEnabled = b.enabled === undefined ? true : b.enabled; });
        });
        hid = [];
        O().redraw();
      }
      /** Title menu: make the game's own buttons and logo fully transparent (the home screen covers them). Still "visible" to the game so the
       *  home screen can press them (Play). */
      function scanTitle() {
        var rt = O().rt(), o = O();
        titleList = [];
        Object.keys(rt.types).forEach(function (k) {
          var t = rt.types[k];
          if (t.is_family || !t.instances.length) return;
          var tex = o.texName(t) || '';
          var isBtn = t.behaviors && t.behaviors.some(function (b) { return b.name === 'Button'; });
          if (!isBtn && !/^titlelogo/.test(tex)) return;
          t.instances.forEach(function (i) { if (i.layer && i.layer.layout === rt.running_layout) titleList.push(i); });
        });
        titleLayout = rt.running_layout.name; titleScan = rt.tickcount;
      }
      function hideTitleGui() {
        var rt = O().rt();
        if (titleLayout !== rt.running_layout.name || rt.tickcount - titleScan > 120) scanTitle();
        titleList.forEach(function (i) {
          if (!O().alive(i)) return;
          if (titleSaved.indexOf(i) === -1) titleSaved.push(i);
          if (i.opacity !== 0) i.opacity = 0;
        });
      }
      function restoreTitleGui() {
        titleSaved.forEach(function (i) { try { if (O().alive(i)) i.opacity = 1; } catch (e) { /* gone */ } });
        titleSaved = []; titleList = []; titleLayout = '';
        O().redraw();
      }

      // ---------------------------------------------------------------- pause
      function setPaused(p) {
        paused = !!p;
        var rt = O().rt();
        if (!paused && rt && rt.timescale === 0) rt.timescale = 1;
        if (pauseRoot) pauseRoot.style.display = paused && !screen ? 'flex' : 'none';
        pauseBtn._set(paused ? 'Resume' : 'Pause');
      }
      function togglePause() {
        if (!inLevel()) return;
        if (paused) closeScreen(), setPaused(false); else setPaused(true);
      }
      function restart() { closeScreen(); setPaused(false); O().restart(); }
      function toHome() { closeScreen(); setPaused(false); O().goTo('Main Menu'); }
      function buildPause() {
        var T = th();
        pauseRoot = el('div', 'position:fixed;inset:0;z-index:' + Z_SCREEN + ';display:none;align-items:center;justify-content:center;background:rgba(255,255,255,.88);' + T.font + ';color:' + T.fg);
        pauseRoot.setAttribute('data-ovo-ui', '');
        var panel = el('div', 'display:flex;flex-direction:column;gap:12px;min-width:min(320px,86vw);padding:22px;background:' + T.bg + ';border:' + T.border);
        panel.appendChild(el('div', '' + T.font + ';font-size:34px;text-align:center;letter-spacing:.12em;margin-bottom:6px', 'PAUSED'));
        panel.appendChild(btn('Resume', function () { setPaused(false); }));
        panel.appendChild(btn('Restart', function () { restart(); }));
        panel.appendChild(btn('Levels', function () { openLevels(); }));
        panel.appendChild(btn('Home', function () { toHome(); }));
        panel.appendChild(btn('Options', function () { openOptions(); }));
        pauseRoot.appendChild(panel);
        blockClicks(pauseRoot);
        ctx.addElement(pauseRoot);
      }
      function blockClicks(root) {
        ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'touchstart', 'touchend'].forEach(function (t) { root.addEventListener(t, function (e) { e.stopPropagation(); }); });
      }

      // ---------------------------------------------------------------- screens (levels, options)
      function closeScreen() {
        if (screen && screen.parentNode) screen.parentNode.removeChild(screen);
        screen = null; screenKind = '';
        if (pauseRoot) pauseRoot.style.display = paused ? 'flex' : 'none';
      }
      function openScreen(kind, title, build) {
        closeScreen();
        var T = th();
        screen = el('div', 'position:fixed;inset:0;z-index:' + Z_SCREEN + ';overflow:auto;background:' + T.bg + ';color:' + T.fg + ';' + T.font + ';box-sizing:border-box;padding:22px 20px 30px');
        screen.setAttribute('data-ovo-ui', '');
        screenKind = kind;
        var head = el('div', 'display:flex;align-items:center;gap:14px;max-width:760px;margin:0 auto 16px;border-bottom:' + T.border + ';padding-bottom:12px');
        head.appendChild(btn('Back', function () { closeScreen(); }, { pad: '6px 16px', size: 15 }));
        head.appendChild(el('div', 'font-size:28px;letter-spacing:.12em;text-transform:uppercase', title));
        var meta = el('div', 'margin-left:auto;font-size:14px;letter-spacing:.06em');
        head.appendChild(meta);
        screen.appendChild(head);
        var body = el('div', 'max-width:760px;margin:0 auto');
        screen.appendChild(body);
        build(body, meta);
        blockClicks(screen);
        document.body.appendChild(screen);
        if (pauseRoot) pauseRoot.style.display = 'none';
      }

      function openLevels() {
        var o = O();
        if (!o || !o.ready()) return;
        openScreen('levels', 'Levels', function (body, meta) {
          var T = th();
          var sd = saveData();
          var unlocked = sd && Number(sd.Levels) > 0 ? Number(sd.Levels) : 1;
          var list = o.levels().filter(function (nm) { return o.levelNumber(nm) < 99; });
          var cur = o.levelNumber();
          var open = 0, beaten = 0;
          var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:10px');
          list.forEach(function (name) {
            var n = o.levelNumber(name);
            var isOpen = !sd || n <= unlocked;
            var isBeaten = !!sd && n < unlocked;
            var coin = !!sd && Number(sd['Coinlevel' + n]) === 1;
            if (isOpen) open++;
            if (isBeaten) beaten++;
            var label = String(n);
            var b = btn(label, function () {
              if (!isOpen) return;
              closeScreen(); setPaused(false);
              o.goToLevel(n);
            }, { pad: '14px 4px', size: 22, css: 'position:relative;' + (isOpen ? '' : 'opacity:.3;border-style:dashed;cursor:not-allowed') + (n === cur ? ';outline:3px solid ' + T.fg + ';outline-offset:2px' : '') });
            if (!isOpen) {
              b.onmouseenter = null;
              b.addEventListener('mouseenter', function () { b.style.background = T.bg; b.style.color = T.fg; });
            }
            if (isBeaten) b.appendChild(el('span', 'position:absolute;right:4px;top:1px;font-size:11px', '\u2713'));
            if (coin) b.appendChild(el('span', 'position:absolute;left:4px;bottom:1px;font-size:11px', '\u25CF'));
            b.title = isOpen ? 'Level ' + n + (isBeaten ? ' (beaten)' : '') + (coin ? ' - coin collected' : '') : 'Level ' + n + ' (locked)';
            grid.appendChild(b);
          });
          meta.textContent = open + ' / ' + list.length + ' unlocked, ' + beaten + ' beaten';
          body.appendChild(grid);
          body.appendChild(el('div', 'margin-top:14px;font-size:12px;letter-spacing:.06em;text-transform:uppercase', '\u2713 beaten   \u25CF coin collected   dashed = locked'));
        });
      }

      // ---------------------------------------------------------------- options
      var HP = function () { return window.HowlerAudioPlayer; };
      function applyVolumes() {
        var d = ctx.data(), sd = saveData();
        try { if (window.Howler && d.master != null) Howler.volume(d.master); } catch (e) { /* no audio */ }
        void sd;
      }
      function openOptions() {
        openScreen('options', 'Options', function (body) {
          var T = th();
          var sd = saveData(), d = ctx.data();
          function row(label, node) {
            var r = el('div', 'display:flex;align-items:center;gap:14px;margin:14px 0');
            r.appendChild(el('div', 'width:130px;font-size:16px;letter-spacing:.08em;text-transform:uppercase', label));
            r.appendChild(node);
            return r;
          }
          function slider(get, set) {
            var wrap = el('div', 'display:flex;align-items:center;gap:12px;flex:1');
            var s = document.createElement('input');
            s.type = 'range'; s.min = 0; s.max = 100; s.value = Math.round(get() * 100);
            s.style.cssText = 'flex:1;accent-color:#000;height:20px;cursor:pointer';
            var v = el('div', 'width:46px;text-align:right;font-size:16px', s.value + '%');
            s.addEventListener('input', function () { v.textContent = s.value + '%'; set(Number(s.value) / 100); });
            ['mousedown', 'pointerdown', 'keydown'].forEach(function (t) { s.addEventListener(t, function (e) { e.stopPropagation(); }); });
            wrap.appendChild(s); wrap.appendChild(v);
            return wrap;
          }
          var hasSave = !!sd;
          body.appendChild(row('Master', slider(function () { return d.master == null ? (window.Howler ? Howler.volume() : 1) : d.master; }, function (x) {
            d.master = x; ctx.saveData(); try { Howler.volume(x); } catch (e) { /* no audio */ }
          })));
          body.appendChild(row('Music', slider(function () { return hasSave && sd.Music != null ? Number(sd.Music) : 0.5; }, function (x) {
            if (hasSave) sd.Music = x;
            if (HP()) HP().setLinearVolume(x, 'music');
          })));
          body.appendChild(row('Sounds', slider(function () { return hasSave && sd.Sounds != null ? Number(sd.Sounds) : 0.5; }, function (x) {
            if (hasSave) sd.Sounds = x;
            if (HP()) HP().setLinearVolume(x, 'sounds');
          })));
          var fs = btn(document.fullscreenElement ? 'On' : 'Off', function () {
            if (document.fullscreenElement) document.exitFullscreen();
            else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
            setTimeout(function () { fs._set(document.fullscreenElement ? 'On' : 'Off'); }, 300);
          }, { pad: '6px 22px', size: 16 });
          body.appendChild(row('Fullscreen', fs));
          var wrap = el('div', 'margin-top:26px');
          wrap.appendChild(btn('OvO Client menu', function () { if (M.client) M.client.open(); }, { size: 16 }));
          body.appendChild(wrap);
        });
      }

      // ---------------------------------------------------------------- wiring
      buildHud();
      buildPause();
      applyVolumes();

      var api = { openLevels: openLevels, openOptions: openOptions, pause: function () { setPaused(true); }, resume: function () { setPaused(false); }, isPaused: function () { return paused; }, isOpen: function () { return !!screen || (paused && !!pauseRoot && pauseRoot.style.display !== 'none'); }, closeScreens: closeScreen };
      M.gameui = api;
      ctx.onCleanup(function () {
        if (M.gameui === api) M.gameui = null;
        closeScreen();
        var rt = O() && O().rt();
        if (paused && rt && rt.timescale === 0) rt.timescale = 1;
        paused = false;
        try { restoreLevelGui(); restoreTitleGui(); } catch (e) { /* page gone */ }
      });

      var off = O().onBeforeTick(function (rt) { if (paused) rt.timescale = 0; });
      ctx.onCleanup(off);

      function frame() {
        var o = O();
        if (!o || !o.ready()) { hud.style.display = 'none'; return; }
        var lvl = o.levelNumber() !== null;
        hud.style.display = lvl ? 'block' : 'none';
        if (lvl) { hideLevelGui(); updateTimer(); }
        else if (paused) setPaused(false);
        if (o.layoutName() === 'Main Menu') hideTitleGui();
        else if (titleSaved.length) restoreTitleGui();
        // Nothing of ours should linger on the title when we are not in a level and no screen is up.
        if (!lvl && !screen && pauseRoot) pauseRoot.style.display = 'none';
      }
      ctx.on('tick', frame);
      var iv = setInterval(function () { try { frame(); } catch (e) { /* ignore */ } }, 250);
      ctx.onCleanup(function () { clearInterval(iv); });
      ctx.on('layoutChanged', function () {
        if (paused) setPaused(false);
        timerInst = null; lastTimer = '';
        frame();
      });
      ctx.on('respawn', function () { timerInst = null; });

      // Esc / P: pause in a level; Esc closes our screens.
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || typing(e)) return;
        if (e.key === 'Escape' && screen) { e.preventDefault(); e.stopImmediatePropagation(); closeScreen(); return; }
        if (e.key !== 'Escape' && e.code !== 'KeyP') return;
        if (e.ctrlKey || e.metaKey || e.altKey || overlayBusy() || !inLevel()) return;
        e.preventDefault(); e.stopImmediatePropagation();
        togglePause();
      }, true);

      frame();
    }
  });
})();

})();

// ----- mods/items.js -----
;(function(){
// OvO Client - Items: a 6-slot hotbar, aiming, projectiles and the Items page.
// The 40 item definitions live in items-list.js and are registered with M.items.define().
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var SLOTS = 6;
  var DEFAULT_SLOTS = ['pistol', 'shotgun', 'rocket-launcher', 'grenade', 'jetpack', 'block-placer'];
  var GROUPS = ['Guns', 'Explosives', 'Movement', 'Builders', 'Melee & fun'];
  var DESTROY_HAZ = ['spike', 'spike2', 'rocket'];
  var DESTROY_SOLID = ['solid', 'solid2', 'solid3', 'jumpthrough', 'groundpoundsolid'];
  var BLOCKERS = ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid'];
  var CENTERED = { spike: 1, spike2: 1, jumpboost: 1, portal: 1 };

  var items = { defs: {}, order: [], groups: GROUPS, slots: SLOTS };
  M.items = items;

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  var on = false;
  var time = 0;                 // game seconds while the hotbar is on
  var ents = [];                // projectiles, effects, portals, bombs...
  var placed = [];              // objects spawned by builder items {inst, kind}
  var cd = {};                  // item id -> time it is ready again
  var cdLen = {};               // item id -> its last cooldown length (for the bar)
  var istate = {};              // item id -> private state object
  var down = false, fHeld = false;
  var mouse = { cx: 0, cy: 0, has: false };
  var aimOverride = null;       // {x,y} in layer coords (tests)
  var lastPush = -99, pushed = false;
  var selDef = null;
  var geo = null;
  var barEl = null, barSlots = [], barName = null, barDirty = true;

  function store() {
    var d = M._store.data.items = M._store.data.items || {};
    if (!Array.isArray(d.slots)) d.slots = DEFAULT_SLOTS.slice();
    while (d.slots.length < SLOTS) d.slots.push(null);
    d.slots.length = SLOTS;
    if (typeof d.sel !== 'number' || d.sel < 0 || d.sel >= SLOTS) d.sel = 0;
    return d;
  }
  function frameDt() { var rt = O().rt(); var d = rt && rt.dt > 0 ? rt.dt : 1 / 60; return Math.min(d, 0.05); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ---------------------------------------------------------------------------
  // Level geometry (rebuilt at most once a frame, and after anything is destroyed or spawned)
  // ---------------------------------------------------------------------------
  function entry(inst, tex) {
    try { inst.update_bbox(); } catch (e) { /* ignore */ }
    var b = inst.bbox;
    if (!b) return null;
    return { i: inst, tex: tex, l: b.left, t: b.top, r: b.right, b: b.bottom };
  }
  function getGeo() {
    if (geo) return geo;
    var o = O(), g = { solids: [], haz: [], brk: [] };
    o.instances(BLOCKERS).forEach(function (i) {
      if (i.collisionsEnabled === false) return;
      var e = entry(i, o.texName(i.type)); if (!e) return;
      e.brk = DESTROY_SOLID.indexOf(e.tex) !== -1;
      g.solids.push(e);
    });
    o.instances(DESTROY_HAZ).forEach(function (i) { var e = entry(i, o.texName(i.type)); if (e) g.haz.push(e); });
    geo = g;
    return g;
  }
  function inBox(e, x, y, m) { m = m || 0; return x >= e.l - m && x <= e.r + m && y >= e.t - m && y <= e.b + m; }
  function hitAt(x, y) {
    var g = getGeo(), i;
    for (i = 0; i < g.solids.length; i++) if (inBox(g.solids[i], x, y)) return { kind: 'solid', inst: g.solids[i].i, brk: g.solids[i].brk };
    for (i = 0; i < g.haz.length; i++) if (inBox(g.haz[i], x, y)) return { kind: 'haz', inst: g.haz[i].i };
    return null;
  }
  function circleBox(e, x, y, r) {
    var cx = Math.max(e.l, Math.min(x, e.r)), cy = Math.max(e.t, Math.min(y, e.b));
    return (cx - x) * (cx - x) + (cy - y) * (cy - y) <= r * r;
  }

  // ---------------------------------------------------------------------------
  // Helpers shared with items-list.js
  // ---------------------------------------------------------------------------
  var A = items.api = {};
  A.O = O; A.F = F; A.rnd = rnd;
  A.time = function () { return time; };
  A.dt = 1 / 60;
  A.a = null; // aim of the current use: { ox, oy, tx, ty, ux, uy, ang, dist }
  A.state = function (id, init) { return istate[id] || (istate[id] = init ? init() : {}); };

  A.center = function () { return F().playerCenter(); };
  A.plat = function () { return O().platform(); };
  A.onFloor = function () { return O().onFloor(); };
  A.say = function (text, color) { F().textAtPlayer(text, { color: color || '#ffd166', size: 14 }); };
  A.tone = function (f, d, type, slide, vol) { F().tone(f, d, type, slide, vol); };
  A.sfx = function (name) { var f = F().sfx[name]; if (f) f(); };

  function aimInfo() {
    var c = A.center(), p = O().player();
    if (!c) return null;
    var t = aimOverride;
    if (!t && mouse.has && p) t = O().toLayer(p.layer, mouse.cx, mouse.cy);
    if (!t) t = { x: c.x + 200, y: c.y };
    var dx = t.x - c.x, dy = t.y - c.y, len = Math.hypot(dx, dy);
    if (len < 1) { dx = 1; dy = 0; len = 1; }
    return { ox: c.x, oy: c.y, tx: t.x, ty: t.y, ux: dx / len, uy: dy / len, ang: Math.atan2(dy, dx), dist: len, feet: c.bottom };
  }
  A.aimInfo = aimInfo;

  // ---------------------------------------------------------------------------
  // Art: PNG icons and sprites from M.assetBase (lazy + cached). Missing/failed images fall back to the emoji / drawn shapes.
  // ---------------------------------------------------------------------------
  var imgCache = {};
  /** Returns an <img> element (loading or loaded) for assets/<path>, or null once it failed. Cached. */
  function art(path) {
    var c = imgCache[path];
    if (!c) {
      var im = new Image();
      c = imgCache[path] = { img: im, ok: false, failed: false };
      im.onload = function () { c.ok = true; };
      im.onerror = function () { c.failed = true; };
      im.src = (M.assetBase || '') + path;
    }
    return c;
  }
  /** Sprite ready to draw on a canvas, or null (not loaded yet / failed) so callers fall back. */
  function sprite(path) { var c = art(path); return c.ok ? c.img : null; }
  items.artUrl = function (id, small) { return (M.assetBase || '') + 'items/' + id + (small ? '-s' : '') + '.png'; };
  /** DOM icon: <img> with the emoji shown instead if the image fails to load. */
  function iconEl(def, px) {
    var wrap = document.createElement('span');
    wrap.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;line-height:1;pointer-events:none;width:' + px + 'px;height:' + px + 'px;font-size:' + Math.round(px * 0.7) + 'px';
    if (!def) return wrap;
    var im = document.createElement('img');
    im.loading = 'lazy'; im.decoding = 'async'; im.draggable = false; im.alt = '';
    im.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none';
    im.onerror = function () { wrap.textContent = def.icon; };
    im.src = items.artUrl(def.id);
    wrap.appendChild(im);
    return wrap;
  }
  items.iconEl = iconEl;

  /** Add to the player's velocity (capped). Lifts Platform's max speed so the push isn't clamped. */
  A.push = function (fx, fy) {
    var b = A.plat(); if (!b) return;
    b.dx = Math.max(-1500, Math.min(1500, b.dx + fx));
    b.dy = Math.max(-1500, Math.min(1500, b.dy + fy));
    if (Math.abs(b.dx) > b.maxspeed) O().override(b, 'maxspeed', Math.abs(b.dx));
    pushed = true; lastPush = time;
  };
  /** Set the player's velocity outright (grapple, cannon). */
  A.setVel = function (vx, vy) {
    var b = A.plat(); if (!b) return;
    b.dx = Math.max(-1500, Math.min(1500, vx));
    b.dy = Math.max(-1500, Math.min(1500, vy));
    if (Math.abs(b.dx) > b.maxspeed) O().override(b, 'maxspeed', Math.abs(b.dx));
    pushed = true; lastPush = time;
  };

  A.blast = function (x, y, r, fx, fy, extra) {
    var d = { x: x, y: y, r: r, fx: fx || 0, fy: fy || 0 };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    M.emit('item:blast', d);
  };

  A.destroy = function (inst) { O().destroy(inst); geo = null; };

  /** Destroy hazards (mode 'hazard') or hazards and blocks (mode 'all') touching a circle. */
  A.breakIn = function (x, y, r, mode) {
    var g = getGeo(), hit = [], n = 0;
    g.haz.forEach(function (e) { if (circleBox(e, x, y, r)) hit.push(e); });
    if (mode === 'all') g.solids.forEach(function (e) { if (e.brk && circleBox(e, x, y, r)) hit.push(e); });
    hit.forEach(function (e) {
      F().burst((e.l + e.r) / 2, (e.t + e.b) / 2, { count: 7, speed: 130, color: '#9aa4c4', life: 0.5, size: 3, gravity: 500 });
      A.destroy(e.i); n++;
    });
    return n;
  };
  /** The destroyable thing under a point (for the eraser). */
  A.pickAt = function (x, y) {
    var o = O(), best = null, area = 1e12;
    o.instances(DESTROY_HAZ.concat(DESTROY_SOLID, ['jumpboost', 'rocketlauncher', 'solidmove'])).forEach(function (i) {
      var e = entry(i, o.texName(i.type)); if (!e || !inBox(e, x, y, 8)) return;
      var a = (e.r - e.l) * (e.b - e.t);
      if (a < area) { area = a; best = e; }
    });
    return best ? best.i : null;
  };

  /** Walk a ray; stops at the first block (or hazard when opts.hazards). Returns the last free point and what it hit. */
  A.ray = function (ox, oy, ux, uy, max, opts) {
    opts = opts || {};
    var step = 6, x = ox, y = oy, lx = ox, ly = oy, hits = [];
    for (var d = 0; d < max; d += step) {
      x = ox + ux * d; y = oy + uy * d;
      var h = hitAt(x, y);
      if (h && h.kind === 'solid') return { x: x, y: y, lx: lx, ly: ly, dist: d, solid: h.inst, brk: h.brk, haz: hits };
      if (h && h.kind === 'haz' && opts.hazards) { if (hits.indexOf(h.inst) === -1) hits.push(h.inst); if (opts.stopOnHaz) return { x: x, y: y, lx: lx, ly: ly, dist: d, solid: null, haz: hits }; }
      lx = x; ly = y;
    }
    return { x: ox + ux * max, y: oy + uy * max, lx: lx, ly: ly, dist: max, solid: null, haz: hits };
  };

  // ---------------------------------------------------------------------------
  // Entities
  // ---------------------------------------------------------------------------
  function endEnt(e, why) {
    if (e.dead) return;
    e.dead = true;
    if (e.onEnd) { try { e.onEnd(e, why); } catch (err) { console.error('[Items] onEnd failed', err); } }
  }
  /** Add an entity. Projectiles have vx/vy; effects just have update/draw. */
  A.add = function (e) {
    e.age = 0; e.life = e.life || 3; e.lastFree = { x: e.x, y: e.y };
    ents.push(e);
    return e;
  };
  /**
   * Projectile: { x, y, vx, vy, g, r, life, color, breaks: 'hazard'|'all', pierce, mode: 'die'|'bounce'|'stick'|'pass',
   * bounce, onHit(e, inst, kind), onEnd(e, why), update(e, dt), draw(e, g, c), trail }
   */
  A.proj = function (o) { o.mode = o.mode || 'die'; if (o.r === undefined) o.r = 4; return A.add(o); };
  A.killAll = function (tag) { ents.forEach(function (e) { if (!tag || e.tag === tag) endEnt(e, 'killed'); }); };
  A.find = function (tag) { return ents.filter(function (e) { return !e.dead && e.tag === tag; }); };
  A.beam = function (pts, color, w, life) {
    return A.add({ x: pts[0].x, y: pts[0].y, pts: pts, color: color || '#fff', w: w || 3, life: life || 0.12, glow: true, draw: drawBeam });
  };
  function drawBeam(e, g, c) {
    var s = c.toS(e.pts[0].x, e.pts[0].y); if (!s) return;
    g.globalAlpha = Math.max(0, 1 - e.age / e.life);
    g.strokeStyle = e.color; g.lineWidth = Math.max(1, e.w * c.sc); g.lineCap = 'round'; g.lineJoin = 'round';
    if (e.glow) { g.shadowColor = e.color; g.shadowBlur = 12; }
    g.beginPath(); g.moveTo(s.x, s.y);
    for (var i = 1; i < e.pts.length; i++) { var q = c.toS(e.pts[i].x, e.pts[i].y); if (q) g.lineTo(q.x, q.y); }
    g.stroke();
  }
  A.ring = function (x, y, r, color) {
    return A.add({ x: x, y: y, r: r, color: color || '#ffb347', life: 0.35, draw: function (e, g, c) {
      var s = c.toS(e.x, e.y); if (!s) return; var k = e.age / e.life;
      g.globalAlpha = 1 - k; g.strokeStyle = e.color; g.lineWidth = 6 * (1 - k) + 1;
      g.beginPath(); g.arc(s.x, s.y, e.r * (0.3 + 0.7 * k) * c.sc, 0, 6.283); g.stroke();
      g.fillStyle = e.color; g.globalAlpha = (1 - k) * 0.25; g.fill();
    } });
  };

  A.explode = function (x, y, r, o) {
    o = o || {};
    var power = o.power === undefined ? 800 : o.power;
    var f = F();
    f.burst(x, y, { count: Math.min(60, 20 + r / 3), speed: r * 3.2, colors: ['#ff9f43', '#ff5252', '#ffd166', '#fff2c6'], life: 0.7, size: 5, gravity: 250 });
    f.burst(x, y, { count: 10, speed: r, color: '#555a70', life: 1, size: 7, gravity: -60 });
    A.ring(x, y, r, o.color);
    f.sfx.boom();
    f.shake(Math.min(16, 4 + r / 14));
    var n = A.breakIn(x, y, r, o.brk || 'all');
    var c = A.center();
    if (c && power) {
      var dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy), reach = r * 1.6;
      if (d < reach) {
        if (d < 1) { dx = 0; dy = -1; d = 1; }
        var k = 1 - d / reach;
        A.push(dx / d * power * k, dy / d * power * k * 1.15);
      }
    }
    A.blast(x, y, r, 0, -power * 0.6, { radial: power, source: o.source || 'explosion' });
    return n;
  };

  /** Close-range swing: breaks things in a circle in front of the player, knocks others back. */
  A.melee = function (o) {
    var a = A.a, reach = o.reach || 55, r = o.r || 40;
    var x = a.ox + a.ux * reach, y = a.oy + a.uy * reach;
    var n = A.breakIn(x, y, r, o.brk || 'hazard');
    A.blast(x, y, r, a.ux * (o.knock || 500), a.uy * (o.knock || 500) - 80, { source: o.source || 'melee' });
    var ox = a.ox, oy = a.oy, ang = a.ang, col = o.color || '#e8ecff', w = o.w || 6;
    A.add({ x: ox, y: oy, life: 0.18, draw: function (e, g, c) {
      var s = c.toS(ox, oy); if (!s) return; var k = e.age / e.life;
      g.globalAlpha = 1 - k; g.strokeStyle = col; g.lineWidth = w * c.sc; g.lineCap = 'round';
      if (o.glow) { g.shadowColor = col; g.shadowBlur = 14; }
      g.beginPath(); g.arc(s.x, s.y, reach * c.sc, ang - 1.0 + k * 0.5, ang + 0.2 + k * 0.9); g.stroke();
    } });
    return n;
  };

  /** Spawn a tracked object (removed when the cap is passed; the game removes it on restart). */
  A.place = function (tex, cx, cy, w, h, kind, cap) {
    var inst = CENTERED[tex] ? O().spawn(tex, cx, cy, w, h, 0) : O().spawn(tex, cx - (w || 32) / 2, cy - (h || 32) / 2, w, h, 0);
    if (!inst) return null;
    geo = null;
    placed = placed.filter(function (p) { return O().alive(p.inst); });
    placed.push({ inst: inst, kind: kind });
    var same = placed.filter(function (p) { return p.kind === kind; });
    while (same.length > (cap || 50)) { var old = same.shift(); A.destroy(old.inst); placed.splice(placed.indexOf(old), 1); }
    return inst;
  };
  A.placedCount = function (kind) { return placed.filter(function (p) { return O().alive(p.inst) && (!kind || p.kind === kind); }).length; };

  // ---------------------------------------------------------------------------
  // Entity physics + update
  // ---------------------------------------------------------------------------
  function stepEnt(e, dt) {
    e.vy += (e.g || 0) * dt;
    var dist = Math.hypot(e.vx, e.vy) * dt, n = Math.max(1, Math.ceil(dist / 6));
    var sx = e.vx * dt / n, sy = e.vy * dt / n;
    for (var k = 0; k < n && !e.dead; k++) {
      var nx = e.x + sx, ny = e.y + sy, h = hitAt(nx, ny);
      if (h && h.kind === 'haz') {
        if (e.breaks) {
          F().burst(nx, ny, { count: 8, speed: 140, color: '#ffd166', life: 0.4, size: 3 });
          A.destroy(h.inst);
          if (e.onHit) e.onHit(e, h.inst, 'haz');
          if (!e.pierce) { e.x = nx; e.y = ny; endEnt(e, 'hit'); return; }
        }
      } else if (h && h.kind === 'solid') {
        if (e.breaks === 'all' && h.brk) {
          A.destroy(h.inst);
          if (e.onHit) e.onHit(e, h.inst, 'solid');
          if (!e.pierce) { e.x = nx; e.y = ny; endEnt(e, 'hit'); return; }
        } else if (e.mode === 'stick') {
          e.vx = 0; e.vy = 0; e.g = 0; e.stuck = true; e.stuckOn = h.inst; e.stuckAt = e.age;
          if (e.stickLife) e.life = Math.min(e.life, e.age + e.stickLife);
          if (e.onHit) e.onHit(e, h.inst, 'solid');
          return;
        } else if (e.mode === 'bounce') {
          var hx = hitAt(nx, e.y), hy = hitAt(e.x, ny);
          var bx = hx && hx.kind === 'solid', by = hy && hy.kind === 'solid';
          var bo = e.bounce === undefined ? 0.5 : e.bounce;
          if (bx && !by) e.vx = -e.vx * bo;
          else if (by && !bx) { e.vy = -e.vy * bo; e.vx *= 0.92; }
          else { e.vx = -e.vx * bo; e.vy = -e.vy * bo; }
          if (e.onHit) e.onHit(e, h.inst, 'solid');
          return;
        } else if (e.mode !== 'pass') {
          if (e.onHit) e.onHit(e, h.inst, 'solid');
          endEnt(e, 'hit'); return;
        }
      }
      e.lastFree = { x: e.x, y: e.y };
      e.x = nx; e.y = ny;
    }
  }

  // freeze ray: pin things in place for a while
  var frozen = [];
  A.freeze = function (x, y, r, secs) {
    var o = O(), n = 0;
    o.instances(['solidmove', 'rocket']).forEach(function (i) {
      if (Math.hypot(i.x - x, i.y - y) > r + (i.width || 0) / 2) return;
      if (frozen.some(function (f) { return f.inst === i; })) return;
      frozen.push({ inst: i, x: i.x, y: i.y, until: time + secs }); n++;
    });
    F().burst(x, y, { count: 18, speed: 160, color: '#a5f3fc', life: 0.7, size: 3, gravity: 80 });
    return n;
  };
  function pinFrozen() {
    var o = O();
    frozen = frozen.filter(function (f) { return time < f.until && o.alive(f.inst); });
    frozen.forEach(function (f) { f.inst.x = f.x; f.inst.y = f.y; if (f.inst.set_bbox_changed) f.inst.set_bbox_changed(); });
  }

  function updateEnts(dt) {
    var list = ents.slice();
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.dead) continue;
      e.age += dt;
      if (e.update) { try { e.update(e, dt); } catch (err) { console.error('[Items] update failed', err); e.dead = true; } }
      if (!e.dead && e.vx !== undefined && !e.stuck) stepEnt(e, dt);
      if (!e.dead && e.age >= e.life) endEnt(e, 'time');
    }
    ents = ents.filter(function (e) { return !e.dead; });
    if (ents.length > 300) { var cut = ents.splice(0, ents.length - 300); cut.forEach(function (e) { if (e.onEnd) endEnt(e, 'trim'); else e.dead = true; }); }
  }

  function drawEnts(g, info) {
    var held = selDef && sprite('items/' + selDef.id + '-s.png');
    if (!ents.length && !(selDef && selDef.draw) && !held) return;
    var p = O().player(); if (!p || !p.layer) return;
    var a = O().toScreen(p.layer, 0, 0), b = O().toScreen(p.layer, 100, 0);
    if (!a || !b) return;
    var c = { sc: (b.x - a.x) / 100, info: info, toS: function (x, y) { return O().toScreen(p.layer, x, y); } };
    if (!(c.sc > 0)) return;
    if (held && on) {
      var ai = aimInfo();
      if (ai) {
        var hs = c.toS(ai.ox + ai.ux * 22, ai.oy + ai.uy * 22), hz = 34 * c.sc;
        if (hs) { g.save(); g.translate(hs.x, hs.y); if (Math.abs(ai.ang) > 1.5708) { g.scale(1, -1); } g.rotate(Math.abs(ai.ang) > 1.5708 ? -ai.ang : ai.ang); g.drawImage(held, -hz / 2, -hz / 2, hz, hz); g.restore(); }
      }
    }
    ents.forEach(function (e) {
      if (e.dead) return;
      g.save();
      try {
        if (e.draw) e.draw(e, g, c);
        else {
          var s = c.toS(e.x, e.y); if (s) {
            if (e.trail) {
              var t = c.toS(e.x - e.vx * 0.03, e.y - e.vy * 0.03);
              if (t) { g.strokeStyle = e.color || '#fff'; g.globalAlpha = 0.5; g.lineWidth = Math.max(1, e.r * 1.3 * c.sc); g.lineCap = 'round'; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(s.x, s.y); g.stroke(); g.globalAlpha = 1; }
            }
            var spr = e.sprite && sprite('items/proj-' + e.sprite + '.png');
            if (spr) { var pz = Math.max(10, e.r * 3.2 * c.sc); g.translate(s.x, s.y); if (e.spin) g.rotate(e.age * e.spin); else if (e.sprite !== 'chicken' && e.sprite !== 'grenade') g.rotate(Math.atan2(e.vy, e.vx)); g.drawImage(spr, -pz / 2, -pz / 2, pz, pz); }
            else if (e.emoji) { g.font = Math.max(8, e.r * 3 * c.sc) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.emoji, s.x, s.y); }
            else { g.fillStyle = e.color || '#fff'; g.beginPath(); g.arc(s.x, s.y, Math.max(1.5, e.r * c.sc), 0, 6.283); g.fill(); }
          }
        }
      } catch (err) { /* keep drawing the rest */ }
      g.restore();
    });
    if (selDef && selDef.draw) { g.save(); try { selDef.draw(A, g, c); } catch (err) { /* ignore */ } g.restore(); }
  }

  // ---------------------------------------------------------------------------
  // Using items
  // ---------------------------------------------------------------------------
  items.define = function (def) {
    if (!def || !def.id || typeof def.use !== 'function') throw new Error('items.define needs {id, use}');
    if (def.cooldown === undefined) def.cooldown = 0.3;
    def.group = def.group || 'Melee & fun';
    if (!items.defs[def.id]) items.order.push(def.id);
    items.defs[def.id] = def;
    barDirty = true;
    return def;
  };
  items.get = function (id) { return items.defs[id] || null; };
  items.list = function (group) { return items.order.map(function (id) { return items.defs[id]; }).filter(function (d) { return !group || d.group === group; }); };
  items.selected = function () { return items.defs[store().slots[store().sel]] || null; };
  items.setSlot = function (slot, id) { var d = store(); d.slots[slot] = id; M._save(); barDirty = true; };
  items.select = function (i) {
    var d = store(); d.sel = ((i % SLOTS) + SLOTS) % SLOTS; M._save(); barDirty = true;
    if (barName) { barName.style.opacity = '1'; barName._t = time; }
  };
  items.setAim = function (x, y) { aimOverride = x === null || x === undefined ? null : { x: x, y: y }; };
  items.isOn = function () { return on; };
  items.cooldownLeft = function (id) { return Math.max(0, (cd[id] || 0) - time); };

  /** Use an item by id (or def). Returns true if it fired. opts.aim = {x,y} layer coords, opts.force ignores the cooldown. */
  items.use = function (idOrDef, opts) {
    opts = opts || {};
    var def = typeof idOrDef === 'string' ? items.defs[idOrDef] : idOrDef;
    if (!def || !O().player() || !O().platform()) return false;
    if (!opts.force && time < (cd[def.id] || 0)) return false;
    var prev = aimOverride;
    if (opts.aim) aimOverride = opts.aim;
    var a = aimInfo();
    aimOverride = prev;
    if (!a) return false;
    A.a = a; A.dt = frameDt();
    var res;
    try { res = def.use(A); } catch (e) { console.error('[Items] ' + def.id + ' failed', e); throw e; }
    if (res === false) return false;
    cd[def.id] = time + def.cooldown; cdLen[def.id] = def.cooldown;
    return true;
  };

  function reset() {
    ents.forEach(function (e) { e.dead = true; });
    ents = []; placed = []; frozen = []; istate = {}; geo = null; down = false; fHeld = false;
    items.list().forEach(function (d) { if (d.reset) { try { d.reset(A); } catch (e) { /* ignore */ } } });
  }
  function releaseAll() {
    var b = O().platform();
    items.list().forEach(function (d) { if (d.off) { try { d.off(A); } catch (e) { /* ignore */ } } });
    if (b) O().unset(b, 'maxspeed');
    pushed = false;
  }

  function uiBlocked(e) {
    var t = e.target;
    if (t && t.closest) {
      if (t.closest('[data-ovo-ui]')) return true;
      var cv = O().canvas();
      return !(t === cv || t === document.body || t === document.documentElement);
    }
    return false;
  }
  function typing(e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (n && n.tagName && (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable)) return true;
    }
    return false;
  }

  function fireHeld() {
    var def = items.selected();
    if (!def || !def.auto || !(down || fHeld)) return;
    items.use(def);
  }

  function afterTick() {
    if (!on) return;
    var dt = frameDt();
    A.dt = dt; time += dt; geo = null;
    var b = O().platform();
    if (!b) { if (barEl) barEl.style.display = 'none'; return; }
    var def = items.selected();
    if (def !== selDef) { if (selDef && selDef.off) { try { selDef.off(A); } catch (e) { /* ignore */ } } selDef = def; }
    A.a = aimInfo();
    fireHeld();
    pinFrozen();
    updateEnts(dt);
    items.list().forEach(function (d) {
      if (d.tick && (d === def || d.always)) { try { d.tick(A, dt, d === def); } catch (e) { console.error('[Items] tick failed', e); } }
    });
    if (pushed && time - lastPush > 1.2) { O().unset(b, 'maxspeed'); pushed = false; }
    refreshBar();
  }
  function beforeTick() { if (on && frozen.length) pinFrozen(); }

  // ---------------------------------------------------------------------------
  // Hotbar (DOM in the HUD layer)
  // ---------------------------------------------------------------------------
  function el(tag, css, text) { var n = document.createElement(tag); if (css) n.style.cssText = css; if (text) n.textContent = text; return n; }
  function buildBar() {
    if (barEl) return;
    var layer = M.hudLayer();
    barEl = el('div', 'position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;user-select:none');
    barEl.setAttribute('data-ovo-ui', '');
    barName = el('div', 'font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:.05em;color:#000;background:#fff;border:3px solid #000;padding:1px 10px;border-radius:3px;transition:opacity .6s;opacity:0');
    var row = el('div', 'display:flex;gap:6px;pointer-events:none');
    barSlots = [];
    for (var i = 0; i < SLOTS; i++) {
      (function (i) {
        var s = el('div', 'position:relative;width:50px;height:50px;border-radius:3px;background:#fff;border:3px solid #000;display:flex;align-items:center;justify-content:center;font-size:26px;pointer-events:auto;cursor:pointer;overflow:hidden');
        s.setAttribute('data-ovo-ui', '');
        var icon = el('span', 'line-height:1;pointer-events:none;display:inline-flex');
        var num = el('span', 'position:absolute;left:4px;top:1px;font-size:10px;font-weight:900;color:#000;pointer-events:none', String(i + 1));
        var cdv = el('div', 'position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.35);pointer-events:none');
        var meter = el('div', 'position:absolute;left:4px;right:4px;bottom:3px;height:5px;border-radius:0;border:1px solid #fff;background:#000;display:none;pointer-events:none');
        s.appendChild(icon); s.appendChild(num); s.appendChild(cdv); s.appendChild(meter);
        s.addEventListener('mousedown', function (e) { e.stopPropagation(); items.select(i); });
        row.appendChild(s);
        barSlots.push({ root: s, icon: icon, cd: cdv, meter: meter });
      })(i);
    }
    barEl.appendChild(barName); barEl.appendChild(row);
    layer.appendChild(barEl);
  }
  function refreshBar() {
    if (!barEl) return;
    var inLevel = !!O().player();
    barEl.style.display = inLevel ? 'flex' : 'none';
    if (!inLevel) return;
    var d = store();
    if (barDirty) {
      barDirty = false;
      barSlots.forEach(function (s, i) {
        var def = items.defs[d.slots[i]];
        s.icon.textContent = ''; if (def) s.icon.appendChild(iconEl(def, 38));
        s.root.title = def ? def.name + ' - ' + def.desc : 'Empty slot';
        var sel = i === d.sel;
        s.root.style.borderWidth = sel ? '6px' : '3px';
        s.root.style.boxShadow = 'none';
        s.root.style.transform = sel ? 'translateY(-4px)' : 'none';
      });
      var sd = items.defs[d.slots[d.sel]];
      barName.textContent = sd ? sd.name : 'Empty';
      barName.style.opacity = '1'; barName._t = time;
    }
    if (barName._t !== undefined && time - barName._t > 2) barName.style.opacity = '0';
    barSlots.forEach(function (s, i) {
      var def = items.defs[d.slots[i]];
      var left = def ? Math.max(0, (cd[def.id] || 0) - time) : 0, len = def ? (cdLen[def.id] || 1) : 1;
      s.cd.style.height = (left > 0.05 && len > 0.25 ? Math.min(100, left / len * 100) : 0) + '%';
      if (def && def.meter) { var m = Math.max(0, Math.min(1, def.meter(A))); s.meter.style.display = m < 0.999 ? 'block' : 'none'; s.meter.style.width = (m * 100 * 0.84) + '%'; s.meter.style.background = m < 0.25 ? '#666' : '#000'; }
      else s.meter.style.display = 'none';
    });
  }

  // ---------------------------------------------------------------------------
  // The module
  // ---------------------------------------------------------------------------
  M.register({
    id: 'items', name: 'Items', category: 'Items',
    description: 'A 6-slot hotbar of 40 weapons and gadgets. Wheel or Z/X switch, aim with the mouse, click or E to use.',
    onEnable: function (ctx) {
      on = true; time = 0; cd = {}; reset(); store();
      buildBar(); barDirty = true;
      ctx.onCleanup(O().onAfterTick(afterTick));
      ctx.onCleanup(O().onBeforeTick(beforeTick));
      ctx.onCleanup(O().onDraw(drawEnts, 25));
      ctx.on('layoutChanged', reset);
      ctx.on('respawn', reset);
      ctx.listen(window, 'mousemove', function (e) { mouse.cx = e.clientX; mouse.cy = e.clientY; mouse.has = true; }, true);
      ctx.listen(window, 'mousedown', function (e) {
        if (e.button !== 0 || uiBlocked(e)) return;
        mouse.cx = e.clientX; mouse.cy = e.clientY; mouse.has = true;
        down = true;
        var def = items.selected();
        if (def && !def.auto) items.use(def);
      }, true);
      ctx.listen(window, 'mouseup', function (e) { if (e.button === 0) down = false; }, true);
      ctx.listen(window, 'blur', function () { down = false; fHeld = false; });
      ctx.listen(window, 'wheel', function (e) {
        if (uiBlocked(e) || !e.deltaY) return;
        items.select(store().sel + (e.deltaY > 0 ? 1 : -1));
        if (e.cancelable) e.preventDefault();
      }, { capture: true, passive: false });
      ctx.listen(window, 'keydown', function (e) {
        if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === 'KeyZ' && !e.repeat) items.select(store().sel - 1);
        else if (e.code === 'KeyX' && !e.repeat) items.select(store().sel + 1);
        else if (e.code === 'KeyE') {
          if (e.repeat) return;
          fHeld = true;
          var def = items.selected();
          if (def && !def.auto) items.use(def);
        }
      }, true);
      ctx.listen(window, 'keyup', function (e) { if (e.code === 'KeyE') fHeld = false; }, true);
      ctx.onCleanup(function () { on = false; down = false; fHeld = false; releaseAll(); selDef = null; reset(); if (barEl && barEl.parentNode) barEl.parentNode.removeChild(barEl); barEl = null; barSlots = []; });
    }
  });

  // ---------------------------------------------------------------------------
  // Items page: pick what goes into each slot
  // ---------------------------------------------------------------------------
  var pageSlot = 0;
  function panel(box, ui) {
    var h = ui.h, d = store();
    var slotRow = h('div', { class: 'btns' });
    for (var i = 0; i < SLOTS; i++) {
      (function (i) {
        var def = items.defs[d.slots[i]];
        var sb = h('button', { class: 'btn' + (i === pageSlot ? ' pri' : ''), style: 'display:inline-flex;align-items:center;gap:6px', title: def ? def.name : 'Empty', onclick: function () { pageSlot = i; ui.render(); } });
        sb.appendChild(document.createTextNode(String(i + 1))); if (def) sb.appendChild(iconEl(def, 28)); else sb.appendChild(document.createTextNode('-'));
        slotRow.appendChild(sb);
      })(i);
    }
    var wrap = h('div', { class: 'sect' }, [
      h('h4', { text: 'Hotbar' }),
      h('div', { class: 'hint', text: 'Turn on the Items module above, then: mouse wheel or Z / X switch slot, aim with the mouse, click or E uses it (hold for automatic items). Pick a slot, then click an item to put it there.' }),
      slotRow
    ]);
    GROUPS.forEach(function (gname) {
      var list = items.list(gname);
      if (!list.length) return;
      var grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px' });
      list.forEach(function (def) {
        var cur = d.slots.indexOf(def.id);
        grid.appendChild(h('div', {
          class: 'listrow', style: 'cursor:pointer;align-items:center;gap:10px' + (cur >= 0 ? ';outline:3px solid #000;outline-offset:1px' : ''), title: 'Put ' + def.name + ' in slot ' + (pageSlot + 1),
          onclick: function () {
            var dd = store(), at = dd.slots.indexOf(def.id);
            if (at >= 0 && at !== pageSlot) dd.slots[at] = dd.slots[pageSlot];
            dd.slots[pageSlot] = def.id; M._save(); barDirty = true; ui.render();
          }
        }, [
          iconEl(def, 36),
          h('div', { class: 'grow' }, [h('b', { text: def.name + (def.auto ? ' (hold)' : '') }), h('small', { text: def.desc })])
        ]));
      });
      wrap.appendChild(h('h4', { text: gname + ' (' + list.length + ')' }));
      wrap.appendChild(grid);
    });
    box.appendChild(wrap);
  }
  items.panel = panel;
  if (M.client && M.client.addExtra) M.client.addExtra('Items', panel);
})();

})();

// ----- mods/items-list.js -----
;(function(){
// OvO Client - the 40 items (guns, explosives, movement, builders, melee and fun).
// Core (hotbar, projectiles, helpers) is in items.js. Each use(A) gets the helper API; A.a is the current aim.
(function () {
  'use strict';
  var M = OvOMods;
  if (!M.items) { console.error('[Items] items-list.js needs items.js first'); return; }
  var D = M.items.define, A = M.items.api;
  var F = function () { return M.fx; };
  var rnd = A.rnd;

  /** Fire a projectile from the player along the aim (angle offset `off`, speed `sp`). */
  function shoot(o) {
    var a = A.a, ang = a.ang + (o.off || 0), ux = Math.cos(ang), uy = Math.sin(ang), sp = o.speed || 800;
    var e = {
      x: a.ox + ux * 16, y: a.oy + uy * 16, vx: ux * sp, vy: uy * sp, g: o.g || 0, r: o.r || 4, life: o.life || 2,
      color: o.color || '#fff', breaks: o.breaks === undefined ? 'hazard' : o.breaks, pierce: o.pierce, mode: o.mode || 'die', bounce: o.bounce,
      trail: o.trail !== false, emoji: o.emoji, sprite: o.sprite, spin: o.spin, tag: o.tag, stickLife: o.stickLife, onHit: o.onHit, onEnd: o.onEnd, update: o.update, draw: o.draw
    };
    return A.proj(e);
  }
  function recoil(k) { var a = A.a; A.push(-a.ux * k, -a.uy * k * 0.8); }
  function muzzle(color, n) { var a = A.a; F().burst(a.ox + a.ux * 18, a.oy + a.uy * 18, { count: n || 5, speed: 160, angle: a.ang, spread: 0.6, color: color || '#ffd166', life: 0.2, size: 3, gravity: 0 }); }
  function hitscan(max, hazards) { var a = A.a; return A.ray(a.ox + a.ux * 12, a.oy + a.uy * 12, a.ux, a.uy, max, { hazards: hazards }); }
  function dropPoint() { var c = A.center(); return { x: c.x, y: c.bottom - 6 }; }

  // ===========================================================================
  // Guns (18)
  // ===========================================================================
  D({ id: 'pistol', name: 'Pistol', icon: '🔫', group: 'Guns', desc: 'Quick shots that shoot spikes off the level.', cooldown: 0.22,
    use: function () { shoot({ speed: 1000, color: '#ffe08a', life: 1.2 }); muzzle(); A.tone(520, 0.06, 'square', 200, 0.5); } });

  D({ id: 'shotgun', name: 'Shotgun', icon: '💥', group: 'Guns', desc: '6 pellets and a big kick backwards.', cooldown: 0.8,
    use: function () {
      var a = A.a;
      for (var i = 0; i < 6; i++) shoot({ off: rnd(-0.22, 0.22), speed: rnd(750, 950), life: 0.3, r: 3, color: '#ffcf6b' });
      recoil(520); muzzle('#ff9f43', 10); F().shake(5); A.sfx('whoosh'); A.tone(120, 0.15, 'sawtooth', 50, 0.8);
      A.blast(a.ox + a.ux * 40, a.oy + a.uy * 40, 130, a.ux * 650, a.uy * 650 - 60, { source: 'shotgun' });
    } });

  D({ id: 'rocket-launcher', name: 'Rocket Launcher', icon: '🚀', group: 'Guns', desc: 'Slow rocket, big boom. Shoot your feet to rocket jump.', cooldown: 1.0,
    use: function () {
      shoot({ speed: 420, r: 6, life: 3, color: '#ff6b6b', breaks: 'all', trail: true, sprite: 'rocket',
        update: function (e) { F().burst(e.x, e.y, { count: 1, speed: 40, color: '#ffb347', life: 0.3, size: 3, gravity: 0 }); },
        onEnd: function (e) { A.explode(e.x, e.y, 90, { power: 950, source: 'rocket' }); } });
      muzzle('#ff9f43', 6); A.sfx('whoosh'); recoil(80);
    } });

  D({ id: 'sniper', name: 'Sniper Rifle', icon: '🎯', group: 'Guns', desc: 'Pin-point shot across the map that smashes the first thing it hits.', cooldown: 1.3,
    use: function () {
      var a = A.a, r = hitscan(2500, true);
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#fff7c2', 3, 0.25);
      r.haz.forEach(function (i) { A.destroy(i); });
      if (r.solid && r.brk) A.destroy(r.solid);
      F().burst(r.x, r.y, { count: 14, speed: 200, color: '#ffe9a8', life: 0.4, size: 3 });
      recoil(160); F().shake(6); A.tone(900, 0.12, 'sawtooth', 120, 0.7);
      A.blast(r.x, r.y, 60, a.ux * 350, a.uy * 350, { source: 'sniper' });
    } });

  D({ id: 'minigun', name: 'Minigun', icon: '⚙️', group: 'Guns', desc: 'Hold to spray a wild stream of bullets.', auto: true, cooldown: 0.045,
    use: function () { shoot({ off: rnd(-0.09, 0.09), speed: 950, color: '#ffd166', life: 0.9, r: 3 }); recoil(18); A.tone(rnd(300, 380), 0.04, 'square', null, 0.35); } });

  D({ id: 'laser', name: 'Laser Gun', icon: '🔴', group: 'Guns', desc: 'Hold for a thin beam that burns every spike on its path.', auto: true, cooldown: 0.09,
    use: function () {
      var a = A.a, r = hitscan(1100, true);
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#ff3b6b', 3, 0.1);
      r.haz.forEach(function (i) { F().burst(i.x, i.y, { count: 6, speed: 120, color: '#ff3b6b', life: 0.3, size: 3 }); A.destroy(i); });
      if (r.solid) F().burst(r.x, r.y, { count: 2, speed: 90, color: '#ff8aa8', life: 0.2, size: 2 });
      A.tone(1200, 0.03, 'sine', 900, 0.3);
    } });

  D({ id: 'freeze-ray', name: 'Freeze Ray', icon: '🧊', group: 'Guns', desc: 'Freezes moving blocks and rockets in place for a few seconds.', cooldown: 0.7,
    use: function () {
      shoot({ speed: 800, r: 5, color: '#a5f3fc', life: 1.2, breaks: null,
        onEnd: function (e) { A.freeze(e.x, e.y, 130, 4); A.ring(e.x, e.y, 70, '#a5f3fc'); A.tone(1500, 0.12, 'sine', 700, 0.4); } });
      muzzle('#a5f3fc'); A.tone(1100, 0.1, 'sine', 1600, 0.4);
    } });

  D({ id: 'gravity-gun', name: 'Gravity Gun', icon: '🌀', group: 'Guns', desc: 'Pulls you toward the aim. Hold Shift to repel yourself instead.', cooldown: 0.35,
    use: function () {
      var a = A.a, rep = A.O().down('ShiftLeft', 'ShiftRight'), s = rep ? -1 : 1;
      A.push(a.ux * 650 * s, a.uy * 650 * s);
      var pts = []; for (var i = 0; i <= 8; i++) pts.push({ x: a.ox + a.ux * i * 20 + rnd(-4, 4), y: a.oy + a.uy * i * 20 + rnd(-4, 4) });
      A.beam(pts, rep ? '#ff9f43' : '#7c5cff', 4, 0.2);
      A.blast(a.ox + a.ux * 90, a.oy + a.uy * 90, 140, a.ux * 700, a.uy * 700, { source: 'gravity' });
      A.tone(220, 0.2, 'sine', rep ? 120 : 480, 0.5);
    } });

  D({ id: 'portal-gun', name: 'Portal Gun', icon: '🌌', group: 'Guns', desc: 'Click twice: two linked portals. Walk into one, leave from the other.', cooldown: 0.4,
    use: function () {
      var S = A.state('portal-gun'), a = A.a, r = hitscan(1000, false);
      var n = S.n || 0; S.n = n + 1;
      var idx = n % 2, col = idx ? '#ff9f43' : '#22d3ee';
      A.find('portal').forEach(function (p) { if (p.idx === idx) p.dead = true; });
      var e = A.add({ x: r.lx, y: r.ly, idx: idx, tag: 'portal', color: col, life: 600, cool: 0,
        update: function (e) {
          var c = A.center(); if (!c || A.time() < e.cool) return;
          var other = A.find('portal').filter(function (p) { return p !== e; })[0];
          if (!other || Math.hypot(c.x - e.x, c.y - e.y) > 26) return;
          e.cool = other.cool = A.time() + 0.8;
          var p = A.O().player(), dx = other.x - c.x, dy = other.y - c.y;
          A.O().setPos(p, p.x + dx, p.y + dy);
          for (var k = 0; k < 8 && A.O().inSolid(p); k++) A.O().setPos(p, p.x, p.y - 8);
          F().burst(other.x, other.y, { count: 14, speed: 180, color: other.color, life: 0.5, size: 3, gravity: 0 });
          A.tone(300, 0.2, 'sine', 900, 0.5);
        },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return;
          var t = e.age * 3;
          g.strokeStyle = e.color; g.lineWidth = 4 * c.sc; g.shadowColor = e.color; g.shadowBlur = 12;
          g.beginPath(); g.ellipse(s.x, s.y, 14 * c.sc, 24 * c.sc, 0, 0, 6.283); g.stroke();
          g.globalAlpha = 0.45; g.fillStyle = e.color; g.beginPath(); g.ellipse(s.x, s.y, (9 + Math.sin(t) * 2) * c.sc, (17 + Math.cos(t) * 2) * c.sc, 0, 0, 6.283); g.fill();
        } });
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], col, 3, 0.12);
      A.tone(idx ? 700 : 500, 0.1, 'sine', idx ? 500 : 800, 0.5);
      return !!e;
    } });

  D({ id: 'grapple-gun', name: 'Grapple Gun', icon: '🪝', group: 'Guns', desc: 'Hooks a wall and reels you straight to it.', cooldown: 0.5,
    use: function () {
      var a = A.a, r = hitscan(750, false);
      A.find('grapple').forEach(function (e) { e.dead = true; });
      if (!r.solid) { A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#9aa4c4', 2, 0.15); A.tone(200, 0.1, 'triangle', 120, 0.4); return true; }
      var tx = r.lx, ty = r.ly;
      A.add({ x: tx, y: ty, tag: 'grapple', life: 1.4,
        update: function (e) {
          var c = A.center(); if (!c) return;
          var dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy);
          if (d < 34) { e.dead = true; A.setVel(A.plat().dx * 0.5, A.plat().dy * 0.5); return; }
          A.setVel(dx / d * 820, dy / d * 820);
        },
        draw: function (e, g, c) {
          var p = A.center(), s = c.toS(tx, ty), q = p && c.toS(p.x, p.y); if (!s || !q) return;
          g.strokeStyle = '#d4d8ea'; g.lineWidth = 2 * c.sc; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(s.x, s.y); g.stroke();
          g.fillStyle = '#ffd166'; g.beginPath(); g.arc(s.x, s.y, 5 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(300, 0.15, 'square', 700, 0.4);
    } });

  D({ id: 'flamethrower', name: 'Flamethrower', icon: '🔥', group: 'Guns', desc: 'Hold to roast spikes in a short, hot cone.', auto: true, cooldown: 0.035,
    use: function () {
      var a = A.a;
      shoot({ off: rnd(-0.18, 0.18), speed: rnd(300, 440), g: -120, life: 0.42, r: 7, color: 'rgba(255,140,40,.8)', pierce: true, trail: false,
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; var k = 1 - e.age / e.life; g.globalAlpha = k * 0.8; g.fillStyle = k > 0.5 ? '#ffd166' : '#ff6b3d'; g.beginPath(); g.arc(s.x, s.y, (4 + 9 * (1 - k)) * c.sc, 0, 6.283); g.fill(); } });
      if (Math.random() < 0.3) A.tone(rnd(90, 150), 0.05, 'sawtooth', null, 0.25);
      if (Math.random() < 0.15) A.blast(a.ox + a.ux * 80, a.oy + a.uy * 80, 70, a.ux * 120, a.uy * 120, { source: 'flame' });
    } });

  D({ id: 'lightning-gun', name: 'Lightning Gun', icon: '⚡', group: 'Guns', desc: 'A zig-zag bolt that arcs onward and zaps nearby spikes.', cooldown: 0.55,
    use: function () {
      var a = A.a, r = hitscan(650, true), pts = [{ x: a.ox, y: a.oy }];
      var len = r.dist, nx = -a.uy, ny = a.ux;
      for (var d = 30; d < len; d += 30) { var j = rnd(-14, 14); pts.push({ x: a.ox + a.ux * d + nx * j, y: a.oy + a.uy * d + ny * j }); }
      pts.push({ x: r.x, y: r.y });
      A.beam(pts, '#fff35c', 3, 0.22);
      r.haz.forEach(function (i) { A.destroy(i); });
      var kill = 0;
      A.O().instances(['spike', 'spike2', 'rocket']).forEach(function (i) {
        if (kill >= 4 || Math.hypot(i.x - r.x, i.y - r.y) > 170) return;
        A.beam([{ x: r.x, y: r.y }, { x: (r.x + i.x) / 2 + rnd(-10, 10), y: (r.y + i.y) / 2 + rnd(-10, 10) }, { x: i.x, y: i.y }], '#fff35c', 2, 0.25);
        A.destroy(i); kill++;
      });
      F().burst(r.x, r.y, { count: 10, speed: 160, color: '#fff35c', life: 0.3, size: 3, gravity: 0 });
      F().shake(3); A.tone(1800, 0.15, 'sawtooth', 200, 0.5);
      A.blast(r.x, r.y, 70, a.ux * 300, a.uy * 300, { source: 'lightning' });
    } });

  D({ id: 'black-hole-gun', name: 'Black-Hole Gun', icon: '⚫', group: 'Guns', desc: 'Fires a singularity that drags you in and eats spikes.', cooldown: 3,
    use: function () {
      shoot({ speed: 520, r: 8, color: '#2b1b5a', life: 1.5, breaks: null,
        onEnd: function (e) {
          var hx = e.lastFree.x, hy = e.lastFree.y;
          A.blast(hx, hy, 260, 0, 0, { source: 'blackhole', radial: -500 });
          A.add({ x: hx, y: hy, life: 3, tag: 'hole',
            update: function (h, dt) {
              var c = A.center(); A.breakIn(h.x, h.y, 46, 'hazard');
              if (!c) return;
              var dx = h.x - c.x, dy = h.y - c.y, d = Math.hypot(dx, dy);
              if (d < 280 && d > 8) { var k = (1 - d / 280) * 1500 * dt; A.push(dx / d * k, dy / d * k); }
              if (d < 30) { var b = A.plat(); b.dx *= 0.9; b.dy *= 0.9; }
            },
            draw: function (h, g, c) {
              var s = c.toS(h.x, h.y); if (!s) return; var k = Math.min(1, (3 - h.age) * 2);
              for (var i = 0; i < 3; i++) { g.strokeStyle = 'rgba(160,110,255,' + (0.5 - i * 0.12) + ')'; g.lineWidth = 3 * c.sc; g.beginPath(); g.arc(s.x, s.y, (30 + i * 22 + Math.sin(h.age * 6 + i) * 4) * c.sc * k, h.age * (3 - i), h.age * (3 - i) + 4.4); g.stroke(); }
              g.fillStyle = '#05010f'; g.beginPath(); g.arc(s.x, s.y, 20 * c.sc * k, 0, 6.283); g.fill();
            } });
        } });
      muzzle('#7c5cff'); A.tone(100, 0.3, 'sine', 300, 0.6);
    } });

  D({ id: 'crossbow', name: 'Crossbow', icon: '🏹', group: 'Guns', desc: 'Arcing bolts that stick into walls and kill spikes.', cooldown: 0.65,
    use: function () {
      shoot({ speed: 1150, g: 380, r: 3, life: 3, color: '#d9b382', mode: 'stick', stickLife: 3, trail: false,
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; var ang = e.stuck ? e.ang : Math.atan2(e.vy, e.vx); e.ang = ang;
          g.translate(s.x, s.y); g.rotate(ang); g.strokeStyle = '#d9b382'; g.lineWidth = 3 * c.sc; g.beginPath(); g.moveTo(-18 * c.sc, 0); g.lineTo(0, 0); g.stroke();
          g.fillStyle = '#e8ecff'; g.beginPath(); g.moveTo(5 * c.sc, 0); g.lineTo(-3 * c.sc, -4 * c.sc); g.lineTo(-3 * c.sc, 4 * c.sc); g.fill();
        } });
      A.tone(250, 0.1, 'triangle', 90, 0.6); recoil(60);
    } });

  D({ id: 'paint-gun', name: 'Paint Gun', icon: '🎨', group: 'Guns', desc: 'Hold to splatter colourful paint everywhere.', auto: true, cooldown: 0.09,
    use: function () {
      var col = 'hsl(' + ((Math.random() * 360) | 0) + ',90%,60%)';
      shoot({ off: rnd(-0.05, 0.05), speed: rnd(500, 700), g: 500, r: 5, life: 2, color: col, breaks: null,
        onEnd: function (e) {
          var blobs = []; for (var i = 0; i < 7; i++) blobs.push({ dx: rnd(-12, 12), dy: rnd(-12, 12), r: rnd(3, 9) });
          A.add({ x: e.x, y: e.y, life: 7, draw: function (s, g, c) {
            var p = c.toS(s.x, s.y); if (!p) return; g.globalAlpha = Math.min(1, (s.life - s.age) / 2); g.fillStyle = col;
            blobs.forEach(function (b) { g.beginPath(); g.arc(p.x + b.dx * c.sc, p.y + b.dy * c.sc, b.r * c.sc, 0, 6.283); g.fill(); });
          } });
          F().burst(e.x, e.y, { count: 6, speed: 120, color: col, life: 0.4, size: 3 });
        } });
      A.tone(rnd(400, 700), 0.04, 'triangle', null, 0.25);
    } });

  D({ id: 'bubble-gun', name: 'Bubble Gun', icon: '🫧', group: 'Guns', desc: 'Floaty bubbles. Hop inside one to be lifted up.', cooldown: 0.28,
    use: function () {
      var a = A.a;
      A.add({ x: a.ox + a.ux * 20, y: a.oy + a.uy * 20, vx: a.ux * 200, vy: a.uy * 200 - 20, r: 22, life: 5, tag: 'bubble', mode: 'bounce', bounce: 0.3,
        update: function (e, dt) {
          e.vx *= 1 - 1.2 * dt; e.vy += (-70 - e.vy) * 1.4 * dt;
          var c = A.center(); if (!c) return;
          if (Math.hypot(c.x - e.x, c.y - e.y) < e.r + 14) {
            var b = A.plat(); b.dy = Math.max(-260, b.dy - 1500 * dt); e.x += (c.x - e.x) * 0.05; e.y += (c.y - e.y) * 0.05;
          }
        },
        onEnd: function (e) { F().burst(e.x, e.y, { count: 8, speed: 90, color: '#bff4ff', life: 0.3, size: 2, gravity: 0 }); A.tone(900, 0.06, 'sine', 1400, 0.3); },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; g.strokeStyle = 'rgba(190,240,255,.9)'; g.lineWidth = 2 * c.sc; g.fillStyle = 'rgba(160,220,255,.18)';
          g.beginPath(); g.arc(s.x, s.y, e.r * c.sc, 0, 6.283); g.fill(); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(s.x - e.r * .35 * c.sc, s.y - e.r * .35 * c.sc, e.r * .18 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(700, 0.08, 'sine', 1100, 0.3);
    } });

  D({ id: 'snowball-launcher', name: 'Snowball Launcher', icon: '❄️', group: 'Guns', desc: 'Bouncy snowballs that pelt spikes and shove friends.', auto: true, cooldown: 0.22,
    use: function () {
      shoot({ speed: 650, g: 520, r: 6, life: 2.2, color: '#f4fbff', mode: 'bounce', bounce: 0.55, trail: false,
        onHit: function (e) { F().burst(e.x, e.y, { count: 5, speed: 90, color: '#fff', life: 0.3, size: 2 }); A.blast(e.x, e.y, 40, e.vx * 0.3, e.vy * 0.3 - 40, { source: 'snowball' }); } });
      A.tone(rnd(300, 380), 0.05, 'triangle', 150, 0.3);
    } });

  D({ id: 'boomerang', name: 'Boomerang', icon: '🪃', group: 'Guns', desc: 'Flies out, slices every spike on the way and comes back.', cooldown: 0.6,
    use: function () {
      if (A.find('boomerang').length) return false;
      shoot({ speed: 720, r: 10, life: 3, color: '#ffb347', breaks: 'hazard', pierce: true, mode: 'pass', tag: 'boomerang', emoji: '🪃', sprite: 'boomerang', spin: 16, trail: false,
        update: function (e, dt) {
          if (e.age > 0.65) {
            var c = A.center(); if (!c) { e.dead = true; return; }
            var dx = c.x - e.x, dy = c.y - e.y, d = Math.hypot(dx, dy);
            if (d < 26) { e.dead = true; return; }
            e.vx += (dx / d * 900 - e.vx) * Math.min(1, 8 * dt); e.vy += (dy / d * 900 - e.vy) * Math.min(1, 8 * dt);
          }
          e.rot = (e.rot || 0) + 18 * dt;
        },
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; g.translate(s.x, s.y); g.rotate(e.rot || 0); g.font = 26 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🪃', 0, 0); } });
      A.tone(400, 0.2, 'triangle', 700, 0.4);
    } });

  // ===========================================================================
  // Explosives (5)
  // ===========================================================================
  D({ id: 'grenade', name: 'Grenade', icon: '💣', group: 'Explosives', desc: 'Bouncing grenade with a 2 second fuse.', cooldown: 0.8,
    use: function () {
      var a = A.a, sp = Math.min(850, 300 + a.dist * 1.2);
      shoot({ speed: sp, g: 900, r: 7, life: 2, color: '#6b7a4a', breaks: null, mode: 'bounce', bounce: 0.45, trail: false, emoji: '💣', sprite: 'grenade', spin: 6,
        onEnd: function (e) { A.explode(e.x, e.y, 100, { power: 850, source: 'grenade' }); } });
      A.tone(300, 0.08, 'square', 200, 0.4);
    } });

  D({ id: 'sticky-bomb', name: 'Sticky Bomb', icon: '🧨', group: 'Explosives', desc: 'Sticks where it lands. Use again to detonate it.', cooldown: 0.3,
    use: function () {
      var live = A.find('sticky');
      if (live.length) { live.forEach(function (e) { e.dead = true; A.explode(e.x, e.y, 95, { power: 900, source: 'sticky' }); }); return true; }
      shoot({ speed: 700, g: 650, r: 7, life: 8, color: '#ff5a5a', breaks: null, mode: 'stick', tag: 'sticky', trail: false,
        update: function (e) { if (e.stuck && e.age - e.stuckAt > 3) { e.dead = true; A.explode(e.x, e.y, 95, { power: 900, source: 'sticky' }); } },
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; g.fillStyle = Math.floor(e.age * 6) % 2 ? '#ff5a5a' : '#ffd0d0'; g.beginPath(); g.arc(s.x, s.y, 7 * c.sc, 0, 6.283); g.fill(); g.strokeStyle = '#300'; g.lineWidth = 2 * c.sc; g.stroke(); } });
      A.tone(250, 0.06, 'square', 400, 0.4);
    } });

  D({ id: 'dynamite', name: 'Dynamite', icon: '🧱', group: 'Explosives', desc: 'Toss a stick. Huge blast after 2.5 seconds.', cooldown: 1.2,
    use: function () {
      var a = A.a;
      shoot({ speed: 260, g: 900, r: 8, life: 2.5, color: '#c0392b', breaks: null, mode: 'bounce', bounce: 0.2, trail: false,
        onEnd: function (e) { A.explode(e.x, e.y, 150, { power: 1050, source: 'dynamite' }); },
        update: function (e) { if (Math.random() < 0.5) F().burst(e.x, e.y - 8, { count: 1, speed: 60, color: '#ffd166', life: 0.25, size: 2, gravity: -100 }); },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; g.translate(s.x, s.y); g.rotate(e.age * 2);
          g.fillStyle = '#c0392b'; g.fillRect(-4 * c.sc, -11 * c.sc, 8 * c.sc, 22 * c.sc); g.strokeStyle = '#ffd166'; g.lineWidth = 2 * c.sc; g.beginPath(); g.moveTo(0, -11 * c.sc); g.lineTo(3 * c.sc, -16 * c.sc); g.stroke();
        } });
      A.tone(200, 0.1, 'square', 300, 0.4);
    } });

  D({ id: 'mine', name: 'Mine', icon: '🟠', group: 'Explosives', desc: 'Drop it. It arms after a second and blows when you step near.', cooldown: 0.8,
    use: function () {
      var d = dropPoint();
      var mines = A.find('mine'); if (mines.length >= 5) mines[0].dead = true;
      A.add({ x: d.x, y: d.y, vx: 0, vy: 0, g: 900, mode: 'stick', tag: 'mine', life: 120, r: 6,
        update: function (e) {
          if (!e.stuck || e.age - e.stuckAt < 1) return;
          var c = A.center(); if (!c) return;
          if (Math.hypot(c.x - e.x, c.bottom - e.y) < 34) { e.dead = true; A.explode(e.x, e.y, 85, { power: 1100, source: 'mine' }); }
        },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; var armed = e.stuck && e.age - e.stuckAt > 1;
          g.fillStyle = '#444b63'; g.beginPath(); g.ellipse(s.x, s.y, 11 * c.sc, 5 * c.sc, 0, Math.PI, 0); g.fill();
          g.fillStyle = armed && Math.floor(e.age * 4) % 2 ? '#ff3b3b' : '#7a2020'; g.beginPath(); g.arc(s.x, s.y - 4 * c.sc, 2.5 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(180, 0.1, 'square', 120, 0.4);
    } });

  D({ id: 'nuke', name: 'Nuke', icon: '☢️', group: 'Explosives', desc: 'Calls a tactical nuke on the cursor. Wipes every hazard around it.', cooldown: 10,
    use: function () {
      var a = A.a, tx = a.tx, ty = a.ty;
      A.say('NUKE INCOMING', '#ff5252'); A.tone(120, 1.4, 'sawtooth', 700, 0.6);
      A.add({ x: tx, y: ty, life: 1.5, onEnd: function () {
        var f = F();
        A.explode(tx, ty, 420, { power: 1500, brk: 'hazard', source: 'nuke', color: '#fff2c6' });
        f.burst(tx, ty, { count: 60, speed: 700, color: '#fff2c6', life: 1.2, size: 8, gravity: 0 });
        f.shake(22);
        A.add({ x: tx, y: ty, life: 0.9, draw: function (e, g, c) { g.globalAlpha = Math.max(0, 1 - e.age / e.life); g.fillStyle = '#fff'; g.fillRect(0, 0, c.info.width, c.info.height); } });
      },
      draw: function (e, g, c) {
        var s = c.toS(tx, ty); if (!s) return; var k = e.age / e.life;
        g.strokeStyle = 'rgba(255,60,60,' + (0.4 + 0.5 * Math.abs(Math.sin(e.age * 10))) + ')'; g.lineWidth = 3;
        g.beginPath(); g.arc(s.x, s.y, 420 * c.sc * k, 0, 6.283); g.stroke(); g.beginPath(); g.arc(s.x, s.y, 20, 0, 6.283); g.stroke();
      } });
    } });

  // ===========================================================================
  // Movement (7)
  // ===========================================================================
  D({ id: 'jetpack', name: 'Jetpack', icon: '🎒', group: 'Movement', desc: 'Hold for upward thrust. Fuel refills on the ground.', auto: true, cooldown: 0,
    meter: function () { return A.state('jetpack', function () { return { fuel: 1 }; }).fuel; },
    use: function () {
      var S = A.state('jetpack', function () { return { fuel: 1 }; }), b = A.plat(), dt = A.dt;
      if (S.fuel <= 0.02) return false;
      S.fuel = Math.max(0, S.fuel - dt / 2.2); S.lastUse = A.time();
      b.dy = Math.max(-430, b.dy - 2300 * dt);
      var c = A.center(); F().burst(c.x, c.bottom, { count: 2, speed: 160, angle: Math.PI / 2, spread: 0.5, colors: ['#ffb347', '#ff6b3d'], life: 0.35, size: 4, gravity: 0 });
      if (Math.random() < 0.3) A.tone(rnd(90, 130), 0.05, 'sawtooth', null, 0.25);
    },
    always: true,
    tick: function (A2, dt) {
      var S = A2.state('jetpack', function () { return { fuel: 1 }; });
      if (A2.onFloor()) S.fuel = Math.min(1, S.fuel + dt / 1.2);
    } });

  D({ id: 'glider', name: 'Glider', icon: '🪁', group: 'Movement', desc: 'While held in the air you drift down slowly and keep your speed. Click to flap.', cooldown: 0.9,
    use: function () { A.push(0, -320); A.sfx('whoosh'); },
    tick: function (A2, dt) {
      var b = A2.plat(), S = A2.state('glider'); S.on = false;
      if (A2.onFloor()) return;
      if (b.dy > 130) { b.dy = 130; S.on = true; }
      if (S.on && Math.abs(b.dx) > 60 && Math.abs(b.dx) < 480) A2.push(Math.sign(b.dx) * 260 * dt, 0);
    },
    draw: function (A2, g, c) {
      if (!A2.state('glider').on) return; var p = A2.center(), s = p && c.toS(p.x, p.y - 30); if (!s) return;
      g.strokeStyle = '#22d3ee'; g.lineWidth = 4 * c.sc; g.beginPath(); g.moveTo(s.x - 34 * c.sc, s.y + 8 * c.sc); g.quadraticCurveTo(s.x, s.y - 18 * c.sc, s.x + 34 * c.sc, s.y + 8 * c.sc); g.stroke();
    } });

  D({ id: 'spring-shoes', name: 'Spring Shoes', icon: '👟', group: 'Movement', desc: 'Jump 60% higher while this is selected. Click to bounce.', cooldown: 0.5,
    use: function () { if (!A.onFloor()) return false; A.push(0, -420); F().burst(A.center().x, A.center().bottom, { count: 8, speed: 120, angle: -Math.PI / 2, spread: 2.2, color: '#a3e635', life: 0.3, size: 3 }); A.tone(300, 0.1, 'square', 700, 0.5); },
    tick: function (A2) { var b = A2.plat(); A2.O().scale(b, 'jumpStrength', 1.6); },
    off: function () { var b = A.plat(); if (b) A.O().unset(b, 'jumpStrength'); } });

  D({ id: 'teleport-pearl', name: 'Teleport Pearl', icon: '🔮', group: 'Movement', desc: 'Throw it. When it lands you teleport there.', cooldown: 1.2,
    use: function () {
      var a = A.a, sp = Math.min(900, 280 + a.dist * 1.4);
      shoot({ speed: sp, g: 800, r: 7, life: 3, color: '#b366ff', breaks: null, trail: true,
        onEnd: function (e) {
          var p = A.O().player(), c = A.center(); if (!p || !c) return;
          var tx = e.lastFree.x, ty = e.lastFree.y;
          F().burst(c.x, c.y, { count: 14, speed: 150, color: '#b366ff', life: 0.5, size: 3, gravity: 0 });
          A.O().setPos(p, p.x + tx - c.x, p.y + ty - c.y);
          for (var k = 0; k < 10 && A.O().inSolid(p); k++) A.O().setPos(p, p.x, p.y - 8);
          var b = A.plat(); b.dy = 0;
          F().burst(tx, ty, { count: 14, speed: 150, color: '#b366ff', life: 0.5, size: 3, gravity: 0 }); A.tone(900, 0.2, 'sine', 300, 0.6);
        } });
      A.tone(500, 0.08, 'sine', 800, 0.4);
    } });

  D({ id: 'balloon', name: 'Balloon', icon: '🎈', group: 'Movement', desc: 'Float gently upward for 3 seconds.', cooldown: 5, always: true,
    use: function () { A.state('balloon').until = A.time() + 3; A.tone(500, 0.2, 'sine', 900, 0.4); },
    tick: function (A2, dt) {
      var S = A2.state('balloon'); S.on = A2.time() < (S.until || 0);
      if (!S.on) return;
      var b = A2.plat(); b.dy += (-170 - b.dy) * Math.min(1, 5 * dt);
      if (!S.vis) {
        S.vis = true;
        A2.add({ x: 0, y: 0, life: 3.05, draw: function (e, g, c) {
          var p = A2.center(), s = p && c.toS(p.x, p.y - 62), q = p && c.toS(p.x, p.y - 20); if (!s || !q) return;
          g.font = 40 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🎈', s.x, s.y);
          g.strokeStyle = '#ddd'; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x, s.y + 18 * c.sc); g.lineTo(q.x, q.y); g.stroke();
        }, onEnd: function () { S.vis = false; } });
      }
    } });

  D({ id: 'umbrella', name: 'Umbrella', icon: '☂️', group: 'Movement', desc: 'Falls like a feather while selected. Click for an updraft.', cooldown: 1.5,
    use: function () { A.push(0, -260); A.sfx('whoosh'); },
    tick: function (A2) {
      var b = A2.plat(), S = A2.state('umbrella'); S.on = false;
      if (!A2.onFloor() && b.dy > 55) { b.dy = 55; S.on = true; }
    },
    draw: function (A2, g, c) {
      if (!A2.state('umbrella').on) return; var p = A2.center(), s = p && c.toS(p.x, p.y - 36); if (!s) return;
      g.font = 36 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('☂️', s.x, s.y);
    } });

  D({ id: 'human-cannon', name: 'Human Cannon', icon: '🎪', group: 'Movement', desc: 'Fires YOU along the aim at high speed.', cooldown: 1.6,
    use: function () {
      var a = A.a;
      A.setVel(a.ux * 1150, a.uy * 1150 - (a.uy > 0.5 ? 0 : 60));
      F().burst(a.ox, a.oy, { count: 18, speed: 300, angle: a.ang + Math.PI, spread: 0.8, colors: ['#ff9f43', '#ffd166', '#888'], life: 0.5, size: 4, gravity: 100 });
      F().shake(9); A.sfx('boom');
      A.blast(a.ox, a.oy, 100, -a.ux * 400, -a.uy * 400, { source: 'cannon' });
    } });

  // ===========================================================================
  // Builders (4)
  // ===========================================================================
  D({ id: 'block-placer', name: 'Block Placer', icon: '🟦', group: 'Builders', desc: 'Puts a 32x32 block at the cursor (50 at a time, gone on restart).', cooldown: 0.12,
    use: function () {
      var a = A.a, d = Math.min(a.dist, 420);
      var cx = Math.round((a.ox + a.ux * d) / 16) * 16, cy = Math.round((a.oy + a.uy * d) / 16) * 16;
      var inst = A.place('solid', cx, cy, 32, 32, 'block', 50);
      if (!inst) return false;
      if (A.O().overlap(A.O().player(), inst)) { A.destroy(inst); A.say('too close', '#ff9f43'); return false; }
      F().burst(cx, cy, { count: 6, speed: 90, color: '#5b8cff', life: 0.3, size: 3 }); A.tone(260, 0.05, 'square', null, 0.4);
    } });

  D({ id: 'bridge-builder', name: 'Bridge Builder', icon: '🌉', group: 'Builders', desc: 'Lays a see-through platform line in the aim direction.', cooldown: 0.8,
    use: function () {
      var a = A.a, n = 0;
      for (var i = 2; i <= 11; i++) {
        var px = Math.round((a.ox + a.ux * i * 32) / 8) * 8, py = Math.round((a.oy + a.uy * i * 32) / 8) * 8;
        if (A.place('jumpthrough', px, py, 32, 10, 'bridge', 40)) { n++; F().burst(px, py, { count: 1, speed: 40, color: '#e8c07a', life: 0.3, size: 2 }); }
      }
      if (!n) return false;
      A.tone(350, 0.12, 'triangle', 600, 0.4);
    } });

  D({ id: 'trampoline-placer', name: 'Trampoline Placer', icon: '🦘', group: 'Builders', desc: 'Drops a bouncy pad at the cursor. Land on it and fly.', cooldown: 0.5,
    use: function () {
      var a = A.a, d = Math.min(a.dist, 420);
      var inst = A.place('jumpboost', a.ox + a.ux * d, a.oy + a.uy * d, 0, 0, 'pad', 8);
      if (!inst) return false;
      F().burst(inst.x, inst.y, { count: 8, speed: 120, color: '#a3e635', life: 0.35, size: 3 }); A.tone(400, 0.1, 'sine', 800, 0.4);
    } });

  D({ id: 'eraser-gun', name: 'Eraser Gun', icon: '🧽', group: 'Builders', desc: 'Click a block or spike to delete it. It returns on restart.', cooldown: 0.15, auto: true,
    use: function () {
      var a = A.a, inst = A.pickAt(a.tx, a.ty);
      if (!inst) return false;
      F().burst(a.tx, a.ty, { count: 10, speed: 140, color: '#ffffff', life: 0.4, size: 3, gravity: 200 });
      A.beam([{ x: a.ox, y: a.oy }, { x: a.tx, y: a.ty }], '#ffffff', 2, 0.1);
      A.destroy(inst); A.tone(700, 0.06, 'square', 300, 0.4);
    } });

  // ===========================================================================
  // Melee & fun (6)
  // ===========================================================================
  D({ id: 'sword', name: 'Sword', icon: '⚔️', group: 'Melee & fun', desc: 'Quick slash that cuts spikes and lunges you forward.', cooldown: 0.4,
    use: function () { var a = A.a; A.melee({ reach: 55, r: 42, knock: 520, color: '#d9e2ff', source: 'sword' }); A.push(a.ux * 220, a.uy * 120); A.tone(700, 0.08, 'sawtooth', 300, 0.4); } });

  D({ id: 'hammer', name: 'Hammer', icon: '🔨', group: 'Melee & fun', desc: 'Heavy smash. Shatters blocks AND spikes, shakes the screen.', cooldown: 0.9,
    use: function () {
      var a = A.a;
      A.melee({ reach: 50, r: 72, brk: 'all', knock: 850, w: 10, color: '#ffb347', source: 'hammer' });
      F().shake(11); A.sfx('boom'); F().burst(a.ox + a.ux * 50, a.oy + a.uy * 50, { count: 14, speed: 220, color: '#ffb347', life: 0.4, size: 4 });
    } });

  D({ id: 'lightsaber', name: 'Lightsaber', icon: '🗡️', group: 'Melee & fun', desc: 'Hold to whirl a glowing blade that eats spikes and rockets.', auto: true, cooldown: 0.17,
    use: function () { A.melee({ reach: 62, r: 54, knock: 380, color: '#6ee7ff', glow: true, w: 7, source: 'lightsaber' }); A.tone(rnd(160, 200), 0.1, 'sawtooth', 90, 0.35); } });

  D({ id: 'rubber-chicken', name: 'Rubber Chicken', icon: '🐔', group: 'Melee & fun', desc: 'Throw a squeaky chicken. It bounces and bonks whoever it meets.', cooldown: 0.7,
    use: function () {
      shoot({ speed: 700, g: 800, r: 9, life: 4, color: '#fff', breaks: null, mode: 'bounce', bounce: 0.75, emoji: '🐔', sprite: 'chicken', spin: 8, trail: false,
        onHit: function (e) { A.tone(rnd(900, 1300), 0.12, 'square', 600, 0.5); F().text('SQUEAK', e.x, e.y - 12, { size: 12, color: '#ffd166', life: 0.6 }); A.blast(e.x, e.y, 55, e.vx * 0.8, e.vy * 0.8 - 100, { source: 'chicken' }); } });
      A.tone(1100, 0.1, 'square', 1500, 0.5);
    } });

  D({ id: 'banana-peel', name: 'Banana Peel', icon: '🍌', group: 'Melee & fun', desc: 'Drop a peel. Whoever steps on it slips and slides away.', cooldown: 0.6,
    use: function () {
      var c = A.center(); if (A.find('peel').length >= 6) A.find('peel')[0].dead = true;
      var a = A.a;
      A.add({ x: c.x + (a.ux > 0 ? 40 : -40), y: c.bottom - 4, life: 90, tag: 'peel',
        update: function (e) {
          var p = A.center(); if (!p || Math.abs(p.x - e.x) > 22 || Math.abs(p.bottom - e.y) > 26) return;
          e.dead = true; var b = A.plat(), dir = Math.abs(b.dx) > 20 ? Math.sign(b.dx) : (Math.random() < 0.5 ? -1 : 1);
          A.push(dir * rnd(380, 760), -170); A.say('SLIP!', '#ffe08a'); A.tone(700, 0.3, 'triangle', 150, 0.5);
        },
        draw: function (e, g, c2) { var s = c2.toS(e.x, e.y); if (!s) return; g.font = 22 * c2.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🍌', s.x, s.y + 6 * c2.sc); } });
      A.tone(300, 0.08, 'square', 200, 0.4);
    } });

  D({ id: 'confetti-cannon', name: 'Confetti Cannon', icon: '🎉', group: 'Melee & fun', desc: 'Pure party. Rainbow confetti and a loud pop.', cooldown: 0.6,
    use: function () {
      var a = A.a;
      F().burst(a.ox + a.ux * 22, a.oy + a.uy * 22, { count: 70, speed: 520, angle: a.ang, spread: 0.7, color: 'rainbow', life: 1.8, size: 4, gravity: 420, drag: 0.8, shape: 'square' });
      F().burst(a.ox + a.ux * 22, a.oy + a.uy * 22, { count: 25, speed: 380, angle: a.ang, spread: 0.9, color: 'rainbow', life: 1.8, size: 5, gravity: 300, shape: 'star' });
      F().shake(4); A.tone(180, 0.15, 'sawtooth', 40, 0.9); A.sfx('win'); A.push(-a.ux * 90, -a.uy * 60);
    } });
})();

})();

// ----- mods/multiplayer.js -----
;(function(){
// OvO Client - Multiplayer: play together over PeerJS (peer-to-peer, the host relays).
// Rooms with a short code, see each other as see-through runners, races with a countdown,
// quick chat and item hits. Only game state and chat are ever sent; every incoming
// message is checked and dropped if it looks wrong. Nothing touches the game's save.
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Multiplayer';
  var MOD = 'multiplayer';
  var PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  var PREFIX = 'ovoclient-';
  var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
  var HZ = 15, MAX_PLAYERS = 8, INTERP_MS = 100, VCAP = 2000;
  var MAX_CODE = 200000; // biggest race map code; fits in one data-channel message
  var COLORS = ['#ff4d6d', '#22d3ee', '#3ee08f', '#ffd166', '#a78bfa', '#ff9f43', '#f472b6', '#60a5fa'];

  // ---------------------------------------------------------------------------
  // Saved profile (name + colour)
  // ---------------------------------------------------------------------------
  function prof() {
    var d = M._store.data; d.multiplayer = d.multiplayer || {};
    var p = d.multiplayer;
    if (!p.name) { p.name = 'Player' + String(100 + Math.floor(Math.random() * 900)); M._save(); }
    if (!/^#[0-9a-f]{6}$/i.test(p.color || '')) { p.color = COLORS[Math.floor(Math.random() * COLORS.length)]; M._save(); }
    return p;
  }

  // ---------------------------------------------------------------------------
  // Validation helpers (everything from the network goes through these)
  // ---------------------------------------------------------------------------
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function num(v, lim) { return typeof v === 'number' && isFinite(v) && Math.abs(v) <= (lim || 1e7); }
  function int(v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; }
  function str(v, max) { return typeof v === 'string' && v.length <= max; }
  function cleanText(v, max) { return String(v).replace(/[\u0000-\u001f\u007f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
  function cleanName(v) { return str(v, 64) ? (cleanText(v, 16) || 'Player') : null; }
  function cleanColor(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null; }
  function cleanWhere(v) { return str(v, 80) ? v : null; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------------------------------------------------------------------------
  // Loading PeerJS (once, from the CDN)
  // ---------------------------------------------------------------------------
  var peerLib = null;
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerLib) return peerLib;
    peerLib = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var fail = function (why) { if (done) return; done = true; peerLib = null; if (s.parentNode) s.parentNode.removeChild(s); reject(new Error(why)); };
      var t = setTimeout(function () { fail('Loading PeerJS timed out. Check your connection (cdn.jsdelivr.net must be reachable).'); }, 15000);
      s.src = PEERJS_URL;
      s.async = true;
      s.onload = function () { clearTimeout(t); if (done) return; if (window.Peer) { done = true; resolve(window.Peer); } else fail('PeerJS loaded but did not start.'); };
      s.onerror = function () { clearTimeout(t); fail('Could not load PeerJS from cdn.jsdelivr.net (offline, blocked by an ad blocker or by the network?).'); };
      (document.head || document.documentElement).appendChild(s);
    });
    return peerLib;
  }

  function newCode() { var c = ''; for (var i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function normCode(v) { var c = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null; }

  // ---------------------------------------------------------------------------
  // Session state
  // ---------------------------------------------------------------------------
  var S = null; // { role, code, peer, conn (joiner), conns {id: conn} (host), myId, nextId, players {}, status }
  var status = 'idle', statusText = ''; // idle | connecting | connected
  var race = null;   // { rid, kind, level, map, code, name, where, phase: 'load'|'count'|'go', n, t0, done: {id: time}, finished }
  var frozen = false;
  var netTimer = 0, offDraw = null, offTick = null, offBlast = null, offLevel = null, hudEl = null, chatEl = null, lastSent = { t: 0, key: '' };
  var lastFacing = 1, countText = '', countUntil = 0;

  function me() { return S && S.players[S.myId]; }
  function isHost() { return !!(S && S.role === 'host'); }
  function connected() { return !!(S && status === 'connected'); }
  function refreshUi() { if (M.client && M.client.ui) M.client.ui.render(); }
  function setStatus(s, text) { status = s; statusText = text || ''; refreshUi(); }

  // --- where am I (and how to turn local positions into shared ones) --------------
  /** A built-in map by id, or null. Own properties only: ids can come from other players ('__proto__'...). */
  function builtin(id) {
    var b = M.maps && M.maps.builtins;
    return typeof id === 'string' && b && Object.prototype.hasOwnProperty.call(b, id) ? b[id] : null;
  }
  function mapKey(a) { return 'map:' + (builtin(a.id) ? a.id : String(a.map.name || 'map')).slice(0, 70); }
  /** { where, ox, oy, ok } - ok is false while a custom map is being rebuilt. */
  function place() {
    var o = O(), a = M.maps && M.maps.active();
    if (a && o.layoutName() === M.maps.HOST) {
      if (!a.origin) return { where: mapKey(a), ox: 0, oy: 0, ok: false };
      return { where: mapKey(a), ox: a.origin.x, oy: a.origin.y, ok: true };
    }
    return { where: o.layoutName() || '', ox: 0, oy: 0, ok: true };
  }
  function whereLabel(w) {
    if (!w) return 'menu';
    if (w.indexOf('map:') === 0) {
      var id = w.slice(4), b = builtin(id);
      return 'Map: ' + (b && typeof b.name === 'string' ? b.name.replace('Only Up: ', '') : id);
    }
    return w;
  }

  // ---------------------------------------------------------------------------
  // Sending
  // ---------------------------------------------------------------------------
  function sendTo(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) { /* closed */ } }
  /** Host: send to every joiner except one id. */
  function toOthers(msg, exceptId) {
    if (!isHost()) return;
    Object.keys(S.conns).forEach(function (id) { if (Number(id) !== exceptId) sendTo(S.conns[id], msg); });
  }
  /** Host: send to every joiner and handle it here too. */
  function toAll(msg) { toOthers(msg, -1); onFromHost(msg); }
  /** Player -> host (the host handles its own messages directly). */
  function up(msg) {
    if (!S) return;
    if (isHost()) onFromPlayer(S.myId, msg); else sendTo(S.conn, msg);
  }

  function myState() {
    var o = O(), p = o.player(), b = o.platform(), pl = place();
    var st = { t: 'st', w: pl.where };
    if (p && pl.ok) {
      st.x = Math.round(p.x - pl.ox); st.y = Math.round(p.y - pl.oy);
      var dx = b ? b.dx : 0;
      if (dx > 5) lastFacing = 1; else if (dx < -5) lastFacing = -1;
      st.f = lastFacing; st.m = Math.abs(dx) > 10 ? 1 : 0; st.a = o.onFloor() ? 0 : 1;
    }
    return st;
  }
  function sendState(force) {
    if (!connected()) return;
    var st = myState(), key = JSON.stringify(st), now = performance.now();
    var m = me(); if (m) applyState(m, st, now);
    if (!force && key === lastSent.key && now - lastSent.t < 500) return;
    lastSent = { t: now, key: key };
    if (isHost()) { st.id = S.myId; toOthers(st, -1); } else sendTo(S.conn, st);
  }

  // ---------------------------------------------------------------------------
  // Receiving: validation
  // ---------------------------------------------------------------------------
  /** State fields shared by player->host and host->player 'st'. Returns a clean copy or null. */
  function cleanState(m) {
    var w = cleanWhere(m.w); if (w === null) return null;
    var st = { w: w };
    if (m.x !== undefined || m.y !== undefined) {
      if (!num(m.x, 1e6) || !num(m.y, 1e6)) return null;
      st.x = m.x; st.y = m.y;
      st.f = m.f === -1 ? -1 : 1; st.m = m.m === 1 ? 1 : 0; st.a = m.a === 1 ? 1 : 0;
    }
    return st;
  }
  function applyState(p, st, now) {
    if (p.w !== st.w || st.x === undefined) p.buf = [];
    p.w = st.w; p.seen = now;
    if (st.x === undefined) { p.x = p.y = undefined; return; }
    var last = p.buf[p.buf.length - 1];
    if (last && (Math.abs(last.x - st.x) > 600 || Math.abs(last.y - st.y) > 600)) p.buf = []; // teleport / respawn: snap
    p.x = st.x; p.y = st.y; p.f = st.f; p.m = st.m; p.a = st.a;
    p.buf.push({ t: now, x: st.x, y: st.y });
    if (p.buf.length > 12) p.buf.shift();
  }
  function addPlayer(id, name, color) {
    var p = S.players[id] || (S.players[id] = { id: id, buf: [], seen: performance.now() });
    p.name = name; p.color = color;
    return p;
  }

  // Simple per-sender rate limits.
  function bucket(obj, key, perSec, burst) {
    var now = performance.now(), b = obj[key] || (obj[key] = { n: burst, t: now });
    b.n = Math.min(burst, b.n + (now - b.t) / 1000 * perSec); b.t = now;
    if (b.n < 1) return false;
    b.n -= 1; return true;
  }

  // --- host side: messages from a player (or from the host itself) -----------------
  function onFromPlayer(id, m) {
    if (!S || !isObj(m) || typeof m.t !== 'string') return;
    var p = S.players[id]; if (!p) return;
    var lim = S.limits[id] || (S.limits[id] = {});
    if (id !== S.myId && !bucket(lim, 'all', 60, 120)) return;
    switch (m.t) {
      case 'st': {
        var st = cleanState(m); if (!st) return;
        applyState(p, st, performance.now());
        st.t = 'st'; st.id = id;
        toOthers(st, id);
        return;
      }
      case 'info': {
        var n = cleanName(m.name), c = cleanColor(m.color); if (!n || !c) return;
        toAll({ t: 'info', id: id, name: n, color: c });
        return;
      }
      case 'chat': {
        if (!str(m.text, 400)) return;
        var text = cleanText(m.text, 80); if (!text) return;
        if (!bucket(lim, 'chat', 0.5, 5)) return;
        toAll({ t: 'chat', id: id, text: text });
        return;
      }
      case 'blast': {
        var w = cleanWhere(m.w);
        if (w === null || !num(m.x, 1e6) || !num(m.y, 1e6) || !num(m.r, 1e6) || m.r <= 0 || !num(m.fx, 1e6) || !num(m.fy, 1e6)) return;
        if (!bucket(lim, 'blast', 20, 40)) return;
        var r = Math.min(m.r, 3000), fx = clamp(m.fx, -VCAP, VCAP), fy = clamp(m.fy, -VCAP, VCAP);
        Object.keys(S.players).forEach(function (k) {
          var q = S.players[k], qid = Number(k);
          if (qid === id || q.w !== w || q.x === undefined) return;
          var dx = q.x - m.x, dy = q.y - m.y;
          if (dx * dx + dy * dy > r * r) return;
          var hit = { t: 'hit', id: id, fx: fx, fy: fy };
          if (qid === S.myId) onFromHost(hit); else sendTo(S.conns[qid], hit);
        });
        return;
      }
      case 'fin': {
        if (!race || race.phase !== 'go' || m.rid !== race.rid || !num(m.time, 1e5) || m.time < 1 || race.done[id] !== undefined) return;
        toAll({ t: 'fin', id: id, rid: race.rid, time: Math.round(m.time * 1000) / 1000 });
        return;
      }
    }
  }

  // --- player side: messages from the host (the host also runs these for itself) ---
  function onFromHost(m) {
    if (!S || !isObj(m) || typeof m.t !== 'string') return;
    var now = performance.now();
    switch (m.t) {
      case 'welcome': {
        if (isHost() || !int(m.id, 1, 1e6) || !Array.isArray(m.players) || m.players.length > MAX_PLAYERS) return;
        S.myId = m.id;
        var mine = prof();
        addPlayer(m.id, cleanName(mine.name), mine.color).me = true;
        m.players.forEach(function (q) {
          if (!isObj(q) || !int(q.id, 1, 1e6) || q.id === m.id) return;
          var n = cleanName(q.name), c = cleanColor(q.color); if (!n || !c) return;
          addPlayer(q.id, n, c).host = q.id === 1;
        });
        clearTimeout(S.joinTimer);
        startSession();
        M.notify('Multiplayer', 'Joined room ' + S.code, 'on');
        return;
      }
      case 'join': {
        if (!int(m.id, 1, 1e6) || m.id === S.myId || S.players[m.id]) return;
        if (Object.keys(S.players).length >= MAX_PLAYERS) return;
        var jn = cleanName(m.name), jc = cleanColor(m.color); if (!jn || !jc) return;
        addPlayer(m.id, jn, jc); M.notify('Multiplayer', jn + ' joined', 'info');
        refreshUi(); return;
      }
      case 'info': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id]) return;
        var inn = cleanName(m.name), ic = cleanColor(m.color); if (!inn || !ic) return;
        S.players[m.id].name = inn; S.players[m.id].color = ic;
        refreshUi(); return;
      }
      case 'leave': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id] || m.id === S.myId) return;
        M.notify('Multiplayer', S.players[m.id].name + ' left', 'off');
        delete S.players[m.id];
        refreshUi(); return;
      }
      case 'st': {
        if (!int(m.id, 1, 1e6) || m.id === S.myId || !S.players[m.id]) return;
        var st = cleanState(m); if (!st) return;
        applyState(S.players[m.id], st, now);
        return;
      }
      case 'chat': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id] || !str(m.text, 400)) return;
        var text = cleanText(m.text, 80); if (!text) return;
        showChat(S.players[m.id], text);
        return;
      }
      case 'hit': {
        if (!num(m.fx, 1e6) || !num(m.fy, 1e6)) return;
        if (M.getSetting(MOD, 'allowHits') === false || frozen) return;
        var b = O().platform(); if (!b) return;
        b.dx = clamp(b.dx + clamp(m.fx, -VCAP, VCAP), -VCAP, VCAP);
        b.dy = clamp(b.dy + clamp(m.fy, -VCAP, VCAP), -VCAP, VCAP);
        S.hits = (S.hits || 0) + 1;
        return;
      }
      case 'race': return startRace(m);
      case 'cd': {
        if (!race || m.rid !== race.rid || !int(m.n, 0, 3)) return;
        if (m.n > 0) { race.phase = 'count'; race.n = m.n; frozen = true; freezeTick(); countText = String(m.n); countUntil = now + 1200; }
        else { race.phase = 'go'; race.t0 = now; frozen = false; unfreeze(); countText = 'GO!'; countUntil = now + 900; }
        renderHud(); return;
      }
      case 'fin': {
        if (!race || m.rid !== race.rid || !int(m.id, 1, 1e6) || !S.players[m.id] || !num(m.time, 1e5) || race.done[m.id] !== undefined) return;
        race.done[m.id] = m.time;
        var who = S.players[m.id], rank = Object.keys(race.done).length;
        M.notify('Race', (who ? who.name : 'Someone') + ' finished ' + ordinal(rank) + ' · ' + m.time.toFixed(2) + 's', m.id === S.myId ? 'on' : 'info');
        renderHud(); refreshUi(); return;
      }
      case 'bye': return end('Host left', 'off');
      case 'full': return end('That room is full (' + MAX_PLAYERS + ' players)', 'error');
    }
  }

  function ordinal(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }

  // ---------------------------------------------------------------------------
  // Creating / joining / leaving
  // ---------------------------------------------------------------------------
  function create(tries) {
    if (S) return;
    tries = tries || 0;
    setStatus('connecting', 'Loading PeerJS…');
    loadPeerJS().then(function (Peer) {
      if (S) return;
      var code = newCode(), p = prof();
      S = { role: 'host', code: code, myId: 1, nextId: 2, conns: {}, players: {}, limits: {}, peer: null };
      addPlayer(1, cleanName(p.name), p.color).me = true;
      S.players[1].host = true;
      setStatus('connecting', 'Creating room…');
      var peer = S.peer = new Peer(PREFIX + code, { debug: 0 });
      var mySession = S;
      peer.on('open', function () {
        if (S !== mySession) return;
        startSession();
        M.notify('Multiplayer', 'Room ' + code + ' is open', 'on');
      });
      peer.on('connection', function (conn) { if (S === mySession) hostAccept(conn); });
      peer.on('disconnected', function () { if (S === mySession && !peer.destroyed) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
      peer.on('error', function (err) {
        if (S !== mySession) return;
        var type = err && err.type;
        if (type === 'unavailable-id' && tries < 3) { teardown(); create(tries + 1); return; }
        if (status === 'connected' && (type === 'peer-unavailable' || type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')) return; // joins can still work
        end('Could not create a room: ' + errText(err), 'error');
      });
    }, function (e) { setStatus('idle', e.message); M.notify('Multiplayer', e.message, 'error'); });
  }

  function hostAccept(conn) {
    var id = null;
    // Connections that don't say hello within 5 s are closed.
    var helloTimer = setTimeout(function () { if (id === null) { try { conn.close(); } catch (e) { /* ignore */ } } }, 5000);
    conn.on('data', function (m) {
      if (!S) return;
      if (id === null) {
        clearTimeout(helloTimer);
        // First message must be a valid hello.
        if (!isObj(m) || m.t !== 'hello') { conn.close(); return; }
        var n = cleanName(m.name), c = cleanColor(m.color);
        if (!n || !c) { conn.close(); return; }
        if (Object.keys(S.players).length >= MAX_PLAYERS) { sendTo(conn, { t: 'full' }); setTimeout(function () { conn.close(); }, 300); return; }
        id = S.nextId++;
        S.conns[id] = conn;
        var list = Object.keys(S.players).map(function (k) { var q = S.players[k]; return { id: q.id, name: q.name, color: q.color }; });
        sendTo(conn, { t: 'welcome', id: id, players: list });
        toAll({ t: 'join', id: id, name: n, color: c });
        addPlayer(id, n, c);
        sendState(true);
        // Players who are already here re-send their state so the new one sees them at once.
        Object.keys(S.players).forEach(function (k) {
          var q = S.players[k], qid = Number(k);
          if (qid === id || qid === S.myId || q.w === undefined) return;
          var st = { t: 'st', id: qid, w: q.w };
          if (q.x !== undefined) { st.x = q.x; st.y = q.y; st.f = q.f; st.m = q.m; st.a = q.a; }
          sendTo(conn, st);
        });
        return;
      }
      onFromPlayer(id, m);
    });
    var gone = function () {
      if (!S || id === null || !S.conns[id]) return;
      delete S.conns[id]; delete S.limits[id];
      toAll({ t: 'leave', id: id });
    };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  function join(codeIn) {
    if (S) return;
    var code = normCode(codeIn);
    if (!code) { setStatus('idle', 'Room codes are 6 letters/numbers'); M.notify('Multiplayer', 'Room codes are 6 letters/numbers', 'error'); return; }
    setStatus('connecting', 'Loading PeerJS…');
    loadPeerJS().then(function (Peer) {
      if (S) return;
      S = { role: 'join', code: code, myId: 0, players: {}, limits: {}, peer: null, conn: null };
      var mySession = S;
      setStatus('connecting', 'Joining ' + code + '…');
      var peer = S.peer = new Peer({ debug: 0 });
      S.joinTimer = setTimeout(function () { if (S === mySession && status !== 'connected') end('Room ' + code + ' not found (no answer in 15 s)', 'error'); }, 15000);
      peer.on('open', function () {
        if (S !== mySession) return;
        var conn = S.conn = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
        conn.on('open', function () { var p = prof(); sendTo(conn, { t: 'hello', v: 1, name: cleanName(p.name), color: p.color }); });
        conn.on('data', function (m) { if (S === mySession && bucket(S.limits, 'host', 200, 400)) onFromHost(m); });
        conn.on('close', function () { if (S === mySession) end(status === 'connected' ? 'Host left' : 'Could not join room ' + code, 'off'); });
        conn.on('error', function () { if (S === mySession) end(status === 'connected' ? 'Host left' : 'Could not join room ' + code, 'off'); });
      });
      peer.on('disconnected', function () { /* the data connection keeps working without the signalling server */ });
      peer.on('error', function (err) {
        if (S !== mySession) return;
        if (err && err.type === 'peer-unavailable') return end('Room ' + code + ' not found', 'error');
        if (status === 'connected' && err && /^(network|server-error|socket-error|socket-closed)$/.test(err.type)) return;
        end('Connection failed: ' + errText(err), 'error');
      });
    }, function (e) { setStatus('idle', e.message); M.notify('Multiplayer', e.message, 'error'); });
  }

  function errText(err) { return cleanText(err && (err.message || err.type) || 'unknown error', 120); }

  function leave() {
    if (!S) return;
    if (isHost()) toOthers({ t: 'bye' }, -1);
    teardown(); // the peer is destroyed a moment later, so the goodbye still goes out
    setStatus('idle', '');
    M.notify('Multiplayer', 'Left the room', 'off');
  }
  /** Something ended the session (host left, error). */
  function end(text, kind) {
    if (!S) return;
    teardown();
    setStatus('idle', text);
    M.notify('Multiplayer', text, kind || 'off');
  }
  /** Stop everything that runs while connected. Safe to call twice. */
  function teardown() {
    var s = S;
    S = null; race = null; countText = '';
    if (s) {
      clearTimeout(s.joinTimer);
      (s.raceTimers || []).forEach(clearTimeout);
      var peer = s.peer;
      setTimeout(function () { try { if (peer && !peer.destroyed) peer.destroy(); } catch (e) { /* ignore */ } }, 250);
    }
    stopSession();
  }

  // ---------------------------------------------------------------------------
  // Running while connected: state timer, drawing, hits, finish detection
  // ---------------------------------------------------------------------------
  function startSession() {
    status = 'connected'; statusText = '';
    if (!netTimer) netTimer = setInterval(netTick, Math.round(1000 / HZ));
    if (!offDraw) offDraw = O().onDraw(draw, 6);
    if (!offTick) offTick = O().onBeforeTick(freezeTick);
    if (!offBlast) offBlast = M.on('item:blast', onBlast);
    if (!offLevel) offLevel = M.on('levelComplete', onLevelComplete);
    ensureHud();
    sendState(true);
    refreshUi();
  }
  function stopSession() {
    if (netTimer) { clearInterval(netTimer); netTimer = 0; }
    if (offDraw) { offDraw(); offDraw = null; }
    if (offTick) { offTick(); offTick = null; }
    if (offBlast) { offBlast(); offBlast = null; }
    if (offLevel) { offLevel(); offLevel = null; }
    if (frozen) { frozen = false; unfreeze(); }
    if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl);
    if (chatEl && chatEl.parentNode) chatEl.parentNode.removeChild(chatEl);
    hudEl = null; chatEl = null; lastSent = { t: 0, key: '' };
    closeChatInput();
  }

  var hudAt = 0;
  function netTick() {
    if (!connected()) return;
    freezeTick(); // also here, in case the game's tick hook isn't in place yet
    sendState(false);
    checkMapFinish();
    var now = performance.now();
    // Drop joiners the host hasn't heard from in 20 s (their tab died without closing).
    if (isHost()) Object.keys(S.conns).forEach(function (k) {
      var q = S.players[k];
      if (q && now - q.seen > 20000) { try { S.conns[k].close(); } catch (e) { /* ignore */ } delete S.conns[k]; toAll({ t: 'leave', id: Number(k) }); }
    });
    // Host lost the signalling server (e.g. the tab slept): keep trying so new players can still join.
    if (isHost() && S.peer && S.peer.disconnected && !S.peer.destroyed && now - (S.reconnectAt || 0) > 5000) {
      S.reconnectAt = now;
      try { S.peer.reconnect(); } catch (e) { /* try again later */ }
    }
    if (now - hudAt > 250) { hudAt = now; renderHud(); }
  }

  function freezeTick() {
    if (!frozen) return;
    var b = O().platform(); if (!b) return;
    b.enabled = false; b.dx = 0; b.dy = 0;
  }
  function unfreeze() { var b = O().platform(); if (b) b.enabled = true; }

  function onBlast(e) {
    if (!connected() || !isObj(e)) return;
    if (!num(e.x) || !num(e.y) || !num(e.r) || e.r <= 0 || !num(e.fx) || !num(e.fy)) return;
    var pl = place(); if (!pl.ok) return;
    up({ t: 'blast', w: pl.where, x: Math.round(e.x - pl.ox), y: Math.round(e.y - pl.oy), r: e.r, fx: e.fx, fy: e.fy });
  }

  function finish() {
    if (!race || race.phase !== 'go' || race.finished) return;
    race.finished = true;
    up({ t: 'fin', rid: race.rid, time: (performance.now() - race.t0) / 1000 });
  }
  function onLevelComplete(name) {
    if (race && race.kind === 'level' && name === 'Level ' + race.level) finish();
  }
  function checkMapFinish() {
    if (!race || race.kind !== 'map' || race.phase !== 'go' || race.finished) return;
    var a = M.maps.active();
    if (a && a.won && mapKey(a) === race.where) finish();
  }

  // ---------------------------------------------------------------------------
  // Races
  // ---------------------------------------------------------------------------
  /** Host: start a race. target = { level: n } or { map: builtinId } or { code, name }. */
  function hostRace(target) {
    if (!isHost() || !connected()) return false;
    var rid = (race ? race.rid : 0) + 1;
    var msg = { t: 'race', rid: rid };
    if (target.level !== undefined) {
      var n = Number(target.level);
      if (!int(n, 1, 999) || O().levels().indexOf('Level ' + n) < 0) { M.notify('Race', 'There is no level ' + target.level, 'error'); return false; }
      msg.kind = 'level'; msg.level = n;
    } else if (builtin(target.map)) {
      msg.kind = 'map'; msg.map = target.map;
    } else if (typeof target.code === 'string' && target.code) {
      if (target.code.length > MAX_CODE) { M.notify('Race', 'That map is too big to send (' + Math.round(target.code.length / 1000) + ' KB, the limit is ' + Math.round(MAX_CODE / 1000) + ' KB). Use a smaller map.', 'error'); return false; }
      msg.kind = 'map'; msg.code = target.code;
    } else return false;
    toAll(msg);
    if (!race || race.rid !== rid) return false;
    var s = S;
    s.raceTimers = [3, 2, 1, 0].map(function (n, i) {
      return setTimeout(function () { if (S === s && race && race.rid === rid) toAll({ t: 'cd', rid: rid, n: n }); }, 1500 + i * 1000);
    });
    return true;
  }

  function startRace(m) {
    if (!int(m.rid, 1, 1e6)) return;
    var r = { rid: m.rid, phase: 'load', done: {}, finished: false };
    if (m.kind === 'level') {
      if (!int(m.level, 1, 999)) return;
      if (O().levels().indexOf('Level ' + m.level) < 0) { M.notify('Race', 'This version has no level ' + m.level, 'error'); return; }
      r.kind = 'level'; r.level = m.level; r.where = 'Level ' + m.level; r.name = 'Level ' + m.level;
      if (M.maps && M.maps.active()) M.maps.stop(false);
      O().goToLevel(m.level);
    } else if (m.kind === 'map') {
      var def = null;
      if (str(m.map, 80) && builtin(m.map)) def = builtin(m.map);
      else if (str(m.code, MAX_CODE)) {
        try { def = M.maps.fromCode(m.code); } catch (e) { M.notify('Race', 'Could not load the race map: ' + e.message, 'error'); return; }
        delete def.id; delete def.ghost;
      }
      if (!def) return;
      r.kind = 'map'; r.name = def.name; r.where = def.id ? 'map:' + def.id : 'map:' + String(def.name || 'map').slice(0, 70);
      M.client && M.client.close && M.client.close();
      M.maps.play(def);
    } else return;
    race = r;
    frozen = true;
    freezeTick();
    countText = 'Get ready'; countUntil = performance.now() + 2500;
    M.notify('Race', 'Race to ' + (r.kind === 'level' ? r.name : r.name) + '! Get ready…', 'info');
    renderHud(); refreshUi();
  }

  // ---------------------------------------------------------------------------
  // Drawing other players (see-through runners, like the map ghost)
  // ---------------------------------------------------------------------------
  function viewScale(o, L, x, y) {
    var a = o.toScreen(L, x, y), b = o.toScreen(L, x + 100, y);
    return a && b ? (b.x - a.x) / 100 || 1 : 1;
  }
  /** Interpolated position, rendered ~100 ms behind the newest update. */
  function interp(p, now) {
    var buf = p.buf; if (!buf.length) return null;
    var t = now - INTERP_MS;
    if (t <= buf[0].t) return { x: buf[0].x, y: buf[0].y };
    for (var i = buf.length - 1; i > 0; i--) {
      var a = buf[i - 1], b = buf[i];
      if (t >= a.t && t <= b.t) { var k = (t - a.t) / Math.max(1, b.t - a.t); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
    }
    var l = buf[buf.length - 1]; return { x: l.x, y: l.y };
  }
  function drawRunner(g, s, sc, p, now) {
    var u = 10 * sc, f = p.f || 1;
    var swing = p.m && !p.a ? Math.sin(now / 1000 * 14) * 9 * sc : 0;
    g.save();
    g.globalAlpha = 0.55; g.strokeStyle = g.fillStyle = p.color || '#ffffff';
    g.lineWidth = 3 * sc; g.lineCap = 'round';
    g.beginPath(); g.arc(s.x + f * 0.25 * u, s.y - 2.2 * u, 1.1 * u, 0, 6.283); g.fill();
    g.beginPath();
    g.moveTo(s.x, s.y - 1.1 * u); g.lineTo(s.x, s.y + 0.9 * u);                       // body
    if (p.a) {                                                                          // tucked legs in the air
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + f * 0.9 * u, s.y + 1.5 * u); g.lineTo(s.x + f * 0.3 * u, s.y + 2.2 * u);
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - f * 0.5 * u, s.y + 1.8 * u);
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + f * 1.1 * u, s.y - 1.2 * u);       // arms up
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - f * 0.9 * u, s.y - 1.0 * u);
    } else {
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - swing, s.y + 2.3 * u);              // legs
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + swing, s.y + 2.3 * u);
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + swing * 0.8, s.y + 0.6 * u);        // arms
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - swing * 0.8, s.y + 0.6 * u);
    }
    g.stroke();
    if (M.getSetting(MOD, 'names') !== false) {
      g.globalAlpha = 0.95;
      g.font = '700 ' + Math.round(clamp(12 * sc, 10, 18)) + 'px "Segoe UI",system-ui,sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)';
      g.strokeText(p.name, s.x, s.y - 3.6 * u);
      g.fillText(p.name, s.x, s.y - 3.6 * u);
    }
    g.restore();
  }
  function draw(g, info) {
    if (!connected()) return;
    var o = O(), now = performance.now();
    if (info.player) {
      var pl = place(), L = info.player.layer;
      if (pl.ok) Object.keys(S.players).forEach(function (k) {
        var p = S.players[k];
        if (p.me || p.w !== pl.where || p.x === undefined || now - p.seen > 5000) return;
        var q = interp(p, now); if (!q) return;
        p.drawX = q.x; p.drawY = q.y;
        var lx = pl.ox + q.x, ly = pl.oy + q.y, s = o.toScreen(L, lx, ly); if (!s) return;
        drawRunner(g, s, viewScale(o, L, lx, ly), p, now);
      });
    }
    // Race countdown in the middle of the screen.
    if (countText && now < countUntil) {
      g.save();
      var big = countText.length <= 3;
      g.font = '900 ' + (big ? 120 : 56) + 'px "Segoe UI",system-ui,sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.globalAlpha = clamp((countUntil - now) / 400, 0, 1);
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.55)'; g.fillStyle = '#ffffff';
      g.strokeText(countText, info.width / 2, info.height * 0.38);
      g.fillText(countText, info.width / 2, info.height * 0.38);
      g.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Player list HUD
  // ---------------------------------------------------------------------------
  function ensureHud() {
    if (hudEl || M.getSetting(MOD, 'hud') === false) return;
    hudEl = document.createElement('div');
    hudEl.className = 'ovo-hud';
    hudEl.setAttribute('data-mod', MOD);
    var pos = M._store.hud[MOD] || { x: 80, y: 14 };
    hudEl.style.left = pos.x + '%'; hudEl.style.top = pos.y + '%';
    var label = document.createElement('div'); label.className = 'ovo-hud-label'; label.textContent = 'Multiplayer';
    hudEl.appendChild(label);
    hudEl.body = document.createElement('div');
    hudEl.appendChild(hudEl.body);
    M.hudLayer().appendChild(hudEl);
  }
  function el(tag, text, css) { var e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (css) e.style.cssText = css; return e; }
  function renderHud() {
    if (!hudEl || !S) return;
    var b = hudEl.body; b.textContent = '';
    var head = el('div', '', 'font-weight:800;margin-bottom:2px');
    head.appendChild(el('span', 'Room ', 'opacity:.65')); head.appendChild(el('span', S.code, 'font-family:ui-monospace,Consolas,monospace;font-weight:900'));
    b.appendChild(head);
    sortedPlayers().forEach(function (p) {
      var row = el('div', '', 'display:flex;gap:6px;align-items:center');
      row.appendChild(el('span', '', 'width:12px;height:12px;border-radius:50%;flex:none;border:2px solid #000;background:' + (cleanColor(p.color) || '#fff')));
      row.appendChild(el('b', p.name + (p.host ? ' ★' : '') + (p.me ? ' (you)' : '')));
      var t = race && race.done[p.id] !== undefined ? race.done[p.id].toFixed(2) + 's' : whereLabel(p.w);
      row.appendChild(el('span', t, 'opacity:.65;font-size:12px'));
      b.appendChild(row);
    });
    if (race) b.appendChild(el('div', race.phase === 'go' ? 'Race: ' + race.name : 'Race: ' + race.name + ' · ' + (race.phase === 'count' ? race.n + '…' : 'get ready'), 'margin-top:3px;font-size:12px;font-weight:900;text-transform:uppercase;border-top:2px solid #000;padding-top:3px'));
  }
  function sortedPlayers() {
    var list = Object.keys(S.players).map(function (k) { return S.players[k]; });
    if (race) list.sort(function (a, b) {
      var ta = race.done[a.id], tb = race.done[b.id];
      if (ta !== undefined && tb !== undefined) return ta - tb;
      if (ta !== undefined) return -1; if (tb !== undefined) return 1;
      return a.id - b.id;
    });
    else list.sort(function (a, b) { return a.id - b.id; });
    return list;
  }

  // ---------------------------------------------------------------------------
  // Quick chat
  // ---------------------------------------------------------------------------
  var lastChatAt = 0, chatInput = null;
  function sendChat(text) {
    if (!connected()) { M.notify('Chat', 'Join a room first', 'error'); return false; }
    text = cleanText(text || '', 80);
    if (!text) return false;
    var now = performance.now();
    if (now - lastChatAt < 1000) { M.notify('Chat', 'Slow down a little', 'error'); return false; }
    lastChatAt = now;
    up({ t: 'chat', text: text });
    return true;
  }
  function showChat(p, text) {
    if (!chatEl) {
      chatEl = document.createElement('div');
      chatEl.setAttribute('data-ovo-ui', '');
      chatEl.style.cssText = 'position:fixed;left:16px;bottom:70px;z-index:2147483640;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:360px;font-family:system-ui,sans-serif';
      document.body.appendChild(chatEl);
    }
    var row = el('div', '', 'padding:6px 10px;border-radius:3px;background:#fff;color:#000;font-weight:700;font-size:13px;line-height:1.35;box-shadow:3px 3px 0 #000;border:3px solid #000;border-left:10px solid ' + (cleanColor(p.color) || '#fff') + ';transition:opacity .4s;word-wrap:break-word');
    row.appendChild(el('b', p.name + ': ', 'color:#000;text-transform:uppercase;font-weight:900'));
    row.appendChild(el('span', text));
    chatEl.appendChild(row);
    while (chatEl.children.length > 6) chatEl.removeChild(chatEl.firstChild);
    setTimeout(function () { row.style.opacity = '0'; setTimeout(function () { if (row.parentNode) row.parentNode.removeChild(row); }, 450); }, 7000);
  }
  function openChatInput() {
    if (chatInput || !connected()) return;
    chatInput = document.createElement('input');
    chatInput.setAttribute('data-ovo-ui', '');
    chatInput.maxLength = 80;
    chatInput.placeholder = 'Say something (Enter to send, Esc to cancel)';
    chatInput.style.cssText = 'position:fixed;left:16px;bottom:24px;width:340px;z-index:2147483641;padding:8px 11px;border-radius:3px;border:4px solid #000;box-shadow:4px 4px 0 #000;background:#fff;color:#000;font:700 13px system-ui,sans-serif;outline:none';
    var stop = function (e) { e.stopPropagation(); };
    chatInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { sendChat(chatInput.value); closeChatInput(); }
      else if (e.key === 'Escape') closeChatInput();
    });
    chatInput.addEventListener('keyup', stop);
    chatInput.addEventListener('keypress', stop);
    chatInput.addEventListener('blur', function () { setTimeout(closeChatInput, 0); });
    document.body.appendChild(chatInput);
    chatInput.focus();
  }
  function closeChatInput() {
    var i = chatInput; chatInput = null;
    if (i && i.parentNode) i.parentNode.removeChild(i);
  }
  function typingTarget(e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) { var n = path[i]; if (n && n.tagName && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) return true; }
    return false;
  }
  window.addEventListener('keydown', function (e) {
    if (!connected() || chatInput || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typingTarget(e)) return;
    var key = M.getSetting(MOD, 'chatKey') || 'Enter';
    if (e.code !== key) return;
    if (document.querySelector('#ovo-client-host') && document.querySelector('#ovo-client-host').shadowRoot && document.querySelector('#ovo-client-host').shadowRoot.querySelector('.root.open')) return;
    e.preventDefault(); e.stopPropagation();
    openChatInput();
  }, true);
  window.addEventListener('pagehide', function () { if (S && isHost()) toOthers({ t: 'bye' }, -1); });

  // ---------------------------------------------------------------------------
  // Menu: module + Multiplayer page panel
  // ---------------------------------------------------------------------------
  M.register({
    id: MOD, name: 'Multiplayer', category: CAT, kind: 'action',
    description: 'Play with friends: make a room, share its code, see each other run, race and chat. Opens the Multiplayer page.',
    settings: {
      allowHits: { type: 'toggle', label: 'Allow hits', default: true, description: 'Let other players knock you around with items' },
      names: { type: 'toggle', label: 'Name tags', default: true, description: 'Show names above other players' },
      hud: { type: 'toggle', label: 'Player list', default: true, description: 'Show the room and player list on screen' },
      chatKey: { type: 'key', label: 'Chat key', default: 'Enter', description: 'Opens the chat box while in a room' }
    },
    onRun: function () { if (M.client) { M.client.open(); M.client.go('Multiplayer'); } }
  });
  M.on('settingChanged', function (id, key) {
    if (id !== MOD || !connected()) return;
    if (key === 'hud' || key === null) {
      if (M.getSetting(MOD, 'hud') === false) { if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl); hudEl = null; }
      else { ensureHud(); renderHud(); }
    }
  });

  function copyText(text) {
    var fallback = function () { window.prompt('Room code:', text); };
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
      navigator.clipboard.writeText(text).then(function () { M.notify('Multiplayer', 'Room code copied', 'info'); }, fallback);
    } catch (e) { fallback(); }
  }

  var chatDraft = '';
  function panel(box, ui) {
    var h = ui.h, p = prof();
    var nameIn = h('input', { class: 'inp', maxlength: '16', value: p.name, placeholder: 'Your name' });
    var colIn = h('input', { type: 'color', value: p.color, style: 'width:42px;height:30px;border:0;background:none;padding:0;cursor:pointer' });
    function saveProfile() {
      var n = cleanName(nameIn.value) || p.name, c = cleanColor(colIn.value) || p.color;
      p.name = n; p.color = c; M._save();
      if (connected()) { var m = me(); if (m) { m.name = n; m.color = c; } up({ t: 'info', name: n, color: c }); }
    }
    nameIn.addEventListener('change', saveProfile);
    colIn.addEventListener('change', saveProfile);
    var sects = [];
    sects.push(h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'You' }), nameIn, colIn]));

    if (!S) {
      var codeIn = h('input', { class: 'inp', maxlength: '8', placeholder: 'Room code', style: 'text-transform:uppercase;width:120px' });
      codeIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') join(codeIn.value); });
      sects.push(h('div', { class: 'btns' }, [
        h('button', { class: 'btn pri', text: 'Create room', onclick: function () { saveProfile(); create(); } }),
        codeIn,
        h('button', { class: 'btn', text: 'Join', onclick: function () { saveProfile(); join(codeIn.value); } })
      ]));
      if (statusText) sects.push(h('div', { class: 'hint', text: statusText }));
      sects.push(h('div', { class: 'hint', text: 'Peer-to-peer through PeerJS. Only your name, colour, position and chat are sent. Your game save is never touched.' }));
    } else if (status !== 'connected') {
      sects.push(h('div', { class: 'hint', text: statusText || 'Connecting…' }));
      sects.push(h('div', { class: 'btns' }, [h('button', { class: 'btn bad', text: 'Cancel', onclick: function () { leave(); } })]));
    } else {
      sects.push(h('div', { class: 'row' }, [
        h('div', { class: 'lb', text: 'Room' }),
        h('b', { text: S.code, style: 'font-family:ui-monospace,Consolas,monospace;font-size:18px;letter-spacing:.12em' }),
        h('button', { class: 'btn', text: 'Copy', onclick: function () { copyText(S.code); } }),
        h('button', { class: 'btn bad', text: 'Leave', onclick: function () { leave(); } })
      ]));
      var rows = h('div', { class: 'col' });
      sortedPlayers().forEach(function (q) {
        var t = race && race.done[q.id] !== undefined ? ordinal(Object.keys(race.done).sort(function (a, b) { return race.done[a] - race.done[b]; }).indexOf(String(q.id)) + 1) + ' · ' + race.done[q.id].toFixed(2) + 's' : whereLabel(q.w);
        rows.appendChild(h('div', { class: 'listrow' }, [
          h('span', { style: 'width:14px;height:14px;border-radius:50%;flex:none;border:2px solid #000;background:' + (cleanColor(q.color) || '#fff') }),
          h('div', { class: 'grow' }, [h('b', { text: q.name + (q.me ? ' (you)' : '') }), h('small', { text: (q.host ? 'Host · ' : '') + t })])
        ]));
      });
      sects.push(rows);
      if (isHost()) {
        var lvlIn = h('input', { class: 'inp', type: 'number', min: '1', max: '999', value: String(O().levelNumber() || 1), style: 'width:70px' });
        var mapSel = h('select', { class: 'inp', style: 'width:200px' });
        Object.keys(M.maps.builtins).forEach(function (id) { mapSel.appendChild(h('option', { value: 'b:' + id, text: M.maps.builtins[id].name })); });
        var L = M.maps.library();
        Object.keys(L).forEach(function (id) { mapSel.appendChild(h('option', { value: 'u:' + id, text: L[id].name + ' (my map)' })); });
        sects.push(h('h4', { text: 'Race' }));
        sects.push(h('div', { class: 'btns' }, [
          h('span', { class: 'hint', text: 'Level' }), lvlIn,
          h('button', { class: 'btn pri', text: 'Race level', onclick: function () { M.client.close(); hostRace({ level: Number(lvlIn.value) }); } })
        ]));
        sects.push(h('div', { class: 'btns' }, [
          mapSel,
          h('button', { class: 'btn pri', text: 'Race map', onclick: function () {
            var v = mapSel.value || '';
            if (v.indexOf('b:') === 0) { M.client.close(); hostRace({ map: v.slice(2) }); return; }
            var d = M.maps.library()[v.slice(2)]; if (!d) return;
            M.client.close(); hostRace({ code: M.maps.toCode(d) });
          } })
        ]));
        sects.push(h('div', { class: 'hint', text: 'Everyone is sent there, frozen for a 3-2-1 countdown, then it\'s GO. Finish times show up in the player list.' }));
      } else if (race) {
        sects.push(h('div', { class: 'hint', text: 'Race: ' + race.name + (race.phase === 'go' ? '' : ' (starting…)') }));
      }
      sects.push(h('h4', { text: 'Chat' }));
      var chatIn = h('input', { class: 'inp', maxlength: '80', value: chatDraft, placeholder: 'Message (or press ' + ui.keyName(M.getSetting(MOD, 'chatKey') || 'Enter') + ' in game)', style: 'flex:1;width:auto' });
      chatIn.addEventListener('input', function () { chatDraft = chatIn.value; });
      var doSend = function () { if (sendChat(chatIn.value)) { chatIn.value = ''; chatDraft = ''; } };
      chatIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSend(); });
      sects.push(h('div', { class: 'row' }, [chatIn, h('button', { class: 'btn', text: 'Send', onclick: doSend })]));
    }
    box.appendChild(h('div', { class: 'sect' }, [h('h4', { text: 'Multiplayer' })].concat(sects)));
  }
  if (M.client && M.client.addExtra) M.client.addExtra(CAT, panel);

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  M.mp = {
    connected: connected,
    isHost: isHost,
    room: function () { return S ? S.code : null; },
    status: function () { return { status: status, text: statusText }; },
    players: function () {
      if (!S) return [];
      return sortedPlayers().map(function (p) {
        return { id: p.id, name: p.name, color: p.color, where: p.w, x: p.x, y: p.y, facing: p.f, moving: !!p.m, air: !!p.a, me: !!p.me, host: !!p.host, drawX: p.drawX, drawY: p.drawY, seen: p.seen };
      });
    },
    /** send('chat', text) | send('blast', {x, y, r, fx, fy}) | send('state'). Other types are refused. */
    send: function (type, data) {
      if (!connected()) return false;
      if (type === 'chat') return sendChat(data);
      if (type === 'blast') { onBlast(data); return true; }
      if (type === 'state') { sendState(true); return true; }
      return false;
    },
    create: create, join: join, leave: leave,
    race: function (target) { return hostRace(target || {}); },
    raceState: function () { return race ? { rid: race.rid, kind: race.kind, name: race.name, where: race.where, phase: race.phase, done: JSON.parse(JSON.stringify(race.done)), frozen: frozen } : null; },
    _debug: function () { return { signalling: !!(S && S.peer && S.peer.open && !S.peer.disconnected), timer: !!netTimer, drawing: !!offDraw, tickHook: !!offTick, blastHook: !!offBlast, levelHook: !!offLevel, hud: !!hudEl, chat: !!chatEl, frozen: frozen, session: !!S, hits: S ? S.hits || 0 : 0 }; }
  };
})();

})();

// ----- mods/misc.js -----
;(function(){
// OvO Client - Misc modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Misc';

  M.register({
    id: 'panic', name: 'Panic Button', category: CAT, kind: 'action', keybind: 'End',
    description: 'Instantly turns every module off.',
    onRun: function () { M.disableAll(); M.notify('Panic', 'All modules turned off', 'off'); }
  });

  M.register({
    id: 'pause', name: 'Freeze Game', category: CAT, keybind: '',
    description: 'Freezes the whole game in place (time stops). Turn off to continue.',
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) { O().override(rt, 'timescale', 0); }));
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale === 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'fullscreen', name: 'Fullscreen', category: CAT, kind: 'action', keybind: '',
    description: 'Toggles fullscreen for the game page.',
    onRun: function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    }
  });

  M.register({
    id: 'tab-title', name: 'Tab Title', category: CAT,
    description: 'Shows your level and timer in the browser tab.',
    onEnable: function (ctx) {
      var orig = document.title, acc = 0;
      ctx.on('tick', function (dt) {
        acc += dt; if (acc < 0.2) return; acc = 0;
        var o = O(); if (!o || !o.ready()) return;
        var n = o.levelNumber();
        document.title = n !== null ? 'L' + n + ' · ' + o.levelTime().toFixed(1) + 's · OvO' : orig;
      });
      ctx.onCleanup(function () { document.title = orig; });
    }
  });

  M.register({
    id: 'hide-cursor', name: 'Hide Cursor', category: CAT,
    description: 'Hides the mouse pointer over the game.',
    onEnable: function (ctx) {
      var cv = O().canvas();
      if (!cv) return;
      var prev = cv.style.cursor;
      cv.style.cursor = 'none';
      ctx.onCleanup(function () { cv.style.cursor = prev; });
    }
  });

  M.register({
    id: 'focus-mode', name: 'Focus Mode', category: CAT,
    description: 'Hides the page around the game and stretches it to fill the window.',
    onEnable: function (ctx) {
      var st = document.createElement('style');
      st.setAttribute('data-ovo-ui', '');
      st.textContent = 'body{background:#000!important;overflow:hidden!important}body>*:not(#c2canvasdiv):not([data-ovo-ui]):not(#ovo-client-host):not(#ovo-hud-layer):not(script):not(style){visibility:hidden!important}';
      ctx.addElement(st, document.head);
      window.dispatchEvent(new Event('resize'));
      ctx.onCleanup(function () { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0); });
    }
  });
})();

})();

;(function(){
  var M = window.OvOMods;
  if (!M) return;
  M.extraMods.forEach(function (u) { M.loadModFromUrl(u).catch(function (e) { console.warn(e); }); });
})();
