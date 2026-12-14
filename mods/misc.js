// OvO Client - Misc modules
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Misc';

  M.register({
    id: 'panic', name: 'Panic Button', category: CAT, kind: 'action', keybind: 'End',
    description: 'Instantly turns every module off.',
    onRun: function () { M.disableAll(); M.notify('Panic', 'All modules turned off', 'off'); }
  });

  M.register({
    id: 'pause', name: 'Freeze Game', category: CAT, keybind: '',
    description: 'Freezes the whole game in place (time stops). Turn off to continue.',
    onEnable: function (ctx) {
      ctx.onCleanup(O().onBeforeTick(function (rt) { O().override(rt, 'timescale', 0); }));
    },
    onDisable: function () { var rt = O().rt(); if (rt) { O().unset(rt, 'timescale'); if (rt.timescale === 0) rt.timescale = 1; } }
  });

  M.register({
    id: 'fullscreen', name: 'Fullscreen', category: CAT, kind: 'action', keybind: '',
    description: 'Toggles fullscreen for the game page.',
    onRun: function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    }
  });

  M.register({
    id: 'tab-title', name: 'Tab Title', category: CAT,
    description: 'Shows your level and timer in the browser tab.',
    onEnable: function (ctx) {
      var orig = document.title, acc = 0;
      ctx.on('tick', function (dt) {
        acc += dt; if (acc < 0.2) return; acc = 0;
        var o = O(); if (!o || !o.ready()) return;
        var n = o.levelNumber();
        document.title = n !== null ? 'L' + n + ' · ' + o.levelTime().toFixed(1) + 's · OvO' : orig;
      });
      ctx.onCleanup(function () { document.title = orig; });
    }
  });

  M.register({
    id: 'hide-cursor', name: 'Hide Cursor', category: CAT,
    description: 'Hides the mouse pointer over the game.',
    onEnable: function (ctx) {
      var cv = O().canvas();
      if (!cv) return;
      var prev = cv.style.cursor;
      cv.style.cursor = 'none';
      ctx.onCleanup(function () { cv.style.cursor = prev; });
    }
  });

  M.register({
    id: 'focus-mode', name: 'Focus Mode', category: CAT,
    description: 'Hides the page around the game and stretches it to fill the window.',
    onEnable: function (ctx) {
      var st = document.createElement('style');
      st.setAttribute('data-ovo-ui', '');
      st.textContent = 'body{background:#000!important;overflow:hidden!important}body>*:not(#c2canvasdiv):not([data-ovo-ui]):not(#ovo-client-host):not(#ovo-hud-layer):not(script):not(style){visibility:hidden!important}';
      ctx.addElement(st, document.head);
      window.dispatchEvent(new Event('resize'));
      ctx.onCleanup(function () { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 0); });
    }
  });
})();
