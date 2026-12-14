// ==UserScript==
// @name         OvO Mod Loader
// @namespace    https://github.com/cam928822-droid/ovo-mod-loader
// @updateURL    https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @downloadURL  https://raw.githubusercontent.com/cam928822-droid/ovo-mod-loader/main/userscript/ovo-mod-loader.user.js
// @version      0.1.0
// @description  Mod menu and mod loader for OvO. Press ` in game to open it.
// @author       cam928822-droid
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
 * Exposes window.OvOMods: register mods, toggle them, store their settings,
 * and give them a tick loop plus helpers for the game page.
 * MIT License
 */
(function (global) {
  'use strict';

  if (global.OvOMods) return; // already loaded on this page

  var LOADER_VERSION = '0.1.0';
  var STORE_KEY = 'ovoModLoader:v1';

  // ---------------------------------------------------------------------------
  // Saved settings (localStorage)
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
  store.enabled = store.enabled || {};   // { modId: true/false }
  store.settings = store.settings || {}; // { modId: { key: value } }
  store.extraMods = store.extraMods || []; // [ "https://.../my-mod.js" ]
  store.menu = store.menu || {};         // menu position etc.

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

  // ---------------------------------------------------------------------------
  // Game helpers
  // ---------------------------------------------------------------------------
  var game = {
    /** Version id picked in the launcher (e.g. "1.4.5"), or null outside the launcher. */
    get version() { return global.__OVO_VERSION__ || null; },

    /** The main game canvas, if there is one. */
    getCanvas: function () {
      var canvases = document.querySelectorAll('canvas');
      var best = null;
      for (var i = 0; i < canvases.length; i++) {
        var c = canvases[i];
        if (c.closest && c.closest('#ovo-mod-menu-host')) continue;
        if (!best || c.width * c.height > best.width * best.height) best = c;
      }
      return best;
    },

    /**
     * Best-effort access to the Construct engine runtime that OvO runs on.
     * Returns null when it can't be reached (different builds expose it
     * differently, and some don't expose it at all).
     */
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
  // Mods
  // ---------------------------------------------------------------------------
  var mods = {};   // id -> mod record
  var order = [];  // registration order

  var SETTING_TYPES = ['toggle', 'number', 'slider', 'text', 'select', 'color', 'key'];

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
        min: d.min, max: d.max, step: d.step,
        options: d.options || [],
        description: d.description || ''
      };
    });
    return out;
  }

  function makeContext(mod) {
    var offs = [];
    var ctx = {
      id: mod.id,
      game: game,
      log: function () {
        var a = Array.prototype.slice.call(arguments);
        console.log.apply(console, ['[' + mod.name + ']'].concat(a));
      },
      get: function (key) { return getSetting(mod.id, key); },
      set: function (key, value) { setSetting(mod.id, key, value); },
      /** Like OvOMods.on, but removed automatically when the mod is turned off. */
      on: function (name, fn) { var off = on(name, fn); offs.push(off); return off; },
      /** Adds an element to the page that is removed when the mod is turned off. */
      addElement: function (el, parent) {
        (parent || document.body).appendChild(el);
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
      return mods[def.id];
    }

    var mod = {
      id: def.id,
      name: def.name || def.id,
      description: def.description || '',
      author: def.author || '',
      version: def.version || '',
      versions: def.versions || null, // game versions this mod supports, null = all
      settings: normalizeSettings(def.settings),
      enabled: false,
      def: def,
      ctx: null,
      error: null
    };
    mods[mod.id] = mod;
    order.push(mod.id);

    emit('modRegistered', publicInfo(mod));

    var shouldEnable = store.enabled.hasOwnProperty(mod.id)
      ? store.enabled[mod.id]
      : !!def.enabledByDefault;
    if (shouldEnable) enable(mod.id, { silentSave: true });

    return publicInfo(mod);
  }

  function supportsCurrentVersion(mod) {
    if (!mod.versions || !game.version) return true;
    return mod.versions.indexOf(game.version) !== -1;
  }

  function enable(id, opts) {
    var mod = mods[id];
    if (!mod || mod.enabled) return false;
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
    if (!(opts && opts.silentSave)) { store.enabled[id] = mod.enabled; save(); }
    emit('modChanged', publicInfo(mod));
    return mod.enabled;
  }

  function disable(id) {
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
    return true;
  }

  function toggle(id) {
    var mod = mods[id];
    if (!mod) return false;
    return mod.enabled ? (disable(id), false) : enable(id);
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

  function publicInfo(mod) {
    return {
      id: mod.id, name: mod.name, description: mod.description, author: mod.author,
      version: mod.version, versions: mod.versions, enabled: mod.enabled, error: mod.error,
      settings: mod.settings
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
    isEnabled: function (id) { return !!(mods[id] && mods[id].enabled); },
    list: list,
    getSetting: getSetting,
    setSetting: setSetting,
    resetSettings: resetSettings,
    on: on,
    emit: emit,
    game: game,
    loadModFromUrl: loadModFromUrl,
    forgetModUrl: forgetModUrl,
    get extraMods() { return store.extraMods.slice(); },
    _store: store,
    _save: save
  };

  emit('ready');
  console.log('%c[OvOMods] mod loader ' + LOADER_VERSION + ' ready', 'color:#7cf');
})(window);

})();

