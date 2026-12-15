// OvO Client - Map parts: the catalogue of every part the map editor can place
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var HALF_PI = Math.PI / 2;

  // t = piece type, tex = the game's image name (null = no image), kind = how the editor places it:
  // 'drag' draws a box, 'click' drops one item. defaults = settings a new piece starts with.
  var LIST = [
    { t: 'solid', tex: 'solid', name: 'Solid', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'solid2', tex: 'solid2', name: 'Solid 2', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'solid3', tex: 'solid3', name: 'Solid 3', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 32 } },
    { t: 'jumpthrough', tex: 'jumpthrough', name: 'Jump-through', group: 'Blocks', kind: 'drag', defaults: { w: 128, h: 16 } },
    { t: 'groundpoundsolid', tex: 'groundpoundsolid', name: 'Breakable', group: 'Blocks', kind: 'drag', defaults: { w: 96, h: 32 } },
    { t: 'spike', tex: 'spike', name: 'Spike', group: 'Danger', kind: 'click', defaults: {} },
    { t: 'spike2', tex: 'spike2', name: 'Spike 2', group: 'Danger', kind: 'click', defaults: {} },
    { t: 'rocketlauncher', tex: 'rocketlauncher', name: 'Rocket launcher', group: 'Danger', kind: 'click', defaults: { range: 300, rate: 1 } },
    { t: 'jumpboost', tex: 'jumpboost', name: 'Jump boost', group: 'Movement', kind: 'click', defaults: { s: 0.7 } },
    { t: 'portal', tex: 'portal', name: 'Portal', group: 'Movement', kind: 'click', defaults: {} },
    { t: 'gravityzone', tex: 'gravityzone', name: 'Gravity zone', group: 'Movement', kind: 'drag', defaults: { w: 160, h: 160, dir: 'up' } },
    { t: 'solidmove', tex: 'solidmove', name: 'Moving block', group: 'Movement', kind: 'drag', defaults: { w: 128, h: 32, s: 120, mode: 'bounce', pause: 0.5 } },
    { t: 'start', tex: null, name: 'Start', group: 'Goal', kind: 'click', defaults: {}, emoji: '🚩' },
    { t: 'flag', tex: 'endflag', name: 'Flag', group: 'Goal', kind: 'click', defaults: {} },
    { t: 'checkpoint', tex: null, name: 'Checkpoint', group: 'Goal', kind: 'click', defaults: {}, emoji: '⚑' },
    { t: 'coin', tex: 'coin', name: 'Coin', group: 'Goal', kind: 'click', defaults: {} },
    { t: 'gem', tex: null, name: 'Gem', group: 'Goal', kind: 'click', defaults: {}, emoji: '💎' },
    { t: 'sign', tex: null, name: 'Sign', group: 'Text', kind: 'click', defaults: { w: 200, h: 40, text: 'Hello!', size: 1 }, emoji: '🪧' },
    { t: 'popup', tex: null, name: 'Pop-up area', group: 'Text', kind: 'drag', defaults: { w: 200, h: 120, text: 'Message', once: true }, emoji: '💬' }
  ];
  var BY = Object.create(null);
  LIST.forEach(function (e) { BY[e.t] = e; });
  // Entries that are only palette items (goal markers); they are never stored as pieces.
  var EDITOR_ONLY = ['start', 'flag', 'checkpoint', 'coin', 'gem'];

  function get(t) { return typeof t === 'string' && BY[t] ? BY[t] : null; }
  /** True for types that may appear in a map's pieces[]. */
  function isPiece(t) { return !!get(t) && EDITOR_ONLY.indexOf(t) === -1; }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  /** Positive number or the default (range, rate, jump strength). */
  function pos(v, d) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : d; }
  /** Angle snapped to the nearest quarter turn: 0 right, 1 down, 2 left, 3 up. */
  function quarter(a) { var q = Math.round(num(a, 0) / HALF_PI) % 4; return q < 0 ? q + 4 : q; }

  /** Map-space bounding box of a piece: {x1,y1,x2,y2}. */
  function box(pc) {
    var x = pc.x, y = pc.y, w = num(pc.w, 32), h = num(pc.h, 32);
    switch (pc.t) {
      case 'spike': case 'spike2': case 'jumpboost':
        return { x1: x - 16, y1: y - 16, x2: x + 16, y2: y + 16 };
      case 'portal':
        return quarter(pc.a) % 2 ? { x1: x - 32, y1: y - 4, x2: x + 32, y2: y + 4 } : { x1: x - 4, y1: y - 32, x2: x + 4, y2: y + 32 };
      case 'rocketlauncher':
        switch (quarter(pc.a)) {
          case 1: return { x1: x - 16, y1: y - 8, x2: x + 16, y2: y + 56 };
          case 2: return { x1: x - 56, y1: y - 16, x2: x + 8, y2: y + 16 };
          case 3: return { x1: x - 16, y1: y - 56, x2: x + 16, y2: y + 8 };
          default: return { x1: x - 8, y1: y - 16, x2: x + 56, y2: y + 16 };
        }
      default:
        return { x1: x, y1: y, x2: x + w, y2: y + h };
    }
  }

  // --- images ------------------------------------------------------------------------
  /** The loaded game image for a texture name and frame: {img, sx, sy, w, h} or null. */
  function frame(tex, i) {
    var t = tex && O() && O().spawnType(tex);
    if (!t) return null;
    var f = t.animations && t.animations[0] && t.animations[0].frames[i || 0];
    var img = f ? f.texture_img : t.texture_img;
    if (!img || !(img.width || img.naturalWidth)) return null;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (f && f.width && f.height) return { img: img, sx: f.offx || 0, sy: f.offy || 0, w: f.width, h: f.height };
    return { img: img, sx: 0, sy: 0, w: iw, h: ih };
  }
  /** Draw a game image with its top-left at (sx, sy) on screen, scaled. Returns true if drawn. */
  function drawImage(g, tex, frameIndex, sx, sy, scale, alpha) {
    var f = frame(tex, frameIndex);
    if (!f) return false;
    var sc = scale || 1, prev = g.globalAlpha;
    g.globalAlpha = prev * (alpha == null ? 1 : alpha);
    try { g.drawImage(f.img, f.sx, f.sy, f.w, f.h, sx, sy, f.w * sc, f.h * sc); } catch (e) { g.globalAlpha = prev; return false; }
    g.globalAlpha = prev;
    return true;
  }

  /** Size of a game image frame: {w, h} or null. */
  function frameSize(tex, i) { var f = frame(tex, i); return f ? { w: f.w, h: f.h } : null; }
  /** Number of frames in a game image's first animation (0 if unknown). */
  function frameCount(tex) { var t = tex && O() && O().spawnType(tex); return t && t.animations && t.animations[0] ? t.animations[0].frames.length : 0; }

  var icons = {};
  /** Small data URL picture for a catalogue type: the game's own image, or an emoji if it has none. */
  function icon(t) {
    if (icons[t]) return icons[t];
    var e = BY[t], c = document.createElement('canvas'), g;
    c.width = c.height = 48; g = c.getContext('2d');
    var f = e && e.tex ? frame(e.tex, 0) : null;
    if (f) {
      var s = Math.min(44 / f.w, 44 / f.h, 4);
      g.drawImage(f.img, f.sx, f.sy, f.w, f.h, 24 - f.w * s / 2, 24 - f.h * s / 2, f.w * s, f.h * s);
    } else {
      g.font = '32px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((e && e.emoji) || '?', 24, 26);
    }
    var url = c.toDataURL();
    if (f) icons[t] = url; // emoji icons are stable; image icons wait until the game's image has loaded
    else if (!(e && e.tex)) icons[t] = url;
    return url;
  }

  // --- spawning ----------------------------------------------------------------------
  function turret(inst) {
    var b = inst.behavior_insts || [];
    for (var i = 0; i < b.length; i++) if (/Turret/.test(b[i].type && b[i].type.name)) return b[i];
    return null;
  }

  /**
   * Create the game object for a piece. origin = where map (0,0) is in the level.
   * opts.editing: don't arm launchers. Returns the instance, or null (signs/pop-ups/coins etc. spawn nothing here).
   */
  function spawn(pc, origin, opts) {
    var o = O(), x = origin.x + pc.x, y = origin.y + pc.y, a = num(pc.a, 0), inst = null, w = num(pc.w, 32), h = num(pc.h, 32);
    switch (pc.t) {
      case 'solid': case 'solid2': case 'solid3': case 'jumpthrough': case 'groundpoundsolid': case 'solidmove':
        return o.spawn(pc.t, x, y, w, h, a);
      case 'spike': case 'spike2':
        return o.spawn(pc.t, x, y, 32, 32, a);
      case 'jumpboost':
        inst = o.spawn('jumpboost', x, y, 32, 32, a);
        if (inst) inst.instance_vars[0] = pos(pc.s, 0.7);
        return inst;
      case 'portal':
        inst = o.spawn('portal', x, y, 8, 64, a);
        if (inst) { inst.instance_vars[0] = num(pc.id, 0); inst.instance_vars[1] = typeof pc.link === 'number' ? pc.link : -1; }
        return inst;
      case 'rocketlauncher':
        inst = o.spawn('rocketlauncher', x, y, 64, 32, a);
        if (inst) {
          var tb = turret(inst);
          if (tb) {
            tb.range = pos(pc.range, 300); tb.rateOfFire = pos(pc.rate, 1);
            var p = o.player();
            if (!(opts && opts.editing) && p) {
              try { cr.behaviors.Turret.prototype.acts.AddTarget.call(tb, p.type); } catch (e) { /* no turret behaviour */ }
            }
          }
        }
        return inst;
      case 'gravityzone':
        var dir = pc.dir || 'up';
        if (dir === 'down') return o.spawn('gravityzone', x, y, w, h, 0);
        if (dir === 'left') return o.spawn('gravityzone', x + w, y, h, w, HALF_PI);
        if (dir === 'right') return o.spawn('gravityzone', x, y + h, h, w, -HALF_PI);
        return o.spawn('gravityzone', x + w, y + h, w, h, Math.PI);
      case 'sign':
        // The text wraps and centres across the sign's width. The game skips lines that don't fit the
        // height, so make it tall enough for every line (the text is top-aligned, so this moves nothing).
        var txt = String(pc.text || ''), sz = num(pc.size, 1), lh = 16 * sz, cpl = Math.max(1, Math.floor(w / lh));
        var lines = Math.ceil(txt.length / cpl) + txt.split('\n').length + 1;
        inst = o.spawn('layoutsubtitle', x, y, w, Math.max(h, lines * lh), 0);
        if (inst) { inst.text = txt; inst.text_changed = true; inst.characterScale = sz; inst.halign = 1; }
        return inst;
      default:
        return null; // popup, coin, start, flag, checkpoint, gem are drawn/handled by the mod
    }
  }

  M.mapParts = { isPiece: isPiece, pieceTypes: function () { return LIST.filter(function (e) { return isPiece(e.t); }).map(function (e) { return e.t; }); }, list: function () { return LIST.slice(); }, get: get, box: box, icon: icon, spawn: spawn, drawImage: drawImage, frameSize: frameSize, frameCount: frameCount };
})();
