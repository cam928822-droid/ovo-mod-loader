// OvO Client - Player modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Player';

  function stop(b) { if (b) { b.dx = 0; b.dy = 0; } }
  function centerOf(inst) {
    if (inst.update_bbox) inst.update_bbox();
    var bb = inst.bbox;
    return bb ? { x: (bb.left + bb.right) / 2, y: (bb.top + bb.bottom) / 2 } : { x: inst.x, y: inst.y };
  }
  function flag() { return O().instances('flag')[0] || null; }
  function tpToFlag() {
    var o = O(), p = o.player(), f = flag();
    if (!p || !f) return false;
    var c = centerOf(f);
    o.setPos(p, c.x, c.y);
    stop(o.platform());
    return true;
  }

  M.register({
    id: 'god-mode', name: 'God Mode', category: CAT, keybind: 'KeyG',
    description: 'Spikes and rockets can’t kill you.',
    onEnable: function () { O().lockHazards('god-mode', true); },
    onDisable: function () { O().lockHazards('god-mode', false); }
  });

  M.register({
    id: 'tp-flag', name: 'Teleport to Finish', category: CAT, kind: 'action', keybind: 'KeyT',
    description: 'Jump straight to the level’s end flag.',
    onRun: function (ctx) { if (!tpToFlag()) ctx.notify('No end flag in this level', 'error'); }
  });

  M.register({
    id: 'click-tp', name: 'Click Teleport', category: CAT,
    description: 'Click anywhere on the game to teleport there.',
    settings: {
      button: { type: 'select', label: 'Mouse button', default: 'right', options: [{ value: 'right', label: 'Right click' }, { value: 'middle', label: 'Middle click' }, { value: 'shift', label: 'Shift + left' }] }
    },
    onEnable: function (ctx) {
      var cv = O().canvas() || document;
      ctx.listen(cv, 'mousedown', function (e) {
        var mode = ctx.get('button');
        var ok = (mode === 'right' && e.button === 2) || (mode === 'middle' && e.button === 1) || (mode === 'shift' && e.button === 0 && e.shiftKey);
        if (!ok) return;
        var o = O(), p = o.player();
        if (!p) return;
        var pos = o.toLayer(p.layer, e.clientX, e.clientY);
        if (!pos) return;
        e.preventDefault(); e.stopPropagation();
        o.setPos(p, pos.x, pos.y);
        stop(o.platform());
      }, true);
      ctx.listen(cv, 'contextmenu', function (e) { if (ctx.get('button') === 'right') e.preventDefault(); }, true);
    }
  });

  M.register({
    id: 'checkpoint', name: 'Checkpoints', category: CAT,
    description: 'Save your position with one key and jump back to it with another. Great for practice.',
    settings: {
      saveKey: { type: 'key', label: 'Save checkpoint key', default: 'KeyC' },
      loadKey: { type: 'key', label: 'Go to checkpoint key', default: 'KeyV' },
      marker: { type: 'toggle', label: 'Show marker', default: true },
      color: { type: 'color', label: 'Marker color', default: '#22d3ee', showIf: 'marker' }
    },
    onEnable: function (ctx) {
      var saved = {};
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat) return;
        var o = O(), p = o.player(), name = o.layoutName();
        if (!p) return;
        if (e.code === ctx.get('saveKey')) {
          saved[name] = { x: p.x, y: p.y };
          ctx.notify('Checkpoint saved');
        } else if (e.code === ctx.get('loadKey')) {
          var s = saved[name];
          if (!s) return ctx.notify('No checkpoint in this level yet', 'error');
          o.setPos(p, s.x, s.y);
          stop(o.platform());
        }
      }, true);
      ctx.onCleanup(O().onDraw(function (g, info) {
        if (!ctx.get('marker') || !info.player) return;
        var s = saved[O().layoutName()];
        if (!s) return;
        var pt = O().toScreen(info.player.layer, s.x, s.y);
        if (!pt) return;
        var c = ctx.get('color');
        g.strokeStyle = c; g.fillStyle = O().hexA(c, 0.25); g.lineWidth = 2;
        g.beginPath(); g.moveTo(pt.x, pt.y + 14); g.lineTo(pt.x, pt.y - 26); g.stroke();
        g.beginPath(); g.moveTo(pt.x, pt.y - 26); g.lineTo(pt.x + 18, pt.y - 20); g.lineTo(pt.x, pt.y - 14); g.closePath(); g.fill(); g.stroke();
      }));
    }
  });

  M.register({
    id: 'restart', name: 'Quick Restart', category: CAT, kind: 'action', keybind: '',
    description: 'Restart the current level instantly.',
    onRun: function (ctx) { if (!O().restart()) ctx.notify('Not in a level', 'error'); }
  });

  // Remember where each level starts.
  var spawn = null;
  M.on('levelStart', function () {
    var p = M.ovo && M.ovo.player();
    spawn = p ? { layout: M.ovo.layoutName(), x: p.x, y: p.y } : null;
  });
  M.register({
    id: 'tp-start', name: 'Teleport to Start', category: CAT, kind: 'action', keybind: '',
    description: 'Go back to where the level started, without restarting it.',
    onRun: function (ctx) {
      var o = O(), p = o.player();
      if (!p || !spawn || spawn.layout !== o.layoutName()) return ctx.notify('No start position yet', 'error');
      o.setPos(p, spawn.x, spawn.y);
      stop(o.platform());
    }
  });

  M.register({
    id: 'ghost', name: 'Ghost', category: CAT,
    description: 'Make your character see-through, or fully invisible.',
    settings: { opacity: { type: 'slider', label: 'Visibility', default: 0.35, min: 0, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        var parts = O().playerParts();
        for (var i = 0; i < parts.length; i++) {
          O().base(parts[i], 'opacity');
          parts[i].opacity = ctx.get('opacity');
          if (touched.indexOf(parts[i]) === -1) touched.push(parts[i]);
        }
      }));
      ctx.onCleanup(function () { touched.forEach(function (p) { O().restore(p, 'opacity'); }); O().redraw(); });
    }
  });

  M.register({
    id: 'anti-void', name: 'Anti-Void', category: CAT,
    description: 'Fall off the map and you’re put back on the last solid ground.',
    settings: { drop: { type: 'slider', label: 'Rescue after falling', default: 900, min: 200, max: 4000, step: 50, unit: ' px' } },
    onEnable: function (ctx) {
      var safe = null, layout = '';
      ctx.onCleanup(O().onAfterTick(function (rt) {
        var o = O(), p = o.player();
        if (!p) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); safe = null; }
        if (o.onFloor()) { safe = { x: p.x, y: p.y }; return; }
        var lh = rt.running_layout ? rt.running_layout.height : Infinity;
        if (safe && (p.y > safe.y + ctx.get('drop') || p.y > lh + 100)) {
          o.setPos(p, safe.x, safe.y - 4);
          stop(o.platform());
          ctx.notify('Saved you from the void');
        }
      }));
    }
  });

  M.register({
    id: 'auto-finish', name: 'Auto Finish', category: CAT,
    description: 'Teleports you to the flag a moment after each level starts.',
    settings: { delay: { type: 'slider', label: 'Delay', default: 1, min: 0.1, max: 10, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var timer = null;
      function schedule() {
        clearTimeout(timer);
        timer = setTimeout(tpToFlag, ctx.get('delay') * 1000);
      }
      ctx.on('levelStart', schedule);
      if (O().inLevel()) schedule();
      ctx.onCleanup(function () { clearTimeout(timer); });
    }
  });

  M.register({
    id: 'freeze', name: 'Freeze Player', category: CAT,
    description: 'Hold your character perfectly still in the air.',
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function () {
        var b = O().platform();
        if (b) { b.enabled = false; stop(b); }
      }));
    },
    onDisable: function () { var b = O().platform(); if (b) b.enabled = true; }
  });
})();
