// OvO Client - Fun: chaos physics and silly stuff
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Fun';
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function unclamp(b, v) { O().override(b, 'maxspeed', Math.max(b.maxspeed, Math.abs(v))); }

  // =========================================================================
  // Chaos physics
  // =========================================================================
  M.register({
    id: 'random-gravity', name: 'Random Gravity', category: CAT,
    description: 'Gravity changes to a random strength every few seconds.',
    settings: {
      every: { type: 'slider', label: 'Change every', default: 4, min: 1, max: 20, step: 0.5, unit: ' s' },
      min: { type: 'slider', label: 'Weakest', default: 0.15, min: 0, max: 1, step: 0.05, unit: '×' },
      max: { type: 'slider', label: 'Strongest', default: 2.2, min: 1, max: 4, step: 0.1, unit: '×' }
    },
    onEnable: function (ctx) {
      var mult = 1, t = 0;
      ctx.on('tick', function (dt) {
        t += dt;
        if (t >= ctx.get('every')) { t = 0; mult = rnd(ctx.get('min'), ctx.get('max')); F().textAtPlayer('GRAVITY ' + mult.toFixed(2) + '×', { color: mult < 1 ? '#22d3ee' : '#ff9f43', size: 16 }); }
      });
      bt(ctx, function () { var b = plat(); if (b) O().scale(b, 'g', mult); });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'g'); }
  });

  M.register({
    id: 'earthquake', name: 'Earthquake', category: CAT,
    description: 'The screen shakes and the ground keeps bumping you around.',
    settings: { power: { type: 'slider', label: 'Strength', default: 5, min: 1, max: 20, step: 1 } },
    onEnable: function (ctx) {
      ctx.on('tick', function () { F().shake(ctx.get('power')); });
      bt(ctx, function () {
        var b = plat(); if (!b || Math.random() > 0.04) return;
        b.dx += rnd(-1, 1) * ctx.get('power') * 40;
        if (O().onFloor()) b.dy = -ctx.get('power') * 25;
      });
    }
  });

  M.register({
    id: 'trampoline', name: 'Trampoline Floors', category: CAT,
    description: 'Every floor is bouncy. Land and you fly back up.',
    settings: { power: { type: 'slider', label: 'Bounce power', default: 1.1, min: 0.5, max: 2.5, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      ctx.on('playerLand', function (dy) {
        var b = plat(); if (!b || dy < 120) return;
        b.dy = -Math.max(b.jumpStrength * ctx.get('power'), dy * 0.92);
        F().burstAtPlayer({ count: 8, color: '#a3e635', speed: 140, angle: Math.PI / 2, spread: 2, life: 0.4 });
      });
    }
  });

  M.register({
    id: 'moon-mode', name: 'Moon Mode', category: CAT,
    description: 'Low gravity, floaty jumps and slow falls, like walking on the moon.',
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (!b) return; O().scale(b, 'g', 0.22); O().scale(b, 'jumpStrength', 0.75); O().scale(b, 'maxFall', 0.35); });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'g'); O().unset(b, 'jumpStrength'); O().unset(b, 'maxFall'); } }
  });

  M.register({
    id: 'charge-jump', name: 'Charge Jump', category: CAT,
    description: 'Hold the charge key, then let go for a super jump. The longer you hold, the higher you go.',
    settings: {
      key: { type: 'key', label: 'Charge key', default: 'KeyU' },
      max: { type: 'slider', label: 'Max power', default: 2.6, min: 1.2, max: 5, step: 0.1, unit: '×' },
      time: { type: 'slider', label: 'Time to full charge', default: 1.2, min: 0.3, max: 4, step: 0.1, unit: ' s' },
      air: { type: 'toggle', label: 'Works in mid-air', default: false }
    },
    onEnable: function (ctx) {
      var charge = 0, held = false;
      ctx.on('tick', function (dt) {
        var down = !!O().keys[ctx.get('key')];
        if (down) { charge = Math.min(1, charge + dt / ctx.get('time')); held = true; }
        else if (held) {
          held = false;
          var b = plat();
          if (b && (O().onFloor() || ctx.get('air'))) {
            b.dy = -b.jumpStrength * (1 + (ctx.get('max') - 1) * charge);
            F().burstAtPlayer({ count: Math.round(10 + 30 * charge), color: '#ffd166', speed: 260, angle: Math.PI / 2, spread: 1.4, life: 0.5 });
            if (charge > 0.95) F().textAtPlayer('MAX!', { color: '#ffd166' });
          }
          charge = 0;
        }
      });
      draw(ctx, function (g, info) {
        if (!held || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(c.x - 22, c.y - 52, 44, 7);
        g.fillStyle = charge > 0.95 ? '#ff4d6d' : '#ffd166'; g.fillRect(c.x - 21, c.y - 51, 42 * charge, 5);
      }, 14);
    }
  });

  M.register({
    id: 'rocket-boots', name: 'Rocket Boots', category: CAT,
    description: 'Hold the boost key to fly upward on rocket power. Fuel refills on the ground.',
    settings: {
      key: { type: 'key', label: 'Boost key', default: 'KeyE' },
      thrust: { type: 'slider', label: 'Thrust', default: 2600, min: 800, max: 8000, step: 100 },
      fuel: { type: 'slider', label: 'Fuel', default: 1.5, min: 0.3, max: 10, step: 0.1, unit: ' s' }
    },
    onEnable: function (ctx) {
      var fuel = ctx.get('fuel');
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0.016;
        if (O().onFloor()) fuel = Math.min(ctx.get('fuel'), fuel + dt * 2);
        if (O().keys[ctx.get('key')] && fuel > 0) {
          fuel -= dt;
          b.dy = Math.max(b.dy - ctx.get('thrust') * dt, -b.jumpStrength * 1.2);
          var c = F().playerCenter();
          if (c) F().burst(c.x, c.bottom, { count: 3, colors: ['#ff9f43', '#ffd166', '#ff4d6d'], speed: 260, angle: Math.PI / 2, spread: 0.6, life: 0.35, gravity: -200, size: 6 });
        }
      });
      draw(ctx, function (g, info) {
        if (!info.player || fuel >= ctx.get('fuel')) return;
        var c = O().center(info.player); if (!c) return;
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(c.x + 22, c.y - 30, 6, 60);
        var k = Math.max(0, fuel / ctx.get('fuel'));
        g.fillStyle = k > 0.3 ? '#ff9f43' : '#ff4d6d'; g.fillRect(c.x + 23, c.y + 29 - 58 * k, 4, 58 * k);
      }, 14);
    }
  });

  M.register({
    id: 'grapple', name: 'Grappling Hook', category: CAT,
    description: 'Hold the mouse button on a spot to shoot a rope and swing toward it.',
    settings: {
      button: { type: 'select', label: 'Mouse button', default: 'left', options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }] },
      range: { type: 'slider', label: 'Rope range', default: 700, min: 150, max: 3000, step: 50, unit: ' px' },
      pull: { type: 'slider', label: 'Pull strength', default: 2800, min: 500, max: 10000, step: 100 },
      color: { type: 'color', label: 'Rope color', default: '#e5e7eb' }
    },
    onEnable: function (ctx) {
      var anchor = null;
      var cv = O().canvas() || document;
      var btn = function () { return ctx.get('button') === 'right' ? 2 : 0; };
      ctx.listen(cv, 'mousedown', function (e) {
        if (e.button !== btn()) return;
        var p = O().player(); if (!p) return;
        var w = O().toLayer(p.layer, e.clientX, e.clientY); if (!w) return;
        if (Math.hypot(w.x - p.x, w.y - p.y) > ctx.get('range')) { F().textAtPlayer('too far', { size: 12 }); return; }
        anchor = w; e.preventDefault(); e.stopPropagation();
        F().sfx.whoosh();
      }, true);
      ctx.listen(window, 'mouseup', function (e) { if (e.button === btn()) anchor = null; }, true);
      ctx.listen(cv, 'contextmenu', function (e) { if (ctx.get('button') === 'right') e.preventDefault(); }, true);
      ctx.on('layoutChanged', function () { anchor = null; });
      bt(ctx, function (rt) {
        var p = O().player(), b = plat(); if (!p || !b) return;
        if (!anchor) { O().unset(b, 'maxspeed'); return; }
        var dt = rt.dt || 0.016, dx = anchor.x - p.x, dy = anchor.y - p.y, d = Math.hypot(dx, dy) || 1;
        b.dx += dx / d * ctx.get('pull') * dt; b.dy += dy / d * ctx.get('pull') * dt;
        O().override(b, 'maxspeed', 1400);
      });
      draw(ctx, function (g, info) {
        if (!anchor || !info.player) return;
        var a = O().toScreen(info.player.layer, anchor.x, anchor.y), c = O().center(info.player); if (!a || !c) return;
        g.strokeStyle = ctx.get('color'); g.lineWidth = 2.5; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(a.x, a.y); g.stroke();
        g.fillStyle = ctx.get('color'); g.beginPath(); g.arc(a.x, a.y, 5, 0, 6.283); g.fill();
      }, 14);
      ctx.onCleanup(function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); });
    }
  });

  M.register({
    id: 'wind', name: 'Wind', category: CAT,
    description: 'A strong wind with gusts pushes you sideways.',
    settings: {
      force: { type: 'slider', label: 'Wind strength', default: 500, min: 50, max: 3000, step: 50 },
      dir: { type: 'select', label: 'Blows', default: 'left', options: [{ value: 'left', label: '← Left' }, { value: 'right', label: 'Right →' }, { value: 'switch', label: 'Switches' }] },
      gusts: { type: 'toggle', label: 'Gusts', default: true }
    },
    onEnable: function (ctx) {
      var t = 0;
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0.016; t += dt;
        var d = ctx.get('dir') === 'left' ? -1 : ctx.get('dir') === 'right' ? 1 : (Math.sin(t * 0.4) > 0 ? 1 : -1);
        var gust = ctx.get('gusts') ? 0.6 + 0.8 * Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.63)) : 1;
        b.dx += d * ctx.get('force') * gust * dt * 3;
        if (Math.random() < 0.3) { var c = F().playerCenter(); if (c) F().burst(c.x - d * 400 + rnd(-50, 50), c.y + rnd(-200, 200), { count: 1, color: 'rgba(200,220,255,.7)', speed: 600 * gust, angle: d > 0 ? 0 : Math.PI, spread: 0.1, gravity: 0, life: 0.9, size: 3 }); }
      });
    }
  });

  M.register({
    id: 'reverse-controls', name: 'Reverse Controls', category: CAT, keybind: '',
    description: 'Left goes right and right goes left. Good luck.',
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (!b) return; var l = b.simleft; b.simleft = b.simright; b.simright = l; });
    }
  });

  M.register({
    id: 'sonic', name: 'Sonic Mode', category: CAT,
    description: 'Gotta go fast: huge speed, instant acceleration and a blue speed trail.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 2.8, min: 1.5, max: 6, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      bt(ctx, function () {
        var b = plat(); if (!b) return;
        O().scale(b, 'maxspeed', ctx.get('speed')); O().scale(b, 'acc', 4);
        if (Math.abs(b.dx) > 500) { var c = F().playerCenter(); if (c) F().burst(c.x, c.y, { count: 2, colors: ['#3b82f6', '#60a5fa', '#e0f2fe'], speed: 30, gravity: 0, life: 0.35, size: 7, jitter: 30 }); }
      });
    },
    onDisable: function () { var b = plat(); if (b) { O().unset(b, 'maxspeed'); O().unset(b, 'acc'); } }
  });

  M.register({
    id: 'chaos-teleport', name: 'Chaos Teleport', category: CAT,
    description: 'Every few seconds you get teleported a short random distance.',
    settings: {
      every: { type: 'slider', label: 'Every', default: 5, min: 1, max: 30, step: 0.5, unit: ' s' },
      range: { type: 'slider', label: 'Range', default: 180, min: 30, max: 1000, step: 10, unit: ' px' }
    },
    onEnable: function (ctx) {
      var t = 0;
      ctx.on('tick', function (dt) {
        t += dt; if (t < ctx.get('every')) return; t = 0;
        var o = O(), p = o.player(); if (!p) return;
        for (var i = 0; i < 15; i++) {
          var x = p.x + rnd(-1, 1) * ctx.get('range'), y = p.y + rnd(-1, 0.3) * ctx.get('range');
          if (!o.solidAt(p, x, y)) {
            F().burstAtPlayer({ count: 16, color: '#b388ff', speed: 200, gravity: 0, life: 0.4 });
            o.setPos(p, x, y);
            F().burstAtPlayer({ count: 16, color: '#b388ff', speed: 200, gravity: 0, life: 0.4 });
            return;
          }
        }
      });
    }
  });

  M.register({
    id: 'spring-walls', name: 'Bouncy Walls', category: CAT,
    description: 'Run into a wall and you bounce off it like a pinball.',
    settings: { bounce: { type: 'slider', label: 'Bounciness', default: 0.9, min: 0.3, max: 1.5, step: 0.05 } },
    onEnable: function (ctx) {
      var prev = 0;
      bt(ctx, function () { var b = plat(); if (b) prev = b.dx; });
      at(ctx, function () {
        var b = plat(), p = O().player(); if (!b || !p) return;
        if (Math.abs(prev) > 220 && Math.abs(b.dx) < 20 && O().solidAt(p, p.x + (prev > 0 ? 2 : -2), p.y)) {
          b.dx = -prev * ctx.get('bounce'); unclamp(b, b.dx);
          if (!O().onFloor()) b.dy = Math.min(b.dy, -250);
          F().burstAtPlayer({ count: 8, color: '#f472b6', speed: 150, life: 0.3 });
        } else if (Math.abs(b.dx) < 340) O().unset(b, 'maxspeed');
      });
    }
  });

  M.register({
    id: 'knockback-spikes', name: 'Knockback Spikes', category: CAT,
    description: 'Spikes don’t kill you, they launch you away instead.',
    settings: { power: { type: 'slider', label: 'Launch power', default: 650, min: 200, max: 2000, step: 50 } },
    onEnable: function (ctx) {
      O().lockHazards('knockback-spikes', true);
      var cool = 0;
      at(ctx, function (rt) {
        cool -= rt.dt || 0; if (cool > 0) return;
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        var pb = p.bbox;
        o.instances(['spike', 'spike2', 'rocket']).forEach(function (s) {
          if (cool > 0) return;
          if (s.update_bbox) s.update_bbox();
          var sb = s.bbox;
          if (!(pb.right > sb.left && pb.left < sb.right && pb.bottom > sb.top && pb.top < sb.bottom)) return;
          var dir = p.x >= s.x ? 1 : -1;
          b.dx = dir * ctx.get('power'); unclamp(b, b.dx); b.dy = -ctx.get('power') * 0.8;
          F().shake(8); F().burstAtPlayer({ count: 14, color: '#ff4d6d', speed: 220, life: 0.4 }); cool = 0.35;
        });
      });
    },
    onDisable: function () { O().lockHazards('knockback-spikes', false); var b = plat(); if (b) O().unset(b, 'maxspeed'); }
  });

  M.register({
    id: 'black-hole', name: 'Black Hole', category: CAT,
    description: 'Drop a black hole at your mouse that sucks in you and the coins.',
    settings: {
      key: { type: 'key', label: 'Place at mouse', default: 'KeyY' },
      strength: { type: 'slider', label: 'Pull', default: 2200, min: 300, max: 8000, step: 100 },
      radius: { type: 'slider', label: 'Radius', default: 500, min: 100, max: 2000, step: 25, unit: ' px' }
    },
    onEnable: function (ctx) {
      var hole = null, mouse = { x: 0, y: 0 };
      ctx.listen(window, 'mousemove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, true);
      ctx.listen(window, 'keydown', function (e) {
        if (e.code !== ctx.get('key') || e.repeat) return;
        var p = O().player(); if (!p) return;
        hole = hole ? null : O().toLayer(p.layer, mouse.x, mouse.y);
        if (hole) F().sfx.boom();
      }, true);
      ctx.on('layoutChanged', function () { hole = null; });
      bt(ctx, function (rt) {
        if (!hole) return;
        var o = O(), p = o.player(), b = o.platform(), dt = rt.dt || 0.016, R = ctx.get('radius');
        if (p && b) {
          var dx = hole.x - p.x, dy = hole.y - p.y, d = Math.hypot(dx, dy);
          if (d < R && d > 5) { var k = ctx.get('strength') * (1 - d / R) * dt; b.dx += dx / d * k; b.dy += dy / d * k; o.override(b, 'maxspeed', 900); }
          else o.unset(b, 'maxspeed');
        }
        o.instances('coins').forEach(function (c) { var dx = hole.x - c.x, dy = hole.y - c.y, d = Math.hypot(dx, dy); if (d < R && d > 4) o.setPos(c, c.x + dx / d * 220 * dt, c.y + dy / d * 220 * dt); });
      });
      draw(ctx, function (g, info) {
        if (!hole || !info.player) return;
        var s = O().toScreen(info.player.layer, hole.x, hole.y); if (!s) return;
        var t = performance.now() / 300;
        var gr = g.createRadialGradient(s.x, s.y, 2, s.x, s.y, 46);
        gr.addColorStop(0, '#000'); gr.addColorStop(0.55, 'rgba(60,0,90,.9)'); gr.addColorStop(1, 'rgba(124,92,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 46, 0, 6.283); g.fill();
        g.strokeStyle = 'rgba(180,140,255,.7)'; g.lineWidth = 2;
        for (var i = 0; i < 3; i++) { g.beginPath(); g.arc(s.x, s.y, 20 + i * 9, t + i, t + i + 2.2); g.stroke(); }
      }, 2);
      ctx.onCleanup(function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); });
    }
  });

  M.register({
    id: 'speed-ramp', name: 'Momentum', category: CAT,
    description: 'The longer you keep running without stopping, the faster you get.',
    hudPos: { x: 45, y: 88 },
    settings: { max: { type: 'slider', label: 'Top multiplier', default: 2.5, min: 1.2, max: 5, step: 0.1, unit: '×' }, rate: { type: 'slider', label: 'Build-up speed', default: 0.4, min: 0.05, max: 2, step: 0.05, unit: '×/s' } },
    onEnable: function (ctx) {
      var mult = 1, hud = ctx.createHud();
      bt(ctx, function (rt) {
        var b = plat(); if (!b) return;
        if (Math.abs(b.dx) > b.maxspeed * 0.8 || Math.abs(b.dx) > 300) mult = Math.min(ctx.get('max'), mult + ctx.get('rate') * (rt.dt || 0.016));
        else if (Math.abs(b.dx) < 60) mult = 1;
        O().scale(b, 'maxspeed', mult);
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span class="dim">Momentum</span> <b class="acc mono">' + mult.toFixed(2) + '×</b>'; });
    },
    onDisable: function () { var b = plat(); if (b) O().unset(b, 'maxspeed'); }
  });

  M.register({
    id: 'pogo', name: 'Pogo Stick', category: CAT,
    description: 'You can’t stop bouncing. Boing boing boing.',
    settings: { height: { type: 'slider', label: 'Bounce height', default: 0.7, min: 0.3, max: 1.6, step: 0.05, unit: '×' } },
    onEnable: function (ctx) {
      bt(ctx, function () { var b = plat(); if (b && b.enabled && O().onFloor() && b.dy >= 0) b.dy = -b.jumpStrength * ctx.get('height'); });
    }
  });

  M.register({
    id: 'ground-slam', name: 'Ground Slam', category: CAT,
    description: 'Press down in mid-air to smash into the ground with a shockwave.',
    settings: { speed: { type: 'slider', label: 'Slam speed', default: 1800, min: 600, max: 5000, step: 100 } },
    onEnable: function (ctx) {
      var slamming = false;
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || (e.code !== 'ArrowDown' && e.code !== 'KeyS')) return;
        var b = plat(); if (!b || O().onFloor()) return;
        slamming = true; b.dx = 0;
      }, true);
      bt(ctx, function () { var b = plat(); if (b && slamming) { O().override(b, 'maxFall', ctx.get('speed')); b.dy = ctx.get('speed'); } });
      ctx.on('playerLand', function () {
        if (!slamming) return;
        slamming = false; var b = plat(); if (b) O().unset(b, 'maxFall');
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom, { count: 40, colors: ['#fff', '#cbd5e1', '#94a3b8'], speed: 420, angle: -Math.PI / 2, spread: Math.PI, gravity: 900, life: 0.6, size: 5 });
        F().shake(14); F().sfx.boom();
      });
    }
  });

  // =========================================================================
  // Silly stuff
  // =========================================================================
  M.register({
    id: 'retro-sfx', name: 'Retro Sound Effects', category: CAT,
    description: '8-bit sounds for jumping, landing, coins, dying and finishing.',
    settings: {
      volume: { type: 'slider', label: 'Volume', default: 0.25, min: 0.02, max: 1, step: 0.01 },
      jump: { type: 'toggle', label: 'Jump', default: true }, land: { type: 'toggle', label: 'Land', default: true },
      coin: { type: 'toggle', label: 'Coins', default: true }, death: { type: 'toggle', label: 'Death', default: true }, win: { type: 'toggle', label: 'Level complete', default: true }
    },
    onEnable: function (ctx) {
      var s = F().sfx;
      ctx.on('tick', function () { F().volume = ctx.get('volume'); });
      ctx.on('playerJump', function () { if (ctx.get('jump')) s.jump(); });
      ctx.on('playerLand', function (dy) { if (ctx.get('land') && dy > 200) s.land(); });
      ctx.on('coinCollected', function () { if (ctx.get('coin')) s.coin(); });
      ctx.on('respawn', function () { if (ctx.get('death')) s.death(); });
      ctx.on('levelComplete', function () { if (ctx.get('win')) s.win(); });
    }
  });

  M.register({
    id: 'party-mode', name: 'Party Mode', category: CAT,
    description: 'Confetti explodes every time you jump.',
    onEnable: function (ctx) {
      ctx.on('playerJump', function () {
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom, { count: 26, color: 'rainbow', speed: 320, angle: -Math.PI / 2, spread: 2.2, shape: 'square', life: 1.1, gravity: 700, size: 7 });
      });
    }
  });

  M.register({
    id: 'emoji-trail', name: 'Emoji Trail', category: CAT,
    description: 'Leave a trail of emoji wherever you run.',
    settings: { emoji: { type: 'text', label: 'Emoji (any, separated by spaces)', default: '⭐ 🔥 💨 ✨' }, rate: { type: 'slider', label: 'Amount', default: 0.25, min: 0.05, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      at(ctx, function () {
        var b = plat(); if (!b || Math.hypot(b.dx, b.dy) < 60 || Math.random() > ctx.get('rate')) return;
        var list = String(ctx.get('emoji')).split(/\s+/).filter(Boolean); if (!list.length) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.y, { count: 1, shape: 'text', text: list[(Math.random() * list.length) | 0], speed: 40, gravity: -40, life: 1.1, size: 5 });
      });
    }
  });

  function partsTransform(ctx, fn) {
    var touched = [];
    ctx.onCleanup(O().onBeforeDraw(function () {
      var t = performance.now() / 1000;
      O().playerParts().forEach(function (p) {
        if (touched.indexOf(p) === -1) { touched.push(p); O().base(p, 'angle'); O().base(p, 'width'); O().base(p, 'height'); }
        fn(p, t);
        p.set_bbox_changed();
      });
    }));
    ctx.onCleanup(function () { touched.forEach(function (p) { O().restore(p, 'angle'); O().restore(p, 'width'); O().restore(p, 'height'); if (p.set_bbox_changed) p.set_bbox_changed(); }); O().redraw(); });
  }
  M.register({
    id: 'wobble', name: 'Wobble', category: CAT,
    description: 'Your character wobbles like jelly.',
    settings: { amount: { type: 'slider', label: 'Wobble', default: 0.35, min: 0.05, max: 1.2, step: 0.05 }, speed: { type: 'slider', label: 'Speed', default: 8, min: 1, max: 25, step: 1 } },
    onEnable: function (ctx) {
      partsTransform(ctx, function (p, t) { p.angle = O().base(p, 'angle') + Math.sin(t * ctx.get('speed') + p.uid) * ctx.get('amount'); });
    }
  });
  M.register({
    id: 'spin', name: 'Spin', category: CAT,
    description: 'Every part of your character spins around.',
    settings: { speed: { type: 'slider', label: 'Spin speed', default: 6, min: 1, max: 30, step: 1 } },
    onEnable: function (ctx) { partsTransform(ctx, function (p, t) { p.angle = O().base(p, 'angle') + t * ctx.get('speed'); }); }
  });
  M.register({
    id: 'squash-stretch', name: 'Squash & Stretch', category: CAT,
    description: 'Cartoon physics: you stretch when you jump and squish when you land.',
    settings: { amount: { type: 'slider', label: 'Amount', default: 0.35, min: 0.1, max: 0.8, step: 0.05 } },
    onEnable: function (ctx) {
      var s = 0;
      ctx.on('playerJump', function () { s = ctx.get('amount'); });
      ctx.on('playerLand', function (dy) { if (dy > 150) s = -ctx.get('amount'); });
      ctx.on('tick', function (dt) { s *= Math.pow(0.002, dt); });
      partsTransform(ctx, function (p) { p.width = O().base(p, 'width') * (1 - s * 0.6); p.height = O().base(p, 'height') * (1 + s); });
    }
  });

  M.register({
    id: 'hype-text', name: 'Hype Text', category: CAT,
    description: 'Pop-up shouts for big jumps, high speed, coins and hard landings.',
    onEnable: function (ctx) {
      var cool = 0, words = { jump: ['WOW!', 'SICK!', 'YEET!', 'HUGE!'], fast: ['ZOOM!', 'SPEEDY!', 'NYOOM!'], coin: ['+1!', 'CHA-CHING!', 'SHINY!'], land: ['OOF!', 'BONK!', 'CRUNCH!'] };
      function say(kind, color) { if (cool > 0) return; cool = 0.6; var w = words[kind]; F().textAtPlayer(w[(Math.random() * w.length) | 0], { color: color, size: 22 }); }
      ctx.on('tick', function (dt) { cool -= dt; var b = plat(); if (b && Math.abs(b.dx) > 700) say('fast', '#22d3ee'); });
      ctx.on('playerJump', function (dy) { if (dy < -900) say('jump', '#ffd166'); });
      ctx.on('coinCollected', function () { cool = 0; say('coin', '#fde047'); });
      ctx.on('playerLand', function (dy) { if (dy > 950) say('land', '#ff6b6b'); });
    }
  });

  M.register({
    id: 'pet', name: 'Pet Buddy', category: CAT,
    description: 'A little blob buddy floats along behind you.',
    settings: { color: { type: 'color', label: 'Color', default: '#7c5cff' }, name: { type: 'text', label: 'Name', default: 'Blob' }, size: { type: 'slider', label: 'Size', default: 14, min: 6, max: 30, step: 1, unit: 'px' } },
    onEnable: function (ctx) {
      var pos = null;
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var t = performance.now() / 1000, target = { x: c.x - 40, y: c.y - 46 + Math.sin(t * 3) * 6 };
        if (!pos) pos = { x: target.x, y: target.y };
        pos.x += (target.x - pos.x) * 0.08; pos.y += (target.y - pos.y) * 0.08;
        var r = ctx.get('size'), col = ctx.get('color');
        g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 12;
        g.beginPath(); g.ellipse(pos.x, pos.y, r, r * (0.9 + Math.sin(t * 6) * 0.06), 0, 0, 6.283); g.fill();
        g.shadowBlur = 0; g.fillStyle = '#fff';
        var blink = (t % 3) > 2.85 ? 0.15 : 1, look = c.x > pos.x ? 1 : -1;
        g.beginPath(); g.ellipse(pos.x - r * 0.3 + look * 2, pos.y - r * 0.15, r * 0.2, r * 0.26 * blink, 0, 0, 6.283); g.ellipse(pos.x + r * 0.3 + look * 2, pos.y - r * 0.15, r * 0.2, r * 0.26 * blink, 0, 0, 6.283); g.fill();
        g.fillStyle = '#111'; g.beginPath(); g.arc(pos.x - r * 0.3 + look * 3.5, pos.y - r * 0.12, r * 0.09, 0, 6.283); g.arc(pos.x + r * 0.3 + look * 3.5, pos.y - r * 0.12, r * 0.09, 0, 6.283); g.fill();
        if (ctx.get('name')) { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 10px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(ctx.get('name'), pos.x, pos.y - r - 6); }
      }, 15);
    }
  });

  M.register({
    id: 'commentator', name: 'Commentator', category: CAT,
    description: 'Your character comments on what’s happening in a speech bubble.',
    onEnable: function (ctx) {
      var line = '', until = 0;
      var lines = {
        death: ['Ouch.', 'That spike came out of nowhere!', 'I meant to do that.', 'Again!', 'Lag. Definitely lag.'],
        win: ['Too easy.', 'GG!', 'Next!', 'Speedrunner moment.'],
        coin: ['Mine now.', 'Shiny!', 'Ka-ching!'],
        start: ['Let’s go!', 'Here we go…', 'Focus.', 'This one looks rough.'],
        idle: ['…hello?', 'Are we waiting for something?', '*taps foot*']
      };
      function say(k) { var l = lines[k]; line = l[(Math.random() * l.length) | 0]; until = performance.now() + 2200; }
      var idle = 0;
      ctx.on('respawn', function () { say('death'); });
      ctx.on('levelComplete', function () { say('win'); });
      ctx.on('coinCollected', function () { say('coin'); });
      ctx.on('levelStart', function (n, info) { if (!info || !info.restart) say('start'); });
      ctx.on('tick', function (dt) { var b = plat(); if (b && Math.abs(b.dx) + Math.abs(b.dy) < 5) { idle += dt; if (idle > 8) { idle = 0; say('idle'); } } else idle = 0; });
      draw(ctx, function (g, info) {
        if (performance.now() > until || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.font = '600 13px system-ui,sans-serif';
        var w = g.measureText(line).width + 18, x = c.x + 14, y = c.y - 78;
        g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2;
        g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, 28, 10); else g.rect(x, y, w, 28); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(x + 10, y + 28); g.lineTo(x + 2, y + 40); g.lineTo(x + 22, y + 28); g.fill();
        g.fillStyle = '#111'; g.textAlign = 'left'; g.fillText(line, x + 9, y + 18);
      }, 16);
    }
  });

  M.register({
    id: 'death-flip', name: 'Dramatic Deaths', category: CAT,
    description: 'Dying flips the screen and plays a sad trombone.',
    onEnable: function (ctx) {
      var timer = null;
      ctx.on('respawn', function () {
        O().setTransform('death-flip', 'rotate(180deg)');
        [392, 370, 349, 294].forEach(function (f, i) { setTimeout(function () { F().tone(f, i === 3 ? 0.6 : 0.22, 'sawtooth', i === 3 ? 260 : null, 0.5); }, i * 230); });
        clearTimeout(timer); timer = setTimeout(function () { O().setTransform('death-flip', null); }, 900);
      });
      ctx.onCleanup(function () { clearTimeout(timer); O().setTransform('death-flip', null); });
    }
  });

  M.register({
    id: 'name-tag', name: 'Name Tag', category: CAT,
    description: 'A floating name above your character, great for videos.',
    settings: { text: { type: 'text', label: 'Name', default: 'Player' }, color: { type: 'color', label: 'Color', default: '#ffffff' }, size: { type: 'slider', label: 'Size', default: 14, min: 9, max: 32, step: 1, unit: 'px' }, bg: { type: 'toggle', label: 'Dark background', default: true } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var p = info.player; if (!p) return;
        var b = p.bbox, top = O().toScreen(p.layer, (b.left + b.right) / 2, b.top); if (!top) return;
        g.font = '800 ' + ctx.get('size') + 'px system-ui,sans-serif'; g.textAlign = 'center';
        var txt = ctx.get('text'), w = g.measureText(txt).width + 12, y = top.y - 14;
        if (ctx.get('bg')) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(top.x - w / 2, y - ctx.get('size'), w, ctx.get('size') + 7); }
        g.fillStyle = ctx.get('color'); g.fillText(txt, top.x, y);
      }, 16);
    }
  });

  M.register({
    id: 'cursor-trail', name: 'Cursor Sparkles', category: CAT,
    description: 'Your mouse pointer leaves a trail of sparkles.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffd166' }, rainbow: { type: 'toggle', label: 'Rainbow', default: true } },
    onEnable: function (ctx) {
      ctx.listen(window, 'mousemove', function (e) {
        if (Math.random() > 0.6) return;
        F().burst(e.clientX, e.clientY, { count: 1, screen: true, color: ctx.get('rainbow') ? 'rainbow' : ctx.get('color'), shape: 'star', speed: 40, gravity: 80, life: 0.7, size: 7 });
      }, true);
    }
  });
})();
