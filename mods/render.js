// OvO Client - Render modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Render';

  function pcenter(info) { return info.player ? O().center(info.player) : null; }

  M.register({
    id: 'tracers', name: 'Tracers', category: CAT,
    description: 'Lines from you to the flag, coins and portals.',
    settings: {
      flag: { type: 'toggle', label: 'End flag', default: true, group: 'Targets' },
      coins: { type: 'toggle', label: 'Coins', default: true, group: 'Targets' },
      portals: { type: 'toggle', label: 'Portals', default: true, group: 'Targets' },
      spikes: { type: 'toggle', label: 'Spikes', default: false, group: 'Targets' },
      flagColor: { type: 'color', label: 'Flag color', default: '#ffd166', group: 'Colors', showIf: 'flag' },
      coinColor: { type: 'color', label: 'Coin color', default: '#fde047', group: 'Colors', showIf: 'coins' },
      portalColor: { type: 'color', label: 'Portal color', default: '#b388ff', group: 'Colors', showIf: 'portals' },
      spikeColor: { type: 'color', label: 'Spike color', default: '#ff4d6d', group: 'Colors', showIf: 'spikes' },
      width: { type: 'slider', label: 'Line width', default: 1.5, min: 0.5, max: 5, step: 0.1, unit: 'px', group: 'Style' },
      dashed: { type: 'toggle', label: 'Dashed lines', default: false, group: 'Style' },
      opacity: { type: 'slider', label: 'Opacity', default: 0.8, min: 0.1, max: 1, step: 0.05, group: 'Style' }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var c = pcenter(info); if (!c) return;
        g.globalAlpha = ctx.get('opacity');
        g.lineWidth = ctx.get('width');
        if (ctx.get('dashed')) g.setLineDash([8, 6]);
        [['flag', 'flagColor'], ['coins', 'coinColor'], ['portals', 'portalColor'], ['spikes', 'spikeColor']].forEach(function (t) {
          if (!ctx.get(t[0])) return;
          g.strokeStyle = ctx.get(t[1]);
          O().instances(t[0]).forEach(function (inst) {
            var e = O().center(inst); if (!e) return;
            g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(e.x, e.y); g.stroke();
          });
        });
      }, 5));
    }
  });

  M.register({
    id: 'esp', name: 'ESP Labels', category: CAT,
    description: 'Name and distance tags over important objects.',
    settings: {
      flag: { type: 'toggle', label: 'End flag', default: true },
      coins: { type: 'toggle', label: 'Coins', default: true },
      portals: { type: 'toggle', label: 'Portals', default: true },
      boxes: { type: 'toggle', label: 'Corner boxes', default: true },
      size: { type: 'slider', label: 'Text size', default: 11, min: 8, max: 20, step: 1, unit: 'px' }
    },
    onEnable: function (ctx) {
      var names = { flag: ['Finish', '#ffd166'], coins: ['Coin', '#fde047'], portals: ['Portal', '#b388ff'] };
      ctx.onCleanup(O().onDraw(function (g, info) {
        var p = info.player;
        g.font = '700 ' + ctx.get('size') + 'px "Segoe UI",system-ui,sans-serif';
        g.textAlign = 'center';
        Object.keys(names).forEach(function (k) {
          if (!ctx.get(k)) return;
          O().instances(k).forEach(function (inst) {
            var pts = O().outline(inst); if (!pts) return;
            var xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return q.y; });
            var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
            var col = names[k][1];
            if (ctx.get('boxes')) {
              var L = Math.max(5, Math.min(14, (x1 - x0) / 3));
              g.strokeStyle = col; g.lineWidth = 2;
              g.beginPath();
              g.moveTo(x0, y0 + L); g.lineTo(x0, y0); g.lineTo(x0 + L, y0);
              g.moveTo(x1 - L, y0); g.lineTo(x1, y0); g.lineTo(x1, y0 + L);
              g.moveTo(x1, y1 - L); g.lineTo(x1, y1); g.lineTo(x1 - L, y1);
              g.moveTo(x0 + L, y1); g.lineTo(x0, y1); g.lineTo(x0, y1 - L);
              g.stroke();
            }
            var dist = p ? Math.round(Math.hypot(inst.x - p.x, inst.y - p.y)) : 0;
            var label = names[k][0] + (p ? '  ' + dist + 'px' : '');
            var w = g.measureText(label).width + 10;
            g.fillStyle = 'rgba(10,12,20,.7)';
            g.fillRect((x0 + x1) / 2 - w / 2, y0 - ctx.get('size') - 10, w, ctx.get('size') + 6);
            g.fillStyle = col;
            g.fillText(label, (x0 + x1) / 2, y0 - 8);
          });
        });
      }, 6));
    }
  });

  M.register({
    id: 'flag-compass', name: 'Flag Compass', category: CAT,
    description: 'An arrow at the edge of the screen points to the end flag when it’s off-screen.',
    settings: { color: { type: 'color', label: 'Arrow color', default: '#ffd166' } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var f = O().instances('flag')[0]; if (!f) return;
        var e = O().center(f); if (!e) return;
        var m = 40;
        if (e.x > m && e.y > m && e.x < info.width - m && e.y < info.height - m) return;
        var cx = info.width / 2, cy = info.height / 2, ang = Math.atan2(e.y - cy, e.x - cx);
        var r = Math.min(info.width, info.height) / 2 - m;
        var ax = cx + Math.cos(ang) * r, ay = cy + Math.sin(ang) * r;
        g.translate(ax, ay); g.rotate(ang);
        g.fillStyle = ctx.get('color'); g.shadowColor = ctx.get('color'); g.shadowBlur = 12;
        g.beginPath(); g.moveTo(16, 0); g.lineTo(-10, -11); g.lineTo(-4, 0); g.lineTo(-10, 11); g.closePath(); g.fill();
      }, 7));
    }
  });

  M.register({
    id: 'trail', name: 'Trail', category: CAT,
    description: 'Leaves a glowing trail behind you.',
    settings: {
      length: { type: 'slider', label: 'Length', default: 40, min: 5, max: 200, step: 1, unit: ' pts' },
      width: { type: 'slider', label: 'Width', default: 6, min: 1, max: 24, step: 1, unit: 'px' },
      rainbow: { type: 'toggle', label: 'Rainbow', default: true },
      color: { type: 'color', label: 'Color (when rainbow is off)', default: '#7c5cff' }
    },
    onEnable: function (ctx) {
      var pts = [], layout = '';
      ctx.onCleanup(O().onAfterTick(function () {
        var o = O(), p = o.player(); if (!p) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); pts = []; }
        if (p.update_bbox) p.update_bbox();
        var b = p.bbox;
        pts.push({ x: b ? (b.left + b.right) / 2 : p.x, y: b ? (b.top + b.bottom) / 2 : p.y });
        while (pts.length > ctx.get('length')) pts.shift();
      }));
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!info.player || pts.length < 2) return;
        var L = info.player.layer, w = ctx.get('width'), rb = ctx.get('rainbow'), t = performance.now() / 10;
        g.lineCap = 'round';
        var prev = O().toScreen(L, pts[0].x, pts[0].y);
        for (var i = 1; i < pts.length; i++) {
          var cur = O().toScreen(L, pts[i].x, pts[i].y);
          var k = i / pts.length;
          g.strokeStyle = rb ? 'hsla(' + ((t + i * 8) % 360) + ',95%,62%,' + k + ')' : O().hexA(ctx.get('color'), k);
          g.lineWidth = w * k;
          g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(cur.x, cur.y); g.stroke();
          prev = cur;
        }
      }, 1));
    }
  });

  M.register({
    id: 'velocity-vector', name: 'Velocity Arrow', category: CAT,
    description: 'Draws an arrow showing which way and how fast you’re moving.',
    settings: {
      scale: { type: 'slider', label: 'Arrow length', default: 0.15, min: 0.05, max: 0.6, step: 0.01 },
      color: { type: 'color', label: 'Color', default: '#22d3ee' }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var b = O().platform(), c = pcenter(info); if (!b || !c) return;
        var vx = b.dx * ctx.get('scale'), vy = b.dy * ctx.get('scale');
        if (Math.hypot(vx, vy) < 3) return;
        var ex = c.x + vx, ey = c.y + vy, a = Math.atan2(vy, vx);
        g.strokeStyle = g.fillStyle = ctx.get('color'); g.lineWidth = 3; g.lineCap = 'round';
        g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(ex, ey); g.stroke();
        g.beginPath(); g.moveTo(ex + Math.cos(a) * 8, ey + Math.sin(a) * 8);
        g.lineTo(ex + Math.cos(a + 2.5) * 9, ey + Math.sin(a + 2.5) * 9);
        g.lineTo(ex + Math.cos(a - 2.5) * 9, ey + Math.sin(a - 2.5) * 9); g.closePath(); g.fill();
      }, 8));
    }
  });

  M.register({
    id: 'grid', name: 'Grid', category: CAT,
    description: 'A world-aligned grid for planning routes and measuring jumps.',
    settings: {
      size: { type: 'slider', label: 'Cell size', default: 64, min: 16, max: 256, step: 8, unit: ' px' },
      opacity: { type: 'slider', label: 'Opacity', default: 0.18, min: 0.05, max: 0.8, step: 0.01 },
      coords: { type: 'toggle', label: 'Show coordinates', default: false }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var p = info.player; if (!p) return;
        var o = O(), L = p.layer, cv = o.canvas(); if (!cv) return;
        var r = cv.getBoundingClientRect();
        var a = o.toLayer(L, r.left, r.top), b = o.toLayer(L, r.right, r.bottom); if (!a || !b) return;
        var s = ctx.get('size');
        g.strokeStyle = 'rgba(255,255,255,' + ctx.get('opacity') + ')'; g.lineWidth = 1;
        g.fillStyle = 'rgba(255,255,255,' + Math.min(1, ctx.get('opacity') * 2.5) + ')'; g.font = '9px ui-monospace,Consolas,monospace';
        var x, y, pt;
        for (x = Math.floor(a.x / s) * s; x <= b.x; x += s) {
          pt = o.toScreen(L, x, 0); g.beginPath(); g.moveTo(pt.x, r.top); g.lineTo(pt.x, r.bottom); g.stroke();
          if (ctx.get('coords')) g.fillText(String(x), pt.x + 2, r.top + 10);
        }
        for (y = Math.floor(a.y / s) * s; y <= b.y; y += s) {
          pt = o.toScreen(L, 0, y); g.beginPath(); g.moveTo(r.left, pt.y); g.lineTo(r.right, pt.y); g.stroke();
          if (ctx.get('coords')) g.fillText(String(y), r.left + 2, pt.y - 2);
        }
      }, -5));
    }
  });

  function filterString(ctx) {
    return 'hue-rotate(' + ctx.get('hue') + 'deg) saturate(' + ctx.get('saturation') + ') brightness(' + ctx.get('brightness') + ') contrast(' + ctx.get('contrast') + ')' +
      (ctx.get('grayscale') ? ' grayscale(1)' : '') + (ctx.get('invert') ? ' invert(1)' : '') + (ctx.get('sepia') ? ' sepia(.8)' : '');
  }
  M.register({
    id: 'color-filter', name: 'Color Filter', category: CAT,
    description: 'Recolor the whole game: hue, saturation, brightness, contrast and more.',
    settings: {
      hue: { type: 'slider', label: 'Hue shift', default: 0, min: 0, max: 360, step: 1, unit: '°' },
      saturation: { type: 'slider', label: 'Saturation', default: 1.3, min: 0, max: 3, step: 0.05, unit: '×' },
      brightness: { type: 'slider', label: 'Brightness', default: 1, min: 0.3, max: 2, step: 0.05, unit: '×' },
      contrast: { type: 'slider', label: 'Contrast', default: 1.1, min: 0.3, max: 2.5, step: 0.05, unit: '×' },
      grayscale: { type: 'toggle', label: 'Black & white', default: false },
      invert: { type: 'toggle', label: 'Invert colors', default: false },
      sepia: { type: 'toggle', label: 'Sepia', default: false }
    },
    onEnable: function (ctx) { O().setFilter('color-filter', filterString(ctx)); },
    onSettingChange: function (ctx) { O().setFilter('color-filter', filterString(ctx)); },
    onDisable: function () { O().setFilter('color-filter', null); }
  });

  M.register({
    id: 'rainbow', name: 'Rainbow Mode', category: CAT,
    description: 'Cycles the colors of the whole game.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 60, min: 5, max: 400, step: 5, unit: '°/s' } },
    onEnable: function (ctx) {
      var h = 0;
      ctx.on('tick', function (dt) { h = (h + ctx.get('speed') * dt) % 360; O().setFilter('rainbow', 'hue-rotate(' + h.toFixed(1) + 'deg)'); });
    },
    onDisable: function () { O().setFilter('rainbow', null); }
  });

  M.register({
    id: 'mirror', name: 'Mirror Mode', category: CAT,
    description: 'Flips the screen. Controls stay the same, so it’s a real brain-twister.',
    settings: { axis: { type: 'select', label: 'Flip', default: 'x', options: [{ value: 'x', label: 'Left ↔ right' }, { value: 'y', label: 'Upside down' }, { value: 'xy', label: 'Both' }] } },
    onEnable: function (ctx) { apply(ctx); },
    onSettingChange: function (ctx) { apply(ctx); },
    onDisable: function () { O().setTransform('mirror', null); }
  });
  function apply(ctx) {
    var a = ctx.get('axis');
    O().setTransform('mirror', a === 'x' ? 'scaleX(-1)' : a === 'y' ? 'scaleY(-1)' : 'scale(-1,-1)');
  }

  M.register({
    id: 'crt', name: 'CRT Effect', category: CAT,
    description: 'Retro scanlines and a vignette, like an old TV.',
    settings: {
      lines: { type: 'slider', label: 'Scanlines', default: 0.25, min: 0, max: 0.7, step: 0.01 },
      vignette: { type: 'slider', label: 'Vignette', default: 0.55, min: 0, max: 1, step: 0.01 }
    },
    onEnable: function (ctx) {
      var el = document.createElement('div');
      el.setAttribute('data-ovo-ui', '');
      el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483400';
      ctx.addElement(el);
      ctx.el = el;
      style(ctx);
    },
    onSettingChange: function (ctx) { style(ctx); }
  });
  function style(ctx) {
    ctx.el.style.background =
      'repeating-linear-gradient(0deg,rgba(0,0,0,' + ctx.get('lines') + ') 0 1px,transparent 1px 3px),' +
      'radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,' + ctx.get('vignette') + ') 100%)';
  }

  M.register({
    id: 'hide-titles', name: 'Hide Level Titles', category: CAT,
    description: 'Hides the big level number and subtitle text in the background.',
    onEnable: function (ctx) {
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances(['layoutnumber', 'layoutsubtitle']).forEach(function (d) { if (d.visible) { d.visible = false; hidden.push(d); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (d) { d.visible = true; }); O().redraw(); });
    }
  });
})();
