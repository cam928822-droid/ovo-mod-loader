/*!
 * OvO Mod Loader - effects toolkit (OvOMods.fx)
 * Particles in game-world coordinates, floating text, synthesized sound
 * effects, screen shake and tiny graphs for HUD modules.
 * MIT License
 */
(function (global) {
  'use strict';
  var M = global.OvOMods;
  if (!M || !M.ovo) { console.error('[OvOMods] fx.js needs ovo-mods.js and ovo-api.js first'); return; }
  if (M.fx) return;
  var O = M.ovo;
  var fx = {};
  M.fx = fx;

  // ---------------------------------------------------------------------------
  // Particles (positions in game coordinates, drawn on the overlay)
  // ---------------------------------------------------------------------------
  var parts = [];
  var MAX = 1500;
  /**
   * Emit particles at a game position. opts: { count, speed, spread (rad), angle (rad),
   * life (s), size, color | colors[] | 'rainbow', gravity (px/s²), shape: 'dot'|'square'|'star'|'text', text, drag, fade }
   */
  fx.burst = function (x, y, opts) {
    opts = opts || {};
    var n = opts.count || 20;
    for (var i = 0; i < n && parts.length < MAX; i++) {
      var ang = (opts.angle !== undefined ? opts.angle : -Math.PI / 2) + (Math.random() - 0.5) * (opts.spread !== undefined ? opts.spread : Math.PI * 2);
      var sp = (opts.speed || 200) * (0.4 + Math.random() * 0.8);
      var col = opts.colors ? opts.colors[(Math.random() * opts.colors.length) | 0] : opts.color === 'rainbow' ? 'hsl(' + ((Math.random() * 360) | 0) + ',95%,62%)' : (opts.color || '#ffffff');
      parts.push({
        x: x + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0), y: y + (opts.jitter ? (Math.random() - 0.5) * opts.jitter : 0),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        life: (opts.life || 1) * (0.6 + Math.random() * 0.6), age: 0,
        size: (opts.size || 4) * (0.6 + Math.random() * 0.8), color: col,
        g: opts.gravity !== undefined ? opts.gravity : 600, drag: opts.drag || 0,
        shape: opts.shape || 'dot', text: opts.text || '', rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10,
        fade: opts.fade !== false, screen: !!opts.screen
      });
    }
  };
  /** Particles at the player's center. */
  fx.burstAtPlayer = function (opts) { var c = fx.playerCenter(); if (c) fx.burst(c.x, c.y, opts); };
  fx.playerCenter = function () {
    var p = O.player(); if (!p) return null;
    if (p.update_bbox) p.update_bbox();
    var b = p.bbox;
    return b ? { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, bottom: b.bottom, top: b.top } : { x: p.x, y: p.y, bottom: p.y, top: p.y };
  };
  fx.clearParticles = function () { parts = []; };

  function star(g, r) {
    g.beginPath();
    for (var i = 0; i < 10; i++) { var a = i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  var lastLayout = '';
  O.onDraw(function (g, info) {
    if (!parts.length) return;
    if (O.layoutName() !== lastLayout) { lastLayout = O.layoutName(); parts = parts.filter(function (q) { return q.screen; }); }
    var dt = Math.min(0.05, fx._dt || 0.016);
    var L = info.player && info.player.layer;
    for (var i = parts.length - 1; i >= 0; i--) {
      var q = parts[i];
      q.age += dt;
      if (q.age >= q.life) { parts.splice(i, 1); continue; }
      q.vy += q.g * dt;
      if (q.drag) { q.vx *= 1 - q.drag * dt; q.vy *= 1 - q.drag * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      var s = q.screen ? { x: q.x, y: q.y } : (L ? O.toScreen(L, q.x, q.y) : null);
      if (!s) continue;
      g.globalAlpha = q.fade ? Math.max(0, 1 - q.age / q.life) : 1;
      g.fillStyle = q.color;
      if (q.shape === 'text') {
        g.font = Math.round(q.size * 4) + 'px "Segoe UI Emoji","Apple Color Emoji",system-ui,sans-serif';
        g.textAlign = 'center';
        g.fillText(q.text, s.x, s.y);
      } else if (q.shape === 'square') {
        g.save(); g.translate(s.x, s.y); g.rotate(q.rot); g.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.66); g.restore();
      } else if (q.shape === 'star') {
        g.save(); g.translate(s.x, s.y); g.rotate(q.rot); star(g, q.size); g.restore();
      } else {
        g.beginPath(); g.arc(s.x, s.y, q.size / 2, 0, 6.283); g.fill();
      }
    }
    g.globalAlpha = 1;
  }, 20);
  M.on('tick', function (dt) { fx._dt = dt; });

  // ---------------------------------------------------------------------------
  // Floating text in the world
  // ---------------------------------------------------------------------------
  fx.text = function (str, x, y, opts) {
    opts = opts || {};
    parts.push({ x: x, y: y, vx: 0, vy: -(opts.rise || 60), life: opts.life || 1.2, age: 0, size: (opts.size || 22) / 4, color: opts.color || '#fff',
      g: 0, drag: 0, shape: 'text', text: str, rot: 0, vr: 0, fade: true, screen: !!opts.screen });
  };
  fx.textAtPlayer = function (str, opts) { var c = fx.playerCenter(); if (c) fx.text(str, c.x, c.top - 20, opts); };

  // ---------------------------------------------------------------------------
  // Sound effects (synthesized, no files)
  // ---------------------------------------------------------------------------
  var ac = null;
  fx.volume = 0.25;
  function audio() {
    if (!ac) { try { ac = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  /** Play a short tone. type: 'sine'|'square'|'triangle'|'sawtooth'. slide: end frequency. */
  fx.tone = function (freq, dur, type, slide, vol) {
    var a = audio(); if (!a) return;
    var o = a.createOscillator(), gn = a.createGain(), t = a.currentTime;
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    gn.gain.setValueAtTime((vol || 1) * fx.volume, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  };
  fx.noise = function (dur, vol) {
    var a = audio(); if (!a) return;
    var len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = a.createBufferSource(), gn = a.createGain();
    gn.gain.value = (vol || 1) * fx.volume;
    s.buffer = buf; s.connect(gn); gn.connect(a.destination); s.start();
  };
  fx.sfx = {
    jump: function () { fx.tone(320, 0.12, 'square', 640, 0.6); },
    land: function () { fx.tone(140, 0.08, 'triangle', 70, 0.8); },
    coin: function () { fx.tone(988, 0.07, 'square', null, 0.5); setTimeout(function () { fx.tone(1319, 0.14, 'square', null, 0.5); }, 70); },
    death: function () { fx.tone(440, 0.45, 'sawtooth', 60, 0.6); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { fx.tone(f, 0.16, 'square', null, 0.5); }, i * 110); }); },
    boom: function () { fx.noise(0.35, 0.9); fx.tone(90, 0.3, 'sine', 40, 1); },
    blip: function () { fx.tone(660, 0.05, 'square', null, 0.4); },
    whoosh: function () { fx.noise(0.18, 0.4); }
  };

  // ---------------------------------------------------------------------------
  // Screen shake (moves the game canvas)
  // ---------------------------------------------------------------------------
  var shakeAmt = 0;
  fx.shake = function (amount) { shakeAmt = Math.max(shakeAmt, amount || 8); };
  M.on('tick', function (dt) {
    if (shakeAmt <= 0.1) { if (shakeAmt) { shakeAmt = 0; O.setTransform('fx-shake', null); } return; }
    O.setTransform('fx-shake', 'translate(' + ((Math.random() - 0.5) * 2 * shakeAmt).toFixed(1) + 'px,' + ((Math.random() - 0.5) * 2 * shakeAmt).toFixed(1) + 'px)');
    shakeAmt *= Math.pow(0.02, dt);
  });

  // ---------------------------------------------------------------------------
  // Mini line graph for HUD modules
  // ---------------------------------------------------------------------------
  fx.graph = function (parent, w, h) {
    var cv = document.createElement('canvas');
    var dpr = global.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.style.display = 'block';
    parent.appendChild(cv);
    var g = cv.getContext('2d'); g.scale(dpr, dpr);
    return {
      el: cv,
      draw: function (series, opts) {
        opts = opts || {};
        g.clearRect(0, 0, w, h);
        var all = [];
        series.forEach(function (s) { all = all.concat(s.data); });
        if (!all.length) return;
        var mn = opts.min !== undefined ? opts.min : Math.min.apply(null, all), mx = opts.max !== undefined ? opts.max : Math.max.apply(null, all);
        if (mx - mn < 1e-6) mx = mn + 1;
        series.forEach(function (s) {
          g.strokeStyle = s.color || '#7c5cff'; g.lineWidth = 1.5; g.beginPath();
          s.data.forEach(function (v, i) {
            var x = s.data.length > 1 ? i / (s.data.length - 1) * (w - 2) + 1 : 1, y = h - 1 - (v - mn) / (mx - mn) * (h - 2);
            if (i) g.lineTo(x, y); else g.moveTo(x, y);
          });
          g.stroke();
        });
        if (opts.zero && mn < 0 && mx > 0) { var zy = h - 1 - (0 - mn) / (mx - mn) * (h - 2); g.strokeStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(0, zy); g.lineTo(w, zy); g.stroke(); }
      }
    };
  };

  // ---------------------------------------------------------------------------
  // Player movement events for fun mods: jump, land, coin
  // ---------------------------------------------------------------------------
  var wasFloor = true, lastDy = 0, coinCount = -1, coinLayout = '';
  O.onAfterTick(function () {
    var b = O.platform(); if (!b) return;
    var fl = O.onFloor();
    if (wasFloor && !fl && b.dy < -50) M.emit('playerJump', b.dy);
    if (!wasFloor && fl) M.emit('playerLand', lastDy);
    wasFloor = fl; lastDy = b.dy;
    var name = O.layoutName(), n = O.instances('coins').length;
    if (name !== coinLayout) { coinLayout = name; coinCount = n; }
    else { if (n < coinCount) M.emit('coinCollected', coinCount - n); coinCount = n; }
  });
})(window);
