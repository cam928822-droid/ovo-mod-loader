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
  /** Furthest gap you can clear while rising `rise` px, after `runup` px of run-up. vj = launch speed (default: a normal jump). */
  function reachV(rise, runup, vj) {
    var disc = vj * vj - 2 * G * rise;
    if (disc <= 0) return 0;
    return airDist(takeoff(runup), (vj + Math.sqrt(disc)) / G) - 34;
  }
  function reach(rise, runup) { return reachV(rise, runup, JUMP); }
  /** Minimum gap so your head doesn't hit the next solid platform while rising. */
  function headroomV(rise, runup, vj) {
    var disc = vj * vj - 2 * G * (rise + 70);
    if (disc <= 0) return 9999;
    return airDist(takeoff(runup), (vj - Math.sqrt(disc)) / G) + 20;
  }
  function headroom(rise, runup) { return headroomV(rise, runup, JUMP); }

  // Jump boost (measured live in OvO 1.4.5, strength 0.7): launches straight up at 1050 px/s (about 367 px of rise).
  // The player is launched about 68 px before the far edge of the platform when the boost sits 40 px from that edge.
  var BOOST_V = 1050, BOOST_LEAD = 68, BOOST_EDGE = 40;
  var MOVER_W = 96, MOVER_H = 16, MOVER_SPEED = 100, MOVER_PAUSE = 1.6;

  /**
   * Builds a route of platforms going up.
   * cfg: steps, seed, rise [min,max], width [min,max], gapFactor [min,max] of max reach,
   *      spikeChance, midSpikes, thruChance, wander (how far the tower drifts sideways), coinEvery, checkEvery,
   *      movers (count of shuttle blocks that replace a gap), boosts (count of jump boosts before a big rise),
   *      boostRise [min,max], sign (start sign text)
   * Returns {pieces, gems, coins, goal, checkpoints, route}. route is the list of stops the player uses:
   * {kind:'plat'|'mover', x, y, w, dir (way you arrive), out (way you leave), boost?, thru?}; movers also have x1 (the far end of the path).
   */
  function generateOnce(cfg) {
    var r = rng(cfg.seed), pieces = [], route = [], coins = [];
    var x = -500, y = 0, w = 1000, dir = 1;
    pieces.push({ t: 'solid', x: -500, y: 0, w: 1000, h: 12 });
    route.push({ kind: 'plat', x: -500, y: 0, w: 1000, dir: 1, pi: 0 });
    // Which steps are special: movers and boosts alternate, spread evenly up the tower.
    var special = {}, seq = [], nM = cfg.movers || 0, nB = cfg.boosts || 0, mi = 0, bi = 0, sk;
    while (mi < nM || bi < nB) { if (mi < nM) { seq.push('mover'); mi++; } if (bi < nB) { seq.push('boost'); bi++; } }
    for (sk = 0; sk < seq.length; sk++) special[Math.round(cfg.steps * (sk + 1) / (seq.length + 1))] = seq[sk];
    function pickGap(maxGap, minHead, thru) {
      var minGap = thru ? 24 : Math.min(maxGap * 0.85, minHead);
      var gap = Math.max(minGap, maxGap * (cfg.gapFactor[0] + r() * (cfg.gapFactor[1] - cfg.gapFactor[0])));
      return Math.max(10, Math.min(gap, maxGap));
    }
    for (var i = 0; i < cfg.steps; i++) {
      var kind = special[i];
      var rise = cfg.rise[0] + r() * (cfg.rise[1] - cfg.rise[0]);
      var nw = Math.round(cfg.width[0] + r() * (cfg.width[1] - cfg.width[0]));
      var thru = r() < cfg.thruChance;
      if (special[i + 1] === 'boost') { nw = Math.max(nw, 200); thru = false; } // the platform that will carry a boost
      if (kind === 'mover') thru = false;
      if (kind !== 'boost' && (r() < 0.25 || (dir > 0 && x > cfg.wander) || (dir < 0 && x < -cfg.wander))) dir = -dir;
      var runup = Math.min(w / 2, 400), nx, ny, from = route[route.length - 1];
      if (kind === 'mover') {
        // A -> shuttle block (waiting at A's end of its path) ... block rides to the far end ... -> B. Each hop is a normal jump.
        var D = Math.round(150 + r() * 100), r1 = Math.round(rise * 0.5), r2 = Math.round(rise - r1), mrun = MOVER_W / 2;
        var g1 = pickGap(reach(r1, runup), headroom(r1, runup), false);
        var g2 = pickGap(reach(r2, mrun), headroom(r2, mrun), false);
        var mx0 = dir > 0 ? x + w + g1 : x - g1 - MOVER_W, mx1 = mx0 + dir * D, my = y - r1;
        nx = dir > 0 ? mx1 + MOVER_W + g2 : mx1 - g2 - nw;
        ny = my - r2;
        from.out = dir;
        route.push({ kind: 'mover', x: mx0, x1: mx1, y: my, w: MOVER_W, dir: dir, out: dir, pi: pieces.length });
        pieces.push({ t: 'solidmove', x: mx0, y: my, w: MOVER_W, h: MOVER_H, s: MOVER_SPEED, mode: 'bounce', pause: MOVER_PAUSE, path: [{ x: dir * D, y: 0 }] });
      } else if (kind === 'boost') {
        rise = (cfg.boostRise || [190, 250])[0] + r() * ((cfg.boostRise || [190, 250])[1] - (cfg.boostRise || [190, 250])[0]);
        var bRun = Math.min(w - 70, 400);
        var bGap = pickGap(reachV(rise, bRun, BOOST_V) - BOOST_LEAD, headroomV(rise, bRun, BOOST_V) - BOOST_LEAD, false);
        var edge = dir > 0 ? x + w : x, bx = edge - dir * BOOST_EDGE;
        pieces.push({ t: 'jumpboost', x: Math.round(bx), y: y - 16, s: 0.7 });
        from.boost = { x: Math.round(bx) };
        from.out = dir;
        nx = dir > 0 ? x + w + bGap : x - bGap - nw;
        ny = y - rise;
      } else {
        var maxGap = reach(rise, runup);
        var gap = pickGap(maxGap, headroom(rise, runup), thru);
        from.out = dir;
        nx = dir > 0 ? x + w + gap : x - gap - nw;
        ny = y - rise;
      }
      route.push({ kind: 'plat', x: nx, y: ny, w: nw, i: i + 1, dir: dir, thru: thru, pi: pieces.length });
      pieces.push({ t: thru ? 'jumpthrough' : 'solid', x: nx, y: ny, w: nw, h: thru ? 8 : 12 });
      if (cfg.coinEvery && (i + 1) % cfg.coinEvery === 0) coins.push({ x: Math.round(nx + nw / 2), y: Math.round(ny - 110) });
      x = nx; y = ny; w = nw;
    }
    // Spikes, placed once we know which way you leave each platform:
    //  - on the far edge only when the route turns back (punishes overshooting, never blocks the takeoff)
    //  - in the middle of wide platforms (hop over it) when midSpikes is on
    // Never on a boost platform (the boost needs a clear run) and never on a moving block.
    for (var k = 1; k < route.length - 1; k++) {
      var pl = route[k], come = pl.dir, go = pl.out;
      if (pl.kind !== 'plat' || pl.boost) continue;
      if (go === -come && pl.w >= 80 && r() < cfg.spikeChance) {
        var fx = come > 0 ? pl.x + pl.w - 16 : pl.x + 16;
        pieces.push({ t: 'spike', x: fx, y: pl.y - 16, w: 32, h: 32 });
      } else if (cfg.midSpikes && go === come && pl.w >= 200 && r() < cfg.spikeChance) {
        pieces.push({ t: 'spike', x: pl.x + pl.w / 2, y: pl.y - 16, w: 32, h: 32 });
      }
    }
    if (cfg.sign) pieces.push({ t: 'sign', x: -210, y: -175, w: 420, h: 40, text: cfg.sign, size: 2 });
    var top = route[route.length - 1];
    var checkpoints = route.filter(function (r) { return r.i && cfg.checkEvery && r.i % cfg.checkEvery === 0; }).map(function (r) { return { x: r.x, y: r.y, w: r.w }; });
    return { pieces: pieces, gems: [], coins: coins, goal: { x: top.x + top.w / 2, y: top.y - 60 }, checkpoints: checkpoints, route: route };
  }

  /**
   * Static physics check of a route: every jump (from where you stand to the next stop) must be within reach and
   * leave headroom. Movers are checked at the end of their path nearest the jump (they wait there). Boosted jumps
   * use the measured boost launch. Also checks that no moving block sweeps through another piece.
   * Returns {jumps, passed, fails:[text]}.
   */
  function verify(def) {
    var route = def.route || [], fails = [], jumps = 0, passed = 0;
    for (var i = 0; i + 1 < route.length; i++) {
      var a = route[i], b = route[i + 1], d = a.out, name = 'jump ' + i + ' (' + a.kind + '->' + b.kind + ')';
      var ax = a.kind === 'mover' ? a.x1 : a.x, bx = b.x;
      var gap = d > 0 ? bx - (ax + a.w) : ax - (bx + b.w), rise = a.y - b.y;
      var vj = a.boost ? BOOST_V : JUMP, lead = a.boost ? BOOST_LEAD : 0;
      var runup = a.kind === 'mover' ? a.w / 2 : Math.min(a.boost ? a.w - 70 : a.w / 2, 400);
      var maxGap = reachV(rise, runup, vj) - lead, minGap = b.thru ? 0 : Math.min(maxGap * 0.85, headroomV(rise, runup, vj) - lead), ok = true;
      jumps++;
      if (!(gap <= maxGap + 0.5)) { ok = false; fails.push(name + ': gap ' + gap.toFixed(1) + ' > reach ' + maxGap.toFixed(1)); }
      if (!(gap >= minGap - 0.5)) { ok = false; fails.push(name + ': gap ' + gap.toFixed(1) + ' < headroom ' + minGap.toFixed(1)); }
      if (gap < 4 || rise <= 0) { ok = false; fails.push(name + ': bad geometry gap ' + gap.toFixed(1) + ' rise ' + rise.toFixed(1)); }
      if (a.boost && (rise > 280 || a.w < 200)) { ok = false; fails.push(name + ': boost rise/width out of range'); }
      if (ok) passed++;
    }
    // a boosted jump rises ~367 px: its whole arc (full speed and slower) must not hit the underside of any solid
    route.forEach(function (a, ai) {
      if (!a.boost || ai + 1 >= route.length) return;
      var b = route[ai + 1], d = a.out, x0 = a.boost.x - d * 28;
      [330, 220].forEach(function (vx) {
        for (var t = 0.02, vy = 0; t < 3; t += 0.01) {
          vy = -BOOST_V + G * t;
          var px = x0 + d * vx * t, feet = a.y - BOOST_V * t + 0.5 * G * t * t, desc = vy > 0;
          if (desc && feet >= b.y) break;
          for (var q = 0; q < (def.pieces || []).length; q++) {
            var pc = def.pieces[q];
            if (q === a.pi || (desc && q === b.pi) || (pc.t !== 'solid' && pc.t !== 'solidmove')) continue;
            var x1 = pc.x, x2 = pc.x + pc.w;
            if (pc.t === 'solidmove' && pc.path && pc.path[0]) { x1 = Math.min(x1, x1 + pc.path[0].x); x2 = Math.max(pc.x + pc.w, pc.x + pc.w + pc.path[0].x); }
            if (px + 9 > x1 && px - 9 < x2 && feet > pc.y && feet - 64 < pc.y + pc.h) { fails.push('boost arc ' + ai + ' (vx ' + vx + ') hits ' + pc.t + ' at ' + Math.round(pc.x) + ',' + Math.round(pc.y)); t = 99; break; }
          }
        }
      });
    });
    // moving blocks must not sweep through other pieces
    function rect(pc) {
      if (pc.t === 'spike' || pc.t === 'jumpboost') return { x1: pc.x - 16, y1: pc.y - 16, x2: pc.x + 16, y2: pc.y + 16 };
      return { x1: pc.x, y1: pc.y, x2: pc.x + (pc.w || 32), y2: pc.y + (pc.h || 32) };
    }
    (def.pieces || []).forEach(function (m) {
      if (m.t !== 'solidmove') return;
      var off = m.path && m.path[0] ? m.path[0].x : 0;
      var sw = { x1: Math.min(m.x, m.x + off), x2: Math.max(m.x, m.x + off) + m.w, y1: m.y - 4, y2: m.y + m.h + 4 };
      (def.pieces || []).forEach(function (q) {
        if (q === m || q.t === 'sign' || q.t === 'popup') return;
        var bb = rect(q);
        if (bb.x1 < sw.x2 && bb.x2 > sw.x1 && bb.y1 < sw.y2 && bb.y2 > sw.y1) fails.push('mover at ' + m.x + ',' + m.y + ' sweeps through ' + q.t + ' at ' + q.x + ',' + q.y);
      });
    });
    return { jumps: jumps, passed: passed, fails: fails };
  }


  /** Builds a route, retrying with a nearby seed until the static check (jumps, boost arcs, mover sweeps) passes. */
  function generate(cfg) {
    var d, v, c = {}, k;
    for (var attempt = 0; attempt < 80; attempt++) {
      for (k in cfg) c[k] = cfg[k];
      c.seed = cfg.seed + attempt * 7919;
      d = generateOnce(c);
      v = verify({ route: d.route, pieces: d.pieces });
      if (!v.fails.length) { d.attempt = attempt; return d; }
    }
    throw new Error('Only Up generator: no valid route for seed ' + cfg.seed + ' (' + v.fails[0] + ')');
  }

  var MAPS = {
    'map-sky-stairs': { name: 'Only Up: Sky Stairs', diff: 'Easy', color: '#3ee08f',
      desc: 'A gentle zig-zag staircase into the clouds. Wide platforms, no spikes.',
      cfg: { seed: 1101, steps: 40, rise: [70, 95], width: [150, 230], gapFactor: [0.3, 0.55], spikeChance: 0, midSpikes: false, thruChance: 0.35, wander: 500, coinEvery: 5, sign: 'SKY STAIRS', checkEvery: 10 } },
    'map-spike-spire': { name: 'Only Up: Spike Spire', diff: 'Medium', color: '#ffd166',
      desc: 'Narrower ledges with spikes guarding the edges. Watch your landings.',
      cfg: { seed: 2207, steps: 55, rise: [80, 108], width: [90, 210], gapFactor: [0.45, 0.7], spikeChance: 0.6, midSpikes: false, thruChance: 0.2, wander: 650, coinEvery: 6, sign: 'SPIKE SPIRE', checkEvery: 12 } },
    'map-floating-isles': { name: 'Only Up: Floating Isles', diff: 'Hard', color: '#ff9f43',
      desc: 'Tiny floating islands with big gaps, moving blocks to ride and jump boosts to launch you. One slip and you fall a long way.',
      cfg: { seed: 3313, steps: 65, rise: [85, 115], width: [48, 120], gapFactor: [0.58, 0.8], spikeChance: 0.5, midSpikes: false, thruChance: 0.3, wander: 800, coinEvery: 8, movers: 3, boosts: 2, sign: 'FLOATING ISLES', checkEvery: 15 } },
    'map-chaos-tower': { name: 'Only Up: Chaos Tower', diff: 'Expert', color: '#ff4d6d',
      desc: 'Pixel-tight jumps, near-max heights, spike traps, moving blocks and big jump boosts. Only for the best.',
      cfg: { seed: 4421, steps: 80, rise: [92, 118], width: [40, 240], gapFactor: [0.68, 0.88], spikeChance: 0.6, midSpikes: true, thruChance: 0.15, wander: 900, coinEvery: 10, movers: 4, boosts: 3, sign: 'CHAOS TOWER', checkEvery: 20 } }
  };
  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id], d = generate(m.cfg);
    m.id = id; m.pieces = d.pieces; m.gems = d.gems; m.coins = d.coins; m.route = d.route; m.goal = d.goal; m.checkpoints = d.checkpoints;
  });

  // --- map helpers ------------------------------------------------------------------
  function bounds(def) {
    var b = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    function add(x, y) { b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y); }
    var parts = M.mapParts;
    (def.pieces || []).forEach(function (p) {
      if (!parts.isPiece(p.t)) return;
      var bx = parts.box(p); add(bx.x1, bx.y1); add(bx.x2, bx.y2);
    });
    (def.coins || []).forEach(function (c) { add(c.x, c.y); });
    if (def.goal) add(def.goal.x, def.goal.y - 100);
    (def.gems || []).forEach(function (g) { add(g.x, g.y); });
    return b;
  }
  function lib() { var d = M._store.data; d.mapLib = d.mapLib || {}; return d.mapLib; }
  function store() { var s = M._store.data; s.maps = s.maps || { best: {}, won: {} }; s.maps.best = s.maps.best || {}; s.maps.won = s.maps.won || {}; s.maps.ghosts = s.maps.ghosts || {}; return s.maps; }
  /** Clean copy of a map for saving/sharing (only the fields a map needs). */
  function clean(def) {
    var r = function (n) { return Math.round(n); };
    var n = function (v) { return typeof v === 'number' && isFinite(v); };
    var DIRS = ['up', 'down', 'left', 'right'], MODES = ['loop', 'bounce'];
    function piece(p) {
      var d = M.mapParts && M.mapParts.get(p.t), dw = d && d.defaults.w || 32, dh = d && d.defaults.h || 32;
      var o = { t: p.t, x: r(p.x), y: r(p.y), w: n(p.w) ? r(p.w) : dw, h: n(p.h) ? r(p.h) : dh };
      if (n(p.a) && p.a) o.a = Math.round(p.a * 10000) / 10000;
      ['id', 'link'].forEach(function (k) { if (n(p[k])) o[k] = r(p[k]); });
      ['s', 'rate', 'range'].forEach(function (k) { if (n(p[k]) && p[k] > 0) o[k] = Math.round(p[k] * 1000) / 1000; });
      ['pause', 'size'].forEach(function (k) { if (n(p[k])) o[k] = Math.round(p[k] * 1000) / 1000; });
      if (MODES.indexOf(p.mode) !== -1) o.mode = p.mode;
      if (DIRS.indexOf(p.dir) !== -1) o.dir = p.dir;
      if (typeof p.once === 'boolean') o.once = p.once;
      if (typeof p.text === 'string') o.text = p.text.slice(0, 200);
      if (Array.isArray(p.path)) o.path = p.path.filter(function (q) { return q && n(q.x) && n(q.y); }).map(function (q) { return { x: r(q.x), y: r(q.y) }; });
      return o;
    }
    var out = {
      v: 2, name: String(def.name || 'My map').slice(0, 40), diff: def.diff || 'Custom', color: def.color || '#22d3ee',
      pieces: (def.pieces || []).filter(function (p) { return p && M.mapParts.isPiece(p.t); }).map(piece),
      goal: def.goal ? { x: r(def.goal.x), y: r(def.goal.y) } : null,
      gems: (def.gems || []).map(function (g) { return { x: r(g.x), y: r(g.y) }; }),
      coins: (def.coins || []).map(function (c) { return { x: r(c.x), y: r(c.y) }; }),
      checkpoints: (def.checkpoints || []).map(function (c) { return { x: r(c.x), y: r(c.y), w: r(c.w || 64) }; })
    }, g = cleanGhost(def.ghost);
    if (g) out.ghost = g;
    return out;
  }

  // --- ghost data: { hz:15, t:finishSeconds|null, d:[x0,y0,dx,dy,...] } (map-local integer centre positions) ---
  var GHZ = 15, GCAP = 4500;
  /** Validated copy of ghost data, or null when it isn't usable. */
  function cleanGhost(g) {
    if (!g || typeof g !== 'object' || !Array.isArray(g.d)) return null;
    var d = [], len = Math.min(g.d.length, GCAP * 2);
    len -= len % 2;
    for (var i = 0; i < len; i++) {
      var v = g.d[i];
      if (typeof v !== 'number' || !isFinite(v)) return null;
      d.push(Math.max(-1000000, Math.min(1000000, Math.round(v))));
    }
    if (d.length < 2) return null;
    return { hz: GHZ, t: typeof g.t === 'number' && isFinite(g.t) && g.t >= 0 ? Math.round(g.t * 100) / 100 : null, d: d };
  }
  /** Absolute [x0,y0,x1,y1,...] positions from delta data. */
  function ghostAbs(g) {
    if (!g) return null;
    var a = [], x = 0, y = 0;
    for (var i = 0; i + 1 < g.d.length; i += 2) { x += g.d[i]; y += g.d[i + 1]; a.push(x, y); }
    return a;
  }
  function ghostFromPts(pts, t) {
    var d = [], px = 0, py = 0;
    for (var i = 0; i < pts.length; i += 2) { d.push(pts[i] - px, pts[i + 1] - py); px = pts[i]; py = pts[i + 1]; }
    return { hz: GHZ, t: t, d: d };
  }
  function ghostKey(def) { return def.id || ('custom:' + def.name); }
  function getGhost(key) { var s = store(); return s.ghosts && s.ghosts[key] ? cleanGhost(s.ghosts[key]) : null; }

  // --- runtime ------------------------------------------------------------------------
  var active = null, hudEl = null;
  var CLEAR = ['solid', 'solid2', 'solid3', 'solidmove', 'groundpoundsolid', 'jumpthrough', 'spike', 'spike2', 'rocket', 'rocketlauncher', 'coin', 'jumpboost', 'portal', 'gravityzone',
    'buttontrigger', 'triggerarea', 'noentry', 'cameratrigger', 'movearea', 'decor', 'decor2', 'layoutnumber', 'layoutsubtitle', 'bgparticles'];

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
  var movers = [];
  /** Registers a moving block: it starts at its own x,y and walks the path offsets (loop or bounce). */
  function addMover(inst, pc) {
    var path = (pc.path || []).filter(function (q) { return q && isFinite(q.x) && isFinite(q.y); });
    if (!path.length) return;
    var sx = inst.x, sy = inst.y, pts = [{ x: sx, y: sy }];
    path.forEach(function (q) { pts.push({ x: sx + q.x, y: sy + q.y }); });
    movers.push({
      inst: inst, pts: pts, i: 0, dir: 1, wait: 0,
      speed: pc.s > 0 ? pc.s : 120, loop: pc.mode === 'loop', pause: pc.pause >= 0 ? pc.pause : 0.5
    });
  }
  function stepMover(m, dt) {
    var pts = m.pts, left = dt, guard = 0;
    while (left > 0 && guard++ < 16) {
      if (m.wait > 0) { var w = Math.min(m.wait, left); m.wait -= w; left -= w; if (m.wait > 0) break; continue; }
      var next = m.i + m.dir;
      if (m.loop) next = (m.i + 1) % pts.length;
      var a = pts[m.i], b = pts[next], dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
      var cx = m.inst.x - a.x, cy = m.inst.y - a.y, done = Math.sqrt(cx * cx + cy * cy), remain = len - done;
      var move = m.speed * left;
      if (move < remain) {
        var f = (done + move) / (len || 1);
        m.inst.x = a.x + dx * f; m.inst.y = a.y + dy * f; m.inst.set_bbox_changed();
        break;
      }
      m.inst.x = b.x; m.inst.y = b.y; m.inst.set_bbox_changed();
      left -= m.speed > 0 ? remain / m.speed : left;
      m.i = next;
      if (!m.loop && (m.i === pts.length - 1 || m.i === 0)) m.dir = m.i === 0 ? 1 : -1;
      m.wait = m.pause;
    }
  }
  function tickMovers(rt) {
    if (!movers.length || !active) return;
    var o = O(), dt = rt && rt.dt > 0 ? Math.min(rt.dt, 0.1) : 0;
    if (!dt) return;
    movers = movers.filter(function (m) { return o.alive(m.inst); });
    movers.forEach(function (m) { stepMover(m, dt); });
  }

  /**
   * Clears the host level, enlarges it to fit `def`, spawns its pieces.
   * Returns the origin (where map coordinate 0,0 is in the level). Used by the player and the editor.
   */
  function stage(def, fixed, opts) {
    var o = O(), p = o.player(), rt = o.rt();
    if (!p || !rt || o.layoutName() !== HOST) return null;
    var L = rt.running_layout;
    if (!M.maps._saved) M.maps._saved = { w: L.width, h: L.height };
    var b = bounds(def), origin;
    if (fixed) { L.width = fixed.w; L.height = fixed.h; origin = { x: fixed.ox, y: fixed.oy }; }
    else {
      L.width = Math.max(M.maps._saved.w, Math.round(b.maxX - b.minX + 3600));
      L.height = Math.round(b.maxY - b.minY + 2600);
      origin = { x: Math.round(-b.minX + 1800), y: Math.round(-b.minY + 1000) };
    }
    L.unbounded_scrolling = true;
    clearLevel(p);
    movers = [];
    var made = [];
    (def.pieces || []).forEach(function (pc) {
      var inst = M.mapParts.spawn(pc, origin, opts);
      if (inst) made.push(inst);
      if (inst && pc.t === 'solidmove' && !fixed && !(opts && opts.editing)) addMover(inst, pc);
    });
    return { origin: origin, made: made, bounds: b };
  }
  function restoreLayout() {
    var rt = O().rt(), s = M.maps._saved;
    if (s && rt && rt.running_layout && rt.running_layout.name === HOST) { rt.running_layout.width = s.w; rt.running_layout.height = s.h; M.maps._saved = null; }
  }

  function build() {
    if (!active) return;
    var o = O(), p = o.player();
    var st = stage(active.map);
    if (!st) return;
    active.origin = st.origin; active.bounds = st.bounds;
    var spot = active.checkpoint || { x: 0, y: 0 };
    o.setPos(p, st.origin.x + spot.x, st.origin.y + spot.y - p.height / 2 - 2);
    var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; b.enabled = true; }
  }

  function play(def, opts) {
    var o = O();
    M.maps.editor && M.maps.editor.close && M.maps.editor.close(true);
    active = { id: def.id || null, map: def, t0: performance.now(), checkpoint: null, gems: (def.gems || []).map(function (g) { return { x: g.x, y: g.y, got: false }; }), coins: (def.coins || []).map(function (c) { return { x: c.x, y: c.y, got: false }; }), popSeen: {}, popIn: {}, maxH: 0, won: false, origin: null, test: !!(opts && opts.test), gt: 0, rec: null, manual: false, playGhost: null };
    startRecording(false);
    loadPlayGhost();
    ensureHud();
    if (o.layoutName() === HOST) o.restart(); else o.goTo(HOST);
    M.notify(def.name, def.goal ? 'Reach the flag!' : 'No goal set: just explore', 'info');
  }
  function stop(restart) {
    if (active) restoreLayout();
    var wasTest = active && active.test;
    active = null; movers = []; if (hudEl) hudEl.style.display = 'none'; hidePop();
    if (restart) O().restart();
    return wasTest;
  }

  M.on('levelStart', function (name) {
    if (!active) return;
    if (name !== HOST) { stop(false); return; }
    active.origin = null; // stale until build() has staged the map again
    setTimeout(build, 60);
  });

  function tickMap() {
    if (!active || !active.origin || O().layoutName() !== HOST) return;
    var o = O(), p = o.player(); if (!p) return;
    var ox = active.origin.x, oy = active.origin.y, lx = p.x - ox, ly = p.y + p.height / 2 - oy;
    active.maxH = Math.max(active.maxH, -ly);
    var d = active.map;
    recordTick(p.x - ox, p.y - oy);
    if (o.onFloor()) {
      (d.checkpoints || []).forEach(function (c, i) {
        if (Math.abs(ly - c.y) < 8 && lx > c.x - 4 && lx < c.x + (c.w || 64) + 4 && (!active.checkpoint || active.checkpoint.i !== i)) {
          active.checkpoint = { x: c.x + (c.w || 64) / 2, y: c.y, i: i };
          F().textAtPlayer('CHECKPOINT', { color: '#22d3ee', size: 18 }); F().sfx.blip();
        }
      });
    }
    active.gems.forEach(function (g) {
      if (!g.got && Math.abs(lx - g.x) < 40 && Math.abs(ly - p.height / 2 - g.y) < 50) { g.got = true; F().burst(ox + g.x, oy + g.y, { count: 22, colors: ['#b388ff', '#fff', '#22d3ee'], speed: 220, gravity: 0, life: 0.6 }); F().sfx.coin(); }
    });
    active.coins.forEach(function (c) {
      if (!c.got && Math.abs(lx - c.x) < 36 && Math.abs(ly - p.height / 2 - c.y) < 46) { c.got = true; F().burst(ox + c.x, oy + c.y, { count: 14, colors: ['#ffd166', '#fff', '#ffb703'], speed: 180, gravity: 0, life: 0.5 }); F().sfx.coin(); }
    });
    tickPopups(lx, ly);
    if (d.goal && !active.won && Math.abs(lx - d.goal.x) <= 50 && ly >= d.goal.y - 200 && ly - p.height <= d.goal.y + 20) {
      active.won = true;
      var t = (performance.now() - active.t0) / 1000, s = store(), key = active.id || ('custom:' + d.name), prev = s.best[key];
      if (!active.test && (!prev || t < prev)) s.best[key] = t;
      s.won[key] = true; M._save();
      F().sfx.win(); F().shake(6);
      for (var k = 0; k < 6; k++) (function (k) { setTimeout(function () { F().burst(innerWidth * (0.2 + Math.random() * 0.6), innerHeight * (0.2 + Math.random() * 0.3), { screen: true, count: 70, color: 'rainbow', speed: 330, gravity: 160, drag: 1.2, life: 1.3 }); }, k * 250); })(k);
      finishRecording(key);
      M.notify(d.name, 'Finished in ' + t.toFixed(2) + 's' + (!active.test && (!prev || t < prev) ? ' · NEW BEST' : ''), 'on');
    }
    if (active.bounds && ly > active.bounds.maxY + 900) {
      var spot = active.checkpoint || { x: 0, y: 0 };
      o.setPos(p, ox + spot.x, oy + spot.y - p.height / 2 - 2);
      var b = o.platform(); if (b) { b.dx = 0; b.dy = 0; }
    }
  }

  // --- ghost recording and playback ------------------------------------------------------
  function loadPlayGhost() {
    var g = getGhost(ghostKey(active.map)) || cleanGhost(active.map.ghost);
    active.playGhost = g ? { abs: ghostAbs(g), t: g.t } : null;
  }
  /** Starts a recording on game time. Manual ones are always saved when they stop. */
  function startRecording(manual) {
    if (!active) return;
    active.manual = !!manual;
    active.rec = (manual || !active.test) ? { pts: [], manual: !!manual } : null;
  }
  /** Called every tick while the map is staged: advances game time and samples at 15 Hz. */
  function recordTick(cx, cy) {
    var rt = O().rt(), dt = rt && rt.dt > 0 ? Math.min(rt.dt, 0.1) : 0;
    if (!active.won) active.gt += dt;
    var r = active.rec; if (!r || active.won) return;
    while (r.pts.length / 2 <= active.gt * GHZ && r.pts.length < GCAP * 2) r.pts.push(Math.round(cx), Math.round(cy));
  }
  function saveGhost(key, rec, t) {
    if (!rec || rec.pts.length < 2) return;
    store().ghosts[key] = ghostFromPts(rec.pts, t === null ? null : Math.round(t * 100) / 100);
    M._save();
  }
  function finishRecording(key) {
    var r = active.rec; if (!r) return;
    var t = active.gt, old = getGhost(key);
    if (r.manual || !old || old.t === null || t < old.t) saveGhost(key, r, t);
    active.rec = null;
  }
  function toggleRecord() {
    if (!active) { M.notify('Ghost', 'Start a map first', 'error'); return false; }
    var key = ghostKey(active.map);
    if (active.rec && active.rec.manual) {
      saveGhost(key, active.rec, active.won ? active.gt : null);
      M.notify('Ghost', 'Ghost saved (' + Math.round(active.rec.pts.length / 2) + ' samples)', 'on');
      active.rec = null; active.manual = false;
      return false;
    }
    // restart the map from the start with a fresh timer
    active.checkpoint = null; active.won = false; active.gt = 0; active.t0 = performance.now(); active.maxH = 0;
    active.gems.forEach(function (g) { g.got = false; }); active.coins.forEach(function (c) { c.got = false; });
    active.popSeen = {}; active.popIn = {};
    startRecording(true);
    active.origin = null;
    var o = O(); if (o.layoutName() === HOST) o.restart(); else o.goTo(HOST);
    M.notify('Ghost', 'Recording from the start', 'info');
    return true;
  }
  function drawGhost(g, L) {
    var pg = active.playGhost;
    if (!pg || !M.isEnabled('map-ghost')) return;
    var a = pg.abs, n = a.length / 2, f = active.gt * GHZ, i = Math.floor(f);
    if (i >= n || i < 0) return;
    var x = a[i * 2], y = a[i * 2 + 1], vx = 0;
    if (i + 1 < n) {
      var nx = a[i * 2 + 2], ny = a[i * 2 + 3];
      if (Math.abs(nx - x) < 400 && Math.abs(ny - y) < 400) { var k = f - i; vx = (nx - x) * GHZ; x += (nx - x) * k; y += (ny - y) * k; }
    }
    var o = O(), s = o.toScreen(L, active.origin.x + x, active.origin.y + y); if (!s) return;
    var sc = viewScale(o, L, active.origin.x + x, active.origin.y + y);
    var swing = Math.sin(active.gt * 14) * Math.min(1, Math.abs(vx) / 200) * 9 * sc, u = 10 * sc;
    g.save();
    g.globalAlpha = 0.4; g.strokeStyle = g.fillStyle = M.getSetting('map-ghost', 'color') || '#22d3ee';
    g.lineWidth = 3 * sc; g.lineCap = 'round';
    g.beginPath(); g.arc(s.x, s.y - 2.2 * u, 1.1 * u, 0, 6.283); g.fill();
    g.beginPath();
    g.moveTo(s.x, s.y - 1.1 * u); g.lineTo(s.x, s.y + 0.9 * u);               // body
    g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - swing, s.y + 2.3 * u);       // legs
    g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + swing, s.y + 2.3 * u);
    g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + swing * 0.8, s.y + 0.6 * u); // arms
    g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - swing * 0.8, s.y + 0.6 * u);
    g.stroke();
    g.restore();
  }

  // --- pop-up areas: a banner at the top centre when the player enters a pop-up box ---
  var popEl = null, popTimer = 0;
  function hidePop() { clearTimeout(popTimer); if (popEl) { popEl.style.opacity = '0'; popEl.style.display = 'none'; } }
  function showPop(text) {
    if (!popEl) {
      popEl = document.createElement('div');
      popEl.className = 'ovo-hud';
      popEl.setAttribute('data-mod', 'maps-popup');
      popEl.style.cssText = 'left:50%;top:14%;transform:translateX(-50%);max-width:60%;text-align:center;font-size:18px;font-weight:600;padding:10px 18px;white-space:pre-wrap;pointer-events:none;transition:opacity .4s';
      M.hudLayer().appendChild(popEl);
    }
    popEl.textContent = text;
    popEl.style.display = ''; popEl.style.opacity = '1';
    clearTimeout(popTimer);
    popTimer = setTimeout(function () { popEl.style.opacity = '0'; popTimer = setTimeout(function () { popEl.style.display = 'none'; }, 450); }, 3000);
  }
  function tickPopups(lx, ly) {
    var cy = ly - O().player().height / 2;
    ((active.map.pieces) || []).forEach(function (pc, i) {
      if (pc.t !== 'popup') return;
      var b = M.mapParts.box(pc), inside = lx >= b.x1 && lx <= b.x2 && cy >= b.y1 && cy <= b.y2;
      if (inside && !active.popIn[i]) {
        if (!(pc.once && active.popSeen[i])) { active.popSeen[i] = true; if (pc.text) showPop(String(pc.text)); }
      }
      active.popIn[i] = inside;
    });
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
    var d = active.map, o = O(), p = o.player();
    var lx = p && active.origin ? p.x - active.origin.x : 0, ly = p && active.origin ? p.y + p.height / 2 - active.origin.y : 0;
    var pct = 0;
    if (d.goal) { var full = Math.hypot(d.goal.x, d.goal.y) || 1; pct = Math.max(0, Math.min(100, (1 - Math.hypot(d.goal.x - lx, d.goal.y - ly) / full) * 100)); }
    var key = active.id || ('custom:' + d.name), best = store().best[key];
    var t = active.won ? '<b style="color:#3ee08f">DONE!</b>' : ((performance.now() - active.t0) / 1000).toFixed(1) + 's';
    var gems = active.gems.filter(function (g) { return g.got; }).length;
    hudEl.querySelector('.b').innerHTML =
      '<div style="display:flex;gap:10px;align-items:baseline"><b style="color:' + (d.color || '#22d3ee') + '">' + M.client.ui.escape(d.name) + '</b><span class="dim">' + M.client.ui.escape(active.test ? 'Test play' : (d.diff || '')) + '</span></div>' +
      '<div style="margin:5px 0 3px;width:220px;height:7px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden"><div style="height:100%;width:' + pct.toFixed(1) + '%;background:linear-gradient(90deg,var(--ovo-accent),var(--ovo-accent2))"></div></div>' +
      '<span class="mono">' + Math.max(0, Math.round(-ly / 10)) + 'm</span> <span class="dim">high · best ' + Math.round(active.maxH / 10) + 'm</span><br>' +
      '<span class="mono">' + t + '</span> <span class="dim">· PB ' + (best ? best.toFixed(2) + 's' : '--') + (active.gems.length ? ' · 💎 ' + gems + '/' + active.gems.length : '') + (active.coins.length ? ' · 🪙 ' + active.coins.filter(function (c) { return c.got; }).length + '/' + active.coins.length : '') + (active.checkpoint ? ' · ⚑' : '') + '</span>' +
      (active.rec && active.rec.manual ? ' · <b style="color:#ff4d6d">⏺ REC</b>' : '') + (active.test ? '<br><span class="acc">Press ' + M.client.ui.keyName('Escape') + ' or “Leave Map” to go back to the editor</span>' : '');
  }

  /** Screen pixels per game pixel at a layer point. */
  function viewScale(o, L, x, y) {
    var a = o.toScreen(L, x, y), b = o.toScreen(L, x + 100, y);
    return a && b ? (b.x - a.x) / 100 || 1 : 1;
  }

  /** Draw a map's markers (goal flag, checkpoints, coins, gems). Shared with the editor. */
  function drawMarkers(g, L, origin, d, state) {
    var o = O(), t = performance.now() / 1000;
    if (d.goal) {
      var gs = o.toScreen(L, origin.x + d.goal.x, origin.y + d.goal.y);
      if (gs) {
        var sc = viewScale(o, L, origin.x + d.goal.x, origin.y + d.goal.y);
        var fl = M.mapParts.frameSize('endflag', 0);
        // The flag stands on the goal point: bottom of the image at goal.y, centred on goal.x.
        if (!fl || !M.mapParts.drawImage(g, 'endflag', 0, gs.x - fl.w * sc / 2, gs.y - fl.h * sc, sc, 1)) {
          g.font = '44px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText('🏁', gs.x, gs.y);
        }
      }
    }
    (d.checkpoints || []).forEach(function (c, i) {
      var s = o.toScreen(L, origin.x + c.x + (c.w || 64) / 2, origin.y + c.y); if (!s) return;
      var on = state && state.checkpoint && state.checkpoint.i >= i;
      g.strokeStyle = on ? '#22d3ee' : 'rgba(80,80,80,.8)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 40); g.stroke();
      g.fillStyle = on ? '#22d3ee' : 'rgba(120,120,120,.9)'; g.beginPath(); g.moveTo(s.x, s.y - 40); g.lineTo(s.x + 20, s.y - 33); g.lineTo(s.x, s.y - 26); g.fill();
    });
    (state ? state.coins : (d.coins || [])).forEach(function (c) {
      if (c.got) return;
      var s = o.toScreen(L, origin.x + c.x, origin.y + c.y); if (!s) return;
      var cf = M.mapParts.frameSize('coin', 0), n = M.mapParts.frameCount('coin') || 7;
      var sc = viewScale(o, L, origin.x + c.x, origin.y + c.y), idx = Math.floor(t * 15) % n;
      if (!cf || !M.mapParts.drawImage(g, 'coin', idx, s.x - cf.w * sc / 2, s.y - cf.h * sc / 2, sc, 1)) {
        g.fillStyle = '#ffd166'; g.beginPath(); g.arc(s.x, s.y, 10, 0, 6.283); g.fill();
      }
    });
    (state ? state.gems : (d.gems || [])).forEach(function (gm, i) {
      if (gm.got) return;
      var s = o.toScreen(L, origin.x + gm.x, origin.y + gm.y + Math.sin(t * 3 + i) * 5); if (!s) return;
      g.save(); g.translate(s.x, s.y); g.rotate(Math.PI / 4);
      g.fillStyle = '#b388ff'; g.shadowColor = '#b388ff'; g.shadowBlur = 14; g.fillRect(-8, -8, 16, 16);
      g.restore();
    });
  }

  O().onAfterTick(tickMap);
  O().onBeforeTick(tickMovers);
  O().onDraw(function (g, info) {
    if (!active || !active.origin || !info.player || O().layoutName() !== HOST) return;
    drawMarkers(g, info.player.layer, active.origin, active.map, active);
    drawGhost(g, info.player.layer);
    renderHud();
  }, 1);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Escape' && active && active.test && !(M.client && document.querySelector('#ovo-client-host') && document.querySelector('#ovo-client-host').shadowRoot.querySelector('.root.open'))) {
      var def = active.map; stop(false); M.maps.editor.open(def);
    }
  }, true);

  // --- public API (used by the Maps page and the editor) ----------------------------
  M.maps = {
    HOST: HOST, builtins: MAPS, verify: verify, play: play, stop: stop, stage: stage, restoreLayout: restoreLayout, drawMarkers: drawMarkers, clean: clean, bounds: bounds, parts: M.mapParts,
    active: function () { return active; },
    library: lib,
    save: function (def) { var c = clean(def); c.id = def.id && String(def.id).indexOf('u') === 0 ? def.id : ('u' + Date.now().toString(36)); lib()[c.id] = c; M._save(); return c; },
    remove: function (id) { delete lib()[id]; M._save(); },
    best: function (key) { return store().best[key]; },
    toCode: function (def) {
      var c = clean(def), g = getGhost(ghostKey(def));
      if (g) c.ghost = g;
      return M.codec.encode('map', c);
    },
    ghost: { recording: function () { return !!(active && active.rec && active.rec.manual); }, toggleRecord: toggleRecord, get: getGhost },
    fromCode: function (code) {
      var r = M.codec.decode(code);
      if (r.kind !== 'map') throw new Error('That is a ' + r.kind + ' code, not a map code.');
      var d = clean(r.data || {});
      if (!d.pieces.length) throw new Error('That map is empty.');
      d.pieces = d.pieces.slice(0, 2000);
      return d;
    }
  };

  Object.keys(MAPS).forEach(function (id) {
    var m = MAPS[id];
    M.register({
      id: id, name: m.name, category: CAT, kind: 'action',
      description: m.diff + ' · ' + Math.round(-m.goal.y / 10) + 'm tall · ' + verify(m).jumps + ' jumps' + (m.cfg.movers ? ' · ' + m.cfg.movers + ' moving blocks' : '') + (m.cfg.boosts ? ' · ' + m.cfg.boosts + ' jump boosts' : '') + ' · coins. ' + m.desc,
      onRun: function () { play(m); }
    });
  });

  M.register({
    id: 'map-ghost', name: 'Map Ghost', category: CAT, enabledByDefault: true,
    description: 'Shows a see-through runner replaying your saved ghost (or the one in an imported map) while you play a map.',
    settings: { color: { type: 'color', label: 'Colour', default: '#22d3ee' } },
    onEnable: function () {}
  });
  M.register({
    id: 'map-ghost-rec', name: 'Record Ghost', category: CAT, kind: 'action', keybind: 'F8',
    description: 'Restart the map and record a ghost run from the start. Press again (or finish) to stop and save it as the ghost.',
    onRun: function (ctx) { if (!active) return ctx.notify('No map running', 'error'); toggleRecord(); }
  });

  M.register({
    id: 'map-leave', name: 'Leave Map', category: CAT, kind: 'action',
    description: 'Stop the current map and reload the normal level.',
    onRun: function (ctx) {
      if (!active) return ctx.notify('No map running', 'error');
      var d = active.map, test = stop(true);
      if (test) setTimeout(function () { M.maps.editor.open(d); }, 50);
    }
  });
})();
