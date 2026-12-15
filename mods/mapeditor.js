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
