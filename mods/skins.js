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
