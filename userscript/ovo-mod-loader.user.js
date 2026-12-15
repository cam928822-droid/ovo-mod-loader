// ==UserScript==
// @name         OvO Client (OvO Mod Loader)
// @namespace    https://github.com/cam928822-droid/ovo-mod-loader
// @updateURL    https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @downloadURL  https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @version      0.2.0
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

  var LOADER_VERSION = '0.2.0';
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
      '#ovo-hud-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483600;font-family:"Segoe UI",system-ui,-apple-system,Roboto,sans-serif;--ovo-accent:#7c5cff;--ovo-accent2:#22d3ee;--ovo-hud-bg:rgba(12,14,22,.62);--ovo-hud-text:#eef1ff;--ovo-hud-radius:10px;--ovo-hud-scale:1}',
      '#ovo-hud-layer .ovo-hud{position:absolute;color:var(--ovo-hud-text);background:var(--ovo-hud-bg);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.08);border-radius:var(--ovo-hud-radius);padding:6px 10px;font-size:13px;line-height:1.35;white-space:nowrap;box-shadow:0 6px 24px rgba(0,0,0,.35);transform-origin:top left;transform:scale(var(--ovo-hud-scale));user-select:none}',
      '#ovo-hud-layer .ovo-hud.bare{background:none;border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;padding:0}',
      '#ovo-hud-layer.editing{pointer-events:auto;background:rgba(0,0,0,.25)}',
      '#ovo-hud-layer.editing .ovo-hud{cursor:grab;outline:1px dashed var(--ovo-accent);outline-offset:3px}',
      '#ovo-hud-layer.editing .ovo-hud:active{cursor:grabbing}',
      '#ovo-hud-layer .ovo-hud-label{display:none;position:absolute;top:-18px;left:0;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ovo-accent)}',
      '#ovo-hud-layer.editing .ovo-hud-label{display:block}',
      '#ovo-hud-layer .acc{color:var(--ovo-accent)}',
      '#ovo-hud-layer .dim{opacity:.65}',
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
        description: d.description || '',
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
  global.OvOMods = {
    version: LOADER_VERSION,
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
  function hook() {
    var rt = api.rt();
    if (!rt || hookedRt === rt || typeof rt.tick !== 'function') return !!hookedRt;
    var orig = rt.tick;
    rt.tick = function () {
      for (var i = 0; i < before.length; i++) { try { before[i](rt); } catch (e) { console.error(e); } }
      var r = orig.apply(this, arguments);
      for (var j = 0; j < after.length; j++) { try { after[j](rt); } catch (e) { console.error(e); } }
      return r;
    };
    // Run "before draw" handlers between the game's logic and its rendering.
    ['drawGL', 'draw'].forEach(function (fnName) {
      if (typeof rt[fnName] !== 'function') return;
      var origDraw = rt[fnName];
      rt[fnName] = function () {
        for (var i = 0; i < beforeDraw.length; i++) { try { beforeDraw[i](rt); } catch (e) { console.error(e); } }
        return origDraw.apply(this, arguments);
      };
    });
    // Catch every level change, including OvO's own restart after a death
    // (it keeps the same player object, so watching the player isn't enough).
    if (typeof rt.doChangeLayout === 'function') {
      var origChange = rt.doChangeLayout;
      rt.doChangeLayout = function (to) {
        var from = rt.running_layout ? rt.running_layout.name : null;
        var r = origChange.apply(this, arguments);
        if (to && from === to.name) pendingRestart = true;
        return r;
      };
    }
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

  /** Is one of the "jump" keys held? (Up arrow, W or Space by default.) */
  api.jumpHeld = function () { return api.down('ArrowUp', 'KeyW', 'Space'); };
  /** -1 left, 1 right, 0 none, from arrows / A-D. */
  api.inputX = function () { return (api.down('ArrowRight', 'KeyD') ? 1 : 0) - (api.down('ArrowLeft', 'KeyA') ? 1 : 0); };
  api.inputY = function () { return (api.down('ArrowDown', 'KeyS') ? 1 : 0) - (api.down('ArrowUp', 'KeyW', 'Space') ? 1 : 0); };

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
  var CATEGORIES = ['Movement', 'Player', 'World', 'Render', 'HUD', 'Glitch', 'Fun', 'Effects', 'Challenges', 'Maps', 'Misc'];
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
    Settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    HUDEdit: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    Search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    Close: '<path d="M6 6l12 12M18 6L6 18"/>',
    Bolt: '<path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12z"/>'
  };
  function icon(name, size) {
    return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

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
    '.navlbl{color:var(--dim);font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;padding:8px 10px 4px;flex:none}',
    '.nav{display:flex;align-items:center;gap:11px;width:100%;border:0;background:none;color:var(--muted);padding:7px 10px;flex:none;border-radius:10px;font-size:13.5px;font-weight:600;cursor:pointer;text-align:left;position:relative;transition:background .15s,color .15s}',
    '.nav:hover{background:var(--panel2);color:var(--text)}',
    '.nav.on{background:linear-gradient(90deg,color-mix(in srgb,var(--a) 26%,transparent),transparent);color:#fff}',
    '.nav.on:before{content:"";position:absolute;left:-12px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--a);box-shadow:0 0 12px var(--a)}',
    '.nav .cnt{margin-left:auto;font-size:11px;color:var(--dim);font-weight:700;background:var(--panel);border-radius:999px;padding:1px 7px;min-width:22px;text-align:center}',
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
    '.body{flex:1;display:grid;grid-template-columns:1fr 0px;min-height:0;transition:grid-template-columns .25s cubic-bezier(.2,.8,.2,1)}',
    '.body.detail{grid-template-columns:1fr 330px}',
    '.grid{overflow:auto;padding:4px 18px 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));grid-auto-rows:max-content;gap:10px;align-content:start}',
    '.grid.list{grid-template-columns:1fr}',
    '.grid::-webkit-scrollbar,.detail-pane::-webkit-scrollbar,.page::-webkit-scrollbar{width:8px}',
    '.grid::-webkit-scrollbar-thumb,.detail-pane::-webkit-scrollbar-thumb,.page::-webkit-scrollbar-thumb{background:rgba(255,255,255,.1);border-radius:8px}',
    '.card{position:relative;display:flex;flex-direction:column;gap:6px;padding:13px 13px 11px;border-radius:13px;background:var(--panel);border:1px solid var(--line);cursor:pointer;transition:transform .15s,background .15s,border-color .15s,box-shadow .15s;min-height:96px;outline:none}',
    '.card:hover,.card:focus-visible{background:var(--panel2);transform:translateY(-1px);border-color:rgba(255,255,255,.14)}',
    '.card.sel{border-color:color-mix(in srgb,var(--a) 70%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--a) 40%,transparent) inset}',
    '.card.en{background:linear-gradient(160deg,color-mix(in srgb,var(--a) 20%,transparent),color-mix(in srgb,var(--a2) 6%,transparent) 70%);border-color:color-mix(in srgb,var(--a) 45%,transparent)}',
    '.card .hd{display:flex;align-items:center;gap:8px}',
    '.card .nm{font-weight:700;font-size:13.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.card .ds{flex:none;color:var(--muted);font-size:12px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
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
    '.detail-pane{overflow:auto;border-left:1px solid var(--line);background:rgba(255,255,255,.02);min-width:0}',
    '.dp{padding:16px 16px 22px;display:grid;gap:14px}',
    '.dp-hd{display:flex;align-items:flex-start;gap:10px}',
    '.dp-hd h3{margin:0;font-size:16px;font-weight:750}',
    '.dp-hd p{margin:4px 0 0;color:var(--muted);font-size:12.5px;line-height:1.45}',
    '.sect{display:grid;gap:10px;padding:12px;border-radius:12px;background:var(--panel);border:1px solid var(--line)}',
    '.sect h4{margin:0;font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}',
    '.row{display:flex;align-items:center;gap:10px;min-height:28px}',
    '.row .lb{flex:1;min-width:0;color:#d9ddf0;font-size:12.5px;font-weight:550}',
    '.row .lb small{display:block;color:var(--dim);font-weight:500;font-size:11px;margin-top:1px}',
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
    '.root.open .fab,.root.hidefab .fab{display:none}'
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
  var host, root, win, gridEl, bodyEl, detailEl, titleEl, subEl, searchInput, navEls = {}, toastsEl, editbar, fab, siteStyle;
  var state = {
    open: false,
    page: store.menu.page || 'Movement', // a category, "Settings", or "All"
    selected: null,
    query: '',
    enabledOnly: false
  };

  function build() {
    host = h('div', { id: 'ovo-client-host', 'data-ovo-ui': '' });
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(h('style', { text: CSS }));
    root = h('div', { class: 'root' });
    shadow.appendChild(root);

    var backdrop = h('div', { class: 'backdrop', onclick: function () { setOpen(false); } });

    // sidebar
    var side = h('div', { class: 'side' });
    side.appendChild(h('div', { class: 'brand' }, [
      h('div', { class: 'logo', text: 'OvO' }),
      h('div', null, [h('b', { text: 'OvO Client' }), h('small', { text: 'Mod Loader ' + M.version })])
    ]));
    side.appendChild(h('div', { class: 'navlbl', text: 'Modules' }));
    ['All'].concat(CATEGORIES).forEach(function (c) {
      var b = h('button', { class: 'nav', onclick: function () { go(c); } });
      b.innerHTML = icon(c === 'All' ? 'Bolt' : c) + '<span>' + c + '</span><span class="cnt"></span>';
      navEls[c] = b;
      side.appendChild(b);
    });
    side.appendChild(h('div', { class: 'grow' }));
    side.appendChild(h('div', { class: 'navlbl', text: 'Client' }));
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
    searchInput = h('input', { type: 'text', placeholder: 'Search modules…  (Ctrl+F)', oninput: function () { state.query = searchInput.value.trim().toLowerCase(); if (state.query && state.page === 'Settings') state.page = 'All'; render(); } });
    searchWrap.appendChild(searchInput);
    var enChip = h('button', { class: 'chip', text: 'Enabled', title: 'Only show enabled modules', onclick: function () { state.enabledOnly = !state.enabledOnly; enChip.classList.toggle('on', state.enabledOnly); render(); } });
    var layoutChip = h('button', { class: 'chip', text: cfg('cardStyle') === 'list' ? 'List' : 'Grid', title: 'Switch between grid and list', onclick: function () { setCfg('cardStyle', cfg('cardStyle') === 'list' ? 'grid' : 'list'); layoutChip.textContent = cfg('cardStyle') === 'list' ? 'List' : 'Grid'; render(); } });
    var closeBtn = h('button', { class: 'iconbtn', title: 'Close', onclick: function () { setOpen(false); } });
    closeBtn.innerHTML = icon('Close', 16);
    main.appendChild(h('div', { class: 'top' }, [h('div', null, [titleEl, subEl]), searchWrap, enChip, layoutChip, closeBtn]));
    bodyEl = h('div', { class: 'body' });
    gridEl = h('div', { class: 'grid' });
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

  function applyTheme() {
    if (!root) return;
    root.style.setProperty('--a', cfg('accent'));
    root.style.setProperty('--a2', cfg('accent2'));
    root.style.setProperty('--scale', cfg('guiScale'));
    root.style.setProperty('--dimv', cfg('dim'));
    root.classList.toggle('blur', !!cfg('blur'));
    root.classList.toggle('noanim', !cfg('animations'));
    toastsEl.className = 'toasts ' + cfg('toastPos');
    var hud = M.hudLayer();
    hud.style.setProperty('--ovo-accent', cfg('accent'));
    hud.style.setProperty('--ovo-accent2', cfg('accent2'));
    hud.style.setProperty('--ovo-hud-scale', cfg('hudScale'));
    hud.style.setProperty('--ovo-hud-bg', 'rgba(12,14,22,' + cfg('hudOpacity') + ')');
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
  function setOpen(open) {
    state.open = open;
    root.classList.toggle('open', open);
    M.pauseKeybinds(open);
    if (open) { render(); setTimeout(function () { if (!state.selected) searchInput.focus(); }, 60); }
    else if (host.shadowRoot.activeElement) host.shadowRoot.activeElement.blur();
  }

  function go(page, silent) {
    state.page = page;
    store.menu.page = page; M._save();
    if (page !== 'Settings' && state.selected) {
      var sel = M.get(state.selected);
      if (!sel || (page !== 'All' && sel.category !== page)) state.selected = null;
    }
    if (page === 'Settings') state.selected = null;
    if (!silent) { searchInput.value = ''; state.query = ''; }
    Object.keys(navEls).forEach(function (k) { navEls[k].classList.toggle('on', k === page); });
    render();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function modsFor(page) {
    var all = M.list();
    return all.filter(function (m) {
      if (page !== 'All' && page !== 'Settings' && m.category !== page) return false;
      if (state.enabledOnly && !m.enabled) return false;
      if (state.query) {
        var hay = (m.name + ' ' + m.description + ' ' + m.category).toLowerCase();
        return hay.indexOf(state.query) !== -1;
      }
      return true;
    });
  }

  function updateCounts() {
    var all = M.list();
    ['All'].concat(CATEGORIES).forEach(function (c) {
      var list = c === 'All' ? all : all.filter(function (m) { return m.category === c; });
      var on = list.filter(function (m) { return m.enabled; }).length;
      var el = navEls[c] && navEls[c].querySelector('.cnt');
      if (el) el.textContent = on ? on + '/' + list.length : String(list.length);
    });
  }

  function render() {
    if (!root) return;
    updateCounts();
    if (!state.open) return;
    if (state.page === 'Settings') return renderSettings();
    titleEl.textContent = state.query ? 'Search' : state.page;
    var list = modsFor(state.query ? 'All' : state.page);
    subEl.textContent = '  ' + list.length + ' module' + (list.length === 1 ? '' : 's');
    gridEl.className = 'grid' + (cfg('cardStyle') === 'list' ? ' list' : '');
    bodyEl.firstChild !== gridEl && bodyEl.replaceChild(gridEl, bodyEl.firstChild);
    gridEl.textContent = '';
    if (!list.length) {
      gridEl.appendChild(h('div', { class: 'empty', html: state.query ? 'No modules match “' + escapeHtml(state.query) + '”.' : (state.enabledOnly ? 'Nothing enabled here yet.' : 'No modules in this category.') }));
    }
    list.forEach(function (m) { gridEl.appendChild(card(m)); });
    renderDetail();
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function card(m) {
    var c = h('div', { class: 'card' + (m.enabled ? ' en' : '') + (state.selected === m.id ? ' sel' : ''), tabindex: '0', 'data-id': m.id });
    var control;
    if (m.kind === 'action') {
      control = h('button', { class: 'run', text: 'Run', onclick: function (e) { e.stopPropagation(); M.run(m.id); } });
    } else {
      control = h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', 'aria-label': 'Toggle ' + m.name,
        onclick: function (e) { e.stopPropagation(); M.toggle(m.id); } });
    }
    c.appendChild(h('div', { class: 'hd' }, [h('div', { class: 'nm', text: m.name }), control]));
    c.appendChild(h('div', { class: 'ds', text: m.description }));
    var ft = h('div', { class: 'ft' });
    if (m.keybind) ft.appendChild(h('span', { class: 'kbd', text: keyName(m.keybind) + (m.bindMode === 'hold' ? ' (hold)' : '') }));
    if (m.kind === 'action') ft.appendChild(h('span', { class: 'tag act', text: 'Action' }));
    var nset = Object.keys(m.settings).length;
    if (nset) ft.appendChild(h('span', { class: 'tag', text: nset + ' setting' + (nset > 1 ? 's' : '') }));
    if (state.page === 'All' || state.query) ft.appendChild(h('span', { class: 'tag', style: 'margin-left:auto', text: m.category }));
    c.appendChild(ft);
    if (m.error) c.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));
    c.addEventListener('click', function () { select(m.id); });
    c.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') select(m.id);
      if (e.key === ' ') { e.preventDefault(); M.toggle(m.id); }
    });
    return c;
  }

  function select(id) {
    state.selected = state.selected === id ? null : id;
    render();
  }

  function renderDetail() {
    detailEl.textContent = '';
    var m = state.selected && M.get(state.selected);
    bodyEl.classList.toggle('detail', !!m);
    if (!m) return;
    var dp = h('div', { class: 'dp' });
    var ctrl = m.kind === 'action'
      ? h('button', { class: 'run', text: 'Run', onclick: function () { M.run(m.id); } })
      : h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', onclick: function () { M.toggle(m.id); } });
    var closeX = h('button', { class: 'iconbtn', title: 'Close panel', style: 'width:28px;height:28px', onclick: function () { state.selected = null; render(); } });
    closeX.innerHTML = icon('Close', 14);
    dp.appendChild(h('div', { class: 'dp-hd' }, [
      h('div', { style: 'flex:1;min-width:0' }, [h('h3', { text: m.name }), h('p', { text: m.description })]),
      ctrl, closeX
    ]));
    if (m.error) dp.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));

    // keybind section
    var kb = h('div', { class: 'sect' }, [h('h4', { text: 'Keybind' })]);
    kb.appendChild(h('div', { class: 'row' }, [
      h('div', { class: 'lb', html: m.kind === 'action' ? 'Run with key' : 'Toggle with key<small>Backspace clears · Esc cancels</small>' }),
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
        groups[g].forEach(function (s) {
          if (s.showIf && !M.getSetting(m.id, s.showIf)) return;
          sect.appendChild(settingRow(m, s));
        });
        dp.appendChild(sect);
      });
      dp.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: 'Reset settings', onclick: function () { M.resetSettings(m.id); render(); } })
      ]));
    }
    detailEl.appendChild(dp);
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

  function settingRow(m, s) {
    var v = M.getSetting(m.id, s.key);
    var set = function (val) { M.setSetting(m.id, s.key, val); };
    var lb = h('div', { class: 'lb', text: s.label });
    if (s.description) lb.appendChild(h('small', { text: s.description }));
    switch (s.type) {
      case 'toggle':
        return h('div', { class: 'row' }, [lb, h('button', { class: 'sw' + (v ? ' on' : ''), role: 'switch', 'aria-checked': v ? 'true' : 'false', onclick: function () { set(!v); render(); } })]);
      case 'slider':
      case 'number': {
        if (s.type === 'number' && (typeof s.min !== 'number' || typeof s.max !== 'number')) {
          return h('div', { class: 'row' }, [lb, h('input', { class: 'inp', type: 'number', value: v, step: s.step || 'any', onchange: function (e) { set(e.target.value); } })]);
        }
        var valEl = h('span', { class: 'val', text: fmt(v, s) });
        var r = h('input', { type: 'range', min: s.min, max: s.max, step: s.step || 1, value: v });
        var pct = function (x) { r.style.setProperty('--p', ((x - s.min) / (s.max - s.min) * 100) + '%'); };
        pct(v);
        r.addEventListener('input', function () { pct(Number(r.value)); valEl.textContent = fmt(Number(r.value), s); set(r.value); });
        var top = h('div', { class: 'top2' }, [h('span', { text: s.label }), valEl]);
        var col = h('div', { class: 'col' }, [top, r]);
        if (s.description) col.appendChild(h('div', { class: 'hint', text: s.description }));
        return col;
      }
      case 'select': {
        var opts = s.options.map(function (o) { return typeof o === 'object' ? o : { value: o, label: o }; });
        if (opts.length <= 4) {
          var col2 = h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: s.label })]), seg(opts, v, function (val) { set(val); render(); })]);
          if (s.description) col2.appendChild(h('div', { class: 'hint', text: s.description }));
          return col2;
        }
        var sel = h('select', { class: 'inp', onchange: function (e) { set(e.target.value); } }, opts.map(function (o) {
          return h('option', { value: o.value, selected: String(o.value) === String(v), text: o.label });
        }));
        return h('div', { class: 'row' }, [lb, sel]);
      }
      case 'color': {
        var code = h('code', { text: v });
        return h('div', { class: 'row' }, [lb, h('div', { class: 'color' }, [code, h('input', { type: 'color', value: v || '#ffffff', oninput: function (e) { code.textContent = e.target.value; set(e.target.value); } })])]);
      }
      case 'key':
        return h('div', { class: 'row' }, [lb, keyButton(v, set)]);
      case 'button':
        return h('div', { class: 'row' }, [lb, h('button', { class: 'btn', text: s.default || 'Run', onclick: function () { M.clickSettingButton(m.id, s.key); render(); } })]);
      default:
        return h('div', { class: 'row' }, [lb, h('input', { class: 'inp', type: 'text', value: v == null ? '' : v, onchange: function (e) { set(e.target.value); } })]);
    }
  }

  function fmt(v, s) {
    var n = Number(v);
    var step = s.step || 1;
    var dec = step < 1 ? Math.min(3, String(step).split('.')[1].length) : 0;
    return n.toFixed(dec) + (s.unit || '');
  }

  // ---------------------------------------------------------------------------
  // Client settings page
  // ---------------------------------------------------------------------------
  function setMenuKey(code) { if (code) setCfg('menuKey', code); }

  function renderSettings() {
    titleEl.textContent = 'Client Settings';
    subEl.textContent = '';
    bodyEl.classList.remove('detail');
    detailEl.textContent = '';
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

    var presets = [['Violet', '#7c5cff', '#22d3ee'], ['Crimson', '#ff3d6e', '#ff9f43'], ['Emerald', '#10b981', '#a3e635'], ['Ocean', '#3b82f6', '#06b6d4'], ['Gold', '#f59e0b', '#fde047'], ['Mono', '#e5e7eb', '#9ca3af']];
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Theme' }),
      cColor('Accent color', 'accent'),
      cColor('Second accent', 'accent2'),
      h('div', { class: 'btns' }, presets.map(function (p) {
        return h('button', { class: 'btn', style: 'background:linear-gradient(90deg,' + p[1] + ',' + p[2] + ');border:0;color:#fff', text: p[0], onclick: function () { store.client.accent = p[1]; store.client.accent2 = p[2]; M._save(); applyTheme(); render(); } });
      })),
      cSlider('Menu size', 'guiScale', 0.75, 1.25, 0.05, '×'),
      cSlider('Background dim', 'dim', 0, 0.85, 0.05),
      cRow('Glass blur', 'Frosted-glass background', cSw('blur')),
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
      if (state.selected) { state.selected = null; render(); } else setOpen(false);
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
  M.on('modToggled', function (m) { toast(m.name, m.enabled ? 'Enabled' : 'Disabled', m.enabled ? 'on' : 'off'); });
  M.on('notify', function (n) { toast(n.title, n.text, n.kind); });

  M.client = { open: function () { setOpen(true); }, close: function () { setOpen(false); }, render: render, toast: toast, go: go };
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
          html += '<div style="margin-top:4px;border-top:1px solid rgba(255,255,255,.1);padding-top:4px;font-size:11.5px">';
          splits.slice(0, n).forEach(function (s) {
            var d = s.delta === null ? '' : (s.delta <= 0 ? '<span style="color:#3ee08f">' : '<span style="color:#ff6b6b">+') + s.delta.toFixed(2) + '</span>';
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
      color: { type: 'color', label: 'Pressed color', default: '#7c5cff' }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud({ bare: true });
      var keys = {}, built = '';
      function key(code, label, w) {
        var s = ctx.get('size');
        var el = document.createElement('div');
        el.textContent = label;
        el.style.cssText = 'display:grid;place-items:center;width:' + (w || s) + 'px;height:' + s + 'px;border-radius:8px;background:rgba(12,14,22,.62);border:1px solid rgba(255,255,255,.1);font-weight:800;font-size:' + Math.round(s * 0.38) + 'px;transition:background .06s,transform .06s';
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
        Object.keys(keys).forEach(function (code) {
          var on = !!O().keys[code];
          keys[code].forEach(function (el) {
            el.style.background = on ? col : 'rgba(12,14,22,.62)';
            el.style.transform = on ? 'scale(.94)' : 'none';
            el.style.color = on ? '#fff' : 'var(--ovo-hud-text)';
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
            g.strokeStyle = getComputedStyle(M.hudLayer()).getPropertyValue('--ovo-accent') || '#7c5cff'; g.lineWidth = 1.5;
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
          var col = ctx.get('rainbow') ? 'hsl(' + ((t + i * 18) % 360) + ',90%,65%)' : 'var(--ovo-accent)';
          var bar = ctx.get('bars') ? 'border-' + (right ? 'right' : 'left') + ':3px solid ' + col + ';' : '';
          html += '<div style="background:rgba(10,12,20,' + bg + ');' + bar + 'padding:2px 8px;font-weight:700;font-size:13px;color:' + col + ';text-shadow:0 1px 6px rgba(0,0,0,.5)">' + esc(m.name) + '</div>';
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
        hud.body.innerHTML = '<span style="font-weight:900;font-size:15px;background:linear-gradient(90deg,var(--ovo-accent),var(--ovo-accent2));-webkit-background-clip:text;background-clip:text;color:transparent">' + esc(ctx.get('text')) + '</span>' +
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
        hud.body.innerHTML = mode === 'rec' ? '<b style="color:#ff6b6b">● RECORDING</b> <span class="mono">' + rec.length + '</span>' :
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
        hud.body.innerHTML = '<span class="dim">Clips</span> <b class="acc mono">' + count + '</b>' + (inside ? ' <b style="color:#ff6b6b">INSIDE SOLID</b>' : '') +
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
      ctx.on('tick', function () { hud.body.innerHTML = '<span style="font-size:18px;letter-spacing:2px;color:#ff4d6d">' + new Array(Math.max(0, lives) + 1).join('❤') + '<span style="opacity:.25">' + new Array(Math.max(0, ctx.get('lives') - lives) + 1).join('❤') + '</span></span>'; });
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
        hud.body.innerHTML = '<b class="mono" style="font-size:26px;color:' + (left < 5 ? '#ff4d6d' : 'inherit') + '">' + left.toFixed(1) + '</b>';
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
        hud.body.innerHTML = title('ORBS') + (done !== null ? '<b style="color:#3ee08f">Done in ' + fmt(done) + 's</b>' : '<b class="mono">' + orbs.length + '</b> <span class="dim">left · ' + fmt((performance.now() - start) / 1000) + 's</span>') +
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
  /** Furthest gap you can clear while rising `rise` px, after `runup` px of run-up. */
  function reach(rise, runup) {
    var disc = JUMP * JUMP - 2 * G * rise;
    if (disc <= 0) return 0;
    return airDist(takeoff(runup), (JUMP + Math.sqrt(disc)) / G) - 34;
  }
  /** Minimum gap so your head doesn't hit the next solid platform while rising. */
  function headroom(rise, runup) {
    var disc = JUMP * JUMP - 2 * G * (rise + 70);
    if (disc <= 0) return 9999;
    return airDist(takeoff(runup), (JUMP - Math.sqrt(disc)) / G) + 20;
  }

  /**
   * Builds a route of platforms going up.
   * cfg: steps, seed, rise [min,max], width [min,max], gapFactor [min,max] of max reach,
   *      spikeChance, midSpikes, thruChance, wander (how far the tower drifts sideways), gemEvery, checkEvery
   */
  function generate(cfg) {
    var r = rng(cfg.seed), pieces = [], route = [], gems = [];
    var x = -500, y = 0, w = 1000, dir = 1;
    pieces.push({ t: 'solid', x: -500, y: 0, w: 1000, h: 12 });
    route.push({ x: -500, y: 0, w: 1000, dir: 1 });
    for (var i = 0; i < cfg.steps; i++) {
      var rise = cfg.rise[0] + r() * (cfg.rise[1] - cfg.rise[0]);
      var nw = Math.round(cfg.width[0] + r() * (cfg.width[1] - cfg.width[0]));
      var thru = r() < cfg.thruChance;
      if (r() < 0.25 || (dir > 0 && x > cfg.wander) || (dir < 0 && x < -cfg.wander)) dir = -dir;
      var runup = Math.min(w / 2, 400);
      var maxGap = reach(rise, runup);
      var minGap = thru ? 24 : Math.min(maxGap * 0.85, headroom(rise, runup));
      var gap = Math.max(minGap, maxGap * (cfg.gapFactor[0] + r() * (cfg.gapFactor[1] - cfg.gapFactor[0])));
      gap = Math.max(10, Math.min(gap, maxGap));
      route[route.length - 1].out = dir;
      var nx = dir > 0 ? x + w + gap : x - gap - nw;
      var ny = y - rise;
      pieces.push({ t: thru ? 'jumpthrough' : 'solid', x: nx, y: ny, w: nw, h: thru ? 8 : 12 });
      route.push({ x: nx, y: ny, w: nw, i: i + 1, dir: dir });
      if (cfg.gemEvery && (i + 1) % cfg.gemEvery === 0) gems.push({ x: nx + nw / 2, y: ny - 110 });
      x = nx; y = ny; w = nw;
    }
    // Spikes, placed once we know which way you leave each platform:
    //  - on the far edge only when the route turns back (punishes overshooting, never blocks the takeoff)
    //  - in the middle of wide platforms (hop over it) when midSpikes is on
    for (var k = 1; k < route.length - 1; k++) {
      var pl = route[k], come = pl.dir, go = pl.out;
      if (go === -come && pl.w >= 80 && r() < cfg.spikeChance) {
        var fx = come > 0 ? pl.x + pl.w - 16 : pl.x + 16;
        pieces.push({ t: 'spike', x: fx, y: pl.y - 16, w: 32, h: 32 });
      } else if (cfg.midSpikes && go === come && pl.w >= 200 && r() < cfg.spikeChance) {
        pieces.push({ t: 'spike', x: pl.x + pl.w / 2, y: pl.y - 16, w: 32, h: 32 });
      }
    }
    var top = route[route.length - 1];
    route.goal = { x: top.x + top.w / 2, y: top.y - 60 };
    return { pieces: pieces, route: route, gems: gems, goal: route.goal, height: -top.y, checkEvery: cfg.checkEvery };
  }

  var MAPS = {
    'map-sky-stairs': { name: 'Only Up: Sky Stairs', diff: 'Easy', color: '#3ee08f',
      desc: 'A gentle zig-zag staircase into the clouds. Wide platforms, no spikes.',
      cfg: { seed: 1101, steps: 40, rise: [70, 95], width: [150, 230], gapFactor: [0.3, 0.55], spikeChance: 0, midSpikes: false, thruChance: 0.35, wander: 500, gemEvery: 5, checkEvery: 10 } },
    'map-spike-spire': { name: 'Only Up: Spike Spire', diff: 'Medium', color: '#ffd166',
      desc: 'Narrower ledges with spikes guarding the edges. Watch your landings.',
      cfg: { seed: 2207, steps: 55, rise: [80, 108], width: [90, 210], gapFactor: [0.45, 0.7], spikeChance: 0.6, midSpikes: false, thruChance: 0.2, wander: 650, gemEvery: 6, checkEvery: 12 } },
    'map-floating-isles': { name: 'Only Up: Floating Isles', diff: 'Hard', color: '#ff9f43',
      desc: 'Tiny floating islands with big gaps between them. One slip and you fall a long way.',
      cfg: { seed: 3313, steps: 65, rise: [85, 115], width: [48, 120], gapFactor: [0.58, 0.8], spikeChance: 0.5, midSpikes: false, thruChance: 0.3, wander: 800, gemEvery: 8, checkEvery: 15 } },
    'map-chaos-tower': { name: 'Only Up: Chaos Tower', diff: 'Expert', color: '#ff4d6d',
      desc: 'Pixel-tight jumps, near-max heights and spike traps. Only for the best.',
      cfg: { seed: 4421, steps: 80, rise: [92, 118], width: [40, 240], gapFactor: [0.68, 0.88], spikeChance: 0.6, midSpikes: true, thruChance: 0.15, wander: 900, gemEvery: 10, checkEvery: 20 } }
  };
  Object.keys(MAPS).forEach(function (id) { MAPS[id].data = generate(MAPS[id].cfg); });

  // --- runtime ------------------------------------------------------------------------
  var active = null, hudEl = null;
  var CLEAR = ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid', 'jumpthrough', 'spike', 'spike2', 'rocket', 'rocketlauncher', 'coin', 'jumpboost', 'portal', 'gravityzone',
    'buttontrigger', 'triggerarea', 'noentry', 'cameratrigger', 'movearea', 'decor', 'decor2', 'layoutnumber', 'layoutsubtitle', 'bgparticles'];

  function store() { var s = M._store.data; s.maps = s.maps || { best: {}, won: {} }; return s.maps; }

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

  function build() {
    if (!active) return;
    var o = O(), p = o.player();
    if (!p || o.layoutName() !== HOST) return;
    // OvO kills you above the top edge of a level, so make the level tall enough
    // and build the tower inside it, starting near the bottom.
    var L = o.rt().running_layout, d = active.map.data;
    if (!active.saved) active.saved = { w: L.width, h: L.height };
    L.width = Math.max(active.saved.w, 2 * (active.map.cfg.wander + 1800));
    L.height = Math.round(d.height + 2400);
    active.origin = { x: Math.round(L.width / 2), y: Math.round(d.height + 800) };
    var ox = active.origin.x, oy = active.origin.y;
    clearLevel(p);
    var spawned = 0;
    active.map.data.pieces.forEach(function (pc) {
      var inst = o.spawn(pc.t, ox + pc.x, oy + pc.y, pc.t === 'spike' ? 32 : pc.w, pc.h, 0);
      if (inst) spawned++;
    });
    L.unbounded_scrolling = true;
    var spot = active.checkpoint || { x: 0, y: 0 };
    o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
    var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    active.built = spawned;
  }

  function start(id) {
    var o = O(), keepSaved = active && active.saved;
    active = { id: id, map: MAPS[id], t0: performance.now(), checkpoint: null, saved: keepSaved || null, gems: MAPS[id].data.gems.map(function (g) { return { x: g.x, y: g.y, got: false }; }), maxH: 0, won: false, origin: null };
    ensureHud();
    if (o.layoutName() === HOST) { o.restart(); } else o.goTo(HOST);
    M.notify(active.map.name, 'Climb to the top!', 'info');
  }
  function stop() {
    var rt = O().rt();
    if (active && active.saved && rt && rt.running_layout && rt.running_layout.name === HOST) { rt.running_layout.width = active.saved.w; rt.running_layout.height = active.saved.h; }
    active = null; if (hudEl) hudEl.style.display = 'none';
  }

  var pendingRestore = null;
  M.on('levelStart', function (name) {
    if (!active) {
      if (pendingRestore && name === HOST) { var L0 = O().rt().running_layout; L0.width = pendingRestore.w; L0.height = pendingRestore.h; pendingRestore = null; }
      return;
    }
    if (name !== HOST) { pendingRestore = active.saved || null; stop(); return; }
    setTimeout(build, 60);
  });

  // progress, checkpoints, gems, win, void rescue
  function tickMap() {
    if (!active || !active.origin || O().layoutName() !== HOST) return;
    var o = O(), p = o.player(); if (!p) return;
    var ox = active.origin.x, oy = active.origin.y, lx = p.x - ox, ly = p.y + p.height / 2 - oy;
    var h = Math.max(0, -ly);
    active.maxH = Math.max(active.maxH, h);
    var data = active.map.data;
    if (o.onFloor() && data.checkEvery) {
      for (var i = 0; i < data.route.length; i++) {
        var r = data.route[i];
        if (r.i && r.i % data.checkEvery === 0 && Math.abs(ly - r.y) < 6 && lx > r.x - 4 && lx < r.x + r.w + 4) {
          if (!active.checkpoint || active.checkpoint.i !== r.i) { active.checkpoint = { x: r.x + r.w / 2, y: r.y, i: r.i }; F().textAtPlayer('CHECKPOINT', { color: '#22d3ee', size: 18 }); F().sfx.blip(); }
        }
      }
    }
    active.gems.forEach(function (g) {
      if (!g.got && Math.abs(lx - g.x) < 40 && Math.abs(ly - p.height / 2 - g.y) < 50) { g.got = true; F().burst(ox + g.x, oy + g.y, { count: 22, colors: ['#b388ff', '#fff', '#22d3ee'], speed: 220, gravity: 0, life: 0.6 }); F().sfx.coin(); }
    });
    if (!active.won && Math.abs(lx - data.goal.x) < 70 && Math.abs(ly - data.goal.y) < 90) {
      active.won = true;
      var t = (performance.now() - active.t0) / 1000, s = store(), prev = s.best[active.id];
      if (!prev || t < prev) s.best[active.id] = t;
      s.won[active.id] = true; M._save();
      F().sfx.win(); F().shake(6);
      for (var k = 0; k < 6; k++) (function (k) { setTimeout(function () { F().burst(innerWidth * (0.2 + Math.random() * 0.6), innerHeight * (0.2 + Math.random() * 0.3), { screen: true, count: 70, color: 'rainbow', speed: 330, gravity: 160, drag: 1.2, life: 1.3 }); }, k * 250); })(k);
      M.notify(active.map.name, 'Reached the top in ' + t.toFixed(2) + 's' + (!prev || t < prev ? ' · NEW BEST' : ''), 'on');
    }
    // fell off the sides into the void: back to checkpoint or start
    if (ly > 900) {
      var spot = active.checkpoint || { x: 0, y: 0 };
      o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
      var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    }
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
    var d = active.map.data, o = O(), p = o.player();
    var h = p && active.origin ? Math.max(0, active.origin.y - (p.y + p.height / 2)) : 0;
    var pct = Math.min(100, h / d.height * 100), best = store().best[active.id];
    var t = active.won ? '<b style="color:#3ee08f">TOP!</b>' : ((performance.now() - active.t0) / 1000).toFixed(1) + 's';
    var gems = active.gems.filter(function (g) { return g.got; }).length;
    hudEl.querySelector('.b').innerHTML =
      '<div style="display:flex;gap:10px;align-items:baseline"><b style="color:' + active.map.color + '">' + active.map.name + '</b><span class="dim">' + active.map.diff + '</span></div>' +
      '<div style="margin:5px 0 3px;width:220px;height:7px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden"><div style="height:100%;width:' + pct.toFixed(1) + '%;background:linear-gradient(90deg,var(--ovo-accent),var(--ovo-accent2))"></div></div>' +
      '<span class="mono">' + Math.round(h / 10) + 'm</span> <span class="dim">/ ' + Math.round(d.height / 10) + 'm · best height ' + Math.round(active.maxH / 10) + 'm</span><br>' +
      '<span class="mono">' + t + '</span> <span class="dim">· PB ' + (best ? best.toFixed(2) + 's' : '--') + ' · 💎 ' + gems + '/' + active.gems.length + (active.checkpoint ? ' · ⚑ ' + active.checkpoint.i : '') + '</span>';
  }

  function hookMap() {
    O().onAfterTick(tickMap);
    O().onDraw(function (g, info) {
      if (!active || !active.origin || !info.player || O().layoutName() !== HOST) return;
      var o = O(), L = info.player.layer, ox = active.origin.x, oy = active.origin.y, d = active.map.data, t = performance.now() / 1000;
      // goal
      var gs = o.toScreen(L, ox + d.goal.x, oy + d.goal.y);
      if (gs) {
        var gr = g.createRadialGradient(gs.x, gs.y, 4, gs.x, gs.y, 70);
        gr.addColorStop(0, 'rgba(255,215,90,.9)'); gr.addColorStop(1, 'rgba(255,215,90,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(gs.x, gs.y, 70, 0, 6.283); g.fill();
        g.font = '44px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.fillText('🏆', gs.x, gs.y + 14 + Math.sin(t * 2) * 5);
      }
      // checkpoints
      if (d.checkEvery) d.route.forEach(function (r) {
        if (!r.i || r.i % d.checkEvery) return;
        var s = o.toScreen(L, ox + r.x + r.w / 2, oy + r.y); if (!s) return;
        var on = active.checkpoint && active.checkpoint.i >= r.i;
        g.strokeStyle = on ? '#22d3ee' : 'rgba(255,255,255,.6)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 40); g.stroke();
        g.fillStyle = on ? '#22d3ee' : 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(s.x, s.y - 40); g.lineTo(s.x + 20, s.y - 33); g.lineTo(s.x, s.y - 26); g.fill();
      });
      // gems
      active.gems.forEach(function (gm, i) {
        if (gm.got) return;
        var s = o.toScreen(L, ox + gm.x, oy + gm.y + Math.sin(t * 3 + i) * 5); if (!s) return;
        g.save(); g.translate(s.x, s.y); g.rotate(Math.PI / 4);
        g.fillStyle = '#b388ff'; g.shadowColor = '#b388ff'; g.shadowBlur = 14; g.fillRect(-8, -8, 16, 16);
        g.restore();
      });
      renderHud();
    }, 1);
  }
  hookMap();

  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id];
    M.register({
      id: id, name: m.name, category: CAT, kind: 'action',
      description: m.diff + ' · ' + Math.round(m.data.height / 10) + 'm tall · ' + m.cfg.steps + ' jumps. ' + m.desc,
      onRun: function () { start(id); }
    });
  });

  M.register({
    id: 'map-leave', name: 'Leave Map', category: CAT, kind: 'action',
    description: 'Stop the current map and reload the normal level.',
    onRun: function (ctx) {
      if (!active) return ctx.notify('No map running', 'error');
      stop(); O().restart();
    }
  });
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
