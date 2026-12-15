// OvO Client - HUD modules (drag them around with "Edit HUD layout")
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'HUD';

  function fmtTime(s, dec) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), sec = s - m * 60;
    var str = sec.toFixed(dec);
    if (sec < 10) str = '0' + str;
    return (m ? m + ':' : '') + str;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // --- Speedrun timer --------------------------------------------------------------
  M.register({
    id: 'timer', name: 'Speedrun Timer', category: CAT, enabledByDefault: false,
    description: 'Per-level timer with your personal bests saved, plus recent splits.',
    hudPos: { x: 1, y: 13 },
    settings: {
      decimals: { type: 'slider', label: 'Decimals', default: 2, min: 0, max: 3, step: 1 },
      showBest: { type: 'toggle', label: 'Show personal best', default: true },
      splits: { type: 'slider', label: 'Recent splits shown', default: 3, min: 0, max: 8, step: 1 },
      resetOnDeath: { type: 'toggle', label: 'Restart timer when you die', default: true },
      big: { type: 'slider', label: 'Timer size', default: 26, min: 14, max: 48, step: 1, unit: 'px' },
      clear: { type: 'button', label: 'Personal bests', default: 'Clear all PBs', onClick: function (ctx) { ctx.data().best = {}; ctx.saveData(); ctx.notify('Personal bests cleared'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var data = ctx.data(); data.best = data.best || {};
      var start = performance.now(), running = O() && O().inLevel(), level = O() ? O().layoutName() : '';
      var splits = [], flash = 0;
      ctx.on('layoutChanged', function (name) { level = name; start = performance.now(); running = O().levelNumber(name) !== null; });
      ctx.on('respawn', function () { if (ctx.get('resetOnDeath')) start = performance.now(); });
      ctx.on('levelComplete', function (name) {
        var t = (performance.now() - start) / 1000;
        var prev = data.best[name];
        var pb = !prev || t < prev;
        if (pb) { data.best[name] = t; ctx.saveData(); flash = performance.now(); }
        splits.unshift({ name: name, t: t, delta: prev ? t - prev : null, pb: pb });
        splits = splits.slice(0, 8);
        running = false;
      });
      ctx.on('tick', function () {
        var dec = ctx.get('decimals');
        var t = running ? (performance.now() - start) / 1000 : (splits[0] ? splits[0].t : 0);
        var best = data.best[level];
        var pbGlow = performance.now() - flash < 1500;
        var html = '<div class="dim" style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">' + esc(level || 'Menu') + (pbGlow ? ' · <span class="acc">NEW PB!</span>' : '') + '</div>' +
          '<div class="mono" style="font-size:' + ctx.get('big') + 'px;font-weight:800;' + (pbGlow ? 'color:var(--ovo-accent2)' : '') + '">' + fmtTime(t, dec) + '</div>';
        if (ctx.get('showBest')) html += '<div class="dim mono" style="font-size:12px">PB ' + (best ? fmtTime(best, dec) : '--') + '</div>';
        var n = ctx.get('splits');
        if (n && splits.length) {
          html += '<div style="margin-top:4px;border-top:2px solid #000;padding-top:4px;font-size:11.5px">';
          splits.slice(0, n).forEach(function (s) {
            var d = s.delta === null ? '' : (s.delta <= 0 ? '<span style="font-weight:900">' : '<span style="text-decoration:underline">+') + s.delta.toFixed(2) + '</span>';
            html += '<div class="mono" style="display:flex;gap:10px;justify-content:space-between"><span class="dim">' + esc(s.name.replace('Level ', 'L')) + '</span><span>' + fmtTime(s.t, dec) + ' ' + d + '</span></div>';
          });
          html += '</div>';
        }
        if (hud.body.innerHTML !== html) hud.body.innerHTML = html;
      });
    }
  });

  // --- Keystrokes --------------------------------------------------------------------
  M.register({
    id: 'keystrokes', name: 'Keystrokes', category: CAT,
    description: 'Shows the keys you’re pressing. Great for videos.',
    hudPos: { x: 1, y: 70 },
    settings: {
      layout: { type: 'select', label: 'Keys', default: 'arrows', options: [{ value: 'arrows', label: 'Arrows' }, { value: 'wasd', label: 'WASD' }, { value: 'both', label: 'Both' }] },
      space: { type: 'toggle', label: 'Show space bar', default: true },
      size: { type: 'slider', label: 'Key size', default: 38, min: 24, max: 70, step: 1, unit: 'px' },
      color: { type: 'color', label: 'Pressed color', default: '#000000' }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud({ bare: true });
      var keys = {}, built = '';
      function key(code, label, w) {
        var s = ctx.get('size');
        var el = document.createElement('div');
        el.textContent = label;
        el.style.cssText = 'display:grid;place-items:center;width:' + (w || s) + 'px;height:' + s + 'px;border-radius:3px;background:#fff;color:#000;border:3px solid #000;font-weight:900;font-size:' + Math.round(s * 0.38) + 'px;transition:background .06s,transform .06s';
        keys[code] = keys[code] || [];
        keys[code].push(el);
        return el;
      }
      function row(items, pad) {
        var r = document.createElement('div');
        r.style.cssText = 'display:flex;gap:4px;justify-content:center;margin-top:4px' + (pad ? ';padding-left:' + pad + 'px' : '');
        items.forEach(function (i) { r.appendChild(i); });
        return r;
      }
      function build() {
        keys = {};
        var b = hud.body; b.textContent = '';
        var s = ctx.get('size'), L = ctx.get('layout');
        var wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:12px;align-items:flex-end';
        if (L !== 'wasd') {
          var g1 = document.createElement('div');
          g1.appendChild(row([key('ArrowUp', '↑')]));
          g1.appendChild(row([key('ArrowLeft', '←'), key('ArrowDown', '↓'), key('ArrowRight', '→')]));
          wrap.appendChild(g1);
        }
        if (L !== 'arrows') {
          var g2 = document.createElement('div');
          g2.appendChild(row([key('KeyW', 'W')]));
          g2.appendChild(row([key('KeyA', 'A'), key('KeyS', 'S'), key('KeyD', 'D')]));
          wrap.appendChild(g2);
        }
        b.appendChild(wrap);
        if (ctx.get('space')) b.appendChild(row([key('Space', '━━', (s * 3 + 8) * (L === 'both' ? 2 : 1) + (L === 'both' ? 12 : 0))]));
      }
      ctx.on('tick', function () {
        var sig = ctx.get('layout') + ctx.get('space') + ctx.get('size');
        if (sig !== built) { built = sig; build(); }
        var col = ctx.get('color');
        var m = /^#?([0-9a-f]{6})$/i.exec(col || ''), lum = m ? (parseInt(m[1].slice(0, 2), 16) * 0.299 + parseInt(m[1].slice(2, 4), 16) * 0.587 + parseInt(m[1].slice(4), 16) * 0.114) : 0, ptxt = lum > 150 ? '#000' : '#fff';
        Object.keys(keys).forEach(function (code) {
          var on = !!O().keys[code];
          keys[code].forEach(function (el) {
            el.style.background = on ? col : '#fff';
            el.style.transform = on ? 'scale(.94)' : 'none';
            el.style.color = on ? ptxt : '#000';
          });
        });
      });
    }
  });

  // --- FPS ------------------------------------------------------------------------------
  M.register({
    id: 'fps', name: 'FPS', category: CAT,
    description: 'Frames per second, with an optional mini graph.',
    hudPos: { x: 22, y: 94 },
    settings: { graph: { type: 'toggle', label: 'Show graph', default: true } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var frames = 0, acc = 0, fps = 0, hist = [];
      var cv = document.createElement('canvas'); cv.width = 80; cv.height = 22; cv.style.cssText = 'display:block;margin-top:3px';
      var txt = document.createElement('div'); txt.className = 'mono';
      hud.body.appendChild(txt); hud.body.appendChild(cv);
      ctx.on('tick', function (dt) {
        frames++; acc += dt;
        if (acc >= 0.25) {
          fps = Math.round(frames / acc); frames = 0; acc = 0;
          hist.push(fps); if (hist.length > 40) hist.shift();
          txt.innerHTML = '<b class="acc">' + fps + '</b> <span class="dim">FPS</span>';
          cv.style.display = ctx.get('graph') ? 'block' : 'none';
          if (ctx.get('graph')) {
            var g = cv.getContext('2d'); g.clearRect(0, 0, 80, 22);
            var mx = Math.max.apply(null, hist.concat([60]));
            g.strokeStyle = getComputedStyle(M.hudLayer()).getPropertyValue('--ovo-accent') || '#000'; g.lineWidth = 1.5;
            g.beginPath();
            hist.forEach(function (v, i) { var x = i * 2, y = 21 - v / mx * 20; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
            g.stroke();
          }
        }
      });
    }
  });

  // --- Velocity / coordinates -------------------------------------------------------------
  M.register({
    id: 'velocity', name: 'Speed & Position', category: CAT,
    description: 'Live speed, velocity and coordinates.',
    hudPos: { x: 1, y: 40 },
    settings: {
      speed: { type: 'toggle', label: 'Speed', default: true },
      vel: { type: 'toggle', label: 'Velocity X / Y', default: true },
      pos: { type: 'toggle', label: 'Coordinates', default: true },
      floor: { type: 'toggle', label: 'On ground / in air', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var top = 0;
      ctx.on('tick', function () {
        var o = O(), p = o && o.player(), b = o && o.platform();
        if (!p || !b) { hud.body.innerHTML = '<span class="dim">Not in a level</span>'; return; }
        var sp = Math.round(Math.hypot(b.dx, b.dy));
        top = Math.max(top * 0.995, sp);
        var lines = [];
        if (ctx.get('speed')) lines.push('<b class="acc mono" style="font-size:18px">' + sp + '</b> <span class="dim">px/s</span>');
        if (ctx.get('vel')) lines.push('<span class="dim">vel</span> <span class="mono">' + Math.round(b.dx) + ', ' + Math.round(b.dy) + '</span>');
        if (ctx.get('pos')) lines.push('<span class="dim">pos</span> <span class="mono">' + Math.round(p.x) + ', ' + Math.round(p.y) + '</span>');
        if (ctx.get('floor')) lines.push('<span class="dim">' + (o.onFloor() ? 'on ground' : 'in air') + '</span>');
        hud.body.innerHTML = lines.join('<br>');
      });
    }
  });

  // --- Module list (ArrayList) -----------------------------------------------------------------
  M.register({
    id: 'module-list', name: 'Module List', category: CAT, enabledByDefault: true,
    description: 'The classic client list of every enabled module, in the corner.',
    hudPos: { x: 84, y: 14 },
    settings: {
      hideHud: { type: 'toggle', label: 'Hide HUD modules', default: true },
      sort: { type: 'select', label: 'Sort', default: 'length', options: [{ value: 'length', label: 'Longest first' }, { value: 'alpha', label: 'A → Z' }] },
      rainbow: { type: 'toggle', label: 'Rainbow colors', default: false },
      align: { type: 'select', label: 'Align', default: 'right', options: [{ value: 'right', label: 'Right' }, { value: 'left', label: 'Left' }] },
      bars: { type: 'toggle', label: 'Side bar', default: true },
      bg: { type: 'slider', label: 'Background', default: 0.55, min: 0, max: 1, step: 0.05 }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud({ bare: true });
      var meas = document.createElement('canvas').getContext('2d');
      meas.font = '700 13px "Segoe UI",system-ui,sans-serif';
      ctx.on('tick', function () {
        var list = M.list().filter(function (m) { return m.enabled && m.id !== 'module-list' && !(ctx.get('hideHud') && m.category === 'HUD'); });
        if (ctx.get('sort') === 'alpha') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
        else list.sort(function (a, b) { return meas.measureText(b.name).width - meas.measureText(a.name).width; });
        var right = ctx.get('align') === 'right', t = performance.now() / 20, bg = ctx.get('bg');
        var html = '<div style="display:flex;flex-direction:column;align-items:' + (right ? 'flex-end' : 'flex-start') + '">';
        list.forEach(function (m, i) {
          var col = ctx.get('rainbow') ? 'hsl(' + ((t + i * 18) % 360) + ',90%,40%)' : 'var(--ovo-accent)';
          var bar = ctx.get('bars') ? 'border-' + (right ? 'right' : 'left') + ':3px solid ' + col + ';' : '';
          html += '<div style="background:rgba(255,255,255,' + Math.max(bg, 0.85) + ');' + bar + 'padding:2px 8px;font-weight:700;font-size:13px;color:' + col + '">' + esc(m.name) + '</div>';
        });
        html += '</div>';
        if (hud.body.innerHTML !== html) hud.body.innerHTML = html;
      });
    }
  });

  // --- Watermark ---------------------------------------------------------------------------------
  M.register({
    id: 'watermark', name: 'Watermark', category: CAT, enabledByDefault: true,
    description: 'Client logo with optional FPS and time.',
    hudPos: { x: 1, y: 94 },
    settings: {
      text: { type: 'text', label: 'Text', default: 'OvO Client' },
      fps: { type: 'toggle', label: 'Show FPS', default: true },
      time: { type: 'toggle', label: 'Show time', default: false },
      version: { type: 'toggle', label: 'Show game version', default: true }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var frames = 0, acc = 0, fps = 0;
      ctx.on('tick', function (dt) {
        frames++; acc += dt;
        if (acc < 0.5) return;
        fps = Math.round(frames / acc); frames = 0; acc = 0;
        var parts = [];
        if (ctx.get('version') && M.game.version) parts.push('v' + esc(M.game.version));
        if (ctx.get('fps')) parts.push(fps + ' fps');
        if (ctx.get('time')) parts.push(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
        hud.body.innerHTML = '<span style="font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.06em">' + esc(ctx.get('text')) + '</span>' +
          (parts.length ? ' <span class="dim" style="font-size:12px">· ' + parts.join(' · ') + '</span>' : '');
      });
    }
  });

  // --- Level info ------------------------------------------------------------------------------------
  M.register({
    id: 'level-info', name: 'Level Info', category: CAT,
    description: 'Current level, level count and coins left.',
    hudPos: { x: 42, y: 1 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var o = O(); if (!o || !o.ready()) return;
        var name = o.layoutName(), n = o.levelNumber(name), total = o.levels().length;
        var coins = o.instances('coins').length;
        hud.body.innerHTML = '<b>' + esc(name) + '</b>' + (n !== null ? ' <span class="dim">/ ' + total + '</span>' : '') +
          (n !== null ? '<br><span class="dim">Coins left</span> <b class="acc">' + coins + '</b>' : '');
      });
    }
  });

  // --- Death counter --------------------------------------------------------------------------------
  M.register({
    id: 'deaths', name: 'Death Counter', category: CAT,
    description: 'Counts deaths this level, this session and all-time.',
    hudPos: { x: 1, y: 55 },
    settings: {
      reset: { type: 'button', label: 'All-time deaths', default: 'Reset to 0', onClick: function (ctx) { ctx.data().total = 0; ctx.saveData(); ctx.notify('Death counter reset'); } }
    },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var data = ctx.data(); data.total = data.total || 0;
      var level = 0, session = 0;
      ctx.on('layoutChanged', function () { level = 0; });
      ctx.on('respawn', function () { level++; session++; data.total++; ctx.saveData(); });
      ctx.on('tick', function () {
        hud.body.innerHTML = '☠ <b class="acc">' + level + '</b> <span class="dim">this level · ' + session + ' session · ' + data.total + ' all-time</span>';
      });
    }
  });

  // --- Session stats --------------------------------------------------------------------------------
  M.register({
    id: 'session', name: 'Session Stats', category: CAT,
    description: 'Play time, levels finished, deaths, jumps and distance this session.',
    hudPos: { x: 80, y: 70 },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      var t0 = performance.now(), done = 0, deaths = 0, jumps = 0, dist = 0, last = null, wasFloor = true;
      ctx.on('levelComplete', function () { done++; });
      ctx.on('respawn', function () { deaths++; last = null; });
      ctx.onCleanup(O().onAfterTick(function () {
        var o = O(), p = o.player(), b = o.platform(); if (!p || !b) return;
        if (last) { var d = Math.hypot(p.x - last.x, p.y - last.y); if (d < 400) dist += d; }
        last = { x: p.x, y: p.y };
        var fl = o.onFloor();
        if (wasFloor && !fl && b.dy < 0) jumps++;
        wasFloor = fl;
      }));
      ctx.on('tick', function () {
        var s = (performance.now() - t0) / 1000;
        hud.body.innerHTML = '<div style="font-size:11px;font-weight:800;letter-spacing:.08em" class="acc">SESSION</div>' +
          '<span class="dim">Time</span> <b class="mono">' + fmtTime(s, 0) + '</b><br>' +
          '<span class="dim">Levels</span> <b>' + done + '</b> &nbsp;<span class="dim">Deaths</span> <b>' + deaths + '</b><br>' +
          '<span class="dim">Jumps</span> <b>' + jumps + '</b> &nbsp;<span class="dim">Distance</span> <b>' + Math.round(dist / 100) + 'm</b>';
      });
    }
  });

  // --- Clock --------------------------------------------------------------------------------------------
  M.register({
    id: 'clock', name: 'Clock', category: CAT,
    description: 'Real-world time on screen.',
    hudPos: { x: 88, y: 88 },
    settings: { h24: { type: 'toggle', label: '24-hour time', default: false }, seconds: { type: 'toggle', label: 'Seconds', default: false } },
    onEnable: function (ctx) {
      var hud = ctx.createHud();
      ctx.on('tick', function () {
        var opts = { hour: ctx.get('h24') ? '2-digit' : 'numeric', minute: '2-digit', hour12: !ctx.get('h24') };
        if (ctx.get('seconds')) opts.second = '2-digit';
        var s = new Date().toLocaleTimeString([], opts);
        if (hud.body.textContent !== s) hud.body.innerHTML = '<b class="mono">' + s + '</b>';
      });
    }
  });
})();
