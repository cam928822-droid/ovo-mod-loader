// OvO Client - World modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'World';

  // --- Hitboxes ----------------------------------------------------------------
  var HB = [
    ['player', 'Player', '#3ee08f', true],
    ['spikes', 'Spikes', '#ff4d6d', true],
    ['rockets', 'Rockets & launchers', '#ff9f43', true],
    ['portals', 'Portals', '#b388ff', true],
    ['flag', 'End flag', '#ffd166', true],
    ['coins', 'Coins', '#fde047', true],
    ['jumpboost', 'Jump boosts', '#22d3ee', true],
    ['gravity', 'Gravity zones', '#60a5fa', false],
    ['solids', 'Solid ground & walls', '#94a3b8', false],
    ['jumpthrough', 'Jump-through platforms', '#a3e635', false],
    ['triggers', 'Triggers & no-entry zones', '#f472b6', false]
  ];
  var hbSettings = {};
  HB.forEach(function (g) {
    hbSettings['show_' + g[0]] = { type: 'toggle', label: g[1], default: g[3], group: 'Show' };
  });
  HB.forEach(function (g) {
    hbSettings['color_' + g[0]] = { type: 'color', label: g[1], default: g[2], group: 'Colors', showIf: 'show_' + g[0] };
  });
  hbSettings.fill = { type: 'slider', label: 'Fill opacity', default: 0.18, min: 0, max: 0.8, step: 0.02, group: 'Style' };
  hbSettings.width = { type: 'slider', label: 'Line width', default: 1.6, min: 0.5, max: 5, step: 0.1, unit: 'px', group: 'Style' };
  hbSettings.glow = { type: 'toggle', label: 'Glow', default: true, group: 'Style' };
  hbSettings.labels = { type: 'toggle', label: 'Name labels', default: false, group: 'Style' };
  hbSettings.center = { type: 'toggle', label: 'Center dots', default: false, group: 'Style' };

  M.register({
    id: 'hitboxes', name: 'Hitboxes', category: CAT, keybind: 'KeyH',
    description: 'See the real collision shapes of spikes, players, portals, coins and more.',
    settings: hbSettings,
    onEnable: function (ctx) {
      ctx.onCleanup(O().onDraw(function (g, info) {
        var o = O();
        var fillA = ctx.get('fill'), lw = ctx.get('width'), glow = ctx.get('glow'), labels = ctx.get('labels'), dots = ctx.get('center');
        g.font = '600 10px "Segoe UI",system-ui,sans-serif';
        for (var gi = 0; gi < HB.length; gi++) {
          var key = HB[gi][0];
          if (!ctx.get('show_' + key)) continue;
          var color = ctx.get('color_' + key);
          var list = o.instances(key);
          if (glow) { g.shadowColor = color; g.shadowBlur = 8; } else g.shadowBlur = 0;
          for (var i = 0; i < list.length; i++) {
            var inst = list[i];
            if (inst.layer && inst.layer.visible === false) continue;
            var pts = o.outline(inst);
            if (!pts) continue;
            if (pts.every(function (p) { return p.x < -50 || p.y < -50 || p.x > info.width + 50 || p.y > info.height + 50; })) continue;
            o.drawPoly(g, pts, color, fillA ? o.hexA(color, fillA) : null, lw);
            if (dots || labels) {
              var c = o.center(inst);
              if (c && dots) { g.fillStyle = color; g.beginPath(); g.arc(c.x, c.y, 2.5, 0, 6.283); g.fill(); }
              if (c && labels) { g.shadowBlur = 0; g.fillStyle = color; g.textAlign = 'center'; g.fillText(HB[gi][1].replace(/ .*/, ''), c.x, Math.min.apply(null, pts.map(function (p) { return p.y; })) - 4); if (glow) g.shadowBlur = 8; }
            }
          }
        }
      }, 10));
    }
  });

  // --- Coins ---------------------------------------------------------------------
  function playerCenter() {
    var p = O().player();
    if (!p) return null;
    if (p.update_bbox) p.update_bbox();
    var b = p.bbox;
    return b ? { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 } : { x: p.x, y: p.y };
  }

  M.register({
    id: 'coin-magnet', name: 'Coin Magnet', category: CAT,
    description: 'Coins near you fly into your hands.',
    settings: {
      radius: { type: 'slider', label: 'Range', default: 450, min: 50, max: 3000, step: 25, unit: ' px' },
      speed: { type: 'slider', label: 'Pull speed', default: 900, min: 100, max: 5000, step: 50, unit: ' px/s' },
      ring: { type: 'toggle', label: 'Show range', default: true }
    },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) {
        var c = playerCenter(); if (!c) return;
        var r = ctx.get('radius'), step = ctx.get('speed') * (rt.dt || 0.016);
        O().instances('coins').forEach(function (coin) {
          var dx = c.x - coin.x, dy = c.y - coin.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d > r || d < 1) return;
          var k = Math.min(1, step / d);
          O().setPos(coin, coin.x + dx * k, coin.y + dy * k);
        });
      }));
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!ctx.get('ring') || !info.player) return;
        var c = playerCenter(), o = O();
        var a = o.toScreen(info.player.layer, c.x, c.y), b = o.toScreen(info.player.layer, c.x + ctx.get('radius'), c.y);
        if (!a || !b) return;
        g.strokeStyle = 'rgba(253,224,71,.35)'; g.setLineDash([6, 6]); g.lineWidth = 1.5;
        g.beginPath(); g.arc(a.x, a.y, Math.abs(b.x - a.x), 0, 6.283); g.stroke();
      }));
    }
  });

  M.register({
    id: 'collect-coins', name: 'Collect All Coins', category: CAT, kind: 'action', keybind: '',
    description: 'Pulls every coin in the level to you at once.',
    onRun: function (ctx) {
      var c = playerCenter(); if (!c) return;
      var coins = O().instances('coins');
      coins.forEach(function (coin) { O().setPos(coin, c.x, c.y); });
      ctx.notify(coins.length ? 'Grabbed ' + coins.length + ' coin' + (coins.length > 1 ? 's' : '') : 'No coins left here');
    }
  });

  // --- Level navigation ----------------------------------------------------------
  M.register({
    id: 'next-level', name: 'Next Level', category: CAT, kind: 'action', keybind: 'BracketRight',
    description: 'Skip to the next level.',
    onRun: function (ctx) { if (!O().nextLevel()) ctx.notify('No next level from here', 'error'); }
  });
  M.register({
    id: 'prev-level', name: 'Previous Level', category: CAT, kind: 'action', keybind: 'BracketLeft',
    description: 'Go back one level.',
    onRun: function (ctx) { if (!O().prevLevel()) ctx.notify('No previous level from here', 'error'); }
  });
  M.register({
    id: 'level-warp', name: 'Level Warp', category: CAT, kind: 'action', keybind: '',
    description: 'Jump to any level by number.',
    settings: { level: { type: 'slider', label: 'Level', default: 1, min: 1, max: 100, step: 1 } },
    onRun: function (ctx) {
      var n = ctx.get('level');
      if (!O().goToLevel(n)) ctx.notify('Level ' + n + ' doesn’t exist in this version', 'error');
    }
  });

  // --- Time & camera --------------------------------------------------------------
  M.register({
    id: 'game-speed', name: 'Game Speed', category: CAT, keybind: '',
    description: 'Slow-mo for practice, or speed the whole game up.',
    settings: { speed: { type: 'slider', label: 'Game speed', default: 0.5, min: 0.05, max: 3, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) { O().override(rt, 'timescale', ctx.get('speed')); }));
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale !== 1 && rt.timescale > 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'zoom', name: 'Zoom', category: CAT, keybind: '',
    description: 'Zoom the camera out to see more of the level (or in).',
    settings: { zoom: { type: 'slider', label: 'Zoom', default: 0.6, min: 0.2, max: 2.5, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) {
        var L = rt.running_layout; if (!L) return;
        O().override(L, 'scale', ctx.get('zoom'));
        if (L.boundScrolling !== undefined) O().override(L, 'boundScrolling', false);
      }));
    },
    onDisable: function () {
      var rt = O().rt(); var L = rt && rt.running_layout;
      if (L) { O().unset(L, 'scale'); O().unset(L, 'boundScrolling'); if (L.scale !== 1) L.scale = 1; }
      O().redraw();
    }
  });

  // --- Hazards ---------------------------------------------------------------------
  M.register({
    id: 'no-spikes', name: 'No Spikes', category: CAT,
    description: 'Removes spikes: they disappear and can’t hurt you.',
    onEnable: function (ctx) {
      O().lockHazards('no-spikes', true);
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances('spikes').forEach(function (s) { if (s.visible) { s.visible = false; hidden.push(s); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (s) { s.visible = true; }); O().redraw(); });
    },
    onDisable: function () { O().lockHazards('no-spikes', false); }
  });

  M.register({
    id: 'freeze-rockets', name: 'Freeze Rockets', category: CAT,
    description: 'Rockets stop in mid-air and launchers stop firing.',
    settings: { safe: { type: 'toggle', label: 'Also make rockets harmless', default: true } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeTick(function () {
        O().instances('rockets').forEach(function (r) {
          (r.behavior_insts || []).forEach(function (b) {
            var n = b.type && b.type.name;
            if ((n === 'Bullet' || n === 'Turret') && b.enabled !== false) { b.enabled = false; touched.push(b); }
          });
          if (ctx.get('safe') && r.collisionsEnabled) r.collisionsEnabled = false;
        });
      }));
      ctx.onCleanup(function () {
        touched.forEach(function (b) { b.enabled = true; });
        O().instances('rockets').forEach(function (r) { r.collisionsEnabled = true; });
      });
    }
  });

  M.register({
    id: 'no-gravity-zones', name: 'No Gravity Zones', category: CAT,
    description: 'Gravity zones stop flipping or changing your gravity.',
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeTick(function () {
        O().instances('gravity').forEach(function (z) { if (z.collisionsEnabled !== false) { z.collisionsEnabled = false; touched.push(z); } });
      }));
      ctx.onCleanup(function () { touched.forEach(function (z) { z.collisionsEnabled = true; }); });
    }
  });

  M.register({
    id: 'hide-decor', name: 'Hide Decorations', category: CAT,
    description: 'Removes background particles and decorations for a cleaner view.',
    onEnable: function (ctx) {
      var hidden = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances('decor').forEach(function (d) { if (d.visible) { d.visible = false; hidden.push(d); } });
      }));
      ctx.onCleanup(function () { hidden.forEach(function (d) { d.visible = true; }); O().redraw(); });
    }
  });
})();
