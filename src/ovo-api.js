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