// ----- src/menu.js -----
;(function(){
/*!
 * OvO Mod Loader - mod menu
 * In-game panel for turning mods on/off and changing their settings.
 * Open/close with the ` key (top-left, under Esc) or the floating "Mods" button.
 * MIT License
 */
(function (global) {
  'use strict';

  var M = global.OvOMods;
  if (!M) { console.error('[OvOMods] menu.js needs ovo-mods.js to load first'); return; }
  if (global.__ovoModMenuLoaded) return;
  global.__ovoModMenuLoaded = true;

  var store = M._store;
  var HOTKEY = 'Backquote';

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.fab{position:fixed;right:12px;bottom:12px;z-index:2147483646;background:#151a22;color:#e9eef5;border:1px solid #2f3a4a;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer;opacity:.75;transition:opacity .15s}',
    '.fab:hover{opacity:1}',
    '.fab.hidden{display:none}',
    '.panel{position:fixed;z-index:2147483647;width:340px;max-height:min(560px,calc(100vh - 24px));display:flex;flex-direction:column;background:#11151c;color:#e9eef5;border:1px solid #2f3a4a;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.5);font-size:13px;overflow:hidden}',
    '.panel[hidden]{display:none}',
    '.head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#18202b;cursor:move;user-select:none;border-bottom:1px solid #2f3a4a}',
    '.title{font-weight:700;font-size:14px;flex:1}',
    '.sub{color:#8b98a9;font-size:11px;font-weight:500}',
    '.x{background:none;border:0;color:#8b98a9;font-size:18px;cursor:pointer;line-height:1;padding:2px 6px;border-radius:6px}',
    '.x:hover{background:#243040;color:#fff}',
    '.search{margin:10px 12px 6px;padding:7px 10px;border-radius:8px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:13px;outline:none}',
    '.search:focus{border-color:#4a90e2}',
    '.list{overflow:auto;padding:4px 8px 8px;flex:1}',
    '.empty{color:#8b98a9;padding:16px 8px;text-align:center;line-height:1.5}',
    '.mod{border:1px solid #222b38;border-radius:10px;margin:6px 4px;background:#151b24}',
    '.row{display:flex;align-items:center;gap:10px;padding:9px 10px}',
    '.info{flex:1;min-width:0;cursor:pointer}',
    '.name{font-weight:600}',
    '.desc{color:#8b98a9;font-size:12px;margin-top:2px;line-height:1.35}',
    '.err{color:#ff8a80;font-size:12px;margin-top:3px}',
    '.switch{position:relative;width:38px;height:22px;flex:none}',
    '.switch input{opacity:0;width:0;height:0;position:absolute}',
    '.track{position:absolute;inset:0;background:#2a3442;border-radius:999px;cursor:pointer;transition:background .15s}',
    '.track:after{content:"";position:absolute;width:16px;height:16px;left:3px;top:3px;background:#fff;border-radius:50%;transition:transform .15s}',
    '.switch input:checked + .track{background:#3fb950}',
    '.switch input:checked + .track:after{transform:translateX(16px)}',
    '.switch input:focus-visible + .track{outline:2px solid #4a90e2;outline-offset:2px}',
    '.settings{border-top:1px solid #222b38;padding:8px 10px 10px;display:grid;gap:8px}',
    '.settings[hidden]{display:none}',
    '.field{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}',
    '.field label{color:#c4cdd8}',
    '.field input[type=text],.field input[type=number],.field select{width:130px;padding:5px 7px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px}',
    '.field input[type=range]{width:130px}',
    '.field input[type=color]{width:44px;height:26px;border:0;background:none;padding:0}',
    '.keybtn{width:130px;padding:5px 7px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px;cursor:pointer}',
    '.keybtn.listening{border-color:#4a90e2;color:#7cb8ff}',
    '.small{background:none;border:1px solid #2f3a4a;color:#c4cdd8;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;justify-self:start}',
    '.small:hover{background:#1e2733}',
    '.foot{border-top:1px solid #2f3a4a;padding:10px 12px;display:grid;gap:6px;background:#141a22}',
    '.addrow{display:flex;gap:6px}',
    '.addrow input{flex:1;padding:6px 8px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px;min-width:0}',
    '.btn{background:#2563eb;border:0;color:#fff;border-radius:6px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer}',
    '.btn:hover{background:#1d4ed8}',
    '.msg{font-size:11px;color:#8b98a9;min-height:14px}',
    '.msg.bad{color:#ff8a80}',
    '.extra{display:flex;align-items:center;gap:6px;font-size:11px;color:#8b98a9}',
    '.extra span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.hint{font-size:11px;color:#6b7788}',
    'kbd{background:#222b38;border-radius:4px;padding:0 5px;font-size:11px}'
  ].join('');

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function build() {
    var host = el('div', { id: 'ovo-mod-menu-host' });
    var root = host.attachShadow({ mode: 'open' });
    root.appendChild(el('style', { text: CSS }));

    var fab = el('button', { class: 'fab', title: 'Open mod menu (` key)', text: '⚙ Mods' });
    var panel = el('div', { class: 'panel', hidden: true, role: 'dialog', 'aria-label': 'OvO mod menu' });

    var head = el('div', { class: 'head' }, [
      el('div', { class: 'title' }, ['OvO Mods ', el('span', { class: 'sub', text: 'v' + M.version + (M.game.version ? ' · OvO ' + M.game.version : '') })]),
      el('button', { class: 'x', title: 'Close', text: '×', onclick: function () { setOpen(false); } })
    ]);
    var search = el('input', { class: 'search', type: 'text', placeholder: 'Search mods…' });
    var listEl = el('div', { class: 'list' });

    var urlInput = el('input', { type: 'text', placeholder: 'Mod URL (https://…/my-mod.js)' });
    var msg = el('div', { class: 'msg' });
    var extraEl = el('div');
    var foot = el('div', { class: 'foot' }, [
      el('div', { class: 'addrow' }, [urlInput, el('button', { class: 'btn', text: 'Add', onclick: addByUrl })]),
      msg,
      extraEl,
      el('div', { class: 'hint' }, ['Press ', el('kbd', { text: '`' }), ' to open or close this menu.'])
    ]);

    panel.appendChild(head);
    panel.appendChild(search);
    panel.appendChild(listEl);
    panel.appendChild(foot);
    root.appendChild(fab);
    root.appendChild(panel);

    // --- position + dragging (remembered) -----------------------------------
    var pos = store.menu.pos || { x: 16, y: 16 };
    function applyPos() {
      var maxX = Math.max(0, global.innerWidth - 340 - 8);
      var maxY = Math.max(0, global.innerHeight - 120);
      pos.x = Math.min(Math.max(8, pos.x), maxX);
      pos.y = Math.min(Math.max(8, pos.y), maxY);
      panel.style.left = pos.x + 'px';
      panel.style.top = pos.y + 'px';
    }
    applyPos();
    global.addEventListener('resize', applyPos);
    var drag = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      drag = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', function (e) {
      if (!drag) return;
      pos.x = e.clientX - drag.dx; pos.y = e.clientY - drag.dy; applyPos();
    });
    head.addEventListener('pointerup', function () {
      if (!drag) return;
      drag = null; store.menu.pos = pos; M._save();
    });

    // --- open / close --------------------------------------------------------
    function setOpen(open) {
      panel.hidden = !open;
      fab.classList.toggle('hidden', open);
      if (open) { render(); setTimeout(function () { search.focus(); }, 0); }
      else if (root.activeElement) root.activeElement.blur();
    }
    fab.addEventListener('click', function () { setOpen(true); });

    var listeningKeyBtn = null;
    global.addEventListener('keydown', function (e) {
      if (listeningKeyBtn) return;
      if (e.code === HOTKEY && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        setOpen(panel.hidden);
      } else if (e.code === 'Escape' && !panel.hidden) {
        setOpen(false);
      }
    }, true);

    // Keep keys typed into the menu from reaching the game.
    ['keydown', 'keyup', 'keypress'].forEach(function (type) {
      panel.addEventListener(type, function (e) {
        if (e.code === HOTKEY && type === 'keydown') return;
        e.stopPropagation();
      });
    });

    search.addEventListener('input', render);

    // --- rendering -------------------------------------------------------------
    var expanded = {};

    function settingField(mod, s) {
      var value = M.getSetting(mod.id, s.key);
      var input;
      var set = function (v) { M.setSetting(mod.id, s.key, v); };
      switch (s.type) {
        case 'toggle':
          input = el('label', { class: 'switch' }, [
            el('input', { type: 'checkbox', checked: value ? 'checked' : null, onchange: function (e) { set(e.target.checked); } }),
            el('span', { class: 'track' })
          ]);
          break;
        case 'slider':
          input = el('input', { type: 'range', min: s.min, max: s.max, step: s.step || 1, value: value, title: String(value),
            oninput: function (e) { e.target.title = e.target.value; set(e.target.value); } });
          break;
        case 'number':
          input = el('input', { type: 'number', min: s.min, max: s.max, step: s.step || 'any', value: value,
            onchange: function (e) { set(e.target.value); e.target.value = M.getSetting(mod.id, s.key); } });
          break;
        case 'select':
          input = el('select', { onchange: function (e) { set(e.target.value); } },
            s.options.map(function (o) {
              var ov = typeof o === 'object' ? o.value : o;
              var ol = typeof o === 'object' ? o.label : o;
              return el('option', { value: ov, selected: String(ov) === String(value) ? 'selected' : null, text: ol });
            }));
          break;
        case 'color':
          input = el('input', { type: 'color', value: value || '#ffffff', oninput: function (e) { set(e.target.value); } });
          break;
        case 'key':
          input = el('button', { class: 'keybtn', text: value || 'None', onclick: function (e) {
            var btn = e.currentTarget;
            btn.textContent = 'Press a key…'; btn.classList.add('listening');
            listeningKeyBtn = btn;
            var handler = function (ev) {
              ev.preventDefault(); ev.stopPropagation();
              global.removeEventListener('keydown', handler, true);
              listeningKeyBtn = null;
              var code = ev.code === 'Escape' ? (value || '') : ev.code;
              set(code); btn.textContent = code || 'None'; btn.classList.remove('listening');
            };
            global.addEventListener('keydown', handler, true);
          } });
          break;
        default:
          input = el('input', { type: 'text', value: value == null ? '' : value, onchange: function (e) { set(e.target.value); } });
      }
      return el('div', { class: 'field', title: s.description }, [el('label', { text: s.label }), input]);
    }

    function render() {
      if (panel.hidden) return;
      var q = search.value.trim().toLowerCase();
      var all = M.list();
      var shown = all.filter(function (m) {
        return !q || (m.name + ' ' + m.description + ' ' + m.author).toLowerCase().indexOf(q) !== -1;
      });
      listEl.textContent = '';
      if (!all.length) {
        listEl.appendChild(el('div', { class: 'empty' }, ['No mods loaded yet.', el('br'), 'Add one by URL below, or put mod files in the ', el('kbd', { text: 'mods/' }), ' folder.']));
      } else if (!shown.length) {
        listEl.appendChild(el('div', { class: 'empty', text: 'No mods match "' + q + '".' }));
      }
      shown.forEach(function (mod) {
        var keys = Object.keys(mod.settings);
        var toggle = el('label', { class: 'switch', title: mod.enabled ? 'Turn off' : 'Turn on' }, [
          el('input', { type: 'checkbox', 'aria-label': 'Enable ' + mod.name, checked: mod.enabled ? 'checked' : null,
            onchange: function (e) { if (e.target.checked) M.enable(mod.id); else M.disable(mod.id); } }),
          el('span', { class: 'track' })
        ]);
        var info = el('div', { class: 'info', onclick: function () { expanded[mod.id] = !expanded[mod.id]; render(); } }, [
          el('div', { class: 'name', text: mod.name + (mod.version ? '  ' : '') }, mod.version ? [el('span', { class: 'sub', text: 'v' + mod.version })] : []),
          mod.description ? el('div', { class: 'desc', text: mod.description }) : null,
          mod.error ? el('div', { class: 'err', text: '⚠ ' + mod.error }) : null,
          keys.length ? el('div', { class: 'desc', text: (expanded[mod.id] ? '▾ ' : '▸ ') + keys.length + ' setting' + (keys.length > 1 ? 's' : '') }) : null
        ]);
        var box = el('div', { class: 'mod' }, [el('div', { class: 'row' }, [info, toggle])]);
        if (keys.length) {
          var settings = el('div', { class: 'settings', hidden: expanded[mod.id] ? null : true },
            keys.map(function (k) { return settingField(mod, mod.settings[k]); }));
          settings.appendChild(el('button', { class: 'small', text: 'Reset to defaults', onclick: function () { M.resetSettings(mod.id); render(); } }));
          box.appendChild(settings);
        }
        listEl.appendChild(box);
      });

      extraEl.textContent = '';
      M.extraMods.forEach(function (url) {
        extraEl.appendChild(el('div', { class: 'extra' }, [
          el('span', { text: url, title: url }),
          el('button', { class: 'small', text: 'Remove', title: 'Stop loading this mod (takes effect after reload)',
            onclick: function () { M.forgetModUrl(url); setMsg('Removed. Reload the game to unload it.'); render(); } })
        ]));
      });
    }

    function setMsg(text, bad) { msg.textContent = text; msg.className = 'msg' + (bad ? ' bad' : ''); }

    function addByUrl() {
      var url = urlInput.value.trim();
      if (!url) return;
      if (!/^(https?:)?\/\//i.test(url) && !/^[\w./-]+\.js$/i.test(url)) { setMsg('That does not look like a .js link.', true); return; }
      if (M.extraMods.indexOf(url) !== -1) { setMsg('That mod is already added.', true); return; }
      setMsg('Loading…');
      M.loadModFromUrl(url, { remember: true }).then(function () {
        urlInput.value = ''; setMsg('Added! It will load every time.'); render();
      }, function (err) { setMsg(err.message, true); });
    }
    urlInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') addByUrl(); });

    M.on('modRegistered', render);
    M.on('modChanged', render);

    (document.body || document.documentElement).appendChild(host);
    M.menu = { open: function () { setOpen(true); }, close: function () { setOpen(false); }, render: render };
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})(window);

})();

