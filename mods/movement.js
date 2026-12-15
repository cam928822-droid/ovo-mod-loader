// OvO Client - Movement modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Movement';
  function beforeTick(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function plat() { return O() && O().platform(); }
  function dt() { var rt = O().rt(); return rt ? (rt.dt || 0) : 0; }

  M.register({
    id: 'speed', name: 'Speed', category: CAT,
    description: 'Run faster (or slower), with a separate multiplier for mid-air.',
    settings: {
      ground: { type: 'slider', label: 'Ground speed', default: 1.6, min: 0.25, max: 5, step: 0.05, unit: '×' },
      air: { type: 'slider', label: 'Air speed', default: 1.6, min: 0.25, max: 5, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var p = plat(); if (!p) return;
        O().scale(p, 'maxspeed', O().onFloor() ? ctx.get('ground') : ctx.get('air'));
      });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'maxspeed'); }
  });

  M.register({
    id: 'jump', name: 'Jump Boost', category: CAT,
    description: 'Jump higher (or lower).',
    settings: { power: { type: 'slider', label: 'Jump power', default: 1.35, min: 0.3, max: 4, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var p = plat(); if (p) O().scale(p, 'jumpStrength', ctx.get('power')); });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'jumpStrength'); }
  });

  M.register({
    id: 'gravity', name: 'Gravity', category: CAT,
    description: 'Change how hard gravity pulls you. 0.3 feels like the moon.',
    settings: { amount: { type: 'slider', label: 'Gravity', default: 0.55, min: 0, max: 3, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var p = plat(); if (p) O().scale(p, 'g', ctx.get('amount')); });
    },
    onDisable: function () { var p = plat(); if (p) O().unset(p, 'g'); }
  });

  M.register({
    id: 'noclip', name: 'Noclip', category: CAT, keybind: 'KeyN',
    description: 'Fly freely through walls and floors with the arrow keys / WASD.',
    settings: {
      speed: { type: 'slider', label: 'Speed', default: 700, min: 100, max: 3000, step: 50, unit: ' px/s' },
      fast: { type: 'slider', label: 'Speed while holding Shift', default: 2.5, min: 1, max: 6, step: 0.25, unit: '×' },
      safe: { type: 'toggle', label: 'Ignore spikes and rockets', default: true }
    },
    onEnable: function (ctx) {
      O().lockHazards('noclip', ctx.get('safe'));
      beforeTick(ctx, function () {
        var o = O(), p = o.player(), b = o.platform();
        if (!p || !b) return;
        b.enabled = false;
        b.dx = 0; b.dy = 0;
        var push = o.behavior(p, 'PushOutSolid'); if (push) push.enabled = false;
        var d = dt(); if (!d) return;
        var sp = ctx.get('speed') * (o.down('ShiftLeft', 'ShiftRight') ? ctx.get('fast') : 1);
        var ix = o.inputX(), iy = (o.down('ArrowDown', 'KeyS') ? 1 : 0) - (o.down('ArrowUp', 'KeyW', 'Space') ? 1 : 0);
        if (ix || iy) o.setPos(p, p.x + ix * sp * d, p.y + iy * sp * d);
      });
    },
    onSettingChange: function (ctx, key) { if (key === 'safe') O().lockHazards('noclip', ctx.get('safe')); },
    onDisable: function () {
      var o = O(); o.lockHazards('noclip', false);
      var p = o.player(), b = o.platform();
      if (b) { b.enabled = true; b.dx = 0; b.dy = 0; }
      var push = o.behavior(p, 'PushOutSolid'); if (push) push.enabled = true;
    }
  });

  M.register({
    id: 'fly', name: 'Fly', category: CAT, keybind: 'KeyF',
    description: 'Float with no gravity. Walls still stop you (use Noclip to pass through).',
    settings: { speed: { type: 'slider', label: 'Vertical speed', default: 450, min: 100, max: 2000, step: 25, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        o.override(b, 'g', 0);
        var iy = o.inputY();
        b.dy = iy * ctx.get('speed');
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'g'); b.dy = 0; } }
  });

  M.register({
    id: 'air-jump', name: 'Air Jump', category: CAT,
    description: 'Jump again in mid-air. Set a limit or go infinite.',
    settings: {
      limit: { type: 'slider', label: 'Air jumps (0 = infinite)', default: 0, min: 0, max: 10, step: 1 },
      power: { type: 'slider', label: 'Air jump power', default: 1, min: 0.3, max: 2.5, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      var used = 0;
      beforeTick(ctx, function () { if (O().onFloor()) used = 0; });
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || ['ArrowUp', 'KeyW', 'Space'].indexOf(e.code) === -1) return;
        var o = O(), b = o.platform();
        if (!b || !b.enabled || o.onFloor()) return;
        var lim = ctx.get('limit');
        if (lim && used >= lim) return;
        used++;
        b.dy = -Math.abs(b.jumpStrength) * ctx.get('power');
      }, true);
    }
  });

  M.register({
    id: 'glide', name: 'Glide', category: CAT,
    description: 'Hold jump while falling to drift down slowly.',
    settings: { fall: { type: 'slider', label: 'Glide fall speed', default: 120, min: 0, max: 600, step: 10, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform();
        if (b && !o.onFloor() && o.jumpHeld() && b.dy > ctx.get('fall')) b.dy = ctx.get('fall');
      });
    }
  });

  // Dash: short burst in the direction you're moving.
  var dashUntil = 0, dashDir = 1, dashHooked = false, dashPower = 1400, dashLift = true;
  M.register({
    id: 'dash', name: 'Dash', category: CAT, kind: 'action', keybind: 'KeyQ',
    description: 'Burst forward in the direction you are moving.',
    settings: {
      power: { type: 'slider', label: 'Dash speed', default: 1400, min: 400, max: 4000, step: 50, unit: ' px/s' },
      time: { type: 'slider', label: 'Dash length', default: 0.15, min: 0.05, max: 0.6, step: 0.01, unit: ' s' },
      lift: { type: 'toggle', label: 'Cancel falling while dashing', default: true }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform();
      if (!b) return;
      dashDir = o.inputX() || (b.dx < 0 ? -1 : 1);
      dashPower = ctx.get('power');
      dashUntil = performance.now() + ctx.get('time') * 1000;
      dashLift = !!ctx.get('lift');
      if (!dashHooked) {
        dashHooked = true;
        o.onBeforeTick(function () {
          var bb = O().platform(); if (!bb) return;
          if (performance.now() < dashUntil) {
            O().override(bb, 'maxspeed', dashPower);
            bb.dx = dashDir * dashPower;
            if (dashLift && bb.dy > 0) bb.dy = 0;
          } else {
            O().unset(bb, 'maxspeed');
          }
        });
      }
    }
  });

  M.register({
    id: 'air-brake', name: 'Air Brake', category: CAT, kind: 'action', keybind: '',
    description: 'Instantly stop all movement.',
    onRun: function () { var b = plat(); if (b) { b.dx = 0; b.dy = 0; } }
  });

  M.register({
    id: 'auto-jump', name: 'Auto Jump', category: CAT,
    description: 'Jumps the moment you land (bunny hop).',
    settings: { mode: { type: 'select', label: 'When', default: 'hold', options: [{ value: 'hold', label: 'While holding jump' }, { value: 'always', label: 'Always' }] } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var o = O(), b = o.platform();
        if (b && b.enabled && o.onFloor() && (ctx.get('mode') === 'always' || o.jumpHeld())) b.simjump = true;
      });
    }
  });

  M.register({
    id: 'auto-walk', name: 'Auto Walk', category: CAT,
    description: 'Keeps running without holding a key.',
    settings: { dir: { type: 'select', label: 'Direction', default: 'right', options: [{ value: 'right', label: 'Right →' }, { value: 'left', label: '← Left' }] } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () {
        var b = plat(); if (!b) return;
        if (ctx.get('dir') === 'left') b.simleft = true; else b.simright = true;
      });
    }
  });

  M.register({
    id: 'acceleration', name: 'Acceleration', category: CAT,
    description: 'Reach full speed faster (or slower).',
    settings: { mult: { type: 'slider', label: 'Acceleration', default: 3, min: 0.2, max: 10, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().scale(b, 'acc', ctx.get('mult')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'acc'); }
  });

  M.register({
    id: 'ice', name: 'Ice Physics', category: CAT,
    description: 'Slippery floors: you keep sliding after letting go.',
    settings: { grip: { type: 'slider', label: 'Grip', default: 0.12, min: 0.02, max: 1, step: 0.01, unit: '×' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().scale(b, 'dec', ctx.get('grip')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'dec'); }
  });

  M.register({
    id: 'max-fall', name: 'Fall Speed Limit', category: CAT,
    description: 'Cap (or raise) how fast you can fall.',
    settings: { max: { type: 'slider', label: 'Max fall speed', default: 500, min: 50, max: 4000, step: 50, unit: ' px/s' } },
    onEnable: function (ctx) {
      beforeTick(ctx, function () { var b = plat(); if (b) O().override(b, 'maxFall', ctx.get('max')); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'maxFall'); }
  });

  M.register({
    id: 'bounce', name: 'Bounce', category: CAT,
    description: 'Bounce back up when you land hard, like a rubber ball.',
    settings: {
      bounciness: { type: 'slider', label: 'Bounciness', default: 0.7, min: 0.1, max: 1.2, step: 0.05 },
      min: { type: 'slider', label: 'Minimum landing speed', default: 350, min: 50, max: 1500, step: 25, unit: ' px/s' }
    },
    onEnable: function (ctx) {
      var lastDy = 0, wasFloor = true;
      beforeTick(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        var fl = o.onFloor();
        if (fl && !wasFloor && lastDy > ctx.get('min')) b.dy = -lastDy * ctx.get('bounciness');
        wasFloor = fl;
        lastDy = b.dy;
      });
    }
  });

  M.register({
    id: 'step-boost', name: 'Speed Burst', category: CAT, keybind: '',
    description: 'A big speed boost while held. Set its keybind to Hold mode.',
    settings: { mult: { type: 'slider', label: 'Burst speed', default: 2.5, min: 1, max: 6, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      if (!M.getKeybind('step-boost')) ctx.notify('Tip: give this a keybind in Hold mode');
      beforeTick(ctx, function () {
        var b = plat(); if (!b) return;
        O().scale(b, 'maxspeed', ctx.get('mult'));
        O().scale(b, 'acc', ctx.get('mult') * 2);
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'maxspeed'); O().unset(b, 'acc'); } }
  });
})();
