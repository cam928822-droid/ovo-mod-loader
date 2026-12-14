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
