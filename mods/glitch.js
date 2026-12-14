// OvO Client - Glitch Lab: tools for finding and testing glitches
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Glitch';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function r1(n) { return Math.round(n * 10) / 10; }
  function bt(ctx, fn) { ctx.onCleanup(O().onBeforeTick(fn)); }
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function center() { return F().playerCenter(); }
  function bbox(i) { if (i.update_bbox) i.update_bbox(); return i.bbox; }
  function lastDt1() { var rt = O().rt(); return rt ? Math.max(0.001, rt.dt1 || 0.016) : 0.016; }

  // =========================================================================
  // Time control
  // =========================================================================
  var frameState = { steps: 0, paused: false, frame: 0 };
  M.register({
    id: 'frame-advance', name: 'Frame Advance', category: CAT, keybind: 'Comma',
    description: 'Freezes the game. Tap the step key to move exactly one frame at a time.',
    hudPos: { x: 40, y: 8 },
    settings: {
      stepKey: { type: 'key', label: 'Step key', default: 'Period' },
      fps: { type: 'select', label: 'Frame length', default: '60', options: [{ value: '30', label: '1/30 s' }, { value: '60', label: '1/60 s' }, { value: '120', label: '1/120 s' }] },
      holdRate: { type: 'slider', label: 'Hold step key: frames per second', default: 10, min: 1, max: 60, step: 1 }
    },
    onEnable: function (ctx) {
      frameState.steps = 0; frameState.frame = 0;
      var hud = ctx.createHud();
      var holdTimer = null;
      function step() { frameState.steps++; }
      ctx.listen(window, 'keydown', function (e) {
        if (e.code !== ctx.get('stepKey') || e.repeat) return;
        e.preventDefault(); step();
        clearInterval(holdTimer);
        holdTimer = setInterval(step, 1000 / ctx.get('holdRate'));
      }, true);
      ctx.listen(window, 'keyup', function (e) { if (e.code === ctx.get('stepKey')) clearInterval(holdTimer); }, true);
      ctx.onCleanup(function () { clearInterval(holdTimer); });
      bt(ctx, function (rt) {
        if (frameState.steps > 0) {
          frameState.steps--; frameState.frame++;
          O().override(rt, 'timescale', (1 / Number(ctx.get('fps'))) / lastDt1());
        } else {
          O().override(rt, 'timescale', 0);
        }
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<b class="acc">⏸ FRAME ADVANCE</b> <span class="dim">frame</span> <b class="mono">' + frameState.frame + '</b><br><span class="dim">Step: ' + esc(ctx.get('stepKey').replace('Key', '')) + ' · hold to auto-step</span>';
      });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale === 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'fixed-timestep', name: 'Fixed Timestep', category: CAT,
    description: 'Every frame lasts exactly the same time, so physics behave the same each try (great for testing setups).',
    settings: { fps: { type: 'select', label: 'Physics rate', default: '60', options: ['30', '60', '120', '240'] } },
    onEnable: function (ctx) {
      bt(ctx, function (rt) { O().override(rt, 'timescale', (1 / Number(ctx.get('fps'))) / lastDt1()); });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); rt.timescale = 1; } }
  });

  M.register({
    id: 'lag-sim', name: 'Lag Spikes', category: CAT,
    description: 'Fakes lag: some frames suddenly last much longer. Lag can let you clip through thin walls.',
    settings: {
      every: { type: 'slider', label: 'Lag frame every', default: 30, min: 2, max: 240, step: 1, unit: ' frames' },
      length: { type: 'slider', label: 'Lag frame length', default: 0.12, min: 0.03, max: 0.5, step: 0.01, unit: ' s' },
      random: { type: 'toggle', label: 'Random timing', default: true }
    },
    onEnable: function (ctx) {
      var n = 0;
      bt(ctx, function (rt) {
        n++;
        var hit = ctx.get('random') ? Math.random() < 1 / ctx.get('every') : n % ctx.get('every') === 0;
        if (hit) O().override(rt, 'timescale', ctx.get('length') / lastDt1());
        else O().unset(rt, 'timescale');
      });
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); rt.timescale = 1; } }
  });

  M.register({
    id: 'frame-counter', name: 'Frame Counter', category: CAT,
    description: 'Counts game frames since the level started, plus the length of each frame.',
    hudPos: { x: 40, y: 18 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frames = 0, total = 0, lastMs = 0;
      ctx.on('levelStart', function () { frames = 0; });
      at(ctx, function (rt) { frames++; total++; lastMs = (rt.dt || 0) * 1000; });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Level frame</span> <b class="mono acc">' + frames + '</b><br><span class="dim">Frame time</span> <span class="mono">' + lastMs.toFixed(2) + ' ms</span> <span class="dim">· total ' + total + '</span>';
      });
    }
  });

  // =========================================================================
  // Data & readouts
  // =========================================================================
  var logRows = [];
  M.register({
    id: 'data-logger', name: 'Data Logger', category: CAT,
    description: 'Records position and speed every frame. Copy it as CSV for a spreadsheet.',
    hudPos: { x: 80, y: 40 },
    settings: {
      max: { type: 'slider', label: 'Max rows', default: 5000, min: 500, max: 50000, step: 500 },
      copy: { type: 'button', label: 'Recorded data', default: 'Copy CSV', onClick: function (ctx) {
        var csv = 'time,frame,layout,x,y,dx,dy,onFloor\n' + logRows.map(function (r) { return r.join(','); }).join('\n');
        try { navigator.clipboard.writeText(csv); ctx.notify('Copied ' + logRows.length + ' rows'); } catch (e) { ctx.notify('Could not copy', 'error'); }
      } },
      clear: { type: 'button', label: 'Start over', default: 'Clear', onClick: function (ctx) { logRows = []; ctx.notify('Log cleared'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frame = 0;
      at(ctx, function () {
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        frame++;
        logRows.push([o.levelTime().toFixed(4), frame, '"' + o.layoutName() + '"', r1(p.x), r1(p.y), r1(b.dx), r1(b.dy), o.onFloor() ? 1 : 0]);
        if (logRows.length > ctx.get('max')) logRows.shift();
      });
      ctx.on('tick', function () { hud.body.innerHTML = '<span class="acc">● REC</span> <b class="mono">' + logRows.length + '</b> <span class="dim">rows</span>'; });
    }
  });

  var KEYS_TL = [['ArrowLeft', '←'], ['ArrowRight', '→'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['Space', '␣']];
  M.register({
    id: 'input-timeline', name: 'Input Timeline', category: CAT,
    description: 'A scrolling chart of every key you press, frame by frame.',
    hudPos: { x: 30, y: 80 },
    settings: { seconds: { type: 'slider', label: 'Seconds shown', default: 3, min: 1, max: 10, step: 0.5, unit: ' s' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var W = 300, H = KEYS_TL.length * 12 + 2;
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; hud.body.appendChild(cv);
      var g = cv.getContext('2d'), hist = [];
      at(ctx, function () { hist.push(KEYS_TL.map(function (k) { return !!(O().keys[k[0]] || (k[0] === 'ArrowUp' && O().keys.KeyW) || (k[0] === 'ArrowLeft' && O().keys.KeyA) || (k[0] === 'ArrowRight' && O().keys.KeyD) || (k[0] === 'ArrowDown' && O().keys.KeyS)); })); if (hist.length > 2400) hist.shift(); });
      ctx.on('tick', function () {
        var n = Math.round(ctx.get('seconds') * 60), data = hist.slice(-n), cw = (W - 16) / n;
        g.clearRect(0, 0, W, H);
        var acc = getComputedStyle(M.hudLayer()).getPropertyValue('--ovo-accent') || '#7c5cff';
        KEYS_TL.forEach(function (k, row) {
          g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '10px sans-serif'; g.fillText(k[1], 2, row * 12 + 10);
          g.fillStyle = acc;
          data.forEach(function (f, i) { if (f[row]) g.fillRect(16 + i * cw, row * 12 + 2, Math.max(1, cw), 9); });
        });
      });
    }
  });

  M.register({
    id: 'jump-timing', name: 'Frame-Perfect Checker', category: CAT,
    description: 'Tells you how many frames after landing you jumped, and catches late “coyote” jumps.',
    hudPos: { x: 40, y: 28 },
    settings: { popups: { type: 'toggle', label: 'Floating text', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), frame = 0, landF = null, leftF = null, wasFloor = true, last = 'Jump to measure…', best = null;
      at(ctx, function () {
        frame++;
        var fl = O().onFloor(), b = O().platform(); if (!b) return;
        if (!wasFloor && fl) landF = frame;
        if (wasFloor && !fl) leftF = frame;
        wasFloor = fl;
      });
      ctx.on('playerJump', function () {
        if (landF === null) return;
        var d = Math.max(0, frame - landF);
        var coyote = leftF !== null && frame - leftF > 0 && frame - leftF < 10 ? frame - leftF : 0;
        last = d <= 1 ? '<b style="color:#3ee08f">FRAME PERFECT</b> (' + d + 'f)' : '<b>' + d + '</b> frames after landing';
        if (best === null || d < best) best = d;
        if (ctx.get('popups')) F().textAtPlayer(d <= 1 ? 'FRAME PERFECT!' : d + 'f', { color: d <= 1 ? '#3ee08f' : '#fff', size: 16 });
        if (coyote) last += ' · <span class="acc">coyote ' + coyote + 'f</span>';
      });
      ctx.on('tick', function () { hud.body.innerHTML = last + '<br><span class="dim">Best this session: ' + (best === null ? '--' : best + 'f') + '</span>'; });
    }
  });

  M.register({
    id: 'physics-inspector', name: 'Physics Inspector', category: CAT,
    description: 'Every movement value of the player, live: speed, gravity, acceleration, floor and wall contact.',
    hudPos: { x: 80, y: 20 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var o = O(), p = o.player(), b = o.platform(), rt = o.rt();
        if (!p || !b) { hud.body.innerHTML = '<span class="dim">Not in a level</span>'; return; }
        var wallL = false, wallR = false;
        try { wallL = !!b.isByWall(0); wallR = !!b.isByWall(1); } catch (e) { /* older builds */ }
        var rows = [['x / y', r1(p.x) + ' / ' + r1(p.y)], ['dx / dy', r1(b.dx) + ' / ' + r1(b.dy)], ['max speed', r1(b.maxspeed)], ['accel / decel', r1(b.acc) + ' / ' + r1(b.dec)],
          ['jump', r1(b.jumpStrength)], ['gravity', r1(b.g)], ['max fall', r1(b.maxFall)], ['on floor', o.onFloor() ? 'yes' : 'no'], ['wall L / R', (wallL ? 'yes' : 'no') + ' / ' + (wallR ? 'yes' : 'no')],
          ['in solid', o.inSolid(p) ? '<b style="color:#ff6b6b">YES</b>' : 'no'], ['timescale', r1(rt.timescale * 100) / 100], ['frame dt', ((rt.dt1 || 0) * 1000).toFixed(2) + ' ms']];
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">PHYSICS</div><table style="border-spacing:8px 0;margin-left:-8px;font-size:12px">' +
          rows.map(function (r) { return '<tr><td class="dim">' + r[0] + '</td><td class="mono">' + r[1] + '</td></tr>'; }).join('') + '</table>';
      });
    }
  });

  M.register({
    id: 'jump-meter', name: 'Jump Meter', category: CAT,
    description: 'Measures each jump: height, distance and air time. Keeps your best.',
    hudPos: { x: 80, y: 56 },
    settings: { popups: { type: 'toggle', label: 'Floating results', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), cur = null, last = null, best = { h: 0, d: 0 };
      ctx.on('playerJump', function () { var p = O().player(); if (p) cur = { x: p.x, y: p.y, top: p.y, t: performance.now() }; });
      at(ctx, function () { var p = O().player(); if (cur && p) cur.top = Math.min(cur.top, p.y); });
      ctx.on('playerLand', function () {
        var p = O().player(); if (!cur || !p) return;
        last = { h: Math.round(cur.y - cur.top), d: Math.round(Math.abs(p.x - cur.x)), t: (performance.now() - cur.t) / 1000 };
        best.h = Math.max(best.h, last.h); best.d = Math.max(best.d, last.d);
        if (ctx.get('popups')) F().textAtPlayer('↑' + last.h + ' →' + last.d, { size: 14, color: '#22d3ee' });
        cur = null;
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">JUMP</div>' +
          (last ? '<span class="dim">Height</span> <b class="mono">' + last.h + '</b> <span class="dim">Dist</span> <b class="mono">' + last.d + '</b> <span class="dim">Air</span> <b class="mono">' + last.t.toFixed(2) + 's</b>' : '<span class="dim">Jump to measure</span>') +
          '<br><span class="dim">Best height ' + best.h + ' · best distance ' + best.d + '</span>';
      });
    }
  });

  function graphModule(id, name, desc, pos, series) {
    M.register({
      id: id, name: name, category: CAT, description: desc, hudPos: pos,
      settings: { seconds: { type: 'slider', label: 'Seconds shown', default: 4, min: 1, max: 15, step: 0.5, unit: ' s' } },
      onEnable: function (ctx) {
        var hud = ctx.createHud();
        var title = document.createElement('div'); title.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:.08em'; title.className = 'acc'; hud.body.appendChild(title);
        var gr = F().graph(hud.body, 220, 60), data = series.map(function () { return []; });
        at(ctx, function () {
          var vals = series.map(function (s) { return s.get(); });
          if (vals[0] === null) return;
          vals.forEach(function (v, i) { data[i].push(v); if (data[i].length > 2000) data[i].shift(); });
        });
        ctx.on('tick', function () {
          var n = Math.round(ctx.get('seconds') * 60);
          title.innerHTML = name.toUpperCase() + ' ' + series.map(function (s, i) { var d = data[i]; return '<span style="color:' + s.color + '">' + s.label + ' ' + (d.length ? Math.round(d[d.length - 1]) : '--') + '</span>'; }).join(' ');
          gr.draw(series.map(function (s, i) { return { data: data[i].slice(-n), color: s.color }; }), { zero: true });
        });
      }
    });
  }
  graphModule('speed-graph', 'Speed Graph', 'Live graph of horizontal and vertical speed.', { x: 60, y: 80 }, [
    { label: 'dx', color: '#7c5cff', get: function () { var b = O().platform(); return b ? b.dx : null; } },
    { label: 'dy', color: '#22d3ee', get: function () { var b = O().platform(); return b ? -b.dy : null; } }
  ]);
  graphModule('height-graph', 'Height Graph', 'Live graph of how high you are.', { x: 60, y: 66 }, [
    { label: 'height', color: '#3ee08f', get: function () { var p = O().player(); return p ? -p.y : null; } }
  ]);

  // =========================================================================
  // Save states, replays, rewind
  // =========================================================================
  M.register({
    id: 'save-states', name: 'Save States', category: CAT,
    description: 'Save your exact position and speed in slots. Shift+number saves, number loads.',
    settings: {
      slots: { type: 'slider', label: 'Slots (keys 1–N)', default: 3, min: 1, max: 9, step: 1 },
      keepSpeed: { type: 'toggle', label: 'Restore speed too', default: true },
      clear: { type: 'button', label: 'All slots', default: 'Clear slots', onClick: function (ctx) { ctx.data().slots = {}; ctx.saveData(); ctx.notify('Slots cleared'); } }
    },
    onEnable: function (ctx) {
      var data = ctx.data(); data.slots = data.slots || {};
      var pending = null;
      ctx.listen(window, 'keydown', function (e) {
        var m = /^Digit([1-9])$/.exec(e.code); if (!m || e.repeat || e.ctrlKey || e.altKey) return;
        var n = Number(m[1]); if (n > ctx.get('slots')) return;
        var o = O();
        if (e.shiftKey) {
          var s = o.saveState(); if (!s) return;
          data.slots[n] = s; ctx.saveData();
          ctx.notify('Saved slot ' + n + ' · ' + s.layout);
        } else {
          var st = data.slots[n]; if (!st) return ctx.notify('Slot ' + n + ' is empty', 'error');
          if (!ctx.get('keepSpeed')) st = Object.assign({}, st, { dx: 0, dy: 0 });
          if (st.layout === o.layoutName()) { o.loadState(st); F().burstAtPlayer({ count: 14, color: '#22d3ee', speed: 160, gravity: 0, life: 0.4 }); }
          else { pending = st; o.goTo(st.layout); }
        }
      }, true);
      ctx.on('levelStart', function () {
        if (!pending) return;
        var st = pending; pending = null;
        setTimeout(function () { O().loadState(st); }, 80);
      });
    }
  });

  var REPLAY_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyZ', 'KeyX'];
  M.register({
    id: 'input-replay', name: 'Input Recorder', category: CAT,
    description: 'Record your key presses in a level, then replay them. Turn on Fixed Timestep for the most accurate replays.',
    hudPos: { x: 40, y: 38 },
    settings: {
      recKey: { type: 'key', label: 'Start / stop recording', default: 'F6' },
      playKey: { type: 'key', label: 'Play recording', default: 'F7' },
      restart: { type: 'toggle', label: 'Restart the level when starting', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), data = ctx.data(); data.runs = data.runs || {};
      var mode = 'idle', frame = 0, rec = [], play = null, idx = 0, unblock = null, held = {};
      function stopPlay() { mode = 'idle'; if (unblock) { unblock(); unblock = null; } Object.keys(held).forEach(function (k) { if (held[k]) O().fakeKey(k, false); }); held = {}; }
      function begin(m) { mode = m; frame = 0; idx = 0; if (ctx.get('restart')) O().restart(); }
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat) return;
        if (e.code === ctx.get('recKey')) {
          e.preventDefault();
          if (mode === 'rec') { data.runs[O().layoutName()] = rec; ctx.saveData(); mode = 'idle'; ctx.notify('Saved ' + rec.length + ' inputs'); }
          else { stopPlay(); rec = []; begin('rec'); }
        } else if (e.code === ctx.get('playKey')) {
          e.preventDefault();
          var run = data.runs[O().layoutName()];
          if (!run) return ctx.notify('No recording for this level', 'error');
          stopPlay(); play = run; begin('play');
          unblock = O().blockKeys(function (ev) { return REPLAY_KEYS.indexOf(ev.code) !== -1; });
        } else if (mode === 'rec' && !e.__ovoFake && REPLAY_KEYS.indexOf(e.code) !== -1) rec.push([frame, e.code, 1]);
      }, true);
      ctx.listen(window, 'keyup', function (e) { if (mode === 'rec' && !e.__ovoFake && REPLAY_KEYS.indexOf(e.code) !== -1) rec.push([frame, e.code, 0]); }, true);
      ctx.on('levelStart', function (name, info) { if (info && info.restart && mode !== 'idle') frame = 0; });
      bt(ctx, function () {
        if (mode !== 'play' || !play) return;
        while (idx < play.length && play[idx][0] <= frame) {
          var ev = play[idx++]; held[ev[1]] = !!ev[2]; O().fakeKey(ev[1], !!ev[2]);
        }
        if (idx >= play.length) { stopPlay(); ctx.notify('Replay finished'); }
      });
      at(ctx, function () { if (mode !== 'idle') frame++; });
      ctx.onCleanup(stopPlay);
      ctx.on('tick', function () {
        var has = !!data.runs[O().layoutName()];
        hud.body.innerHTML = mode === 'rec' ? '<b style="color:#ff6b6b">● RECORDING</b> <span class="mono">' + rec.length + '</span>' :
          mode === 'play' ? '<b class="acc">▶ REPLAYING</b> <span class="mono">' + idx + '/' + play.length + '</span>' :
          '<span class="dim">Recorder: ' + esc(ctx.get('recKey')) + ' rec · ' + esc(ctx.get('playKey')) + ' play' + (has ? ' · <span class="acc">saved run</span>' : '') + '</span>';
      });
    }
  });

  M.register({
    id: 'ghost-run', name: 'PB Ghost', category: CAT,
    description: 'Race a see-through ghost of your best run on each level.',
    settings: {
      color: { type: 'color', label: 'Ghost color', default: '#22d3ee' },
      label: { type: 'toggle', label: 'Show “PB” tag', default: true },
      clear: { type: 'button', label: 'Saved ghosts', default: 'Delete all ghosts', onClick: function (ctx) { ctx.data().ghosts = {}; ctx.saveData(); ctx.notify('Ghosts deleted'); } }
    },
    onEnable: function (ctx) {
      var data = ctx.data(); data.ghosts = data.ghosts || {};
      var path = [], lastSample = -1;
      ctx.on('levelStart', function () { path = []; lastSample = -1; });
      at(ctx, function () {
        var o = O(), p = o.player(); if (!p || o.levelNumber() === null) return;
        var t = o.levelTime();
        if (t - lastSample >= 0.05) { path.push([Math.round(t * 100) / 100, Math.round(p.x), Math.round(p.y)]); lastSample = t; }
      });
      ctx.on('levelComplete', function (name, secs) {
        var g = data.ghosts[name];
        if (!g || secs < g.time) { data.ghosts[name] = { time: secs, path: path.slice() }; ctx.saveData(); ctx.notify('New ghost saved (' + secs.toFixed(2) + 's)'); }
      });
      draw(ctx, function (g, info) {
        var o = O(), gh = data.ghosts[o.layoutName()]; if (!gh || !info.player) return;
        var t = o.levelTime(), pts = gh.path, i = 0;
        while (i < pts.length - 1 && pts[i + 1][0] < t) i++;
        var a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)], k = b[0] > a[0] ? Math.min(1, (t - a[0]) / (b[0] - a[0])) : 0;
        var x = a[1] + (b[1] - a[1]) * k, y = a[2] + (b[2] - a[2]) * k;
        var L = info.player.layer, tl = o.toScreen(L, x - 16, y - 32), br = o.toScreen(L, x + 16, y + 32);
        if (!tl || !br) return;
        var col = ctx.get('color');
        g.fillStyle = o.hexA(col, 0.28); g.strokeStyle = o.hexA(col, 0.8); g.lineWidth = 2;
        g.beginPath(); if (g.roundRect) g.roundRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y, 8); else g.rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y); g.fill(); g.stroke();
        if (ctx.get('label')) { g.fillStyle = col; g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('PB ' + gh.time.toFixed(2), (tl.x + br.x) / 2, tl.y - 5); }
      }, 3);
    }
  });

  M.register({
    id: 'rewind', name: 'Rewind', category: CAT,
    description: 'Hold the rewind key to run time backwards, like a racing game.',
    hudPos: { x: 45, y: 50 },
    settings: {
      key: { type: 'key', label: 'Rewind key', default: 'KeyB' },
      seconds: { type: 'slider', label: 'How far back', default: 5, min: 1, max: 20, step: 1, unit: ' s' },
      speed: { type: 'slider', label: 'Rewind speed', default: 1, min: 1, max: 4, step: 1, unit: '×' }
    },
    onEnable: function (ctx) {
      var buf = [], layout = '', rewinding = false;
      var tint = document.createElement('div');
      tint.setAttribute('data-ovo-ui', '');
      tint.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483300;display:none;background:radial-gradient(ellipse at center,transparent 50%,rgba(34,211,238,.25));box-shadow:inset 0 0 0 4px rgba(34,211,238,.6)';
      ctx.addElement(tint);
      var was = false;
      bt(ctx, function () {
        var o = O(), b = o.platform(); if (!b) return;
        if (o.layoutName() !== layout) { layout = o.layoutName(); buf = []; }
        rewinding = !!o.keys[ctx.get('key')] && buf.length > 0;
        tint.style.display = rewinding ? 'block' : 'none';
        if (rewinding) {
          var s = null;
          for (var i = 0; i < ctx.get('speed') && buf.length; i++) s = buf.pop();
          if (s) { o.loadState(s); b.enabled = false; }
        } else {
          if (was) { b.enabled = true; b.dx = 0; b.dy = 0; }
          var st = o.saveState(); if (st) { buf.push(st); if (buf.length > ctx.get('seconds') * 60) buf.shift(); }
        }
        was = rewinding;
      });
      ctx.onCleanup(function () { var b = O().platform(); if (b && was) b.enabled = true; });
    }
  });

  M.register({
    id: 'practice-respawn', name: 'Practice Respawn', category: CAT,
    description: 'When you die, you come back on the last ground you stood on instead of the level start.',
    onEnable: function (ctx) {
      var last = null, layout = '', acc = 0;
      at(ctx, function (rt) {
        var o = O(); if (o.layoutName() !== layout) { layout = o.layoutName(); last = null; }
        acc += rt.dt || 0;
        if (o.onFloor() && acc > 0.25 && !o.touching('spikes').length) { acc = 0; last = o.saveState(); if (last) { last.dx = 0; last.dy = 0; } }
      });
      ctx.on('respawn', function () { var s = last; if (s) setTimeout(function () { if (O().loadState(s)) F().burstAtPlayer({ count: 16, color: '#3ee08f', gravity: 0, speed: 180, life: 0.5 }); }, 60); });
    }
  });

  // =========================================================================
  // Positioning
  // =========================================================================
  M.register({
    id: 'set-position', name: 'Set Position', category: CAT, kind: 'action',
    description: 'Teleport to exact coordinates (or move by an amount).',
    settings: {
      x: { type: 'number', label: 'X', default: 0 },
      y: { type: 'number', label: 'Y', default: 0 },
      relative: { type: 'toggle', label: 'Move by this amount instead', default: false },
      stop: { type: 'toggle', label: 'Stop all speed', default: true }
    },
    onRun: function (ctx) {
      var o = O(), p = o.player(), b = o.platform(); if (!p) return;
      var x = Number(ctx.get('x')), y = Number(ctx.get('y'));
      if (ctx.get('relative')) { x += p.x; y += p.y; }
      o.setPos(p, x, y);
      if (b && ctx.get('stop')) { b.dx = 0; b.dy = 0; }
    }
  });

  M.register({
    id: 'copy-position', name: 'Copy Position', category: CAT, kind: 'action',
    description: 'Copies your exact x, y and fills them into Set Position.',
    onRun: function (ctx) {
      var p = O().player(); if (!p) return;
      var x = r1(p.x), y = r1(p.y);
      M.setSetting('set-position', 'x', x); M.setSetting('set-position', 'y', y); M.setSetting('set-position', 'relative', false);
      try { navigator.clipboard.writeText(x + ', ' + y); } catch (e) { /* ignore */ }
      ctx.notify(x + ', ' + y + ' copied');
    }
  });

  M.register({
    id: 'pixel-nudge', name: 'Pixel Nudge', category: CAT,
    description: 'Move the player by exact pixel steps with I J K L, for lining up precise setups.',
    settings: {
      step: { type: 'slider', label: 'Step', default: 1, min: 0.1, max: 32, step: 0.1, unit: ' px' },
      stop: { type: 'toggle', label: 'Freeze speed when nudging', default: true }
    },
    onEnable: function (ctx) {
      var dirs = { KeyJ: [-1, 0], KeyL: [1, 0], KeyI: [0, -1], KeyK: [0, 1] };
      ctx.listen(window, 'keydown', function (e) {
        var d = dirs[e.code]; if (!d) return;
        var o = O(), p = o.player(), b = o.platform(); if (!p) return;
        e.preventDefault();
        var s = ctx.get('step') * (e.shiftKey ? 10 : 1);
        o.setPos(p, p.x + d[0] * s, p.y + d[1] * s);
        if (b && ctx.get('stop')) { b.dx = 0; b.dy = 0; }
      }, true);
    }
  });

  M.register({
    id: 'velocity-injector', name: 'Velocity Injector', category: CAT, kind: 'action',
    description: 'Set or add an exact speed to the player, to test what happens at any velocity.',
    settings: {
      dx: { type: 'number', label: 'dx (right +)', default: 800 },
      dy: { type: 'number', label: 'dy (down +)', default: -600 },
      mode: { type: 'select', label: 'Mode', default: 'set', options: [{ value: 'set', label: 'Set' }, { value: 'add', label: 'Add' }] },
      unclamp: { type: 'toggle', label: 'Let it go past max speed (1 s)', default: true }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform(); if (!b) return;
      var dx = Number(ctx.get('dx')), dy = Number(ctx.get('dy'));
      if (ctx.get('mode') === 'add') { dx += b.dx; dy += b.dy; }
      b.dx = dx; b.dy = dy;
      if (ctx.get('unclamp')) {
        var until = performance.now() + 1000;
        var off = o.onBeforeTick(function () { var bb = o.platform(); if (!bb) return; if (performance.now() < until) o.override(bb, 'maxspeed', Math.max(Math.abs(dx), 330)); else { o.unset(bb, 'maxspeed'); off(); } });
      }
    }
  });

  // =========================================================================
  // Collision & clipping
  // =========================================================================
  M.register({
    id: 'clip-detector', name: 'Clip Detector', category: CAT,
    description: 'Alerts you whenever the player ends up inside a wall or floor (a clip).',
    hudPos: { x: 40, y: 60 },
    settings: { sound: { type: 'toggle', label: 'Beep on clip', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), count = 0, inside = false, log = [];
      at(ctx, function () {
        var o = O(), p = o.player(); if (!p) return;
        var now = o.inSolid(p);
        if (now && !inside) {
          count++; log.unshift(o.layoutName().replace('Level ', 'L') + ' @ ' + Math.round(p.x) + ',' + Math.round(p.y) + ' (' + o.levelTime().toFixed(2) + 's)'); log = log.slice(0, 5);
          if (ctx.get('sound')) F().sfx.blip();
          F().textAtPlayer('CLIP!', { color: '#ff6b6b', size: 18 });
        }
        inside = now;
      });
      draw(ctx, function (g, info) { if (inside && info.player) { var pts = O().outline(info.player); O().drawPoly(g, pts, '#ff3b3b', 'rgba(255,59,59,.3)', 3); } }, 12);
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Clips</span> <b class="acc mono">' + count + '</b>' + (inside ? ' <b style="color:#ff6b6b">INSIDE SOLID</b>' : '') +
          (log.length ? '<div class="dim mono" style="font-size:11px;margin-top:2px">' + log.map(esc).join('<br>') + '</div>' : '');
      });
    }
  });

  M.register({
    id: 'clip-launcher', name: 'Clip Launcher', category: CAT, kind: 'action',
    description: 'Fires you at a wall at extreme speed for a few frames, to test if it can be clipped through.',
    settings: {
      speed: { type: 'slider', label: 'Speed', default: 6000, min: 500, max: 30000, step: 500, unit: ' px/s' },
      frames: { type: 'slider', label: 'Frames', default: 2, min: 1, max: 10, step: 1 },
      dir: { type: 'select', label: 'Direction', default: 'facing', options: [{ value: 'facing', label: 'Facing' }, { value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }] }
    },
    onRun: function (ctx) {
      var o = O(), b = o.platform(); if (!b) return;
      var left = ctx.get('frames'), sp = ctx.get('speed'), d = ctx.get('dir'), face = o.inputX() || (b.dx < 0 ? -1 : 1);
      var off = o.onBeforeTick(function () {
        var bb = o.platform(); if (!bb) return off();
        if (left-- > 0) {
          o.override(bb, 'maxspeed', sp); o.override(bb, 'maxFall', sp);
          if (d === 'facing') bb.dx = face * sp; else { bb.dy = d === 'up' ? -sp : sp; bb.dx = 0; }
        } else { o.unset(bb, 'maxspeed'); o.unset(bb, 'maxFall'); bb.dx = 0; if (d !== 'facing') bb.dy = 0; off(); }
      });
    }
  });

  var TOUCH_GROUPS = [['spikes', 'Spike'], ['rockets', 'Rocket'], ['portals', 'Portal'], ['flag', 'Flag'], ['coins', 'Coin'], ['jumpboost', 'Jump boost'], ['gravity', 'Gravity zone'], ['triggers', 'Trigger'], ['jumpthrough', 'Platform']];
  M.register({
    id: 'collision-log', name: 'Collision Log', category: CAT,
    description: 'Lists everything you are touching, and a log of every new contact with timestamps.',
    hudPos: { x: 80, y: 4 },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), was = {}, log = [];
      at(ctx, function () {
        var o = O(); if (!o.player()) return;
        TOUCH_GROUPS.forEach(function (g) {
          var t = o.touching(g[0]).length > 0;
          if (t && !was[g[0]]) { log.unshift(o.levelTime().toFixed(2) + 's ' + g[1]); log = log.slice(0, 6); }
          was[g[0]] = t;
        });
        if (o.inSolid(o.player())) { if (!was.solid) { log.unshift(o.levelTime().toFixed(2) + 's INSIDE SOLID'); log = log.slice(0, 6); } was.solid = true; } else was.solid = false;
      });
      ctx.on('tick', function () {
        var now = TOUCH_GROUPS.filter(function (g) { return was[g[0]]; }).map(function (g) { return g[1]; });
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">TOUCHING</div>' + (now.length ? esc(now.join(', ')) : '<span class="dim">nothing</span>') +
          (log.length ? '<div class="dim mono" style="font-size:11px;margin-top:3px">' + log.map(esc).join('<br>') + '</div>' : '');
      });
    }
  });

  function rectDist(a, b) {
    var dx = Math.max(a.left - b.right, b.left - a.right, 0), dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
    return Math.sqrt(dx * dx + dy * dy);
  }
  M.register({
    id: 'near-miss', name: 'Near-Miss Meter', category: CAT,
    description: 'How close you got to a spike without dying. Pixel-perfect dodges get a shout-out.',
    hudPos: { x: 40, y: 70 },
    settings: { close: { type: 'slider', label: '“Close call” distance', default: 4, min: 0, max: 30, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      var hud = ctx.createHud(), now = Infinity, best = Infinity, cool = 0;
      ctx.on('levelStart', function () { best = Infinity; });
      at(ctx, function (rt) {
        var o = O(), p = o.player(); if (!p) return;
        var pb = bbox(p); now = Infinity;
        o.instances(['spike', 'spike2']).forEach(function (s) { now = Math.min(now, rectDist(pb, bbox(s))); });
        if (now < best) best = now;
        cool -= rt.dt || 0;
        if (now <= ctx.get('close') && now > 0 && cool <= 0) { cool = 1; F().textAtPlayer('CLOSE CALL ' + now.toFixed(1) + 'px', { color: '#ffd166', size: 15 }); }
      });
      ctx.on('tick', function () {
        hud.body.innerHTML = '<span class="dim">Nearest spike</span> <b class="mono acc">' + (isFinite(now) ? now.toFixed(1) + 'px' : '--') + '</b><br><span class="dim">Closest this try</span> <b class="mono">' + (isFinite(best) ? best.toFixed(1) + 'px' : '--') + '</b>';
      });
    }
  });

  M.register({
    id: 'corner-markers', name: 'Corner Markers', category: CAT,
    description: 'Marks every wall and floor corner. Corners are where most clips happen.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff9f43' }, size: { type: 'slider', label: 'Dot size', default: 4, min: 2, max: 10, step: 1, unit: 'px' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var o = O(), L = info.player.layer, sz = ctx.get('size');
        g.fillStyle = ctx.get('color');
        o.instances('solids').forEach(function (s) {
          var b = bbox(s); if (!b) return;
          [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]].forEach(function (c) {
            var q = o.toScreen(L, c[0], c[1]);
            if (q && q.x > -10 && q.y > -10 && q.x < info.width + 10 && q.y < info.height + 10) g.fillRect(q.x - sz / 2, q.y - sz / 2, sz, sz);
          });
        });
      }, 9);
    }
  });

  M.register({
    id: 'contact-sensors', name: 'Contact Sensors', category: CAT,
    description: 'Four sensor boxes around the player that light up when a wall, floor or ceiling is within a few pixels.',
    settings: { reach: { type: 'slider', label: 'Sensor reach', default: 2, min: 1, max: 20, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var p = info.player; if (!p) return;
        var o = O(), r = ctx.get('reach'), b = bbox(p), L = p.layer;
        [[-r, 0, 'left'], [r, 0, 'right'], [0, r, 'down'], [0, -r, 'up']].forEach(function (d) {
          var hit = o.solidAt(p, p.x + d[0], p.y + d[1]);
          var x0 = d[0] < 0 ? b.left - 6 : d[0] > 0 ? b.right : b.left, y0 = d[1] > 0 ? b.bottom : d[1] < 0 ? b.top - 6 : b.top;
          var w = d[0] ? 6 : b.right - b.left, h = d[1] ? 6 : b.bottom - b.top;
          var a = o.toScreen(L, x0, y0), c = o.toScreen(L, x0 + w, y0 + h); if (!a || !c) return;
          g.fillStyle = hit ? 'rgba(62,224,143,.7)' : 'rgba(255,255,255,.12)';
          g.fillRect(a.x, a.y, c.x - a.x, c.y - a.y);
        });
      }, 11);
    }
  });

  M.register({
    id: 'pushout-detector', name: 'Push-Out Detector', category: CAT,
    description: 'Shows when the game shoves the player out of a wall (moves you more than your speed explains).',
    settings: { min: { type: 'slider', label: 'Minimum shove', default: 3, min: 1, max: 40, step: 1, unit: ' px' } },
    onEnable: function (ctx) {
      var before = null, marks = [];
      bt(ctx, function () { var p = O().player(), b = O().platform(); before = p && b ? { x: p.x, y: p.y, dx: b.dx, dy: b.dy } : null; });
      at(ctx, function (rt) {
        var p = O().player(); if (!p || !before) return;
        var dt = rt.dt || 0, ex = before.x + before.dx * dt, ey = before.y + before.dy * dt;
        var off = Math.hypot(p.x - ex, p.y - ey);
        if (off > ctx.get('min') && off < 400) marks.push({ x1: ex, y1: ey, x2: p.x, y2: p.y, t: performance.now() });
        if (marks.length > 40) marks.shift();
      });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var o = O(), L = info.player.layer, now = performance.now();
        marks = marks.filter(function (m) { return now - m.t < 1500; });
        g.strokeStyle = '#ff6bd6'; g.lineWidth = 2;
        marks.forEach(function (m) {
          var a = o.toScreen(L, m.x1, m.y1), b = o.toScreen(L, m.x2, m.y2); if (!a || !b) return;
          g.globalAlpha = 1 - (now - m.t) / 1500;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          g.beginPath(); g.arc(b.x, b.y, 3, 0, 6.283); g.stroke();
        });
      }, 12);
    }
  });

  M.register({
    id: 'phase-floors', name: 'Phase Through Floors', category: CAT,
    description: 'All solids stop being solid while this is on. Best on a Hold keybind.',
    onEnable: function (ctx) {
      var touched = [];
      bt(ctx, function () {
        O().instances('solids').forEach(function (s) { if (s.extra && s.extra.solidEnabled) { s.extra.solidEnabled = false; touched.push(s); } });
      });
      ctx.onCleanup(function () { touched.forEach(function (s) { if (s.extra) s.extra.solidEnabled = true; }); });
    }
  });

  function simulate(p, x, y, vx, vy, g, maxFall, steps, dt, stopOnSolid) {
    var o = O(), pts = [];
    for (var i = 0; i < steps; i++) {
      vy = Math.min(vy + g * dt, maxFall);
      x += vx * dt; y += vy * dt;
      pts.push({ x: x, y: y });
      if (stopOnSolid && i > 1 && o.solidAt(p, x, y)) return { pts: pts, hit: { x: x, y: y, t: (i + 1) * dt } };
    }
    return { pts: pts, hit: null };
  }
  M.register({
    id: 'trajectory', name: 'Jump Arc Preview', category: CAT,
    description: 'Draws the path a jump would take if you jumped right now.',
    settings: {
      color: { type: 'color', label: 'Color', default: '#ffd166' },
      collide: { type: 'toggle', label: 'Stop the arc at walls', default: true }
    },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, b = o.platform(); if (!p || !b) return;
        var dir = o.inputX() || (b.dx < 0 ? -1 : b.dx > 0 ? 1 : 0);
        var vx = dir ? dir * Math.max(Math.abs(b.dx), b.maxspeed) : 0;
        var sim = simulate(p, p.x, p.y, vx, -b.jumpStrength, b.g, b.maxFall, 90, 1 / 60, ctx.get('collide'));
        g.fillStyle = ctx.get('color');
        sim.pts.forEach(function (q, i) { if (i % 2) return; var s = o.toScreen(p.layer, q.x, q.y + p.height / 2); if (s) { g.beginPath(); g.arc(s.x, s.y, 2.2, 0, 6.283); g.fill(); } });
      }, 8);
    }
  });

  M.register({
    id: 'landing-predictor', name: 'Landing Predictor', category: CAT,
    description: 'While you’re in the air, marks exactly where you’ll land and how long until you do.',
    settings: { color: { type: 'color', label: 'Color', default: '#3ee08f' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, b = o.platform(); if (!p || !b || o.onFloor()) return;
        var sim = simulate(p, p.x, p.y, b.dx, b.dy, b.g, b.maxFall, 180, 1 / 60, true);
        var col = ctx.get('color');
        g.strokeStyle = o.hexA(col, 0.5); g.setLineDash([4, 5]); g.lineWidth = 1.5; g.beginPath();
        sim.pts.forEach(function (q, i) { var s = o.toScreen(p.layer, q.x, q.y + p.height / 2); if (!s) return; if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
        g.stroke(); g.setLineDash([]);
        if (sim.hit) {
          var s = o.toScreen(p.layer, sim.hit.x, sim.hit.y + p.height / 2); if (!s) return;
          g.strokeStyle = col; g.lineWidth = 3;
          g.beginPath(); g.moveTo(s.x - 8, s.y - 8); g.lineTo(s.x + 8, s.y + 8); g.moveTo(s.x + 8, s.y - 8); g.lineTo(s.x - 8, s.y + 8); g.stroke();
          g.fillStyle = col; g.font = '700 11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(sim.hit.t.toFixed(2) + 's', s.x, s.y - 12);
        }
      }, 8);
    }
  });

  M.register({
    id: 'overlap-highlight', name: 'Overlap Highlighter', category: CAT,
    description: 'Lights up every object you are currently touching.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff4dff' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(); if (!info.player) return;
        var col = ctx.get('color');
        g.shadowColor = col; g.shadowBlur = 14;
        ['spikes', 'rockets', 'portals', 'flag', 'coins', 'jumpboost', 'gravity', 'triggers', 'jumpthrough'].forEach(function (gr) {
          o.touching(gr).forEach(function (i) { o.drawPoly(g, o.outline(i), col, o.hexA(col, 0.25), 3); });
        });
      }, 13);
    }
  });

  M.register({
    id: 'bounds-viewer', name: 'Level Bounds', category: CAT,
    description: 'Outlines the edges of the level and shades everything outside them (out of bounds).',
    settings: { color: { type: 'color', label: 'Edge color', default: '#ff4d6d' } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var o = O(), p = info.player, rt = info.rt; if (!p || !rt.running_layout) return;
        var L = rt.running_layout, a = o.toScreen(p.layer, 0, 0), b = o.toScreen(p.layer, L.width, L.height); if (!a || !b) return;
        g.fillStyle = 'rgba(255,40,80,.12)';
        g.fillRect(0, 0, info.width, Math.max(0, a.y)); g.fillRect(0, b.y, info.width, info.height - b.y);
        g.fillRect(0, a.y, Math.max(0, a.x), b.y - a.y); g.fillRect(b.x, a.y, info.width - b.x, b.y - a.y);
        g.strokeStyle = ctx.get('color'); g.setLineDash([10, 6]); g.lineWidth = 2; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }, -4);
    }
  });

  M.register({
    id: 'freecam', name: 'Free Camera', category: CAT,
    description: 'Detach the camera and fly it around the level with I J K L to scout routes.',
    settings: {
      speed: { type: 'slider', label: 'Camera speed', default: 900, min: 100, max: 4000, step: 50, unit: ' px/s' },
      freeze: { type: 'toggle', label: 'Freeze the player meanwhile', default: true }
    },
    onEnable: function (ctx) {
      var cam = null;
      ctx.on('tick', function (dt) {
        var o = O(), rt = o.rt(); if (!rt || !rt.running_layout) return;
        var L = rt.running_layout;
        if (!cam) cam = { x: L.scrollX, y: L.scrollY };
        var s = ctx.get('speed') * dt * (o.down('ShiftLeft', 'ShiftRight') ? 3 : 1);
        if (o.keys.KeyJ) cam.x -= s; if (o.keys.KeyL) cam.x += s; if (o.keys.KeyI) cam.y -= s; if (o.keys.KeyK) cam.y += s;
      });
      ctx.on('layoutChanged', function () { cam = null; });
      ctx.onCleanup(O().onBeforeDraw(function (rt) { var L = rt.running_layout; if (cam && L) { L.scrollX = cam.x; L.scrollY = cam.y; } }));
      bt(ctx, function () { var b = O().platform(); if (b && ctx.get('freeze')) { b.enabled = false; b.dx = 0; b.dy = 0; } else if (b) b.enabled = true; });
      ctx.onCleanup(function () { var b = O().platform(); if (b) b.enabled = true; });
    }
  });

  M.register({
    id: 'hitbox-scale', name: 'Hitbox Resizer', category: CAT,
    description: 'Shrink or stretch the player’s real collision box (the character art stays the same). Tiny boxes fit through gaps.',
    settings: {
      w: { type: 'slider', label: 'Width', default: 0.5, min: 0.1, max: 3, step: 0.05, unit: '×' },
      h: { type: 'slider', label: 'Height', default: 0.5, min: 0.1, max: 3, step: 0.05, unit: '×' }
    },
    onEnable: function (ctx) {
      bt(ctx, function () {
        var p = O().player(); if (!p) return;
        O().scale(p, 'width', ctx.get('w')); O().scale(p, 'height', ctx.get('h')); p.set_bbox_changed();
      });
    },
    onDisable: function () { var p = O().player(); if (p) { O().unset(p, 'width'); O().unset(p, 'height'); p.set_bbox_changed(); } }
  });
})();
