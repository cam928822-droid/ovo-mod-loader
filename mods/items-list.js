// OvO Client - the 40 items (guns, explosives, movement, builders, melee and fun).
// Core (hotbar, projectiles, helpers) is in items.js. Each use(A) gets the helper API; A.a is the current aim.
(function () {
  'use strict';
  var M = OvOMods;
  if (!M.items) { console.error('[Items] items-list.js needs items.js first'); return; }
  var D = M.items.define, A = M.items.api;
  var F = function () { return M.fx; };
  var rnd = A.rnd;

  /** Fire a projectile from the player along the aim (angle offset `off`, speed `sp`). */
  function shoot(o) {
    var a = A.a, ang = a.ang + (o.off || 0), ux = Math.cos(ang), uy = Math.sin(ang), sp = o.speed || 800;
    var e = {
      x: a.ox + ux * 16, y: a.oy + uy * 16, vx: ux * sp, vy: uy * sp, g: o.g || 0, r: o.r || 4, life: o.life || 2,
      color: o.color || '#fff', breaks: o.breaks === undefined ? 'hazard' : o.breaks, pierce: o.pierce, mode: o.mode || 'die', bounce: o.bounce,
      trail: o.trail !== false, emoji: o.emoji, sprite: o.sprite, spin: o.spin, tag: o.tag, stickLife: o.stickLife, onHit: o.onHit, onEnd: o.onEnd, update: o.update, draw: o.draw
    };
    return A.proj(e);
  }
  function recoil(k) { var a = A.a; A.push(-a.ux * k, -a.uy * k * 0.8); }
  function muzzle(color, n) { var a = A.a; F().burst(a.ox + a.ux * 18, a.oy + a.uy * 18, { count: n || 5, speed: 160, angle: a.ang, spread: 0.6, color: color || '#ffd166', life: 0.2, size: 3, gravity: 0 }); }
  function hitscan(max, hazards) { var a = A.a; return A.ray(a.ox + a.ux * 12, a.oy + a.uy * 12, a.ux, a.uy, max, { hazards: hazards }); }
  function dropPoint() { var c = A.center(); return { x: c.x, y: c.bottom - 6 }; }

  // ===========================================================================
  // Guns (18)
  // ===========================================================================
  D({ id: 'pistol', name: 'Pistol', icon: '🔫', group: 'Guns', desc: 'Quick shots that shoot spikes off the level.', cooldown: 0.22,
    use: function () { shoot({ speed: 1000, color: '#ffe08a', life: 1.2 }); muzzle(); A.tone(520, 0.06, 'square', 200, 0.5); } });

  D({ id: 'shotgun', name: 'Shotgun', icon: '💥', group: 'Guns', desc: '6 pellets and a big kick backwards.', cooldown: 0.8,
    use: function () {
      var a = A.a;
      for (var i = 0; i < 6; i++) shoot({ off: rnd(-0.22, 0.22), speed: rnd(750, 950), life: 0.3, r: 3, color: '#ffcf6b' });
      recoil(520); muzzle('#ff9f43', 10); F().shake(5); A.sfx('whoosh'); A.tone(120, 0.15, 'sawtooth', 50, 0.8);
      A.blast(a.ox + a.ux * 40, a.oy + a.uy * 40, 130, a.ux * 650, a.uy * 650 - 60, { source: 'shotgun' });
    } });

  D({ id: 'rocket-launcher', name: 'Rocket Launcher', icon: '🚀', group: 'Guns', desc: 'Slow rocket, big boom. Shoot your feet to rocket jump.', cooldown: 1.0,
    use: function () {
      shoot({ speed: 420, r: 6, life: 3, color: '#ff6b6b', breaks: 'all', trail: true, sprite: 'rocket',
        update: function (e) { F().burst(e.x, e.y, { count: 1, speed: 40, color: '#ffb347', life: 0.3, size: 3, gravity: 0 }); },
        onEnd: function (e) { A.explode(e.x, e.y, 90, { power: 950, source: 'rocket' }); } });
      muzzle('#ff9f43', 6); A.sfx('whoosh'); recoil(80);
    } });

  D({ id: 'sniper', name: 'Sniper Rifle', icon: '🎯', group: 'Guns', desc: 'Pin-point shot across the map that smashes the first thing it hits.', cooldown: 1.3,
    use: function () {
      var a = A.a, r = hitscan(2500, true);
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#fff7c2', 3, 0.25);
      r.haz.forEach(function (i) { A.destroy(i); });
      if (r.solid && r.brk) A.destroy(r.solid);
      F().burst(r.x, r.y, { count: 14, speed: 200, color: '#ffe9a8', life: 0.4, size: 3 });
      recoil(160); F().shake(6); A.tone(900, 0.12, 'sawtooth', 120, 0.7);
      A.blast(r.x, r.y, 60, a.ux * 350, a.uy * 350, { source: 'sniper' });
    } });

  D({ id: 'minigun', name: 'Minigun', icon: '⚙️', group: 'Guns', desc: 'Hold to spray a wild stream of bullets.', auto: true, cooldown: 0.045,
    use: function () { shoot({ off: rnd(-0.09, 0.09), speed: 950, color: '#ffd166', life: 0.9, r: 3 }); recoil(18); A.tone(rnd(300, 380), 0.04, 'square', null, 0.35); } });

  D({ id: 'laser', name: 'Laser Gun', icon: '🔴', group: 'Guns', desc: 'Hold for a thin beam that burns every spike on its path.', auto: true, cooldown: 0.09,
    use: function () {
      var a = A.a, r = hitscan(1100, true);
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#ff3b6b', 3, 0.1);
      r.haz.forEach(function (i) { F().burst(i.x, i.y, { count: 6, speed: 120, color: '#ff3b6b', life: 0.3, size: 3 }); A.destroy(i); });
      if (r.solid) F().burst(r.x, r.y, { count: 2, speed: 90, color: '#ff8aa8', life: 0.2, size: 2 });
      A.tone(1200, 0.03, 'sine', 900, 0.3);
    } });

  D({ id: 'freeze-ray', name: 'Freeze Ray', icon: '🧊', group: 'Guns', desc: 'Freezes moving blocks and rockets in place for a few seconds.', cooldown: 0.7,
    use: function () {
      shoot({ speed: 800, r: 5, color: '#a5f3fc', life: 1.2, breaks: null,
        onEnd: function (e) { A.freeze(e.x, e.y, 130, 4); A.ring(e.x, e.y, 70, '#a5f3fc'); A.tone(1500, 0.12, 'sine', 700, 0.4); } });
      muzzle('#a5f3fc'); A.tone(1100, 0.1, 'sine', 1600, 0.4);
    } });

  D({ id: 'gravity-gun', name: 'Gravity Gun', icon: '🌀', group: 'Guns', desc: 'Pulls you toward the aim. Hold Shift to repel yourself instead.', cooldown: 0.35,
    use: function () {
      var a = A.a, rep = A.O().down('ShiftLeft', 'ShiftRight'), s = rep ? -1 : 1;
      A.push(a.ux * 650 * s, a.uy * 650 * s);
      var pts = []; for (var i = 0; i <= 8; i++) pts.push({ x: a.ox + a.ux * i * 20 + rnd(-4, 4), y: a.oy + a.uy * i * 20 + rnd(-4, 4) });
      A.beam(pts, rep ? '#ff9f43' : '#7c5cff', 4, 0.2);
      A.blast(a.ox + a.ux * 90, a.oy + a.uy * 90, 140, a.ux * 700, a.uy * 700, { source: 'gravity' });
      A.tone(220, 0.2, 'sine', rep ? 120 : 480, 0.5);
    } });

  D({ id: 'portal-gun', name: 'Portal Gun', icon: '🌌', group: 'Guns', desc: 'Click twice: two linked portals. Walk into one, leave from the other.', cooldown: 0.4,
    use: function () {
      var S = A.state('portal-gun'), a = A.a, r = hitscan(1000, false);
      var n = S.n || 0; S.n = n + 1;
      var idx = n % 2, col = idx ? '#ff9f43' : '#22d3ee';
      A.find('portal').forEach(function (p) { if (p.idx === idx) p.dead = true; });
      var e = A.add({ x: r.lx, y: r.ly, idx: idx, tag: 'portal', color: col, life: 600, cool: 0,
        update: function (e) {
          var c = A.center(); if (!c || A.time() < e.cool) return;
          var other = A.find('portal').filter(function (p) { return p !== e; })[0];
          if (!other || Math.hypot(c.x - e.x, c.y - e.y) > 26) return;
          e.cool = other.cool = A.time() + 0.8;
          var p = A.O().player(), dx = other.x - c.x, dy = other.y - c.y;
          A.O().setPos(p, p.x + dx, p.y + dy);
          for (var k = 0; k < 8 && A.O().inSolid(p); k++) A.O().setPos(p, p.x, p.y - 8);
          F().burst(other.x, other.y, { count: 14, speed: 180, color: other.color, life: 0.5, size: 3, gravity: 0 });
          A.tone(300, 0.2, 'sine', 900, 0.5);
        },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return;
          var t = e.age * 3;
          g.strokeStyle = e.color; g.lineWidth = 4 * c.sc; g.shadowColor = e.color; g.shadowBlur = 12;
          g.beginPath(); g.ellipse(s.x, s.y, 14 * c.sc, 24 * c.sc, 0, 0, 6.283); g.stroke();
          g.globalAlpha = 0.45; g.fillStyle = e.color; g.beginPath(); g.ellipse(s.x, s.y, (9 + Math.sin(t) * 2) * c.sc, (17 + Math.cos(t) * 2) * c.sc, 0, 0, 6.283); g.fill();
        } });
      A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], col, 3, 0.12);
      A.tone(idx ? 700 : 500, 0.1, 'sine', idx ? 500 : 800, 0.5);
      return !!e;
    } });

  D({ id: 'grapple-gun', name: 'Grapple Gun', icon: '🪝', group: 'Guns', desc: 'Hooks a wall and reels you straight to it.', cooldown: 0.5,
    use: function () {
      var a = A.a, r = hitscan(750, false);
      A.find('grapple').forEach(function (e) { e.dead = true; });
      if (!r.solid) { A.beam([{ x: a.ox, y: a.oy }, { x: r.x, y: r.y }], '#9aa4c4', 2, 0.15); A.tone(200, 0.1, 'triangle', 120, 0.4); return true; }
      var tx = r.lx, ty = r.ly;
      A.add({ x: tx, y: ty, tag: 'grapple', life: 1.4,
        update: function (e) {
          var c = A.center(); if (!c) return;
          var dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy);
          if (d < 34) { e.dead = true; A.setVel(A.plat().dx * 0.5, A.plat().dy * 0.5); return; }
          A.setVel(dx / d * 820, dy / d * 820);
        },
        draw: function (e, g, c) {
          var p = A.center(), s = c.toS(tx, ty), q = p && c.toS(p.x, p.y); if (!s || !q) return;
          g.strokeStyle = '#d4d8ea'; g.lineWidth = 2 * c.sc; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(s.x, s.y); g.stroke();
          g.fillStyle = '#ffd166'; g.beginPath(); g.arc(s.x, s.y, 5 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(300, 0.15, 'square', 700, 0.4);
    } });

  D({ id: 'flamethrower', name: 'Flamethrower', icon: '🔥', group: 'Guns', desc: 'Hold to roast spikes in a short, hot cone.', auto: true, cooldown: 0.035,
    use: function () {
      var a = A.a;
      shoot({ off: rnd(-0.18, 0.18), speed: rnd(300, 440), g: -120, life: 0.42, r: 7, color: 'rgba(255,140,40,.8)', pierce: true, trail: false,
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; var k = 1 - e.age / e.life; g.globalAlpha = k * 0.8; g.fillStyle = k > 0.5 ? '#ffd166' : '#ff6b3d'; g.beginPath(); g.arc(s.x, s.y, (4 + 9 * (1 - k)) * c.sc, 0, 6.283); g.fill(); } });
      if (Math.random() < 0.3) A.tone(rnd(90, 150), 0.05, 'sawtooth', null, 0.25);
      if (Math.random() < 0.15) A.blast(a.ox + a.ux * 80, a.oy + a.uy * 80, 70, a.ux * 120, a.uy * 120, { source: 'flame' });
    } });

  D({ id: 'lightning-gun', name: 'Lightning Gun', icon: '⚡', group: 'Guns', desc: 'A zig-zag bolt that arcs onward and zaps nearby spikes.', cooldown: 0.55,
    use: function () {
      var a = A.a, r = hitscan(650, true), pts = [{ x: a.ox, y: a.oy }];
      var len = r.dist, nx = -a.uy, ny = a.ux;
      for (var d = 30; d < len; d += 30) { var j = rnd(-14, 14); pts.push({ x: a.ox + a.ux * d + nx * j, y: a.oy + a.uy * d + ny * j }); }
      pts.push({ x: r.x, y: r.y });
      A.beam(pts, '#fff35c', 3, 0.22);
      r.haz.forEach(function (i) { A.destroy(i); });
      var kill = 0;
      A.O().instances(['spike', 'spike2', 'rocket']).forEach(function (i) {
        if (kill >= 4 || Math.hypot(i.x - r.x, i.y - r.y) > 170) return;
        A.beam([{ x: r.x, y: r.y }, { x: (r.x + i.x) / 2 + rnd(-10, 10), y: (r.y + i.y) / 2 + rnd(-10, 10) }, { x: i.x, y: i.y }], '#fff35c', 2, 0.25);
        A.destroy(i); kill++;
      });
      F().burst(r.x, r.y, { count: 10, speed: 160, color: '#fff35c', life: 0.3, size: 3, gravity: 0 });
      F().shake(3); A.tone(1800, 0.15, 'sawtooth', 200, 0.5);
      A.blast(r.x, r.y, 70, a.ux * 300, a.uy * 300, { source: 'lightning' });
    } });

  D({ id: 'black-hole-gun', name: 'Black-Hole Gun', icon: '⚫', group: 'Guns', desc: 'Fires a singularity that drags you in and eats spikes.', cooldown: 3,
    use: function () {
      shoot({ speed: 520, r: 8, color: '#2b1b5a', life: 1.5, breaks: null,
        onEnd: function (e) {
          var hx = e.lastFree.x, hy = e.lastFree.y;
          A.blast(hx, hy, 260, 0, 0, { source: 'blackhole', radial: -500 });
          A.add({ x: hx, y: hy, life: 3, tag: 'hole',
            update: function (h, dt) {
              var c = A.center(); A.breakIn(h.x, h.y, 46, 'hazard');
              if (!c) return;
              var dx = h.x - c.x, dy = h.y - c.y, d = Math.hypot(dx, dy);
              if (d < 280 && d > 8) { var k = (1 - d / 280) * 1500 * dt; A.push(dx / d * k, dy / d * k); }
              if (d < 30) { var b = A.plat(); b.dx *= 0.9; b.dy *= 0.9; }
            },
            draw: function (h, g, c) {
              var s = c.toS(h.x, h.y); if (!s) return; var k = Math.min(1, (3 - h.age) * 2);
              for (var i = 0; i < 3; i++) { g.strokeStyle = 'rgba(160,110,255,' + (0.5 - i * 0.12) + ')'; g.lineWidth = 3 * c.sc; g.beginPath(); g.arc(s.x, s.y, (30 + i * 22 + Math.sin(h.age * 6 + i) * 4) * c.sc * k, h.age * (3 - i), h.age * (3 - i) + 4.4); g.stroke(); }
              g.fillStyle = '#05010f'; g.beginPath(); g.arc(s.x, s.y, 20 * c.sc * k, 0, 6.283); g.fill();
            } });
        } });
      muzzle('#7c5cff'); A.tone(100, 0.3, 'sine', 300, 0.6);
    } });

  D({ id: 'crossbow', name: 'Crossbow', icon: '🏹', group: 'Guns', desc: 'Arcing bolts that stick into walls and kill spikes.', cooldown: 0.65,
    use: function () {
      shoot({ speed: 1150, g: 380, r: 3, life: 3, color: '#d9b382', mode: 'stick', stickLife: 3, trail: false,
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; var ang = e.stuck ? e.ang : Math.atan2(e.vy, e.vx); e.ang = ang;
          g.translate(s.x, s.y); g.rotate(ang); g.strokeStyle = '#d9b382'; g.lineWidth = 3 * c.sc; g.beginPath(); g.moveTo(-18 * c.sc, 0); g.lineTo(0, 0); g.stroke();
          g.fillStyle = '#e8ecff'; g.beginPath(); g.moveTo(5 * c.sc, 0); g.lineTo(-3 * c.sc, -4 * c.sc); g.lineTo(-3 * c.sc, 4 * c.sc); g.fill();
        } });
      A.tone(250, 0.1, 'triangle', 90, 0.6); recoil(60);
    } });

  D({ id: 'paint-gun', name: 'Paint Gun', icon: '🎨', group: 'Guns', desc: 'Hold to splatter colourful paint everywhere.', auto: true, cooldown: 0.09,
    use: function () {
      var col = 'hsl(' + ((Math.random() * 360) | 0) + ',90%,60%)';
      shoot({ off: rnd(-0.05, 0.05), speed: rnd(500, 700), g: 500, r: 5, life: 2, color: col, breaks: null,
        onEnd: function (e) {
          var blobs = []; for (var i = 0; i < 7; i++) blobs.push({ dx: rnd(-12, 12), dy: rnd(-12, 12), r: rnd(3, 9) });
          A.add({ x: e.x, y: e.y, life: 7, draw: function (s, g, c) {
            var p = c.toS(s.x, s.y); if (!p) return; g.globalAlpha = Math.min(1, (s.life - s.age) / 2); g.fillStyle = col;
            blobs.forEach(function (b) { g.beginPath(); g.arc(p.x + b.dx * c.sc, p.y + b.dy * c.sc, b.r * c.sc, 0, 6.283); g.fill(); });
          } });
          F().burst(e.x, e.y, { count: 6, speed: 120, color: col, life: 0.4, size: 3 });
        } });
      A.tone(rnd(400, 700), 0.04, 'triangle', null, 0.25);
    } });

  D({ id: 'bubble-gun', name: 'Bubble Gun', icon: '🫧', group: 'Guns', desc: 'Floaty bubbles. Hop inside one to be lifted up.', cooldown: 0.28,
    use: function () {
      var a = A.a;
      A.add({ x: a.ox + a.ux * 20, y: a.oy + a.uy * 20, vx: a.ux * 200, vy: a.uy * 200 - 20, r: 22, life: 5, tag: 'bubble', mode: 'bounce', bounce: 0.3,
        update: function (e, dt) {
          e.vx *= 1 - 1.2 * dt; e.vy += (-70 - e.vy) * 1.4 * dt;
          var c = A.center(); if (!c) return;
          if (Math.hypot(c.x - e.x, c.y - e.y) < e.r + 14) {
            var b = A.plat(); b.dy = Math.max(-260, b.dy - 1500 * dt); e.x += (c.x - e.x) * 0.05; e.y += (c.y - e.y) * 0.05;
          }
        },
        onEnd: function (e) { F().burst(e.x, e.y, { count: 8, speed: 90, color: '#bff4ff', life: 0.3, size: 2, gravity: 0 }); A.tone(900, 0.06, 'sine', 1400, 0.3); },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; g.strokeStyle = 'rgba(190,240,255,.9)'; g.lineWidth = 2 * c.sc; g.fillStyle = 'rgba(160,220,255,.18)';
          g.beginPath(); g.arc(s.x, s.y, e.r * c.sc, 0, 6.283); g.fill(); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(s.x - e.r * .35 * c.sc, s.y - e.r * .35 * c.sc, e.r * .18 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(700, 0.08, 'sine', 1100, 0.3);
    } });

  D({ id: 'snowball-launcher', name: 'Snowball Launcher', icon: '❄️', group: 'Guns', desc: 'Bouncy snowballs that pelt spikes and shove friends.', auto: true, cooldown: 0.22,
    use: function () {
      shoot({ speed: 650, g: 520, r: 6, life: 2.2, color: '#f4fbff', mode: 'bounce', bounce: 0.55, trail: false,
        onHit: function (e) { F().burst(e.x, e.y, { count: 5, speed: 90, color: '#fff', life: 0.3, size: 2 }); A.blast(e.x, e.y, 40, e.vx * 0.3, e.vy * 0.3 - 40, { source: 'snowball' }); } });
      A.tone(rnd(300, 380), 0.05, 'triangle', 150, 0.3);
    } });

  D({ id: 'boomerang', name: 'Boomerang', icon: '🪃', group: 'Guns', desc: 'Flies out, slices every spike on the way and comes back.', cooldown: 0.6,
    use: function () {
      if (A.find('boomerang').length) return false;
      shoot({ speed: 720, r: 10, life: 3, color: '#ffb347', breaks: 'hazard', pierce: true, mode: 'pass', tag: 'boomerang', emoji: '🪃', sprite: 'boomerang', spin: 16, trail: false,
        update: function (e, dt) {
          if (e.age > 0.65) {
            var c = A.center(); if (!c) { e.dead = true; return; }
            var dx = c.x - e.x, dy = c.y - e.y, d = Math.hypot(dx, dy);
            if (d < 26) { e.dead = true; return; }
            e.vx += (dx / d * 900 - e.vx) * Math.min(1, 8 * dt); e.vy += (dy / d * 900 - e.vy) * Math.min(1, 8 * dt);
          }
          e.rot = (e.rot || 0) + 18 * dt;
        },
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; g.translate(s.x, s.y); g.rotate(e.rot || 0); g.font = 26 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🪃', 0, 0); } });
      A.tone(400, 0.2, 'triangle', 700, 0.4);
    } });

  // ===========================================================================
  // Explosives (5)
  // ===========================================================================
  D({ id: 'grenade', name: 'Grenade', icon: '💣', group: 'Explosives', desc: 'Bouncing grenade with a 2 second fuse.', cooldown: 0.8,
    use: function () {
      var a = A.a, sp = Math.min(850, 300 + a.dist * 1.2);
      shoot({ speed: sp, g: 900, r: 7, life: 2, color: '#6b7a4a', breaks: null, mode: 'bounce', bounce: 0.45, trail: false, emoji: '💣', sprite: 'grenade', spin: 6,
        onEnd: function (e) { A.explode(e.x, e.y, 100, { power: 850, source: 'grenade' }); } });
      A.tone(300, 0.08, 'square', 200, 0.4);
    } });

  D({ id: 'sticky-bomb', name: 'Sticky Bomb', icon: '🧨', group: 'Explosives', desc: 'Sticks where it lands. Use again to detonate it.', cooldown: 0.3,
    use: function () {
      var live = A.find('sticky');
      if (live.length) { live.forEach(function (e) { e.dead = true; A.explode(e.x, e.y, 95, { power: 900, source: 'sticky' }); }); return true; }
      shoot({ speed: 700, g: 650, r: 7, life: 8, color: '#ff5a5a', breaks: null, mode: 'stick', tag: 'sticky', trail: false,
        update: function (e) { if (e.stuck && e.age - e.stuckAt > 3) { e.dead = true; A.explode(e.x, e.y, 95, { power: 900, source: 'sticky' }); } },
        draw: function (e, g, c) { var s = c.toS(e.x, e.y); if (!s) return; g.fillStyle = Math.floor(e.age * 6) % 2 ? '#ff5a5a' : '#ffd0d0'; g.beginPath(); g.arc(s.x, s.y, 7 * c.sc, 0, 6.283); g.fill(); g.strokeStyle = '#300'; g.lineWidth = 2 * c.sc; g.stroke(); } });
      A.tone(250, 0.06, 'square', 400, 0.4);
    } });

  D({ id: 'dynamite', name: 'Dynamite', icon: '🧱', group: 'Explosives', desc: 'Toss a stick. Huge blast after 2.5 seconds.', cooldown: 1.2,
    use: function () {
      var a = A.a;
      shoot({ speed: 260, g: 900, r: 8, life: 2.5, color: '#c0392b', breaks: null, mode: 'bounce', bounce: 0.2, trail: false,
        onEnd: function (e) { A.explode(e.x, e.y, 150, { power: 1050, source: 'dynamite' }); },
        update: function (e) { if (Math.random() < 0.5) F().burst(e.x, e.y - 8, { count: 1, speed: 60, color: '#ffd166', life: 0.25, size: 2, gravity: -100 }); },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; g.translate(s.x, s.y); g.rotate(e.age * 2);
          g.fillStyle = '#c0392b'; g.fillRect(-4 * c.sc, -11 * c.sc, 8 * c.sc, 22 * c.sc); g.strokeStyle = '#ffd166'; g.lineWidth = 2 * c.sc; g.beginPath(); g.moveTo(0, -11 * c.sc); g.lineTo(3 * c.sc, -16 * c.sc); g.stroke();
        } });
      A.tone(200, 0.1, 'square', 300, 0.4);
    } });

  D({ id: 'mine', name: 'Mine', icon: '🟠', group: 'Explosives', desc: 'Drop it. It arms after a second and blows when you step near.', cooldown: 0.8,
    use: function () {
      var d = dropPoint();
      var mines = A.find('mine'); if (mines.length >= 5) mines[0].dead = true;
      A.add({ x: d.x, y: d.y, vx: 0, vy: 0, g: 900, mode: 'stick', tag: 'mine', life: 120, r: 6,
        update: function (e) {
          if (!e.stuck || e.age - e.stuckAt < 1) return;
          var c = A.center(); if (!c) return;
          if (Math.hypot(c.x - e.x, c.bottom - e.y) < 34) { e.dead = true; A.explode(e.x, e.y, 85, { power: 1100, source: 'mine' }); }
        },
        draw: function (e, g, c) {
          var s = c.toS(e.x, e.y); if (!s) return; var armed = e.stuck && e.age - e.stuckAt > 1;
          g.fillStyle = '#444b63'; g.beginPath(); g.ellipse(s.x, s.y, 11 * c.sc, 5 * c.sc, 0, Math.PI, 0); g.fill();
          g.fillStyle = armed && Math.floor(e.age * 4) % 2 ? '#ff3b3b' : '#7a2020'; g.beginPath(); g.arc(s.x, s.y - 4 * c.sc, 2.5 * c.sc, 0, 6.283); g.fill();
        } });
      A.tone(180, 0.1, 'square', 120, 0.4);
    } });

  D({ id: 'nuke', name: 'Nuke', icon: '☢️', group: 'Explosives', desc: 'Calls a tactical nuke on the cursor. Wipes every hazard around it.', cooldown: 10,
    use: function () {
      var a = A.a, tx = a.tx, ty = a.ty;
      A.say('NUKE INCOMING', '#ff5252'); A.tone(120, 1.4, 'sawtooth', 700, 0.6);
      A.add({ x: tx, y: ty, life: 1.5, onEnd: function () {
        var f = F();
        A.explode(tx, ty, 420, { power: 1500, brk: 'hazard', source: 'nuke', color: '#fff2c6' });
        f.burst(tx, ty, { count: 60, speed: 700, color: '#fff2c6', life: 1.2, size: 8, gravity: 0 });
        f.shake(22);
        A.add({ x: tx, y: ty, life: 0.9, draw: function (e, g, c) { g.globalAlpha = Math.max(0, 1 - e.age / e.life); g.fillStyle = '#fff'; g.fillRect(0, 0, c.info.width, c.info.height); } });
      },
      draw: function (e, g, c) {
        var s = c.toS(tx, ty); if (!s) return; var k = e.age / e.life;
        g.strokeStyle = 'rgba(255,60,60,' + (0.4 + 0.5 * Math.abs(Math.sin(e.age * 10))) + ')'; g.lineWidth = 3;
        g.beginPath(); g.arc(s.x, s.y, 420 * c.sc * k, 0, 6.283); g.stroke(); g.beginPath(); g.arc(s.x, s.y, 20, 0, 6.283); g.stroke();
      } });
    } });

  // ===========================================================================
  // Movement (7)
  // ===========================================================================
  D({ id: 'jetpack', name: 'Jetpack', icon: '🎒', group: 'Movement', desc: 'Hold for upward thrust. Fuel refills on the ground.', auto: true, cooldown: 0,
    meter: function () { return A.state('jetpack', function () { return { fuel: 1 }; }).fuel; },
    use: function () {
      var S = A.state('jetpack', function () { return { fuel: 1 }; }), b = A.plat(), dt = A.dt;
      if (S.fuel <= 0.02) return false;
      S.fuel = Math.max(0, S.fuel - dt / 2.2); S.lastUse = A.time();
      b.dy = Math.max(-430, b.dy - 2300 * dt);
      var c = A.center(); F().burst(c.x, c.bottom, { count: 2, speed: 160, angle: Math.PI / 2, spread: 0.5, colors: ['#ffb347', '#ff6b3d'], life: 0.35, size: 4, gravity: 0 });
      if (Math.random() < 0.3) A.tone(rnd(90, 130), 0.05, 'sawtooth', null, 0.25);
    },
    always: true,
    tick: function (A2, dt) {
      var S = A2.state('jetpack', function () { return { fuel: 1 }; });
      if (A2.onFloor()) S.fuel = Math.min(1, S.fuel + dt / 1.2);
    } });

  D({ id: 'glider', name: 'Glider', icon: '🪁', group: 'Movement', desc: 'While held in the air you drift down slowly and keep your speed. Click to flap.', cooldown: 0.9,
    use: function () { A.push(0, -320); A.sfx('whoosh'); },
    tick: function (A2, dt) {
      var b = A2.plat(), S = A2.state('glider'); S.on = false;
      if (A2.onFloor()) return;
      if (b.dy > 130) { b.dy = 130; S.on = true; }
      if (S.on && Math.abs(b.dx) > 60 && Math.abs(b.dx) < 480) A2.push(Math.sign(b.dx) * 260 * dt, 0);
    },
    draw: function (A2, g, c) {
      if (!A2.state('glider').on) return; var p = A2.center(), s = p && c.toS(p.x, p.y - 30); if (!s) return;
      g.strokeStyle = '#22d3ee'; g.lineWidth = 4 * c.sc; g.beginPath(); g.moveTo(s.x - 34 * c.sc, s.y + 8 * c.sc); g.quadraticCurveTo(s.x, s.y - 18 * c.sc, s.x + 34 * c.sc, s.y + 8 * c.sc); g.stroke();
    } });

  D({ id: 'spring-shoes', name: 'Spring Shoes', icon: '👟', group: 'Movement', desc: 'Jump 60% higher while this is selected. Click to bounce.', cooldown: 0.5,
    use: function () { if (!A.onFloor()) return false; A.push(0, -420); F().burst(A.center().x, A.center().bottom, { count: 8, speed: 120, angle: -Math.PI / 2, spread: 2.2, color: '#a3e635', life: 0.3, size: 3 }); A.tone(300, 0.1, 'square', 700, 0.5); },
    tick: function (A2) { var b = A2.plat(); A2.O().scale(b, 'jumpStrength', 1.6); },
    off: function () { var b = A.plat(); if (b) A.O().unset(b, 'jumpStrength'); } });

  D({ id: 'teleport-pearl', name: 'Teleport Pearl', icon: '🔮', group: 'Movement', desc: 'Throw it. When it lands you teleport there.', cooldown: 1.2,
    use: function () {
      var a = A.a, sp = Math.min(900, 280 + a.dist * 1.4);
      shoot({ speed: sp, g: 800, r: 7, life: 3, color: '#b366ff', breaks: null, trail: true,
        onEnd: function (e) {
          var p = A.O().player(), c = A.center(); if (!p || !c) return;
          var tx = e.lastFree.x, ty = e.lastFree.y;
          F().burst(c.x, c.y, { count: 14, speed: 150, color: '#b366ff', life: 0.5, size: 3, gravity: 0 });
          A.O().setPos(p, p.x + tx - c.x, p.y + ty - c.y);
          for (var k = 0; k < 10 && A.O().inSolid(p); k++) A.O().setPos(p, p.x, p.y - 8);
          var b = A.plat(); b.dy = 0;
          F().burst(tx, ty, { count: 14, speed: 150, color: '#b366ff', life: 0.5, size: 3, gravity: 0 }); A.tone(900, 0.2, 'sine', 300, 0.6);
        } });
      A.tone(500, 0.08, 'sine', 800, 0.4);
    } });

  D({ id: 'balloon', name: 'Balloon', icon: '🎈', group: 'Movement', desc: 'Float gently upward for 3 seconds.', cooldown: 5, always: true,
    use: function () { A.state('balloon').until = A.time() + 3; A.tone(500, 0.2, 'sine', 900, 0.4); },
    tick: function (A2, dt) {
      var S = A2.state('balloon'); S.on = A2.time() < (S.until || 0);
      if (!S.on) return;
      var b = A2.plat(); b.dy += (-170 - b.dy) * Math.min(1, 5 * dt);
      if (!S.vis) {
        S.vis = true;
        A2.add({ x: 0, y: 0, life: 3.05, draw: function (e, g, c) {
          var p = A2.center(), s = p && c.toS(p.x, p.y - 62), q = p && c.toS(p.x, p.y - 20); if (!s || !q) return;
          g.font = 40 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🎈', s.x, s.y);
          g.strokeStyle = '#ddd'; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x, s.y + 18 * c.sc); g.lineTo(q.x, q.y); g.stroke();
        }, onEnd: function () { S.vis = false; } });
      }
    } });

  D({ id: 'umbrella', name: 'Umbrella', icon: '☂️', group: 'Movement', desc: 'Falls like a feather while selected. Click for an updraft.', cooldown: 1.5,
    use: function () { A.push(0, -260); A.sfx('whoosh'); },
    tick: function (A2) {
      var b = A2.plat(), S = A2.state('umbrella'); S.on = false;
      if (!A2.onFloor() && b.dy > 55) { b.dy = 55; S.on = true; }
    },
    draw: function (A2, g, c) {
      if (!A2.state('umbrella').on) return; var p = A2.center(), s = p && c.toS(p.x, p.y - 36); if (!s) return;
      g.font = 36 * c.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('☂️', s.x, s.y);
    } });

  D({ id: 'human-cannon', name: 'Human Cannon', icon: '🎪', group: 'Movement', desc: 'Fires YOU along the aim at high speed.', cooldown: 1.6,
    use: function () {
      var a = A.a;
      A.setVel(a.ux * 1150, a.uy * 1150 - (a.uy > 0.5 ? 0 : 60));
      F().burst(a.ox, a.oy, { count: 18, speed: 300, angle: a.ang + Math.PI, spread: 0.8, colors: ['#ff9f43', '#ffd166', '#888'], life: 0.5, size: 4, gravity: 100 });
      F().shake(9); A.sfx('boom');
      A.blast(a.ox, a.oy, 100, -a.ux * 400, -a.uy * 400, { source: 'cannon' });
    } });

  // ===========================================================================
  // Builders (4)
  // ===========================================================================
  D({ id: 'block-placer', name: 'Block Placer', icon: '🟦', group: 'Builders', desc: 'Puts a 32x32 block at the cursor (50 at a time, gone on restart).', cooldown: 0.12,
    use: function () {
      var a = A.a, d = Math.min(a.dist, 420);
      var cx = Math.round((a.ox + a.ux * d) / 16) * 16, cy = Math.round((a.oy + a.uy * d) / 16) * 16;
      var inst = A.place('solid', cx, cy, 32, 32, 'block', 50);
      if (!inst) return false;
      if (A.O().overlap(A.O().player(), inst)) { A.destroy(inst); A.say('too close', '#ff9f43'); return false; }
      F().burst(cx, cy, { count: 6, speed: 90, color: '#5b8cff', life: 0.3, size: 3 }); A.tone(260, 0.05, 'square', null, 0.4);
    } });

  D({ id: 'bridge-builder', name: 'Bridge Builder', icon: '🌉', group: 'Builders', desc: 'Lays a see-through platform line in the aim direction.', cooldown: 0.8,
    use: function () {
      var a = A.a, n = 0;
      for (var i = 2; i <= 11; i++) {
        var px = Math.round((a.ox + a.ux * i * 32) / 8) * 8, py = Math.round((a.oy + a.uy * i * 32) / 8) * 8;
        if (A.place('jumpthrough', px, py, 32, 10, 'bridge', 40)) { n++; F().burst(px, py, { count: 1, speed: 40, color: '#e8c07a', life: 0.3, size: 2 }); }
      }
      if (!n) return false;
      A.tone(350, 0.12, 'triangle', 600, 0.4);
    } });

  D({ id: 'trampoline-placer', name: 'Trampoline Placer', icon: '🦘', group: 'Builders', desc: 'Drops a bouncy pad at the cursor. Land on it and fly.', cooldown: 0.5,
    use: function () {
      var a = A.a, d = Math.min(a.dist, 420);
      var inst = A.place('jumpboost', a.ox + a.ux * d, a.oy + a.uy * d, 0, 0, 'pad', 8);
      if (!inst) return false;
      F().burst(inst.x, inst.y, { count: 8, speed: 120, color: '#a3e635', life: 0.35, size: 3 }); A.tone(400, 0.1, 'sine', 800, 0.4);
    } });

  D({ id: 'eraser-gun', name: 'Eraser Gun', icon: '🧽', group: 'Builders', desc: 'Click a block or spike to delete it. It returns on restart.', cooldown: 0.15, auto: true,
    use: function () {
      var a = A.a, inst = A.pickAt(a.tx, a.ty);
      if (!inst) return false;
      F().burst(a.tx, a.ty, { count: 10, speed: 140, color: '#ffffff', life: 0.4, size: 3, gravity: 200 });
      A.beam([{ x: a.ox, y: a.oy }, { x: a.tx, y: a.ty }], '#ffffff', 2, 0.1);
      A.destroy(inst); A.tone(700, 0.06, 'square', 300, 0.4);
    } });

  // ===========================================================================
  // Melee & fun (6)
  // ===========================================================================
  D({ id: 'sword', name: 'Sword', icon: '⚔️', group: 'Melee & fun', desc: 'Quick slash that cuts spikes and lunges you forward.', cooldown: 0.4,
    use: function () { var a = A.a; A.melee({ reach: 55, r: 42, knock: 520, color: '#d9e2ff', source: 'sword' }); A.push(a.ux * 220, a.uy * 120); A.tone(700, 0.08, 'sawtooth', 300, 0.4); } });

  D({ id: 'hammer', name: 'Hammer', icon: '🔨', group: 'Melee & fun', desc: 'Heavy smash. Shatters blocks AND spikes, shakes the screen.', cooldown: 0.9,
    use: function () {
      var a = A.a;
      A.melee({ reach: 50, r: 72, brk: 'all', knock: 850, w: 10, color: '#ffb347', source: 'hammer' });
      F().shake(11); A.sfx('boom'); F().burst(a.ox + a.ux * 50, a.oy + a.uy * 50, { count: 14, speed: 220, color: '#ffb347', life: 0.4, size: 4 });
    } });

  D({ id: 'lightsaber', name: 'Lightsaber', icon: '🗡️', group: 'Melee & fun', desc: 'Hold to whirl a glowing blade that eats spikes and rockets.', auto: true, cooldown: 0.17,
    use: function () { A.melee({ reach: 62, r: 54, knock: 380, color: '#6ee7ff', glow: true, w: 7, source: 'lightsaber' }); A.tone(rnd(160, 200), 0.1, 'sawtooth', 90, 0.35); } });

  D({ id: 'rubber-chicken', name: 'Rubber Chicken', icon: '🐔', group: 'Melee & fun', desc: 'Throw a squeaky chicken. It bounces and bonks whoever it meets.', cooldown: 0.7,
    use: function () {
      shoot({ speed: 700, g: 800, r: 9, life: 4, color: '#fff', breaks: null, mode: 'bounce', bounce: 0.75, emoji: '🐔', sprite: 'chicken', spin: 8, trail: false,
        onHit: function (e) { A.tone(rnd(900, 1300), 0.12, 'square', 600, 0.5); F().text('SQUEAK', e.x, e.y - 12, { size: 12, color: '#ffd166', life: 0.6 }); A.blast(e.x, e.y, 55, e.vx * 0.8, e.vy * 0.8 - 100, { source: 'chicken' }); } });
      A.tone(1100, 0.1, 'square', 1500, 0.5);
    } });

  D({ id: 'banana-peel', name: 'Banana Peel', icon: '🍌', group: 'Melee & fun', desc: 'Drop a peel. Whoever steps on it slips and slides away.', cooldown: 0.6,
    use: function () {
      var c = A.center(); if (A.find('peel').length >= 6) A.find('peel')[0].dead = true;
      var a = A.a;
      A.add({ x: c.x + (a.ux > 0 ? 40 : -40), y: c.bottom - 4, life: 90, tag: 'peel',
        update: function (e) {
          var p = A.center(); if (!p || Math.abs(p.x - e.x) > 22 || Math.abs(p.bottom - e.y) > 26) return;
          e.dead = true; var b = A.plat(), dir = Math.abs(b.dx) > 20 ? Math.sign(b.dx) : (Math.random() < 0.5 ? -1 : 1);
          A.push(dir * rnd(380, 760), -170); A.say('SLIP!', '#ffe08a'); A.tone(700, 0.3, 'triangle', 150, 0.5);
        },
        draw: function (e, g, c2) { var s = c2.toS(e.x, e.y); if (!s) return; g.font = 22 * c2.sc + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('🍌', s.x, s.y + 6 * c2.sc); } });
      A.tone(300, 0.08, 'square', 200, 0.4);
    } });

  D({ id: 'confetti-cannon', name: 'Confetti Cannon', icon: '🎉', group: 'Melee & fun', desc: 'Pure party. Rainbow confetti and a loud pop.', cooldown: 0.6,
    use: function () {
      var a = A.a;
      F().burst(a.ox + a.ux * 22, a.oy + a.uy * 22, { count: 70, speed: 520, angle: a.ang, spread: 0.7, color: 'rainbow', life: 1.8, size: 4, gravity: 420, drag: 0.8, shape: 'square' });
      F().burst(a.ox + a.ux * 22, a.oy + a.uy * 22, { count: 25, speed: 380, angle: a.ang, spread: 0.9, color: 'rainbow', life: 1.8, size: 5, gravity: 300, shape: 'star' });
      F().shake(4); A.tone(180, 0.15, 'sawtooth', 40, 0.9); A.sfx('win'); A.push(-a.ux * 90, -a.uy * 60);
    } });
})();
