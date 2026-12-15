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
    barName = el('div', 'font-size:12px;font-weight:700;color:#eef1ff;background:rgba(12,14,22,.62);padding:2px 10px;border-radius:99px;transition:opacity .6s;opacity:0');
    var row = el('div', 'display:flex;gap:6px;pointer-events:none');
    barSlots = [];
    for (var i = 0; i < SLOTS; i++) {
      (function (i) {
        var s = el('div', 'position:relative;width:50px;height:50px;border-radius:10px;background:rgba(12,14,22,.62);border:2px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:26px;pointer-events:auto;cursor:pointer;overflow:hidden;backdrop-filter:blur(8px)');
        s.setAttribute('data-ovo-ui', '');
        var icon = el('span', 'line-height:1;pointer-events:none;display:inline-flex');
        var num = el('span', 'position:absolute;left:4px;top:1px;font-size:10px;font-weight:700;color:#eef1ff;opacity:.6;pointer-events:none', String(i + 1));
        var cdv = el('div', 'position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.55);pointer-events:none');
        var meter = el('div', 'position:absolute;left:4px;right:4px;bottom:3px;height:4px;border-radius:2px;background:#22d3ee;display:none;pointer-events:none');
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
        s.root.style.borderColor = sel ? '#7c5cff' : 'rgba(255,255,255,.12)';
        s.root.style.boxShadow = sel ? '0 0 14px rgba(124,92,255,.7)' : 'none';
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
      if (def && def.meter) { var m = Math.max(0, Math.min(1, def.meter(A))); s.meter.style.display = m < 0.999 ? 'block' : 'none'; s.meter.style.width = (m * 100 * 0.84) + '%'; s.meter.style.background = m < 0.25 ? '#ff5252' : '#22d3ee'; }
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
          class: 'listrow', style: 'cursor:pointer;align-items:center;gap:10px' + (cur >= 0 ? ';outline:1px solid #7c5cff' : ''), title: 'Put ' + def.name + ' in slot ' + (pageSlot + 1),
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
