/*!
 * OvO Mod Loader - core
 * window.OvOMods: register modules, toggle them, keybinds, saved settings,
 * HUD elements, a tick loop, and helpers for the game page.
 * MIT License
 */
(function (global) {
  'use strict';

  if (global.OvOMods) return; // already loaded on this page

  var LOADER_VERSION = '0.4.1';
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
