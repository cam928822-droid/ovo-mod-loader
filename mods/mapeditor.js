// OvO Client - Map editor: build your own maps inside OvO, test them, share them as a code
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Maps';
  var FIXED = { w: 24000, h: 20000, ox: 12000, oy: 14000 };
  var TOOLS = [
    ['move', '✋', 'Move / resize', '1'], ['platform', '▬', 'Platform', '2'], ['thin', '┄', 'Thin platform (jump up through it)', '3'], ['spike', '▲', 'Spike', '4'],
    ['checkpoint', '⚑', 'Checkpoint (click a platform)', '5'], ['gem', '💎', 'Gem', '6'], ['start', '🟢', 'Move the start here', '7'], ['goal', '🏆', 'Goal', '8'], ['erase', '🧽', 'Erase', '9']
  ];

  var ed = null; // editor state while open
  function snap(v) { var g = ed.grid; return Math.round(v / g) * g; }
  function snapDown(v) { var g = ed.grid; return Math.floor(v / g) * g; }

  // ---------------------------------------------------------------------------
  // Open / close
  // ---------------------------------------------------------------------------
  function open(def) {
    if (M.maps.active()) M.maps.stop(false);
    var d = def ? JSON.parse(JSON.stringify(def)) : { name: 'My map', pieces: [{ t: 'solid', x: -160, y: 0, w: 320, h: 12 }], goal: { x: 0, y: -260 }, gems: [], checkpoints: [] };
    d.pieces = d.pieces || []; d.gems = d.gems || []; d.checkpoints = d.checkpoints || [];
    if (ed) { ed.def = d; } else ed = { def: d, tool: 'platform', grid: 16, zoom: 1, cam: null, undo: [], drag: null, sel: null, staged: null, offs: [] };
    if (def && def.id && String(def.id).indexOf('u') === 0) ed.def.id = def.id;
    var o = O();
    if (o.layoutName() === M.maps.HOST) o.restart(); else o.goTo(M.maps.HOST);
    ensureUi();
    M.client && M.client.close();
    M.notify('Map editor', 'Right-drag or WASD to move around, wheel to zoom', 'info');
  }
  function close(keepState) {
    if (!ed) return;
    ed.offs.forEach(function (f) { f(); }); ed.offs = [];
    if (ui) { ui.remove(); ui = null; surface.remove(); surface = null; }
    var rt = O().rt(), L = rt && rt.running_layout;
    if (L) { O().unset(L, 'scale'); if (L.scale !== 1) L.scale = 1; }
    var b = O().platform(); if (b) b.enabled = true;
    M.maps.restoreLayout();
    var last = ed.def;
    ed = null;
    M.maps._lastEdit = last;
    if (!keepState) O().restart();
  }

  function stageEditor() {
    if (!ed) return;
    var st = M.maps.stage(ed.def, FIXED);
    if (!st) return;
    ed.staged = st;
    var p = O().player();
    if (!ed.cam) ed.cam = { x: FIXED.ox, y: FIXED.oy - 180 };
    O().setPos(p, FIXED.ox, FIXED.oy - p.height / 2 - 2);
    hookEditor();
  }
  function rebuild() { if (ed) { ed.staged = M.maps.stage(ed.def, FIXED); var p = O().player(); if (p) O().setPos(p, FIXED.ox, FIXED.oy - p.height / 2 - 2); } }
  function change(fn) { ed.undo.push(JSON.stringify(ed.def)); if (ed.undo.length > 80) ed.undo.shift(); fn(); rebuild(); updateUi(); }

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
      if (!ed || !ed.cam) return;
      var k = O().keys, s = 900 * dt / ed.zoom * (k.ShiftLeft || k.ShiftRight ? 2.5 : 1);
      if (k.KeyA || k.ArrowLeft) ed.cam.x -= s; if (k.KeyD || k.ArrowRight) ed.cam.x += s;
      if (k.KeyW || k.ArrowUp) ed.cam.y -= s; if (k.KeyS || k.ArrowDown) ed.cam.y += s;
    });
    ed.offs.push(onTick);
    ed.offs.push(O().onDraw(drawEditor, 40));
  }
  function isTyping(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }

  // ---------------------------------------------------------------------------
  // Mouse → map coordinates and hit testing
  // ---------------------------------------------------------------------------
  function toMap(cx, cy) {
    var p = O().player(); if (!p) return null;
    var w = O().toLayer(p.layer, cx, cy); if (!w) return null;
    return { x: w.x - FIXED.ox, y: w.y - FIXED.oy };
  }
  function hit(m) {
    var d = ed.def;
    if (d.goal && Math.abs(m.x - d.goal.x) < 40 && Math.abs(m.y - d.goal.y) < 50) return { kind: 'goal' };
    for (var g = d.gems.length - 1; g >= 0; g--) if (Math.abs(m.x - d.gems[g].x) < 16 && Math.abs(m.y - d.gems[g].y) < 16) return { kind: 'gem', i: g };
    for (var c = d.checkpoints.length - 1; c >= 0; c--) { var cp = d.checkpoints[c], cx = cp.x + (cp.w || 64) / 2; if (Math.abs(m.x - cx) < 18 && m.y > cp.y - 46 && m.y < cp.y + 4) return { kind: 'checkpoint', i: c }; }
    for (var i = d.pieces.length - 1; i >= 0; i--) {
      var pc = d.pieces[i];
      if (pc.t === 'spike') { if (Math.abs(m.x - pc.x) < 17 && Math.abs(m.y - pc.y) < 17) return { kind: 'piece', i: i }; }
      else if (m.x >= pc.x - 2 && m.x <= pc.x + pc.w + 2 && m.y >= pc.y - 8 && m.y <= pc.y + pc.h + 8) return { kind: 'piece', i: i, edge: m.x > pc.x + pc.w - 10 };
    }
    return null;
  }
  function platformAt(m, below) {
    var best = null;
    ed.def.pieces.forEach(function (pc) {
      if (pc.t === 'spike') return;
      if (m.x < pc.x - 4 || m.x > pc.x + pc.w + 4) return;
      var dy = pc.y - m.y;
      if (dy >= -10 && dy <= (below || 60) && (!best || dy < best.dy)) best = { pc: pc, dy: dy };
    });
    return best && best.pc;
  }

  function onDown(e) {
    if (!ed || !ed.staged) return;
    e.preventDefault(); e.stopPropagation();
    var m = toMap(e.clientX, e.clientY); if (!m) return;
    surface.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2) { ed.drag = { pan: true, sx: e.clientX, sy: e.clientY, cx: ed.cam.x, cy: ed.cam.y }; return; }
    var t = ed.tool, d = ed.def;
    if (t === 'platform' || t === 'thin') { ed.drag = { draw: true, a: { x: snapDown(m.x), y: snap(m.y) }, b: m }; return; }
    if (t === 'move') {
      var h = hit(m); ed.sel = h;
      if (h) ed.drag = { move: true, h: h, start: m, before: JSON.stringify(d), orig: JSON.parse(JSON.stringify(h.kind === 'goal' ? d.goal : h.kind === 'gem' ? d.gems[h.i] : h.kind === 'checkpoint' ? d.checkpoints[h.i] : d.pieces[h.i])) };
      updateUi(); return;
    }
    if (t === 'erase') {
      var he = hit(m); if (!he) return;
      change(function () {
        if (he.kind === 'goal') d.goal = null; else if (he.kind === 'gem') d.gems.splice(he.i, 1);
        else if (he.kind === 'checkpoint') d.checkpoints.splice(he.i, 1); else d.pieces.splice(he.i, 1);
      });
      return;
    }
    if (t === 'spike') {
      var pl = platformAt(m, 60), sx = snapDown(m.x) + ed.grid / 2;
      change(function () { d.pieces.push({ t: 'spike', x: Math.round(sx), y: pl ? pl.y - 16 : snap(m.y) - 16, w: 32, h: 32 }); });
      return;
    }
    if (t === 'checkpoint') {
      var pc = platformAt(m, 80);
      change(function () { d.checkpoints.push(pc ? { x: pc.x, y: pc.y, w: pc.w } : { x: snap(m.x) - 32, y: snap(m.y), w: 64 }); });
      return;
    }
    if (t === 'gem') { change(function () { d.gems.push({ x: snap(m.x), y: snap(m.y) }); }); return; }
    if (t === 'goal') { change(function () { d.goal = { x: snap(m.x), y: snap(m.y) }; }); return; }
    if (t === 'start') {
      var sxp = snap(m.x), syp = snap(m.y);
      var pl2 = platformAt({ x: sxp, y: syp }, 80); if (pl2) syp = pl2.y;
      change(function () {
        d.pieces.forEach(function (p) { p.x -= sxp; p.y -= syp; });
        d.gems.forEach(function (p) { p.x -= sxp; p.y -= syp; });
        d.checkpoints.forEach(function (p) { p.x -= sxp; p.y -= syp; });
        if (d.goal) { d.goal.x -= sxp; d.goal.y -= syp; }
      });
      ed.cam.x -= sxp; ed.cam.y -= syp;
    }
  }
  function onMove(e) {
    if (!ed) return;
    var m = toMap(e.clientX, e.clientY); ed.hover = m;
    var dr = ed.drag; if (!dr) return;
    if (dr.pan) { ed.cam.x = dr.cx - (e.clientX - dr.sx) / ed.zoom; ed.cam.y = dr.cy - (e.clientY - dr.sy) / ed.zoom; return; }
    if (!m) return;
    if (dr.draw) { dr.b = m; return; }
    if (dr.move) {
      var d = ed.def, h = dr.h, dx = snap(m.x - dr.start.x), dy = snap(m.y - dr.start.y), o = dr.orig;
      if (h.kind === 'goal') { d.goal.x = o.x + dx; d.goal.y = o.y + dy; }
      else if (h.kind === 'gem') { d.gems[h.i].x = o.x + dx; d.gems[h.i].y = o.y + dy; }
      else if (h.kind === 'checkpoint') { d.checkpoints[h.i].x = o.x + dx; d.checkpoints[h.i].y = o.y + dy; }
      else {
        var pc = d.pieces[h.i];
        if (h.edge && pc.t !== 'spike') pc.w = Math.max(ed.grid, o.w + dx);
        else { pc.x = o.x + dx; pc.y = o.y + dy; }
      }
      dr.moved = true;
    }
  }
  function onUp() {
    if (!ed || !ed.drag) return;
    var dr = ed.drag; ed.drag = null;
    if (dr.draw) {
      var a = dr.a, b = dr.b, x1 = Math.min(a.x, snap(b.x)), x2 = Math.max(a.x + ed.grid, snap(b.x));
      var thin = ed.tool === 'thin';
      change(function () { ed.def.pieces.push({ t: thin ? 'jumpthrough' : 'solid', x: x1, y: a.y, w: Math.max(ed.grid, x2 - x1), h: thin ? 8 : 12 }); });
    } else if (dr.move && dr.moved) {
      ed.undo.push(dr.before); rebuild(); updateUi();
    }
  }
  function onWheel(e) {
    if (!ed || !ed.cam) return;
    e.preventDefault(); e.stopPropagation();
    var before = toMap(e.clientX, e.clientY);
    ed.zoom = Math.max(0.2, Math.min(2.5, ed.zoom * (e.deltaY > 0 ? 0.88 : 1.14)));
    var rt = O().rt(); if (rt && rt.running_layout) rt.running_layout.scale = ed.zoom;
    var after = toMap(e.clientX, e.clientY);
    if (before && after) { ed.cam.x += before.x - after.x; ed.cam.y += before.y - after.y; }
    updateUi();
  }

  // ---------------------------------------------------------------------------
  // Drawing (grid, start, markers, previews, selection)
  // ---------------------------------------------------------------------------
  function drawEditor(g, info) {
    if (!ed || !ed.staged || !info.player) return;
    var o = O(), L = info.player.layer, ox = FIXED.ox, oy = FIXED.oy;
    var tl = o.toLayer(L, 0, 0), br = o.toLayer(L, info.width, info.height);
    if (tl && br) {
      var step = ed.grid; while (step * ed.zoom < 12) step *= 2;
      g.strokeStyle = 'rgba(80,90,120,.18)'; g.lineWidth = 1;
      for (var x = Math.floor((tl.x - ox) / step) * step; x <= br.x - ox; x += step) { var s = o.toScreen(L, ox + x, 0); g.beginPath(); g.moveTo(s.x, 0); g.lineTo(s.x, info.height); g.stroke(); }
      for (var y = Math.floor((tl.y - oy) / step) * step; y <= br.y - oy; y += step) { var s2 = o.toScreen(L, 0, oy + y); g.beginPath(); g.moveTo(0, s2.y); g.lineTo(info.width, s2.y); g.stroke(); }
    }
    // start marker
    var st = o.toScreen(L, ox, oy);
    if (st) { g.fillStyle = '#3ee08f'; g.font = '800 12px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('START', st.x, st.y - 76); g.strokeStyle = '#3ee08f'; g.lineWidth = 2; g.setLineDash([4, 4]); g.strokeRect(st.x - 16 * ed.zoom, st.y - 64 * ed.zoom, 32 * ed.zoom, 64 * ed.zoom); g.setLineDash([]); }
    M.maps.drawMarkers(g, L, { x: ox, y: oy }, ed.def, null);
    // thin platforms are hard to see: outline them
    ed.def.pieces.forEach(function (pc, i) {
      var sel = ed.sel && ed.sel.kind === 'piece' && ed.sel.i === i;
      if (pc.t !== 'jumpthrough' && !sel) return;
      var a = pc.t === 'spike' ? o.toScreen(L, ox + pc.x - 16, oy + pc.y - 16) : o.toScreen(L, ox + pc.x, oy + pc.y);
      var b = pc.t === 'spike' ? o.toScreen(L, ox + pc.x + 16, oy + pc.y + 16) : o.toScreen(L, ox + pc.x + pc.w, oy + pc.y + pc.h);
      if (!a || !b) return;
      g.strokeStyle = sel ? '#ffd166' : 'rgba(34,211,238,.7)'; g.lineWidth = sel ? 2.5 : 1.5; g.setLineDash(sel ? [] : [5, 4]);
      g.strokeRect(a.x - 2, a.y - 2, b.x - a.x + 4, b.y - a.y + 4); g.setLineDash([]);
    });
    // drawing preview
    var dr = ed.drag;
    if (dr && dr.draw) {
      var x1 = Math.min(dr.a.x, snap(dr.b.x)), x2 = Math.max(dr.a.x + ed.grid, snap(dr.b.x));
      var p1 = o.toScreen(L, ox + x1, oy + dr.a.y), p2 = o.toScreen(L, ox + x2, oy + dr.a.y + (ed.tool === 'thin' ? 8 : 12));
      if (p1 && p2) { g.fillStyle = 'rgba(124,92,255,.5)'; g.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y); g.fillStyle = '#fff'; g.font = '700 11px system-ui'; g.textAlign = 'left'; g.fillText(Math.round(x2 - x1) + 'px', p2.x + 6, p2.y); }
    }
    // hover ghost
    if (!dr && ed.hover && (ed.tool === 'spike' || ed.tool === 'gem' || ed.tool === 'goal')) {
      var hp = o.toScreen(L, ox + (ed.tool === 'spike' ? snapDown(ed.hover.x) + ed.grid / 2 : snap(ed.hover.x)), oy + snap(ed.hover.y));
      if (hp) { g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.beginPath(); g.arc(hp.x, hp.y, 6, 0, 6.283); g.fill(); g.globalAlpha = 1; }
    }
  }

  // ---------------------------------------------------------------------------
  // Toolbar UI
  // ---------------------------------------------------------------------------
  var ui = null, surface = null;
  function btn(label, title, onclick, extra) {
    var b = document.createElement('button');
    b.textContent = label; b.title = title || '';
    b.style.cssText = 'border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eef0fb;border-radius:8px;padding:6px 9px;font:600 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap;' + (extra || '');
    b.addEventListener('click', function (e) { e.stopPropagation(); onclick(); });
    return b;
  }
  function ensureUi() {
    if (ui) return updateUi();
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

    ui = document.createElement('div');
    ui.setAttribute('data-ovo-ui', '');
    ui.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483620;display:flex;flex-direction:column;gap:6px;align-items:center;font:13px system-ui,sans-serif;color:#eef0fb;max-width:96vw';
    ['mousedown', 'mouseup', 'click', 'pointerdown', 'wheel', 'keydown', 'keyup'].forEach(function (t) { ui.addEventListener(t, function (e) { e.stopPropagation(); }); });
    document.body.appendChild(ui);
    updateUi();
  }
  function updateUi() {
    if (!ui || !ed) return;
    ui.textContent = '';
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;background:rgba(13,15,24,.92);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:8px 10px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    var name = document.createElement('input');
    name.value = ed.def.name; name.placeholder = 'Map name';
    name.style.cssText = 'width:130px;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:6px 8px;font:600 12px system-ui';
    name.addEventListener('input', function () { ed.def.name = name.value.slice(0, 40); });
    bar.appendChild(name);
    TOOLS.forEach(function (t) {
      var on = ed.tool === t[0];
      bar.appendChild(btn(t[1], t[2] + ' (' + t[3] + ')', function () { ed.tool = t[0]; updateUi(); }, on ? 'background:linear-gradient(90deg,#7c5cff,#22d3ee);border-color:transparent' : ''));
    });
    var grid = document.createElement('select');
    grid.style.cssText = 'background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:5px;font:600 12px system-ui';
    [8, 16, 32, 64].forEach(function (g) { var o = document.createElement('option'); o.value = g; o.textContent = 'Grid ' + g; if (g === ed.grid) o.selected = true; grid.appendChild(o); });
    grid.addEventListener('change', function () { ed.grid = Number(grid.value); });
    bar.appendChild(grid);
    bar.appendChild(btn('↶', 'Undo (Ctrl+Z)', undo));
    bar.appendChild(btn('▶ Test', 'Play your map (Esc comes back here)', test, 'background:#16a34a;border-color:transparent'));
    bar.appendChild(btn('💾 Save', 'Save to My maps', save));
    bar.appendChild(btn('📋 Code', 'Copy a share code', copyCode));
    bar.appendChild(btn('🗑', 'Delete everything', function () { if (window.confirm('Clear the whole map?')) change(function () { ed.def.pieces = []; ed.def.gems = []; ed.def.checkpoints = []; ed.def.goal = null; }); }));
    bar.appendChild(btn('✕ Exit', 'Leave the editor', function () { close(false); }));
    ui.appendChild(bar);
    var tip = document.createElement('div');
    tip.style.cssText = 'background:rgba(13,15,24,.8);border-radius:9px;padding:4px 10px;font-size:11.5px;color:#9aa3bd';
    var help = { move: 'Drag things to move them · drag a platform’s right end to resize', platform: 'Click and drag to draw a platform', thin: 'Click and drag to draw a thin platform you can jump up through', spike: 'Click on a platform to put a spike on it', checkpoint: 'Click a platform to make it a checkpoint', gem: 'Click to place a gem', start: 'Click where the player should start', goal: 'Click to place the finish trophy', erase: 'Click anything to delete it' };
    tip.textContent = help[ed.tool] + ' · Right-drag / WASD: move · Wheel: zoom (' + Math.round(ed.zoom * 100) + '%) · ' + ed.def.pieces.length + ' pieces';
    ui.appendChild(tip);
  }
  function undo() { if (!ed || !ed.undo.length) return; ed.def = JSON.parse(ed.undo.pop()); ed.sel = null; rebuild(); updateUi(); }
  function save() {
    if (!ed.def.goal) M.notify('Map editor', 'Tip: add a 🏆 goal so the map can be finished', 'info');
    var saved = M.maps.save(ed.def); ed.def.id = saved.id;
    M.notify('Map saved', saved.name + ' · find it in Maps → My maps', 'on');
  }
  function copyCode() {
    var c = M.maps.toCode(ed.def);
    try { navigator.clipboard.writeText(c); M.notify('Map code copied', c.length + ' characters', 'info'); } catch (e) { window.prompt('Copy this code:', c); }
  }
  function test() {
    var d = M.maps.clean(ed.def); d.id = ed.def.id;
    if (!d.pieces.length) return M.notify('Map editor', 'Add a platform first', 'error');
    M.maps._lastEdit = ed.def;
    M.maps.play(d, { test: true });
  }

  window.addEventListener('keydown', function (e) {
    if (!ed || isTyping(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; }
    var t = TOOLS.filter(function (x) { return 'Digit' + x[3] === e.code; })[0];
    if (t && !e.shiftKey && !e.ctrlKey) { ed.tool = t[0]; updateUi(); e.stopPropagation(); return; }
    if ((e.code === 'Delete' || e.code === 'Backspace') && ed.sel) {
      var h = ed.sel; ed.sel = null;
      change(function () { var d = ed.def; if (h.kind === 'goal') d.goal = null; else if (h.kind === 'gem') d.gems.splice(h.i, 1); else if (h.kind === 'checkpoint') d.checkpoints.splice(h.i, 1); else d.pieces.splice(h.i, 1); });
    }
  }, true);

  M.maps.editor = { open: open, close: close, isOpen: function () { return !!ed; } };

  M.register({
    id: 'map-editor', name: 'Map Editor', category: CAT, kind: 'action',
    description: 'Build your own map: draw platforms, add spikes, checkpoints, gems, a start and a goal. Test it, save it, share it as a code.',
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
        h('button', { class: 'btn pri', text: '▶ Play', onclick: function () { M.client.close(); var c = JSON.parse(JSON.stringify(d)); c.id = id; M.maps.play(c); } }),
        h('button', { class: 'btn', text: 'Edit', onclick: function () { var c = JSON.parse(JSON.stringify(d)); c.id = id; open(c); } }),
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
