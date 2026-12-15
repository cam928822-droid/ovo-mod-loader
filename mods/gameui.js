// OvO Client - Game UI: replaces the game's own in-level buttons/timer, title buttons, pause, level select and
// options with OvO Client's black & white screens. Turn the "Game UI" module off to get the game's own GUI back.
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var Z_HUD = 900;       // above the game, below the home screen (1000), the Mod Hub (1001) and the client
  var Z_SCREEN = 1002;   // pause menu, level select, options (above the home screen)

  // B&W look. Uses the shared theme tokens when they exist (M.ui.theme), else these.
  function th() {
    var t = (M.ui && M.ui.theme) || {};
    return { bg: t.bg || '#fff', fg: t.fg || '#000', border: t.border || '3px solid #000', font: 'font-family:system-ui,sans-serif;font-weight:800' };
  }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  /** A B&W button: white, thick black border, bold uppercase text; hover = black fill + white text. */
  function btn(label, onClick, o) {
    o = o || {};
    var T = th();
    var b = el('div', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;cursor:pointer;user-select:none;-webkit-user-select:none;' +
      'background:' + T.bg + ';color:' + T.fg + ';border:' + T.border + ';' + T.font + ';text-transform:uppercase;letter-spacing:.06em;' +
      'padding:' + (o.pad || '12px 22px') + ';font-size:' + (o.size || 18) + 'px;' + (o.css || ''), label);
    b.setAttribute('role', 'button');
    function on() { b.style.background = T.fg; b.style.color = T.bg; }
    function off() { b.style.background = T.bg; b.style.color = T.fg; }
    b.addEventListener('mouseenter', on); b.addEventListener('mouseleave', off);
    b.addEventListener('click', function (e) { e.stopPropagation(); off(); if (onClick) onClick(e); });
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick', 'contextmenu'].forEach(function (t) { b.addEventListener(t, function (e) { e.stopPropagation(); }); });
    b._set = function (txt) { b.textContent = txt; };
    return b;
  }

  /** The game's save: the SyncStorage plugin instance's data (Levels = highest unlocked level, Music, Sounds, CoinlevelN ...). */
  function saveData() {
    var rt = O() && O().rt();
    if (!rt || !global_cr()) return null;
    var P = global_cr().plugins_ && global_cr().plugins_.SyncStorage;
    if (!P) return null;
    var keys = Object.keys(rt.types);
    for (var i = 0; i < keys.length; i++) {
      var t = rt.types[keys[i]];
      if (t.plugin instanceof P && t.instances[0] && t.instances[0].data) return t.instances[0].data;
    }
    return null;
  }
  function global_cr() { return window.cr; }

  M.register({
    id: 'game-ui', name: 'Game UI', category: 'Misc', enabledByDefault: true,
    description: 'Replaces the game\'s own buttons, timer, pause menu, level select and options with OvO Client black and white screens. Turn off to get the game\'s own GUI back.',
    onEnable: function (ctx) {
      var rt0 = O() && O().rt();
      var paused = false, screen = null, screenKind = '', screenFrom = '';
      var hud, hudL, hudR, timerEl, pauseBtn;
      var pauseRoot = null;
      var hid = [];            // [{layer, buttons:[{inst, enabled}]}] game in-level GUI we hid
      var titleList = [], titleLayout = '', titleScan = 0, titleSaved = [];
      var timerInst = null, lastTimer = '';

      function inLevel() { var o = O(); return !!(o && o.ready() && o.levelNumber() !== null); }
      function typing(e) { var t = e && e.target; return !!(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range'); }
      function overlayBusy() {
        var host = document.getElementById('ovo-client-host');
        var root = host && host.shadowRoot && host.shadowRoot.querySelector('.root');
        return !!(document.getElementById('menu-bg') || (root && root.classList.contains('open')) || (M.maps && M.maps.editor && M.maps.editor.isOpen && M.maps.editor.isOpen()));
      }

      // ---------------------------------------------------------------- in-level HUD (ours)
      function buildHud() {
        hud = el('div', 'position:fixed;left:0;top:0;right:0;height:0;z-index:' + Z_HUD + ';pointer-events:none;display:none');
        hud.setAttribute('data-ovo-ui', '');
        hudL = el('div', 'position:absolute;left:10px;top:10px;display:flex;gap:8px;pointer-events:none');
        hudL.appendChild(btn('Restart', function () { restart(); }, { pad: '6px 12px', size: 13, css: 'pointer-events:auto' }));
        pauseBtn = btn('Pause', function () { togglePause(); }, { pad: '6px 12px', size: 13, css: 'pointer-events:auto' });
        hudL.appendChild(pauseBtn);
        var T = th();
        hudR = el('div', 'position:absolute;right:10px;top:10px;pointer-events:none');
        timerEl = el('div', 'background:' + T.bg + ';color:' + T.fg + ';border:' + T.border + ';' + T.font + ';font-size:20px;padding:4px 12px;font-variant-numeric:tabular-nums;letter-spacing:.06em', '0:00.00');
        hudR.appendChild(timerEl);
        hud.appendChild(hudL); hud.appendChild(hudR);
        ctx.addElement(hud);
      }
      function fmt(sec) {
        sec = Math.max(0, sec);
        var m = Math.floor(sec / 60), s = Math.floor(sec % 60), c = Math.floor((sec * 100) % 100);
        return m + ':' + (s < 10 ? '0' : '') + s + '.' + (c < 10 ? '0' : '') + c;
      }
      /** The game's own timer text ("mm:ss:cc") lives on its Overlay layer. */
      function findTimer() {
        var rt = O().rt();
        var keys = Object.keys(rt.types);
        for (var i = 0; i < keys.length; i++) {
          var t = rt.types[keys[i]];
          if (t.is_family || !t.instances.length) continue;
          for (var j = 0; j < t.instances.length; j++) {
            var n = t.instances[j];
            if (n.layer && n.layer.name === 'Overlay' && n.layer.layout === rt.running_layout && typeof n.text === 'string' && /^\d\d:\d\d:\d\d$/.test(n.text)) return n;
          }
        }
        return null;
      }
      function updateTimer() {
        var o = O(), rt = o.rt(), txt = null;
        if (!timerInst || !o.alive(timerInst) || timerInst.layer.layout !== rt.running_layout) timerInst = findTimer();
        if (timerInst) {
          var m = String(timerInst.text).match(/^(\d\d):(\d\d):(\d\d)$/);
          if (m) txt = Number(m[1]) + ':' + m[2] + '.' + m[3];
        }
        if (txt === null) txt = fmt(o.levelTime());
        if (txt !== lastTimer) { lastTimer = txt; timerEl.textContent = txt; }
      }

      // ---------------------------------------------------------------- hide the game's own GUI
      function buttonsOf(layer) {
        var rt = O().rt(), out = [];
        Object.keys(rt.types).forEach(function (k) {
          var t = rt.types[k];
          if (t.is_family || !t.behaviors || !t.behaviors.some(function (b) { return b.name === 'Button'; })) return;
          t.instances.forEach(function (i) {
            if (i.layer !== layer) return;
            (i.behavior_insts || []).forEach(function (bi) { if (bi.type && bi.type.name === 'Button') out.push({ bi: bi, enabled: bi.isEnabled }); });
          });
        });
        return out;
      }
      function hideLevelGui() {
        var rt = O().rt();
        if (!rt.running_layout) return;
        var layer = null, ls = rt.running_layout.layers;
        for (var i = 0; i < ls.length; i++) if (ls[i].name === 'Overlay') layer = ls[i];
        if (!layer) return;
        var rec = null;
        for (var h = 0; h < hid.length; h++) if (hid[h].layer === layer) rec = hid[h];
        if (!rec) { rec = { layer: layer, buttons: buttonsOf(layer) }; hid.push(rec); if (hid.length > 6) hid.shift(); }
        layer.visible = false;
        rec.buttons.forEach(function (b) { b.bi.isEnabled = false; });
        O().redraw();
      }
      function restoreLevelGui() {
        hid.forEach(function (r) {
          r.layer.visible = true;
          r.buttons.forEach(function (b) { b.bi.isEnabled = b.enabled === undefined ? true : b.enabled; });
        });
        hid = [];
        O().redraw();
      }
      /** Title menu: make the game's own buttons and logo fully transparent (the home screen covers them). Still "visible" to the game so the
       *  home screen can press them (Play). */
      function scanTitle() {
        var rt = O().rt(), o = O();
        titleList = [];
        Object.keys(rt.types).forEach(function (k) {
          var t = rt.types[k];
          if (t.is_family || !t.instances.length) return;
          var tex = o.texName(t) || '';
          var isBtn = t.behaviors && t.behaviors.some(function (b) { return b.name === 'Button'; });
          if (!isBtn && !/^titlelogo/.test(tex)) return;
          t.instances.forEach(function (i) { if (i.layer && i.layer.layout === rt.running_layout) titleList.push(i); });
        });
        titleLayout = rt.running_layout.name; titleScan = rt.tickcount;
      }
      function hideTitleGui() {
        var rt = O().rt();
        if (titleLayout !== rt.running_layout.name || rt.tickcount - titleScan > 120) scanTitle();
        titleList.forEach(function (i) {
          if (!O().alive(i)) return;
          if (titleSaved.indexOf(i) === -1) titleSaved.push(i);
          if (i.opacity !== 0) i.opacity = 0;
        });
      }
      function restoreTitleGui() {
        titleSaved.forEach(function (i) { try { if (O().alive(i)) i.opacity = 1; } catch (e) { /* gone */ } });
        titleSaved = []; titleList = []; titleLayout = '';
        O().redraw();
      }

      // ---------------------------------------------------------------- pause
      function setPaused(p) {
        paused = !!p;
        var rt = O().rt();
        if (!paused && rt && rt.timescale === 0) rt.timescale = 1;
        if (pauseRoot) pauseRoot.style.display = paused && !screen ? 'flex' : 'none';
        pauseBtn._set(paused ? 'Resume' : 'Pause');
      }
      function togglePause() {
        if (!inLevel()) return;
        if (paused) closeScreen(), setPaused(false); else setPaused(true);
      }
      function restart() { closeScreen(); setPaused(false); O().restart(); }
      function toHome() { closeScreen(); setPaused(false); O().goTo('Main Menu'); }
      function buildPause() {
        var T = th();
        pauseRoot = el('div', 'position:fixed;inset:0;z-index:' + Z_SCREEN + ';display:none;align-items:center;justify-content:center;background:rgba(255,255,255,.88);' + T.font + ';color:' + T.fg);
        pauseRoot.setAttribute('data-ovo-ui', '');
        var panel = el('div', 'display:flex;flex-direction:column;gap:12px;min-width:min(320px,86vw);padding:22px;background:' + T.bg + ';border:' + T.border);
        panel.appendChild(el('div', '' + T.font + ';font-size:34px;text-align:center;letter-spacing:.12em;margin-bottom:6px', 'PAUSED'));
        panel.appendChild(btn('Resume', function () { setPaused(false); }));
        panel.appendChild(btn('Restart', function () { restart(); }));
        panel.appendChild(btn('Levels', function () { openLevels(); }));
        panel.appendChild(btn('Home', function () { toHome(); }));
        panel.appendChild(btn('Options', function () { openOptions(); }));
        pauseRoot.appendChild(panel);
        blockClicks(pauseRoot);
        ctx.addElement(pauseRoot);
      }
      function blockClicks(root) {
        ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'touchstart', 'touchend'].forEach(function (t) { root.addEventListener(t, function (e) { e.stopPropagation(); }); });
      }

      // ---------------------------------------------------------------- screens (levels, options)
      function closeScreen() {
        if (screen && screen.parentNode) screen.parentNode.removeChild(screen);
        screen = null; screenKind = '';
        if (pauseRoot) pauseRoot.style.display = paused ? 'flex' : 'none';
      }
      function openScreen(kind, title, build) {
        closeScreen();
        var T = th();
        screen = el('div', 'position:fixed;inset:0;z-index:' + Z_SCREEN + ';overflow:auto;background:' + T.bg + ';color:' + T.fg + ';' + T.font + ';box-sizing:border-box;padding:22px 20px 30px');
        screen.setAttribute('data-ovo-ui', '');
        screenKind = kind;
        var head = el('div', 'display:flex;align-items:center;gap:14px;max-width:760px;margin:0 auto 16px;border-bottom:' + T.border + ';padding-bottom:12px');
        head.appendChild(btn('Back', function () { closeScreen(); }, { pad: '6px 16px', size: 15 }));
        head.appendChild(el('div', 'font-size:28px;letter-spacing:.12em;text-transform:uppercase', title));
        var meta = el('div', 'margin-left:auto;font-size:14px;letter-spacing:.06em');
        head.appendChild(meta);
        screen.appendChild(head);
        var body = el('div', 'max-width:760px;margin:0 auto');
        screen.appendChild(body);
        build(body, meta);
        blockClicks(screen);
        document.body.appendChild(screen);
        if (pauseRoot) pauseRoot.style.display = 'none';
      }

      function openLevels() {
        var o = O();
        if (!o || !o.ready()) return;
        openScreen('levels', 'Levels', function (body, meta) {
          var T = th();
          var sd = saveData();
          var unlocked = sd && Number(sd.Levels) > 0 ? Number(sd.Levels) : 1;
          var list = o.levels().filter(function (nm) { return o.levelNumber(nm) < 99; });
          var cur = o.levelNumber();
          var open = 0, beaten = 0;
          var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:10px');
          list.forEach(function (name) {
            var n = o.levelNumber(name);
            var isOpen = !sd || n <= unlocked;
            var isBeaten = !!sd && n < unlocked;
            var coin = !!sd && Number(sd['Coinlevel' + n]) === 1;
            if (isOpen) open++;
            if (isBeaten) beaten++;
            var label = String(n);
            var b = btn(label, function () {
              if (!isOpen) return;
              closeScreen(); setPaused(false);
              o.goToLevel(n);
            }, { pad: '14px 4px', size: 22, css: 'position:relative;' + (isOpen ? '' : 'opacity:.3;border-style:dashed;cursor:not-allowed') + (n === cur ? ';outline:3px solid ' + T.fg + ';outline-offset:2px' : '') });
            if (!isOpen) {
              b.onmouseenter = null;
              b.addEventListener('mouseenter', function () { b.style.background = T.bg; b.style.color = T.fg; });
            }
            if (isBeaten) b.appendChild(el('span', 'position:absolute;right:4px;top:1px;font-size:11px', '\u2713'));
            if (coin) b.appendChild(el('span', 'position:absolute;left:4px;bottom:1px;font-size:11px', '\u25CF'));
            b.title = isOpen ? 'Level ' + n + (isBeaten ? ' (beaten)' : '') + (coin ? ' - coin collected' : '') : 'Level ' + n + ' (locked)';
            grid.appendChild(b);
          });
          meta.textContent = open + ' / ' + list.length + ' unlocked, ' + beaten + ' beaten';
          body.appendChild(grid);
          body.appendChild(el('div', 'margin-top:14px;font-size:12px;letter-spacing:.06em;text-transform:uppercase', '\u2713 beaten   \u25CF coin collected   dashed = locked'));
        });
      }

      // ---------------------------------------------------------------- options
      var HP = function () { return window.HowlerAudioPlayer; };
      function applyVolumes() {
        var d = ctx.data(), sd = saveData();
        try { if (window.Howler && d.master != null) Howler.volume(d.master); } catch (e) { /* no audio */ }
        void sd;
      }
      function openOptions() {
        openScreen('options', 'Options', function (body) {
          var T = th();
          var sd = saveData(), d = ctx.data();
          function row(label, node) {
            var r = el('div', 'display:flex;align-items:center;gap:14px;margin:14px 0');
            r.appendChild(el('div', 'width:130px;font-size:16px;letter-spacing:.08em;text-transform:uppercase', label));
            r.appendChild(node);
            return r;
          }
          function slider(get, set) {
            var wrap = el('div', 'display:flex;align-items:center;gap:12px;flex:1');
            var s = document.createElement('input');
            s.type = 'range'; s.min = 0; s.max = 100; s.value = Math.round(get() * 100);
            s.style.cssText = 'flex:1;accent-color:#000;height:20px;cursor:pointer';
            var v = el('div', 'width:46px;text-align:right;font-size:16px', s.value + '%');
            s.addEventListener('input', function () { v.textContent = s.value + '%'; set(Number(s.value) / 100); });
            ['mousedown', 'pointerdown', 'keydown'].forEach(function (t) { s.addEventListener(t, function (e) { e.stopPropagation(); }); });
            wrap.appendChild(s); wrap.appendChild(v);
            return wrap;
          }
          var hasSave = !!sd;
          body.appendChild(row('Master', slider(function () { return d.master == null ? (window.Howler ? Howler.volume() : 1) : d.master; }, function (x) {
            d.master = x; ctx.saveData(); try { Howler.volume(x); } catch (e) { /* no audio */ }
          })));
          body.appendChild(row('Music', slider(function () { return hasSave && sd.Music != null ? Number(sd.Music) : 0.5; }, function (x) {
            if (hasSave) sd.Music = x;
            if (HP()) HP().setLinearVolume(x, 'music');
          })));
          body.appendChild(row('Sounds', slider(function () { return hasSave && sd.Sounds != null ? Number(sd.Sounds) : 0.5; }, function (x) {
            if (hasSave) sd.Sounds = x;
            if (HP()) HP().setLinearVolume(x, 'sounds');
          })));
          var fs = btn(document.fullscreenElement ? 'On' : 'Off', function () {
            if (document.fullscreenElement) document.exitFullscreen();
            else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
            setTimeout(function () { fs._set(document.fullscreenElement ? 'On' : 'Off'); }, 300);
          }, { pad: '6px 22px', size: 16 });
          body.appendChild(row('Fullscreen', fs));
          var wrap = el('div', 'margin-top:26px');
          wrap.appendChild(btn('OvO Client menu', function () { if (M.client) M.client.open(); }, { size: 16 }));
          body.appendChild(wrap);
        });
      }

      // ---------------------------------------------------------------- wiring
      buildHud();
      buildPause();
      applyVolumes();

      var api = { openLevels: openLevels, openOptions: openOptions, pause: function () { setPaused(true); }, resume: function () { setPaused(false); }, isPaused: function () { return paused; }, isOpen: function () { return !!screen || (paused && !!pauseRoot && pauseRoot.style.display !== 'none'); }, closeScreens: closeScreen };
      M.gameui = api;
      ctx.onCleanup(function () {
        if (M.gameui === api) M.gameui = null;
        closeScreen();
        var rt = O() && O().rt();
        if (paused && rt && rt.timescale === 0) rt.timescale = 1;
        paused = false;
        try { restoreLevelGui(); restoreTitleGui(); } catch (e) { /* page gone */ }
      });

      var off = O().onBeforeTick(function (rt) { if (paused) rt.timescale = 0; });
      ctx.onCleanup(off);

      function frame() {
        var o = O();
        if (!o || !o.ready()) { hud.style.display = 'none'; return; }
        var lvl = o.levelNumber() !== null;
        hud.style.display = lvl ? 'block' : 'none';
        if (lvl) { hideLevelGui(); updateTimer(); }
        else if (paused) setPaused(false);
        if (o.layoutName() === 'Main Menu') hideTitleGui();
        else if (titleSaved.length) restoreTitleGui();
        // Nothing of ours should linger on the title when we are not in a level and no screen is up.
        if (!lvl && !screen && pauseRoot) pauseRoot.style.display = 'none';
      }
      ctx.on('tick', frame);
      var iv = setInterval(function () { try { frame(); } catch (e) { /* ignore */ } }, 250);
      ctx.onCleanup(function () { clearInterval(iv); });
      ctx.on('layoutChanged', function () {
        if (paused) setPaused(false);
        timerInst = null; lastTimer = '';
        frame();
      });
      ctx.on('respawn', function () { timerInst = null; });

      // Esc / P: pause in a level; Esc closes our screens.
      ctx.listen(window, 'keydown', function (e) {
        if (e.repeat || typing(e)) return;
        if (e.key === 'Escape' && screen) { e.preventDefault(); e.stopImmediatePropagation(); closeScreen(); return; }
        if (e.key !== 'Escape' && e.code !== 'KeyP') return;
        if (e.ctrlKey || e.metaKey || e.altKey || overlayBusy() || !inLevel()) return;
        e.preventDefault(); e.stopImmediatePropagation();
        togglePause();
      }, true);

      frame();
    }
  });
})();
