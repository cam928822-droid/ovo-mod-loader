// OvO Client - Map editor panels: the top bar, the part palette (left) and the settings box (right).
(function () {
  'use strict';
  var M = OvOMods;
  var I = M.maps && M.maps.editor && M.maps.editor._;
  if (!I) return;
  var P = function () { return M.mapParts; };

  var GLASS = 'background:rgba(13,15,24,.92);border:1px solid rgba(255,255,255,.1);border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.5);color:#eef0fb;font:12px system-ui,sans-serif';
  var ACTIVE = 'background:linear-gradient(90deg,#7c5cff,#22d3ee);border-color:transparent;';
  var FIELD = 'box-sizing:border-box;width:100%;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:5px 7px;font:600 12px system-ui,sans-serif';
  var GROUPS = ['Blocks', 'Danger', 'Movement', 'Goal', 'Text'];
  var TOOL_BTNS = [['move', '✋', 'Move', 'Move / resize / select'], ['erase', '🧽', 'Erase', 'Erase'], ['shape', '🔷', 'Shapes', 'Shapes: stairs, box room, ring, spike row']];
  var STOP = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'pointermove', 'wheel', 'keydown', 'keyup', 'keypress', 'contextmenu'];

  var bar = null, tip = null, pal = null, box = null, nameIn = null, gridSel = null, palKey = '';

  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function shield(e) { e.setAttribute('data-ovo-ui', ''); STOP.forEach(function (t) { e.addEventListener(t, function (ev) { ev.stopPropagation(); }); }); return e; }
  function btn(label, title, onclick, extra) {
    var b = el('button', 'border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eef0fb;border-radius:8px;padding:6px 9px;font:600 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap;' + (extra || ''), label);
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
    bar = shield(el('div', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147483620;display:flex;flex-direction:column;gap:6px;align-items:center;width:max-content;max-width:96vw;font:13px system-ui,sans-serif;color:#eef0fb'));
    var row = el('div', GLASS + ';display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;padding:8px 10px');
    nameIn = el('input', 'width:130px;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:6px 8px;font:600 12px system-ui');
    nameIn.placeholder = 'Map name';
    nameIn.addEventListener('input', function () { var ed = I.ed(); if (ed) ed.def.name = nameIn.value.slice(0, 40); });
    row.appendChild(nameIn);
    gridSel = el('select', 'background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:5px;font:600 12px system-ui');
    [8, 16, 32, 64].forEach(function (g) { var o = el('option', '', 'Grid ' + g); o.value = g; gridSel.appendChild(o); });
    gridSel.addEventListener('change', function () { var ed = I.ed(); if (ed) ed.grid = Number(gridSel.value); });
    row.appendChild(gridSel);
    row.appendChild(btn('↶', 'Undo (Ctrl+Z)', I.undo));
    row.appendChild(btn('▶ Test', 'Play your map (Esc comes back here)', I.test, 'background:#16a34a;border-color:transparent'));
    row.appendChild(btn('💾 Save', 'Save to My maps', I.save));
    row.appendChild(btn('📋 Code', 'Copy a share code', I.copyCode));
    row.appendChild(btn('🗑', 'Delete everything', I.clearAll));
    row.appendChild(btn('✕ Exit', 'Leave the editor', I.close));
    bar.appendChild(row);
    tip = el('div', 'background:rgba(13,15,24,.8);border-radius:9px;padding:4px 10px;font-size:11.5px;color:#9aa3bd;text-align:center;max-width:480px');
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
    var b = el('button', 'width:50px;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:3px 2px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eef0fb;cursor:pointer;' + (on ? ACTIVE : ''));
    b.title = title; b.setAttribute('data-tool', id);
    if (img) { var i = el('img', 'width:26px;height:26px;object-fit:contain;pointer-events:none;background:#eef0f6;border-radius:6px;padding:1px'); i.src = img; i.alt = ''; b.appendChild(i); }
    else b.appendChild(el('span', 'font-size:20px;line-height:28px;height:28px', emoji));
    b.appendChild(el('span', 'font:600 9px system-ui,sans-serif;max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', label));
    b.addEventListener('click', function (e) { e.stopPropagation(); onclick(); });
    return b;
  }
  function group(title) {
    pal.appendChild(el('div', 'font:700 10px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9aa3bd;margin:6px 0 4px', title));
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
      var sg = el('div', 'display:grid;grid-template-columns:repeat(4,50px);gap:4px;margin-top:4px;padding-top:4px;border-top:1px dashed rgba(255,255,255,.12)');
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
    var ic = P().icon(t); if (ic) { var im = el('img', 'width:28px;height:28px;object-fit:contain;background:#eef0f6;border-radius:6px;padding:1px'); im.src = ic; head.appendChild(im); }
    head.appendChild(el('b', 'font:700 13px system-ui,sans-serif', e ? e.name : t));
    box.appendChild(head);
    var key = sel.kind + ':' + (sel.i == null ? '' : sel.i) + ':', dest = box;
    // helpers ---------------------------------------------------------------
    function row(label, input) { var r = el('label', 'display:block;margin:0 0 7px'); r.appendChild(el('div', 'font:600 10.5px system-ui,sans-serif;color:#9aa3bd;margin-bottom:3px', label)); r.appendChild(input); dest.appendChild(r); return input; }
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
        box.appendChild(el('div', 'font:700 12px system-ui,sans-serif;margin:2px 0 7px;color:#9ae6ff', 'Portal #' + (tg.id != null ? tg.id : '?')));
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
        box.appendChild(el('div', 'font-size:11px;color:#9aa3bd;margin:2px 0 4px', n + ' path point' + (n === 1 ? '' : 's') + (n < 2 ? (n ? ' (add one more for a route)' : ' (it stays still)') : '')));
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
    action('Delete', I.removeSel, 'background:rgba(255,77,109,.18);border-color:rgba(255,77,109,.4);color:#ffb3c1');
  }
  /** Focus a settings field (e.g. a new sign's text) and select its contents. */
  function focus(field) {
    if (!box) return;
    var f = box.querySelector('[data-field="' + field + '"]');
    if (f) { f.focus(); if (f.select) f.select(); }
  }

  I.ui = { ensure: ensure, remove: remove, update: update, focus: focus };
})();
