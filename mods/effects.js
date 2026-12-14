// OvO Client - Effects: visual flair
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var F = function () { return M.fx; };
  var CAT = 'Effects';
  function at(ctx, fn) { ctx.onCleanup(O().onAfterTick(fn)); }
  function draw(ctx, fn, order) { ctx.onCleanup(O().onDraw(fn, order)); }
  function plat() { return O().platform(); }
  function speed() { var b = plat(); return b ? Math.hypot(b.dx, b.dy) : 0; }
  function overlayDiv(ctx, css) {
    var d = document.createElement('div');
    d.setAttribute('data-ovo-ui', '');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483300;' + (css || '');
    ctx.addElement(d);
    return d;
  }

  M.register({
    id: 'sparkle-trail', name: 'Sparkle Trail', category: CAT,
    description: 'Glittering stars stream off you as you move.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffd166' }, rainbow: { type: 'toggle', label: 'Rainbow', default: false }, amount: { type: 'slider', label: 'Amount', default: 2, min: 1, max: 8, step: 1 } },
    onEnable: function (ctx) {
      at(ctx, function () {
        if (speed() < 40) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.y, { count: ctx.get('amount'), color: ctx.get('rainbow') ? 'rainbow' : ctx.get('color'), shape: 'star', speed: 50, gravity: 60, life: 0.6, size: 6, jitter: 24 });
      });
    }
  });

  M.register({
    id: 'impact-shake', name: 'Impact Shake', category: CAT,
    description: 'The screen shakes when you land hard.',
    settings: { power: { type: 'slider', label: 'Strength', default: 1, min: 0.2, max: 3, step: 0.1, unit: '×' } },
    onEnable: function (ctx) { ctx.on('playerLand', function (dy) { if (dy > 500) F().shake(Math.min(18, (dy - 400) / 60) * ctx.get('power')); }); }
  });

  M.register({
    id: 'disco', name: 'Disco', category: CAT,
    description: 'Spinning colored lights sweep across the level.',
    settings: { speed: { type: 'slider', label: 'Speed', default: 1, min: 0.2, max: 4, step: 0.1, unit: '×' }, strength: { type: 'slider', label: 'Light strength', default: 0.28, min: 0.05, max: 0.6, step: 0.01 } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var t = performance.now() / 1000 * ctx.get('speed'), cx = info.width / 2, cy = -60;
        g.globalCompositeOperation = 'lighter';
        for (var i = 0; i < 6; i++) {
          var a = Math.PI / 2 + Math.sin(t * 0.9 + i * 1.7) * 0.9, len = info.height * 1.6;
          var col = 'hsla(' + ((i * 60 + t * 80) % 360) + ',95%,60%,' + ctx.get('strength') + ')';
          var gr = g.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          gr.addColorStop(0, col); gr.addColorStop(1, 'transparent');
          g.fillStyle = gr; g.beginPath(); g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a - 0.09) * len, cy + Math.sin(a - 0.09) * len); g.lineTo(cx + Math.cos(a + 0.09) * len, cy + Math.sin(a + 0.09) * len); g.closePath(); g.fill();
        }
        g.globalCompositeOperation = 'source-over';
        var r = 26, by = 30;
        var ball = g.createRadialGradient(cx - 8, by - 8, 2, cx, by, r);
        ball.addColorStop(0, '#fff'); ball.addColorStop(1, '#8b8fa3');
        g.fillStyle = ball; g.beginPath(); g.arc(cx, by, r, 0, 6.283); g.fill();
      }, -2);
    }
  });

  function fireworks(n) {
    var w = innerWidth, h = innerHeight;
    for (var i = 0; i < n; i++) {
      (function (i) {
        setTimeout(function () {
          var x = w * (0.2 + Math.random() * 0.6), y = h * (0.15 + Math.random() * 0.35);
          F().burst(x, y, { screen: true, count: 70, color: 'hsl(' + ((Math.random() * 360) | 0) + ',95%,62%)', speed: 330, gravity: 160, drag: 1.2, life: 1.3, size: 4 });
          F().tone(200 + Math.random() * 200, 0.25, 'triangle', 60, 0.4); F().noise(0.2, 0.25);
        }, i * 260);
      })(i);
    }
  }
  M.register({
    id: 'fireworks', name: 'Victory Fireworks', category: CAT,
    description: 'Fireworks go off every time you finish a level.',
    settings: { count: { type: 'slider', label: 'Fireworks', default: 6, min: 1, max: 20, step: 1 }, test: { type: 'button', label: 'Preview', default: 'Launch!', onClick: function (ctx) { fireworks(ctx.get('count')); } } },
    onEnable: function (ctx) { ctx.on('levelComplete', function () { fireworks(ctx.get('count')); }); }
  });

  function confetti(n) {
    for (var i = 0; i < n; i++) F().burst(Math.random() * innerWidth, -10, { screen: true, count: 1, color: 'rainbow', shape: 'square', speed: 80, angle: Math.PI / 2, spread: 1.2, gravity: 260, drag: 0.4, life: 3.5, size: 9 });
  }
  M.register({
    id: 'confetti', name: 'Confetti', category: CAT,
    description: 'Confetti rains down when you finish a level or set a new best.',
    settings: { amount: { type: 'slider', label: 'Amount', default: 140, min: 20, max: 500, step: 10 }, test: { type: 'button', label: 'Preview', default: 'Throw confetti', onClick: function (ctx) { confetti(ctx.get('amount')); } } },
    onEnable: function (ctx) { ctx.on('levelComplete', function () { confetti(ctx.get('amount')); }); }
  });

  M.register({
    id: 'speed-lines', name: 'Speed Lines', category: CAT,
    description: 'Anime-style streaks race across the screen when you go fast.',
    settings: { threshold: { type: 'slider', label: 'Start at speed', default: 450, min: 100, max: 1500, step: 25 } },
    onEnable: function (ctx) {
      var lines = [];
      draw(ctx, function (g, info) {
        var b = plat(); if (!b) return;
        var sp = speed(), k = Math.min(1, Math.max(0, (sp - ctx.get('threshold')) / 600));
        if (k > 0 && Math.random() < k * 1.5) lines.push({ y: Math.random() * info.height, x: b.dx > 0 ? info.width + 50 : -50, len: 80 + Math.random() * 220, v: (b.dx > 0 ? -1 : 1) * (2000 + Math.random() * 1500), life: 0.35 });
        var dt = F()._dt || 0.016;
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
        lines = lines.filter(function (l) { l.life -= dt; l.x += l.v * dt; return l.life > 0; });
        lines.forEach(function (l) { g.globalAlpha = Math.min(1, l.life * 4); g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(l.x - Math.sign(l.v) * l.len, l.y); g.stroke(); });
      }, 18);
    }
  });

  M.register({
    id: 'motion-blur', name: 'Motion Blur', category: CAT,
    description: 'The screen blurs a little when you move fast.',
    settings: { max: { type: 'slider', label: 'Max blur', default: 2, min: 0.5, max: 5, step: 0.5, unit: 'px' } },
    onEnable: function (ctx) {
      var cur = 0;
      ctx.on('tick', function () {
        var target = Math.min(1, Math.max(0, (speed() - 400) / 800)) * ctx.get('max');
        cur += (target - cur) * 0.15;
        O().setFilter('motion-blur', cur > 0.1 ? 'blur(' + cur.toFixed(2) + 'px)' : null);
      });
    },
    onDisable: function () { O().setFilter('motion-blur', null); }
  });

  M.register({
    id: 'flashlight', name: 'Flashlight', category: CAT,
    description: 'The level goes dark except a circle of light around you.',
    settings: { radius: { type: 'slider', label: 'Light radius', default: 220, min: 60, max: 800, step: 10, unit: ' px' }, dark: { type: 'slider', label: 'Darkness', default: 0.93, min: 0.3, max: 1, step: 0.01 }, flicker: { type: 'toggle', label: 'Flicker', default: false } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var r = ctx.get('radius') * (ctx.get('flicker') ? 0.94 + Math.random() * 0.08 : 1);
        g.fillStyle = 'rgba(0,0,0,' + ctx.get('dark') + ')'; g.fillRect(0, 0, info.width, info.height);
        g.globalCompositeOperation = 'destination-out';
        var gr = g.createRadialGradient(c.x, c.y, r * 0.35, c.x, c.y, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
        g.globalCompositeOperation = 'source-over';
      }, -20);
    }
  });

  function filterModule(id, name, desc, css) {
    M.register({ id: id, name: name, category: CAT, description: desc,
      onEnable: function () { O().setFilter(id, css); }, onDisable: function () { O().setFilter(id, null); } });
  }
  filterModule('gameboy', 'Game Boy', 'Green four-shade colors like a 1989 Game Boy.', 'grayscale(1) sepia(1) hue-rotate(40deg) saturate(2.4) contrast(1.15) brightness(.85)');
  filterModule('noir', 'Film Noir', 'High-contrast black and white movie style.', 'grayscale(1) contrast(1.6) brightness(.95)');
  filterModule('thermal', 'Thermal Vision', 'Inverted heat-camera colors.', 'invert(1) hue-rotate(180deg) saturate(3) contrast(1.2)');

  M.register({
    id: 'vaporwave', name: 'Vaporwave', category: CAT,
    description: 'Pink and purple retro aesthetic with a sunset glow.',
    onEnable: function (ctx) {
      O().setFilter('vaporwave', 'hue-rotate(275deg) saturate(1.7) contrast(1.05)');
      overlayDiv(ctx, 'background:linear-gradient(180deg,rgba(255,64,200,.18),rgba(80,40,255,.10) 60%,rgba(255,150,60,.16));mix-blend-mode:screen');
    },
    onDisable: function () { O().setFilter('vaporwave', null); }
  });

  M.register({
    id: 'glitch-screen', name: 'Glitchy Screen', category: CAT,
    description: 'The screen randomly glitches out: jolts, color splits and static.',
    settings: { amount: { type: 'slider', label: 'How often', default: 0.5, min: 0.1, max: 1, step: 0.05 } },
    onEnable: function (ctx) {
      var until = 0, bars = [];
      ctx.on('tick', function () {
        var now = performance.now();
        if (now > until && Math.random() < 0.02 * ctx.get('amount')) until = now + 80 + Math.random() * 220;
        if (now < until) {
          O().setTransform('glitch-screen', 'translate(' + ((Math.random() - 0.5) * 24).toFixed(0) + 'px,0) skewX(' + ((Math.random() - 0.5) * 6).toFixed(1) + 'deg)');
          O().setFilter('glitch-screen', 'hue-rotate(' + ((Math.random() * 360) | 0) + 'deg) saturate(3)');
          bars = []; for (var i = 0; i < 6; i++) bars.push([Math.random(), 2 + Math.random() * 14]);
        } else { O().setTransform('glitch-screen', null); O().setFilter('glitch-screen', null); bars = []; }
      });
      draw(ctx, function (g, info) {
        bars.forEach(function (b) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,255,255,.25)' : 'rgba(255,0,128,.25)'; g.fillRect(0, b[0] * info.height, info.width, b[1]); });
      }, 19);
    },
    onDisable: function () { O().setTransform('glitch-screen', null); O().setFilter('glitch-screen', null); }
  });

  M.register({
    id: 'big-head', name: 'Big Head Mode', category: CAT,
    description: 'Classic cheat code: a giant head.',
    settings: { size: { type: 'slider', label: 'Head size', default: 2, min: 1.2, max: 4, step: 0.1, unit: '×' } },
    onEnable: function (ctx) {
      var touched = [];
      ctx.onCleanup(O().onBeforeDraw(function () {
        O().instances(['head']).forEach(function (h) {
          if (touched.indexOf(h) === -1) { touched.push(h); O().base(h, 'width'); O().base(h, 'height'); }
          h.width = O().base(h, 'width') * ctx.get('size'); h.height = O().base(h, 'height') * ctx.get('size'); h.set_bbox_changed();
        });
      }));
      ctx.onCleanup(function () { touched.forEach(function (h) { O().restore(h, 'width'); O().restore(h, 'height'); if (h.set_bbox_changed) h.set_bbox_changed(); }); O().redraw(); });
    }
  });

  M.register({
    id: 'aura', name: 'Aura', category: CAT,
    description: 'A glowing, pulsing aura around your character.',
    settings: { color: { type: 'color', label: 'Color', default: '#7c5cff' }, size: { type: 'slider', label: 'Size', default: 70, min: 30, max: 200, step: 5, unit: ' px' }, rainbow: { type: 'toggle', label: 'Rainbow', default: false } },
    onEnable: function (ctx) {
      draw(ctx, function (g, info) {
        var c = info.player && O().center(info.player); if (!c) return;
        var t = performance.now() / 1000, r = ctx.get('size') * (1 + Math.sin(t * 4) * 0.08);
        var col = ctx.get('rainbow') ? 'hsl(' + ((t * 90) % 360) + ',95%,60%)' : ctx.get('color');
        var gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
        gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.45;
        g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill();
      }, -1);
    }
  });

  M.register({
    id: 'camera-lean', name: 'Camera Lean', category: CAT,
    description: 'The camera tilts into your movement, like a racing game.',
    settings: { amount: { type: 'slider', label: 'Lean', default: 3, min: 1, max: 10, step: 0.5, unit: '°' } },
    onEnable: function (ctx) {
      var cur = 0;
      ctx.on('tick', function () { var b = plat(); var target = b ? Math.max(-1, Math.min(1, b.dx / 700)) * ctx.get('amount') : 0; cur += (target - cur) * 0.08; O().setTransform('camera-lean', 'rotate(' + cur.toFixed(2) + 'deg) scale(1.04)'); });
    },
    onDisable: function () { O().setTransform('camera-lean', null); }
  });

  M.register({
    id: 'dynamic-zoom', name: 'Speed Zoom', category: CAT,
    description: 'The camera pulls back the faster you go.',
    settings: { amount: { type: 'slider', label: 'Max zoom-out', default: 0.35, min: 0.1, max: 0.7, step: 0.05 } },
    onEnable: function (ctx) {
      var cur = 1;
      ctx.onCleanup(O().onBeforeDraw(function (rt) {
        var L = rt.running_layout; if (!L) return;
        var target = 1 - Math.min(1, speed() / 1200) * ctx.get('amount');
        cur += (target - cur) * 0.05;
        O().scale(L, 'scale', cur);
      }));
    },
    onDisable: function () { var rt = O().rt(); var L = rt && rt.running_layout; if (L) { O().unset(L, 'scale'); } }
  });

  M.register({
    id: 'afterimages', name: 'Afterimages', category: CAT,
    description: 'Fading copies of you trail behind, like a speedster.',
    settings: { color: { type: 'color', label: 'Color', default: '#22d3ee' }, count: { type: 'slider', label: 'Copies', default: 6, min: 2, max: 16, step: 1 } },
    onEnable: function (ctx) {
      var hist = [], n = 0;
      at(ctx, function () { var p = O().player(); if (!p) return; if (++n % 3) return; hist.push({ x: p.x, y: p.y }); while (hist.length > ctx.get('count')) hist.shift(); });
      ctx.on('layoutChanged', function () { hist = []; });
      draw(ctx, function (g, info) {
        var p = info.player; if (!p || speed() < 80) return;
        var col = ctx.get('color'), w = p.width / 2, h = p.height / 2;
        hist.forEach(function (q, i) {
          var a = O().toScreen(p.layer, q.x - w, q.y - h), b = O().toScreen(p.layer, q.x + w, q.y + h); if (!a || !b) return;
          g.fillStyle = O().hexA(col, 0.08 + 0.3 * i / hist.length);
          g.beginPath(); if (g.roundRect) g.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 6); else g.rect(a.x, a.y, b.x - a.x, b.y - a.y); g.fill();
        });
      }, 0);
    }
  });

  M.register({
    id: 'jump-rings', name: 'Jump Rings', category: CAT,
    description: 'A shockwave ring pops out under you every time you jump.',
    settings: { color: { type: 'color', label: 'Color', default: '#ffffff' } },
    onEnable: function (ctx) {
      var rings = [];
      ctx.on('playerJump', function () { var c = F().playerCenter(); if (c) rings.push({ x: c.x, y: c.bottom, t: 0 }); });
      draw(ctx, function (g, info) {
        if (!info.player) return;
        var dt = F()._dt || 0.016;
        rings = rings.filter(function (r) { r.t += dt; return r.t < 0.45; });
        rings.forEach(function (r) {
          var s = O().toScreen(info.player.layer, r.x, r.y); if (!s) return;
          var k = r.t / 0.45;
          g.strokeStyle = O().hexA(ctx.get('color'), 1 - k); g.lineWidth = 3 * (1 - k) + 1;
          g.beginPath(); g.ellipse(s.x, s.y, 10 + 60 * k, 3 + 14 * k, 0, 0, 6.283); g.stroke();
        });
      }, 4);
    }
  });

  M.register({
    id: 'dust', name: 'Footstep Dust', category: CAT,
    description: 'Little dust clouds kick up when you run and land.',
    onEnable: function (ctx) {
      at(ctx, function () {
        var b = plat(); if (!b || !O().onFloor() || Math.abs(b.dx) < 120 || Math.random() > 0.35) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x - Math.sign(b.dx) * 10, c.bottom - 2, { count: 1, colors: ['#cbd5e1', '#94a3b8'], speed: 60, angle: b.dx > 0 ? -2.6 : -0.5, spread: 0.6, gravity: -30, drag: 2, life: 0.45, size: 7 });
      });
      ctx.on('playerLand', function (dy) {
        if (dy < 300) return;
        var c = F().playerCenter(); if (!c) return;
        F().burst(c.x, c.bottom - 2, { count: 14, colors: ['#cbd5e1', '#94a3b8'], speed: 140, angle: -Math.PI / 2, spread: Math.PI, gravity: 50, drag: 3, life: 0.5, size: 8 });
      });
    }
  });

  M.register({
    id: 'death-flash', name: 'Death Flash', category: CAT,
    description: 'The screen flashes red when you die.',
    settings: { color: { type: 'color', label: 'Color', default: '#ff2d55' } },
    onEnable: function (ctx) {
      var d = overlayDiv(ctx, 'opacity:0;transition:opacity .5s ease');
      ctx.on('respawn', function () {
        d.style.background = 'radial-gradient(ellipse at center,transparent 30%,' + ctx.get('color') + ')';
        d.style.transition = 'none'; d.style.opacity = '0.85';
        requestAnimationFrame(function () { requestAnimationFrame(function () { d.style.transition = 'opacity .6s ease'; d.style.opacity = '0'; }); });
      });
    }
  });
})();