// ----- mods/fps-counter.js -----
;(function(){
// Example mod: a small FPS counter in the corner of the screen.
// Copy this file to start your own mod, then add it to mods/mods.json.
OvOMods.register({
  id: 'fps-counter',
  name: 'FPS Counter',
  description: 'Shows frames per second in a corner of the screen.',
  author: 'OvO Mod Loader',
  version: '1.0.0',

  settings: {
    corner: { type: 'select', label: 'Corner', default: 'top-right',
      options: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] },
    color: { type: 'color', label: 'Text color', default: '#7cff8a' },
    size: { type: 'slider', label: 'Text size', default: 14, min: 10, max: 32 }
  },

  onEnable(ctx) {
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;z-index:2147483640;padding:3px 7px;border-radius:6px;' +
      'background:rgba(0,0,0,.55);font:600 14px ui-monospace,Consolas,monospace;pointer-events:none';
    ctx.addElement(box); // removed for you when the mod is turned off
    ctx.box = box;
    ctx.frames = 0;
    ctx.elapsed = 0;
    box.textContent = '-- FPS';
    this.applyStyle(ctx);
  },

  onTick(ctx, dt) {
    ctx.frames++;
    ctx.elapsed += dt;
    if (ctx.elapsed >= 0.5) {
      ctx.box.textContent = Math.round(ctx.frames / ctx.elapsed) + ' FPS';
      ctx.frames = 0;
      ctx.elapsed = 0;
    }
  },

  onSettingChange(ctx) {
    this.applyStyle(ctx);
  },

  applyStyle(ctx) {
    const s = ctx.box.style;
    const corner = ctx.get('corner');
    s.top = corner.startsWith('top') ? '8px' : '';
    s.bottom = corner.startsWith('bottom') ? '8px' : '';
    s.left = corner.endsWith('left') ? '8px' : '';
    s.right = corner.endsWith('right') ? '8px' : '';
    s.color = ctx.get('color');
    s.fontSize = ctx.get('size') + 'px';
  }
});

})();

;(function(){
  var M = window.OvOMods;
  if (!M) return;
  M.extraMods.forEach(function (u) { M.loadModFromUrl(u).catch(function (e) { console.warn(e); }); });
})();
