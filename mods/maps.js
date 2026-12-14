// OvO Client - Maps: "Only Up" style climbing towers built inside OvO
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Maps';
  var HOST = 'Level 1';

  // --- seeded random ------------------------------------------------------------
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // --- jump physics (OvO 1.4.x: jump 650, gravity 1500, run 330, accel 1500) ------
  var JUMP = 650, G = 1500, RUN = 330, ACC = 1500;
  /** Horizontal distance covered in t seconds, starting at speed v0 and accelerating to RUN. */
  function airDist(v0, t) {
    var tf = (RUN - v0) / ACC;
    if (t <= tf) return v0 * t + 0.5 * ACC * t * t;
    return v0 * tf + 0.5 * ACC * tf * tf + RUN * (t - tf);
  }
  /** Speed you can build up running across `runup` px. */
  function takeoff(runup) { return Math.min(RUN, Math.sqrt(2 * ACC * Math.max(0, runup))); }
  /** Furthest gap you can clear while rising `rise` px, after `runup` px of run-up. */
  function reach(rise, runup) {
    var disc = JUMP * JUMP - 2 * G * rise;
    if (disc <= 0) return 0;
    return airDist(takeoff(runup), (JUMP + Math.sqrt(disc)) / G) - 34;
  }
  /** Minimum gap so your head doesn't hit the next solid platform while rising. */
  function headroom(rise, runup) {
    var disc = JUMP * JUMP - 2 * G * (rise + 70);
    if (disc <= 0) return 9999;
    return airDist(takeoff(runup), (JUMP - Math.sqrt(disc)) / G) + 20;
  }

  /**
   * Builds a route of platforms going up.
   * cfg: steps, seed, rise [min,max], width [min,max], gapFactor [min,max] of max reach,
   *      spikeChance, midSpikes, thruChance, wander (how far the tower drifts sideways), gemEvery, checkEvery
   */
  function generate(cfg) {
    var r = rng(cfg.seed), pieces = [], route = [], gems = [];
    var x = -500, y = 0, w = 1000, dir = 1;
    pieces.push({ t: 'solid', x: -500, y: 0, w: 1000, h: 12 });
    route.push({ x: -500, y: 0, w: 1000, dir: 1 });
    for (var i = 0; i < cfg.steps; i++) {
      var rise = cfg.rise[0] + r() * (cfg.rise[1] - cfg.rise[0]);
      var nw = Math.round(cfg.width[0] + r() * (cfg.width[1] - cfg.width[0]));
      var thru = r() < cfg.thruChance;
      if (r() < 0.25 || (dir > 0 && x > cfg.wander) || (dir < 0 && x < -cfg.wander)) dir = -dir;
      var runup = Math.min(w / 2, 400);
      var maxGap = reach(rise, runup);
      var minGap = thru ? 24 : Math.min(maxGap * 0.85, headroom(rise, runup));
      var gap = Math.max(minGap, maxGap * (cfg.gapFactor[0] + r() * (cfg.gapFactor[1] - cfg.gapFactor[0])));
      gap = Math.max(10, Math.min(gap, maxGap));
      route[route.length - 1].out = dir;
      var nx = dir > 0 ? x + w + gap : x - gap - nw;
      var ny = y - rise;
      pieces.push({ t: thru ? 'jumpthrough' : 'solid', x: nx, y: ny, w: nw, h: thru ? 8 : 12 });
      route.push({ x: nx, y: ny, w: nw, i: i + 1, dir: dir });
      if (cfg.gemEvery && (i + 1) % cfg.gemEvery === 0) gems.push({ x: nx + nw / 2, y: ny - 110 });
      x = nx; y = ny; w = nw;
    }
    // Spikes, placed once we know which way you leave each platform:
    //  - on the far edge only when the route turns back (punishes overshooting, never blocks the takeoff)
    //  - in the middle of wide platforms (hop over it) when midSpikes is on
    for (var k = 1; k < route.length - 1; k++) {
      var pl = route[k], come = pl.dir, go = pl.out;
      if (go === -come && pl.w >= 80 && r() < cfg.spikeChance) {
        var fx = come > 0 ? pl.x + pl.w - 16 : pl.x + 16;
        pieces.push({ t: 'spike', x: fx, y: pl.y - 16, w: 32, h: 32 });
      } else if (cfg.midSpikes && go === come && pl.w >= 200 && r() < cfg.spikeChance) {
        pieces.push({ t: 'spike', x: pl.x + pl.w / 2, y: pl.y - 16, w: 32, h: 32 });
      }
    }
    var top = route[route.length - 1];
    route.goal = { x: top.x + top.w / 2, y: top.y - 60 };
    return { pieces: pieces, route: route, gems: gems, goal: route.goal, height: -top.y, checkEvery: cfg.checkEvery };
  }

  var MAPS = {
    'map-sky-stairs': { name: 'Only Up: Sky Stairs', diff: 'Easy', color: '#3ee08f',
      desc: 'A gentle zig-zag staircase into the clouds. Wide platforms, no spikes.',
      cfg: { seed: 1101, steps: 40, rise: [70, 95], width: [150, 230], gapFactor: [0.3, 0.55], spikeChance: 0, midSpikes: false, thruChance: 0.35, wander: 500, gemEvery: 5, checkEvery: 10 } },
    'map-spike-spire': { name: 'Only Up: Spike Spire', diff: 'Medium', color: '#ffd166',
      desc: 'Narrower ledges with spikes guarding the edges. Watch your landings.',
      cfg: { seed: 2207, steps: 55, rise: [80, 108], width: [90, 210], gapFactor: [0.45, 0.7], spikeChance: 0.6, midSpikes: false, thruChance: 0.2, wander: 650, gemEvery: 6, checkEvery: 12 } },
    'map-floating-isles': { name: 'Only Up: Floating Isles', diff: 'Hard', color: '#ff9f43',
      desc: 'Tiny floating islands with big gaps between them. One slip and you fall a long way.',
      cfg: { seed: 3313, steps: 65, rise: [85, 115], width: [48, 120], gapFactor: [0.58, 0.8], spikeChance: 0.5, midSpikes: false, thruChance: 0.3, wander: 800, gemEvery: 8, checkEvery: 15 } },
    'map-chaos-tower': { name: 'Only Up: Chaos Tower', diff: 'Expert', color: '#ff4d6d',
      desc: 'Pixel-tight jumps, near-max heights and spike traps. Only for the best.',
      cfg: { seed: 4421, steps: 80, rise: [92, 118], width: [40, 240], gapFactor: [0.68, 0.88], spikeChance: 0.6, midSpikes: true, thruChance: 0.15, wander: 900, gemEvery: 10, checkEvery: 20 } }
  };
  Object.keys(MAPS).forEach(function (id) { MAPS[id].data = generate(MAPS[id].cfg); });

  // --- runtime ------------------------------------------------------------------------
  var active = null, hudEl = null;
  var CLEAR = ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid', 'jumpthrough', 'spike', 'spike2', 'rocket', 'rocketlauncher', 'coin', 'jumpboost', 'portal', 'gravityzone',
    'buttontrigger', 'triggerarea', 'noentry', 'cameratrigger', 'movearea', 'decor', 'decor2', 'layoutnumber', 'layoutsubtitle', 'bgparticles'];

  function store() { var s = M._store.data; s.maps = s.maps || { best: {}, won: {} }; return s.maps; }

  function clearLevel(p) {
    var o = O(), keep = o.playerParts();
    p.layer.instances.slice().forEach(function (inst) {
      if (inst === p || keep.indexOf(inst) !== -1) return;
      var tex = o.texName(inst.type);
      if (tex === 'endflag') { o.setPos(inst, -99999, -99999); return; }
      if (CLEAR.indexOf(tex) !== -1) o.destroy(inst);
      else if (tex !== 'collider') inst.visible = false;
    });
  }

  function build() {
    if (!active) return;
    var o = O(), p = o.player();
    if (!p || o.layoutName() !== HOST) return;
    // OvO kills you above the top edge of a level, so make the level tall enough
    // and build the tower inside it, starting near the bottom.
    var L = o.rt().running_layout, d = active.map.data;
    if (!active.saved) active.saved = { w: L.width, h: L.height };
    L.width = Math.max(active.saved.w, 2 * (active.map.cfg.wander + 1800));
    L.height = Math.round(d.height + 2400);
    active.origin = { x: Math.round(L.width / 2), y: Math.round(d.height + 800) };
    var ox = active.origin.x, oy = active.origin.y;
    clearLevel(p);
    var spawned = 0;
    active.map.data.pieces.forEach(function (pc) {
      var inst = o.spawn(pc.t, ox + pc.x, oy + pc.y, pc.t === 'spike' ? 32 : pc.w, pc.h, 0);
      if (inst) spawned++;
    });
    L.unbounded_scrolling = true;
    var spot = active.checkpoint || { x: 0, y: 0 };
    o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
    var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    active.built = spawned;
  }

  function start(id) {
    var o = O(), keepSaved = active && active.saved;
    active = { id: id, map: MAPS[id], t0: performance.now(), checkpoint: null, saved: keepSaved || null, gems: MAPS[id].data.gems.map(function (g) { return { x: g.x, y: g.y, got: false }; }), maxH: 0, won: false, origin: null };
    ensureHud();
    if (o.layoutName() === HOST) { o.restart(); } else o.goTo(HOST);
    M.notify(active.map.name, 'Climb to the top!', 'info');
  }
  function stop() {
    var rt = O().rt();
    if (active && active.saved && rt && rt.running_layout && rt.running_layout.name === HOST) { rt.running_layout.width = active.saved.w; rt.running_layout.height = active.saved.h; }
    active = null; if (hudEl) hudEl.style.display = 'none';
  }

  var pendingRestore = null;
  M.on('levelStart', function (name) {
    if (!active) {
      if (pendingRestore && name === HOST) { var L0 = O().rt().running_layout; L0.width = pendingRestore.w; L0.height = pendingRestore.h; pendingRestore = null; }
      return;
    }
    if (name !== HOST) { pendingRestore = active.saved || null; stop(); return; }
    setTimeout(build, 60);
  });

  // progress, checkpoints, gems, win, void rescue
  function tickMap() {
    if (!active || !active.origin || O().layoutName() !== HOST) return;
    var o = O(), p = o.player(); if (!p) return;
    var ox = active.origin.x, oy = active.origin.y, lx = p.x - ox, ly = p.y + p.height / 2 - oy;
    var h = Math.max(0, -ly);
    active.maxH = Math.max(active.maxH, h);
    var data = active.map.data;
    if (o.onFloor() && data.checkEvery) {
      for (var i = 0; i < data.route.length; i++) {
        var r = data.route[i];
        if (r.i && r.i % data.checkEvery === 0 && Math.abs(ly - r.y) < 6 && lx > r.x - 4 && lx < r.x + r.w + 4) {
          if (!active.checkpoint || active.checkpoint.i !== r.i) { active.checkpoint = { x: r.x + r.w / 2, y: r.y, i: r.i }; F().textAtPlayer('CHECKPOINT', { color: '#22d3ee', size: 18 }); F().sfx.blip(); }
        }
      }
    }
    active.gems.forEach(function (g) {
      if (!g.got && Math.abs(lx - g.x) < 40 && Math.abs(ly - p.height / 2 - g.y) < 50) { g.got = true; F().burst(ox + g.x, oy + g.y, { count: 22, colors: ['#b388ff', '#fff', '#22d3ee'], speed: 220, gravity: 0, life: 0.6 }); F().sfx.coin(); }
    });
    if (!active.won && Math.abs(lx - data.goal.x) < 70 && Math.abs(ly - data.goal.y) < 90) {
      active.won = true;
      var t = (performance.now() - active.t0) / 1000, s = store(), prev = s.best[active.id];
      if (!prev || t < prev) s.best[active.id] = t;
      s.won[active.id] = true; M._save();
      F().sfx.win(); F().shake(6);
      for (var k = 0; k < 6; k++) (function (k) { setTimeout(function () { F().burst(innerWidth * (0.2 + Math.random() * 0.6), innerHeight * (0.2 + Math.random() * 0.3), { screen: true, count: 70, color: 'rainbow', speed: 330, gravity: 160, drag: 1.2, life: 1.3 }); }, k * 250); })(k);
      M.notify(active.map.name, 'Reached the top in ' + t.toFixed(2) + 's' + (!prev || t < prev ? ' · NEW BEST' : ''), 'on');
    }
    // fell off the sides into the void: back to checkpoint or start
    if (ly > 900) {
      var spot = active.checkpoint || { x: 0, y: 0 };
      o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
      var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    }
  }

  function ensureHud() {
    if (hudEl) { hudEl.style.display = ''; return; }
    hudEl = document.createElement('div');
    hudEl.className = 'ovo-hud';
    hudEl.setAttribute('data-mod', 'maps-hud');
    var pos = M._store.hud['maps-hud'] || { x: 38, y: 2 };
    hudEl.style.left = pos.x + '%'; hudEl.style.top = pos.y + '%';
    hudEl.innerHTML = '<div class="ovo-hud-label">Map</div><div class="b"></div>';
    M.hudLayer().appendChild(hudEl);
  }
  function renderHud() {
    if (!active || !hudEl) return;
    var d = active.map.data, o = O(), p = o.player();
    var h = p && active.origin ? Math.max(0, active.origin.y - (p.y + p.height / 2)) : 0;
    var pct = Math.min(100, h / d.height * 100), best = store().best[active.id];
    var t = active.won ? '<b style="color:#3ee08f">TOP!</b>' : ((performance.now() - active.t0) / 1000).toFixed(1) + 's';
    var gems = active.gems.filter(function (g) { return g.got; }).length;
    hudEl.querySelector('.b').innerHTML =
      '<div style="display:flex;gap:10px;align-items:baseline"><b style="color:' + active.map.color + '">' + active.map.name + '</b><span class="dim">' + active.map.diff + '</span></div>' +
      '<div style="margin:5px 0 3px;width:220px;height:7px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden"><div style="height:100%;width:' + pct.toFixed(1) + '%;background:linear-gradient(90deg,var(--ovo-accent),var(--ovo-accent2))"></div></div>' +
      '<span class="mono">' + Math.round(h / 10) + 'm</span> <span class="dim">/ ' + Math.round(d.height / 10) + 'm · best height ' + Math.round(active.maxH / 10) + 'm</span><br>' +
      '<span class="mono">' + t + '</span> <span class="dim">· PB ' + (best ? best.toFixed(2) + 's' : '--') + ' · 💎 ' + gems + '/' + active.gems.length + (active.checkpoint ? ' · ⚑ ' + active.checkpoint.i : '') + '</span>';
  }

  function hookMap() {
    O().onAfterTick(tickMap);
    O().onDraw(function (g, info) {
      if (!active || !active.origin || !info.player || O().layoutName() !== HOST) return;
      var o = O(), L = info.player.layer, ox = active.origin.x, oy = active.origin.y, d = active.map.data, t = performance.now() / 1000;
      // goal
      var gs = o.toScreen(L, ox + d.goal.x, oy + d.goal.y);
      if (gs) {
        var gr = g.createRadialGradient(gs.x, gs.y, 4, gs.x, gs.y, 70);
        gr.addColorStop(0, 'rgba(255,215,90,.9)'); gr.addColorStop(1, 'rgba(255,215,90,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(gs.x, gs.y, 70, 0, 6.283); g.fill();
        g.font = '44px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.fillText('🏆', gs.x, gs.y + 14 + Math.sin(t * 2) * 5);
      }
      // checkpoints
      if (d.checkEvery) d.route.forEach(function (r) {
        if (!r.i || r.i % d.checkEvery) return;
        var s = o.toScreen(L, ox + r.x + r.w / 2, oy + r.y); if (!s) return;
        var on = active.checkpoint && active.checkpoint.i >= r.i;
        g.strokeStyle = on ? '#22d3ee' : 'rgba(255,255,255,.6)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 40); g.stroke();
        g.fillStyle = on ? '#22d3ee' : 'rgba(255,255,255,.6)'; g.beginPath(); g.moveTo(s.x, s.y - 40); g.lineTo(s.x + 20, s.y - 33); g.lineTo(s.x, s.y - 26); g.fill();
      });
      // gems
      active.gems.forEach(function (gm, i) {
        if (gm.got) return;
        var s = o.toScreen(L, ox + gm.x, oy + gm.y + Math.sin(t * 3 + i) * 5); if (!s) return;
        g.save(); g.translate(s.x, s.y); g.rotate(Math.PI / 4);
        g.fillStyle = '#b388ff'; g.shadowColor = '#b388ff'; g.shadowBlur = 14; g.fillRect(-8, -8, 16, 16);
        g.restore();
      });
      renderHud();
    }, 1);
  }
  hookMap();

  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id];
    M.register({
      id: id, name: m.name, category: CAT, kind: 'action',
      description: m.diff + ' · ' + Math.round(m.data.height / 10) + 'm tall · ' + m.cfg.steps + ' jumps. ' + m.desc,
      onRun: function () { start(id); }
    });
  });

  M.register({
    id: 'map-leave', name: 'Leave Map', category: CAT, kind: 'action',
    description: 'Stop the current map and reload the normal level.',
    onRun: function (ctx) {
      if (!active) return ctx.notify('No map running', 'error');
      stop(); O().restart();
    }
  });
})();
