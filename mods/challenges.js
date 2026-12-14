// OvO Client - Challenges & mini-games
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Challenges';
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(s) { var m = Math.floor(s / 60), r = s - m * 60; return (m ? m + ':' + (r < 10 ? '0' : '') : '') + r.toFixed(2); }
  function fail(msg) { F().textAtPlayer(msg, { color: '#ff6b6b', size: 20 }); F().sfx.death(); O().restart(); }
  var JUMP_KEYS = ['ArrowUp', 'KeyW', 'Space'];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function title(t) { return '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">' + t + '</div>'; }

  M.register({
    id: 'hardcore', name: 'Hardcore Lives', category: CAT,
    description: 'You get a few lives. Lose them all and it’s back to the starting level.',
    hudPos: { x: 42, y: 7 },
    settings: { lives: { type: 'slider', label: 'Lives', default: 3, min: 1, max: 10, step: 1 }, start: { type: 'slider', label: 'Game over sends you to level', default: 1, min: 1, max: 50, step: 1 } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), lives = ctx.get('lives');
      ctx.on('respawn', function () {
        lives--;
        if (lives <= 0) { lives = ctx.get('lives'); ctx.notify('GAME OVER', 'error'); F().sfx.death(); O().goToLevel(ctx.get('start')); }
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span style="font-size:18px;letter-spacing:2px;color:#ff4d6d">' + new Array(Math.max(0, lives) + 1).join('❤') + '<span style="opacity:.25">' + new Array(Math.max(0, ctx.get('lives') - lives) + 1).join('❤') + '</span></span>'; });
    }
  });

  M.register({
    id: 'no-jump', name: 'No Jumping', category: CAT,
    description: 'Jump keys are disabled. Find another way.',
    onEnable: function (ctx) { ctx.onCleanup(O().blockKeys(function (e) { return JUMP_KEYS.indexOf(e.code) !== -1; })); }
  });

  M.register({
    id: 'one-way', name: 'One Way Only', category: CAT,
    description: 'You can only run in one direction.',
    settings: { dir: { type: 'select', label: 'Allowed', default: 'right', options: [{ value: 'right', label: 'Right only' }, { value: 'left', label: 'Left only' }] } },
    onEnable: function (ctx) {
      ctx.onCleanup(O().blockKeys(function (e) { return ctx.get('dir') === 'right' ? (e.code === 'ArrowLeft' || e.code === 'KeyA') : (e.code === 'ArrowRight' || e.code === 'KeyD'); }));
    }
  });

  M.register({
    id: 'time-attack', name: 'Time Attack', category: CAT,
    description: 'Beat each level before the clock runs out, or it restarts.',
    hudPos: { x: 44, y: 14 },
    settings: { seconds: { type: 'slider', label: 'Time per level', default: 20, min: 3, max: 120, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        if (!O().inLevel()) { hud.body.innerHTML = '<span class="dim">Time Attack ready</span>'; return; }
        var left = ctx.get('seconds') - O().levelTime();
        if (left <= 0) { fail('TIME UP!'); return; }
        hud.body.innerHTML = '<b class="mono" style="font-size:26px;color:' + (left < 5 ? '#ff4d6d' : 'inherit') + '">' + left.toFixed(1) + '</b>';
      });
    }
  });

  M.register({
    id: 'coin-hunt', name: 'Coin Hunt', category: CAT,
    description: 'The finish flag won’t let you through until every coin is collected.',
    onEnable: function (ctx) {
      var safe = null, cool = 0;
      bt(ctx, function (rt) {
        var o = O(), p = o.player(); if (!p) return;
        cool -= rt.dt || 0;
        var left = o.instances('coins').length, flag = o.instances('flag')[0];
        if (left && flag && o.overlap(p, flag)) {
          if (safe) o.setPos(p, safe.x - (p.x > flag.x ? -40 : 40), safe.y);
          var b = o.platform(); if (b) { b.dx = -b.dx; }
          if (cool <= 0) { cool = 1; F().textAtPlayer(left + ' coin' + (left > 1 ? 's' : '') + ' left!', { color: '#fde047', size: 18 }); }
        } else safe = { x: p.x, y: p.y };
      });
    }
  });

  var ROULETTE = ['moon-mode', 'reverse-controls', 'wind', 'earthquake', 'random-gravity', 'sonic', 'mirror', 'rainbow', 'trampoline', 'pogo', 'game-speed', 'ice', 'big-head', 'flashlight', 'spin', 'zoom'];
  M.register({
    id: 'chaos-roulette', name: 'Chaos Roulette', category: CAT,
    description: 'Every few seconds a random crazy modifier turns on (mirror, moon gravity, wind, ice…).',
    hudPos: { x: 42, y: 22 },
    settings: { every: { type: 'slider', label: 'New modifier every', default: 10, min: 3, max: 60, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), t = 0, current = null;
      function stop() { if (current) { M.disable(current, { silent: true }); current = null; } }
      function spin() {
        stop();
        var pool = ROULETTE.filter(function (id) { return M.get(id) && !M.isEnabled(id); });
        if (!pool.length) return;
        current = pool[(Math.random() * pool.length) | 0];
        M.enable(current, { silent: true });
        F().textAtPlayer(M.get(current).name.toUpperCase() + '!', { color: '#b388ff', size: 20 }); F().sfx.blip();
      }
      ctx.on('tick', function (dt) {
        t += dt; if (t >= ctx.get('every')) { t = 0; spin(); }
        hud.body.innerHTML = title('CHAOS ROULETTE') + '<b>' + (current ? esc(M.get(current).name) : '…') + '</b> <span class="dim mono">' + Math.ceil(ctx.get('every') - t) + 's</span>';
      });
      ctx.onCleanup(stop);
    }
  });

  M.register({
    id: 'floor-is-lava', name: 'The Floor Is Lava', category: CAT,
    description: 'Stand on the ground too long and you burn. Keep jumping!',
    settings: { grace: { type: 'slider', label: 'Time allowed on the ground', default: 1, min: 0.2, max: 5, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var heat = 0;
      ctx.on('levelStart', function () { heat = -1.5; });
      ctx.on('tick', function (dt) {
        if (!O().inLevel()) return;
        if (O().onFloor()) heat += dt; else heat = Math.min(heat, 0);
        if (heat >= ctx.get('grace')) { heat = -1.5; fail('BURNED!'); }
        if (O().onFloor() && Math.random() < 0.5) { var c = F().playerCenter(); if (c) F().burst(c.x, c.bottom, { count: 1, colors: ['#ff4d00', '#ff9f43', '#ffd166'], speed: 90, angle: -Math.PI / 2, spread: 1, gravity: -300, life: 0.5, size: 6, jitter: 24 }); }
      });
      draw(ctx, function (g, info) {
        var k = Math.max(0, heat / ctx.get('grace'));
        var gr = g.createLinearGradient(0, info.height, 0, info.height * 0.7);
        gr.addColorStop(0, 'rgba(255,70,0,' + (0.35 + 0.4 * k) + ')'); gr.addColorStop(1, 'rgba(255,70,0,0)');
        g.fillStyle = gr; g.fillRect(0, info.height * 0.7, info.width, info.height * 0.3);
      }, -3);
    }
  });

  M.register({
    id: 'keep-moving', name: 'Keep Moving', category: CAT,
    description: 'Stop moving for too long and the level restarts.',
    settings: { grace: { type: 'slider', label: 'Time allowed standing still', default: 1.5, min: 0.3, max: 8, step: 0.1, unit: ' s' } },
    onEnable: function (ctx) {
      var still = 0;
      ctx.on('levelStart', function () { still = -1; });
      ctx.on('tick', function (dt) {
        var b = plat(); if (!b || !O().inLevel()) return;
        if (Math.abs(b.dx) < 30) still += dt; else still = Math.min(still, 0);
        if (still >= ctx.get('grace')) { still = -1; fail('TOO SLOW!'); }
      });
      draw(ctx, function (g, info) {
        if (still <= 0 || !info.player) return;
        var c = O().center(info.player); if (!c) return;
        g.strokeStyle = '#ff4d6d'; g.lineWidth = 4;
        g.beginPath(); g.arc(c.x, c.y - 56, 12, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, still / ctx.get('grace'))); g.stroke();
      }, 14);
    }
  });

  M.register({
    id: 'jump-limit', name: 'Jump Limit', category: CAT,
    description: 'Only a few jumps per level. Spend them wisely.',
    hudPos: { x: 44, y: 30 },
    settings: { jumps: { type: 'slider', label: 'Jumps per level', default: 5, min: 1, max: 30, step: 1 } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), used = 0;
      ctx.on('levelStart', function () { used = 0; });
      ctx.on('playerJump', function () { used++; });
      ctx.onCleanup(O().blockKeys(function (e) { return used >= ctx.get('jumps') && JUMP_KEYS.indexOf(e.code) !== -1 && e.type === 'keydown'; }));
      ctx.on('tick', function () { var left = Math.max(0, ctx.get('jumps') - used); hud.body.innerHTML = '<span class="dim">Jumps left</span> <b class="mono" style="font-size:18px;color:' + (left ? 'var(--ovo-accent)' : '#ff4d6d') + '">' + left + '</b>'; });
    }
  });

  M.register({
    id: 'orb-collector', name: 'Orb Collector', category: CAT,
    description: 'Mini-game: glowing orbs appear around the level. Grab them all as fast as you can.',
    hudPos: { x: 80, y: 30 },
    settings: { count: { type: 'slider', label: 'Orbs', default: 8, min: 3, max: 30, step: 1 }, newRound: { type: 'button', label: 'Round', default: 'New round', onClick: function () { M.emit('orbs:new'); } } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), orbs = [], start = 0, done = null, data = ctx.data();
      function round() {
        var o = O(), p = o.player(), rt = o.rt(); orbs = []; done = null; start = performance.now();
        if (!p || !rt || !rt.running_layout) return;
        var L = rt.running_layout;
        for (var tries = 0; orbs.length < ctx.get('count') && tries < 400; tries++) {
          var x = rnd(60, L.width - 60), y = rnd(60, L.height - 60);
          if (!o.solidAt(p, x, y) && o.solidAt(p, x, y + 140)) orbs.push({ x: x, y: y - 10 });
        }
      }
      ctx.on('orbs:new', round);
      ctx.on('layoutChanged', round);
      round();
      at(ctx, function () {
        var c = F().playerCenter(); if (!c || done) return;
        orbs = orbs.filter(function (q) {
          if (Math.hypot(q.x - c.x, q.y - c.y) < 44) { F().burst(q.x, q.y, { count: 18, colors: ['#22d3ee', '#a5f3fc', '#fff'], speed: 200, gravity: 0, life: 0.5 }); F().tone(880 + Math.random() * 400, 0.08, 'square', null, 0.4); return false; }
          return true;
        });
        if (!orbs.length && start) {
          done = (performance.now() - start) / 1000;
          var k = O().layoutName(); data.best = data.best || {};
          if (!data.best[k] || done < data.best[k]) { data.best[k] = done; ctx.saveData(); }
          F().sfx.win(); ctx.notify('All orbs in ' + fmt(done) + 's');
        }
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var t = performance.now() / 1000;
        orbs.forEach(function (q, i) {
          var s = O().toScreen(info.player.layer, q.x, q.y + Math.sin(t * 3 + i) * 6); if (!s) return;
          var gr = g.createRadialGradient(s.x, s.y, 1, s.x, s.y, 18);
          gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#22d3ee'); gr.addColorStop(1, 'rgba(34,211,238,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 18, 0, 6.283); g.fill();
        });
      }, 6);
      ctx.on('tick', function () {
        var best = (data.best || {})[O().layoutName()];
        hud.body.innerHTML = title('ORBS') + (done !== null ? '<b style="color:#3ee08f">Done in ' + fmt(done) + 's</b>' : '<b class="mono">' + orbs.length + '</b> <span class="dim">left · ' + fmt((performance.now() - start) / 1000) + 's</span>') +
          '<br><span class="dim">Best here: ' + (best ? fmt(best) + 's' : '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'meteor-dodge', name: 'Meteor Shower', category: CAT,
    description: 'Mini-game: meteors rain from the sky. Get hit and the level restarts.',
    hudPos: { x: 80, y: 40 },
    settings: { rate: { type: 'slider', label: 'Meteors per second', default: 1.2, min: 0.2, max: 6, step: 0.1 }, speed: { type: 'slider', label: 'Meteor speed', default: 520, min: 150, max: 1500, step: 10 }, mercy: { type: 'toggle', label: 'Knock back instead of restarting', default: false } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), meteors = [], acc = 0, alive = 0, best = ctx.data().best || 0;
      ctx.on('layoutChanged', function () { meteors = []; alive = 0; });
      ctx.on('respawn', function () { meteors = []; alive = 0; });
      bt(ctx, function (rt) {
        var c = F().playerCenter(), dt = rt.dt || 0; if (!c || !O().inLevel()) return;
        alive += dt; if (alive > best) { best = alive; ctx.data().best = best; }
        acc += dt * ctx.get('rate');
        while (acc >= 1) { acc--; meteors.push({ x: c.x + rnd(-500, 500), y: c.y - rnd(500, 800), vx: rnd(-120, 120), vy: ctx.get('speed') }); }
        meteors = meteors.filter(function (m) {
          m.x += m.vx * dt; m.y += m.vy * dt;
          if (Math.random() < 0.5) F().burst(m.x, m.y, { count: 1, colors: ['#ff9f43', '#ff4d00', '#ffd166'], speed: 40, gravity: -50, life: 0.35, size: 7 });
          if (Math.abs(m.x - c.x) < 26 && Math.abs(m.y - c.y) < 40) {
            F().burst(m.x, m.y, { count: 30, colors: ['#ff9f43', '#ff4d00', '#555'], speed: 300, life: 0.6 }); F().shake(10); F().sfx.boom();
            if (ctx.get('mercy')) { var b = plat(); if (b) { b.dy = -500; b.dx = (c.x > m.x ? 1 : -1) * 500; } } else { ctx.saveData(); fail('HIT!'); }
            return false;
          }
          if (O().solidAt(O().player(), m.x, m.y)) { F().burst(m.x, m.y, { count: 12, colors: ['#ff9f43', '#666'], speed: 180, life: 0.4 }); return false; }
          return m.y < c.y + 1500;
        });
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        meteors.forEach(function (m) {
          var s = O().toScreen(info.player.layer, m.x, m.y); if (!s) return;
          var gr = g.createRadialGradient(s.x, s.y, 2, s.x, s.y, 15);
          gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.4, '#ff9f43'); gr.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(s.x, s.y, 15, 0, 6.283); g.fill();
        });
      }, 6);
      ctx.on('tick', function () { hud.body.innerHTML = title('METEORS') + '<span class="dim">Survived</span> <b class="mono">' + fmt(alive) + 's</b><br><span class="dim">Best ' + fmt(best) + 's</span>'; });
    }
  });

  M.register({
    id: 'randomizer', name: 'Level Randomizer', category: CAT,
    description: 'After you beat a level, you’re sent to a random one instead of the next.',
    onEnable: function (ctx) {
      var pending = false;
      ctx.on('levelComplete', function () { pending = true; });
      ctx.on('layoutChanged', function (name) {
        if (!pending || O().levelNumber(name) === null) return;
        pending = false;
        var list = O().levels(), pick = list[(Math.random() * list.length) | 0];
        setTimeout(function () { O().goTo(pick); ctx.notify('Random: ' + pick); }, 30);
      });
    }
  });

  M.register({
    id: 'marathon', name: 'Marathon', category: CAT,
    description: 'Times a full run across many levels in a row, with your best total saved.',
    hudPos: { x: 80, y: 48 },
    settings: { target: { type: 'slider', label: 'Levels to finish', default: 10, min: 2, max: 100, step: 1 }, reset: { type: 'button', label: 'Current run', default: 'Restart run', onClick: function () { M.emit('marathon:reset'); } } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), total = 0, done = 0, finished = false, data = ctx.data();
      function reset() { total = 0; done = 0; finished = false; }
      ctx.on('marathon:reset', reset);
      ctx.on('tick', function (dt) { if (!finished && O().inLevel()) total += dt; });
      ctx.on('levelComplete', function () {
        if (finished) return;
        done++;
        if (done >= ctx.get('target')) {
          finished = true;
          var key = 't' + ctx.get('target');
          data.best = data.best || {};
          if (!data.best[key] || total < data.best[key]) { data.best[key] = total; ctx.saveData(); ctx.notify('New marathon record! ' + fmt(total) + 's'); }
          F().sfx.win();
        }
      });
      ctx.on('tick', function () {
        var best = (data.best || {})['t' + ctx.get('target')];
        hud.body.innerHTML = title('MARATHON') + '<b class="mono" style="font-size:20px">' + fmt(total) + '</b> <span class="dim">' + done + '/' + ctx.get('target') + '</span>' +
          (finished ? ' <b style="color:#3ee08f">DONE</b>' : '') + '<br><span class="dim">Best ' + (best ? fmt(best) + 's' : '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'style-score', name: 'Style Score', category: CAT,
    description: 'Earn points for air time, speed, coins and clean landings. Combos multiply them.',
    hudPos: { x: 80, y: 13 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), score = 0, combo = 1, data = ctx.data(); data.best = data.best || {};
      ctx.on('levelStart', function (n, info) { if (!info || !info.restart) score = 0; combo = 1; });
      at(ctx, function (rt) {
        var b = plat(); if (!b) return;
        var dt = rt.dt || 0;
        if (!O().onFloor()) score += dt * 20 * combo;
        score += Math.max(0, Math.abs(b.dx) - 300) * dt * 0.05 * combo;
      });
      ctx.on('playerJump', function () { combo = Math.min(10, combo + 0.25); });
      ctx.on('playerLand', function (dy) { if (dy > 700) { score += 50 * combo; F().textAtPlayer('+' + Math.round(50 * combo), { color: '#ffd166', size: 15 }); } });
      ctx.on('coinCollected', function () { score += 100 * combo; F().textAtPlayer('+' + Math.round(100 * combo), { color: '#fde047', size: 16 }); });
      ctx.on('respawn', function () { combo = 1; score = Math.max(0, score - 200); });
      ctx.on('levelComplete', function (name) { if (!data.best[name] || score > data.best[name]) { data.best[name] = Math.round(score); ctx.saveData(); } });
      ctx.on('tick', function (dt) {
        var b = plat(); if (b && Math.abs(b.dx) < 20 && O().onFloor()) combo = Math.max(1, combo - dt * 0.8);
        var best = data.best[O().layoutName()];
        hud.body.innerHTML = title('STYLE') + '<b class="mono" style="font-size:22px">' + Math.round(score) + '</b> <b class="acc">×' + combo.toFixed(2) + '</b><br><span class="dim">Best here ' + (best || '--') + '</span>';
      });
    }
  });

  M.register({
    id: 'blind-run', name: 'Blind Run', category: CAT,
    description: 'You see the level for a few seconds, then it goes dark. Play from memory.',
    settings: { peek: { type: 'slider', label: 'Look time at start', default: 3, min: 0.5, max: 10, step: 0.5, unit: ' s' }, flash: { type: 'slider', label: 'Flash of light every', default: 6, min: 0, max: 20, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        if (!O().inLevel()) return;
        var t = O().levelTime(), fl = ctx.get('flash'), lit = t < ctx.get('peek') || (fl > 0 && (t % fl) < 0.25);
        if (lit) return;
        g.fillStyle = 'rgba(0,0,0,.97)'; g.fillRect(0, 0, info.width, info.height);
        var c = info.player && O().center(info.player);
        if (c) { g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(c.x, c.y, 5, 0, 6.283); g.fill(); }
      }, -30);
    }
  });

  var MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space'];
  M.register({
    id: 'delayed-input', name: 'Input Delay', category: CAT,
    description: 'Every key press reaches the game late. Feel the lag.',
    settings: { ms: { type: 'slider', label: 'Delay', default: 200, min: 30, max: 1000, step: 10, unit: ' ms' } },
    onEnable: function (ctx) {
      var timers = [];
      ctx.onCleanup(O().blockKeys(function (e) {
        if (MOVE_KEYS.indexOf(e.code) === -1 || e.repeat) return MOVE_KEYS.indexOf(e.code) !== -1;
        var code = e.code, down = e.type === 'keydown';
        timers.push(setTimeout(function () { O().fakeKey(code, down); }, ctx.get('ms')));
        return true;
      }));
      ctx.onCleanup(function () { timers.forEach(clearTimeout); MOVE_KEYS.forEach(function (k) { O().fakeKey(k, false); }); });
    }
  });

  M.register({
    id: 'random-keys', name: 'Scrambled Keys', category: CAT,
    description: 'The arrow keys get shuffled every few seconds. Watch the HUD to see which is which.',
    hudPos: { x: 44, y: 38 },
    settings: { every: { type: 'slider', label: 'Shuffle every', default: 12, min: 3, max: 60, step: 1, unit: ' s' } },
    onEnable: function (ctx) {
      var dirs = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], arrows = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
      var map = {}, t = 0, hud = ctx.createHud(), held = {};
      function shuffle() {
        Object.keys(held).forEach(function (k) { if (held[k]) O().fakeKey(held[k], false); }); held = {};
        var s = dirs.slice().sort(function () { return Math.random() - 0.5; });
        dirs.forEach(function (d, i) { map[d] = s[i]; });
        F().textAtPlayer('SHUFFLED!', { color: '#b388ff' });
      }
      shuffle();
      ctx.onCleanup(O().blockKeys(function (e) {
        var src = e.code === 'KeyA' ? 'ArrowLeft' : e.code === 'KeyD' ? 'ArrowRight' : e.code === 'KeyW' ? 'ArrowUp' : e.code === 'KeyS' ? 'ArrowDown' : e.code;
        if (!map[src]) return false;
        if (e.repeat) return true;
        var down = e.type === 'keydown';
        held[src] = down ? map[src] : null;
        O().fakeKey(map[src], down);
        return true;
      }));
      ctx.on('tick', function (dt) {
        t += dt; if (t >= ctx.get('every')) { t = 0; shuffle(); }
        hud.body.innerHTML = title('YOUR KEYS') + dirs.map(function (d) { return arrows[d] + '→<b class="acc">' + arrows[map[d]] + '</b>'; }).join(' &nbsp;');
      });
      ctx.onCleanup(function () { dirs.forEach(function (d) { O().fakeKey(d, false); }); });
    }
  });

  M.register({
    id: 'spike-rain', name: 'Spike Surprise', category: CAT,
    description: 'Real spikes pop out of the ground near you (with a warning first). Don’t stand still!',
    settings: { every: { type: 'slider', label: 'New spike every', default: 2, min: 0.5, max: 10, step: 0.5, unit: ' s' }, ahead: { type: 'toggle', label: 'Spawn ahead of you', default: true } },
    onEnable: function (ctx) {
      var t = 0, warn = [];
      function groundBelow(x, y) {
        var o = O(), p = o.player();
        for (var dy = 0; dy < 600; dy += 8) if (o.solidAt(p, x, y + dy)) return y + dy + p.height / 2 - 1;
        return null;
      }
      ctx.on('tick', function (dt) {
        if (!O().inLevel()) return;
        t += dt;
        if (t >= ctx.get('every')) {
          t = 0;
          var p = O().player(), b = plat(); if (!p || !b) return;
          var x = p.x + (ctx.get('ahead') ? (b.dx >= 0 ? 1 : -1) * rnd(90, 260) : rnd(-260, 260));
          var gy = groundBelow(x, p.y - 40);
          if (gy !== null) warn.push({ x: x, y: gy - 16, at: performance.now() + 700 });
        }
        var now = performance.now();
        warn = warn.filter(function (w) {
          if (now >= w.at) { O().spawn('spike', w.x, w.y, 32, 32, 0); F().sfx.blip(); return false; }
          return true;
        });
      });
      ctx.on('layoutChanged', function () { warn = []; });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        warn.forEach(function (w) {
          var s = O().toScreen(info.player.layer, w.x, w.y); if (!s) return;
          g.fillStyle = 'rgba(255,77,109,' + (0.35 + 0.35 * Math.sin(performance.now() / 50)) + ')';
          g.beginPath(); g.moveTo(s.x - 16, s.y + 16); g.lineTo(s.x, s.y - 16); g.lineTo(s.x + 16, s.y + 16); g.closePath(); g.fill();
        });
      }, 6);
    }
  });
})();
