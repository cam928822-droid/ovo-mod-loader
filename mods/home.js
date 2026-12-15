// OvO Client - Home screen: a full-screen menu over the game's title screen ("Main Menu" layout).
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var TITLE = 'Main Menu';          // the game's title layout
  var LEVELS = 'Level Menu';        // the game's own level select
  var SETTINGS = 'Options Menu';    // the game's own settings screen
  var Z = 1000;                     // below the Mod Hub menu (1001) and the OvO Client (2147483640+)

  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  function clientOpen() {
    var host = document.getElementById('ovo-client-host');
    var root = host && host.shadowRoot && host.shadowRoot.querySelector('.root');
    return !!(root && root.classList.contains('open'));
  }
  function hubOpen() { return !!document.getElementById('menu-bg'); }
  /** Run fn after the game has ticked a few times: the click that pressed our button is still queued in the game and
   *  would otherwise land on whatever sits under the mouse in the layout we are about to open. */
  function later(fn) {
    var rt = O().rt(), start = rt ? rt.tickcount : 0, t0 = performance.now(), done = false;
    function go() { if (done) return; done = true; clearInterval(iv); fn(); }
    var iv = setInterval(function () { if ((rt && rt.tickcount >= start + 3 && performance.now() - t0 > 100) || performance.now() - t0 > 1500) go(); }, 30);
  }
  function page(name) {
    var c = M.client;
    if (!c) return;
    if (typeof c.openPage === 'function') c.openPage(name); else c.open();
  }

  /** Click the game's own title button (by its label var) through the canvas, so the game's own logic runs. */
  function clickGameButton(label) {
    var rt = O().rt(), cv = O().canvas();
    if (!rt || !cv || !rt.running_layout) return false;
    var hit = null;
    Object.keys(rt.types).forEach(function (k) {
      var t = rt.types[k];
      if (!t.behaviors || !t.behaviors.some(function (b) { return b.name === 'Button'; })) return;
      t.instances.forEach(function (i) {
        if (hit || !i.layer || i.layer.layout !== rt.running_layout || !i.visible) return;
        if (i.instance_vars && i.instance_vars[4] === label) hit = i;
      });
    });
    if (!hit) return false;
    var x = hit.layer.layerToCanvas(hit.x, hit.y, true), y = hit.layer.layerToCanvas(hit.x, hit.y, false);
    var r = cv.getBoundingClientRect();
    var o = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + x * r.width / cv.width, clientY: r.top + y * r.height / cv.height };
    function fire(types, buttons) {
      types.forEach(function (t) {
        var d = Object.assign({ buttons: buttons }, o);
        cv.dispatchEvent(t.indexOf('pointer') === 0 ? new PointerEvent(t, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, d)) : new MouseEvent(t, d));
      });
    }
    fire(['pointerdown', 'mousedown'], 1);
    setTimeout(function () { fire(['pointerup', 'mouseup'], 0); }, 80);
    return true;
  }

  /** The title logo drawn from the game's own texture (null if it isn't loaded yet). */
  function logoCanvas() {
    var t = O().spawnType && O().spawnType('titlelogo');
    if (!t) return null;
    var f = t.animations && t.animations[0] && t.animations[0].frames[0];
    var img = f ? f.texture_img : t.texture_img;
    if (!img || !(img.width || img.naturalWidth)) return null;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var sx = f && f.width ? f.offx || 0 : 0, sy = f && f.height ? f.offy || 0 : 0;
    var w = f && f.width ? f.width : iw, h = f && f.height ? f.height : ih;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    try { c.getContext('2d').drawImage(img, sx, sy, w, h, 0, 0, w, h); } catch (e) { return null; }
    c.style.cssText = 'display:block;width:min(420px,62vw);height:auto;margin:0 auto;filter:invert(1) drop-shadow(0 4px 18px rgba(124,92,255,.45))';
    return c;
  }

  M.register({
    id: 'home-screen', name: 'Home Screen', category: 'Misc', enabledByDefault: true,
    description: 'A big menu over the OvO title screen: Play, Levels, Skins, Maps, Map Editor, Multiplayer, Items, Mods and Settings. Turn off to get the original title screen back.',
    onEnable: function (ctx) {
      var root = null, buttons = [], sel = 0, logoHolder = null, shown = false;

      var ACC = 'linear-gradient(90deg,#7c5cff,#22d3ee)';
      var items = [
        { label: 'Play', sub: 'Continue where you left off', big: true, run: function () { later(function () { if (!clickGameButton('play')) O().goToLevel(1); }); } },
        { label: 'Levels', icon: '☰', run: function () { if (M.gameui && M.gameui.openLevels) M.gameui.openLevels(); else later(function () { O().goTo(LEVELS); }); } },
        { label: 'Skins', icon: '🎨', run: function () { page('Skins'); } },
        { label: 'Maps', icon: '🗺', run: function () { page('Maps'); } },
        { label: 'Map Editor', icon: '🛠', run: function () { if (M.maps && M.maps.editor) M.maps.editor.open(); else page('Maps'); } },
        { label: 'Multiplayer', icon: '👥', run: function () { page('Multiplayer'); } },
        { label: 'Items', icon: '🎒', run: function () { page('Items'); } },
        { label: 'Mods', icon: '⚙', run: function () { page('Home'); } },
        { label: 'Settings', icon: '🔧', run: function () { if (M.gameui && M.gameui.openOptions) M.gameui.openOptions(); else later(function () { O().goTo(SETTINGS); }); } }
      ];

      function select(i) {
        sel = (i + buttons.length) % buttons.length;
        buttons.forEach(function (b, k) { b.setAttribute('data-sel', k === sel ? '1' : '0'); b.style.outline = k === sel ? '2px solid #22d3ee' : 'none'; });
      }

      function build() {
        root = el('div', 'position:fixed;inset:0;z-index:' + Z + ';display:none;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 30%,rgba(124,92,255,.22),rgba(6,7,14,.78) 70%);-webkit-backdrop-filter:blur(10px) brightness(.55);backdrop-filter:blur(10px) brightness(.55);font:14px system-ui,sans-serif;color:#eef0fb');
        root.setAttribute('data-ovo-ui', '');
        var panel = el('div', 'width:min(520px,92vw);max-height:96vh;overflow:auto;box-sizing:border-box;padding:22px 24px 20px;border-radius:20px;background:rgba(13,15,24,.9);border:1px solid rgba(255,255,255,.1);box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 60px -20px #7c5cff');
        logoHolder = el('div', 'min-height:40px;margin-bottom:6px');
        logoHolder.appendChild(el('div', 'text-align:center;font:800 40px system-ui;letter-spacing:.08em;background:' + ACC + ';-webkit-background-clip:text;background-clip:text;color:transparent', 'OvO'));
        panel.appendChild(logoHolder);
        panel.appendChild(el('div', 'text-align:center;color:#9aa3bd;font-size:12px;margin-bottom:16px', 'OvO Client'));
        var grid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px');
        items.forEach(function (it, i) {
          var b = el('button', 'box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid rgba(255,255,255,.12);border-radius:14px;color:#fff;cursor:pointer;font:650 15px system-ui,sans-serif;padding:13px 10px;transition:transform .12s,filter .12s;' +
            (it.big ? 'grid-column:1/3;font-size:22px;padding:18px 10px;border-color:transparent;background:' + ACC : 'background:rgba(255,255,255,.07)'));
          if (it.icon) b.appendChild(el('span', '', it.icon));
          var t = el('span', '');
          t.appendChild(document.createTextNode(it.label));
          if (it.sub) t.appendChild(el('div', 'font:500 11px system-ui;opacity:.85;margin-top:2px', it.sub));
          b.appendChild(t);
          b.addEventListener('mouseenter', function () { select(i); });
          b.addEventListener('click', function (e) { e.stopPropagation(); it.run(); });
          buttons.push(b); grid.appendChild(b);
        });
        panel.appendChild(grid);
        root.appendChild(panel);
        // Keep the Mod Hub reachable (its own button hides on the title screen, behind this overlay).
        var hubLink = el('button', 'position:absolute;left:14px;top:14px;border:1px solid rgba(255,255,255,.14);background:rgba(13,15,24,.85);color:#eef0fb;border-radius:10px;padding:7px 12px;font:650 12px system-ui,sans-serif;cursor:pointer', '☰ Mod Hub');
        hubLink.title = 'Open the OvO Mod Hub menu';
        hubLink.addEventListener('click', function (e) {
          e.stopPropagation();
          var mb = document.getElementById('menu-button');
          if (mb) mb.click();
        });
        root.appendChild(hubLink);
        var stop = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'wheel', 'contextmenu', 'touchstart', 'touchend'];
        stop.forEach(function (t) { root.addEventListener(t, function (e) { e.stopPropagation(); }); });
        ctx.addElement(root);
        select(0);
      }

      function fillLogo() {
        if (!logoHolder || logoHolder.getAttribute('data-logo')) return;
        var c = logoCanvas();
        if (!c) return;
        logoHolder.textContent = '';
        logoHolder.appendChild(c);
        logoHolder.setAttribute('data-logo', '1');
      }

      function want() {
        var o = O();
        if (!o || !o.ready()) return false;
        if (o.layoutName() !== TITLE) return false;
        if (hubOpen() || clientOpen() || (M.gameui && M.gameui.isOpen && M.gameui.isOpen())) return false;
        if (M.maps && M.maps.editor && M.maps.editor.isOpen && M.maps.editor.isOpen()) return false;
        return true;
      }

      function update() {
        if (!root) return;
        var w = want();
        if (w === shown) return;
        shown = w;
        root.style.display = w ? 'flex' : 'none';
        if (w) { fillLogo(); select(sel); }
      }

      build();
      update();
      ctx.on('layoutChanged', update);
      ctx.on('tick', update);
      var iv = setInterval(update, 250);
      ctx.onCleanup(function () { clearInterval(iv); });

      ctx.listen(window, 'keydown', function (e) {
        if (!shown || (M.gameui && M.gameui.isOpen && M.gameui.isOpen())) return;
        var k = e.key;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].indexOf(k) === -1) return;
        var t = e.target;
        if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
        e.preventDefault(); e.stopPropagation();
        if (k === 'Enter' || k === ' ') { if (!e.repeat) items[sel].run(); return; }
        // Layout: item 0 spans both columns, then two columns of buttons.
        var cur = sel, n = buttons.length;
        if (k === 'ArrowLeft') cur = cur <= 1 ? 0 : (cur % 2 === 0 ? cur - 1 : cur);
        else if (k === 'ArrowRight') cur = cur === 0 ? 1 : (cur % 2 === 1 && cur + 1 < n ? cur + 1 : cur);
        else if (k === 'ArrowUp') cur = cur <= 2 ? 0 : cur - 2;
        else if (k === 'ArrowDown') cur = cur === 0 ? 1 : (cur + 2 < n ? cur + 2 : cur);
        select(cur);
      }, true);

      // Keep clicks on the overlay away from the game underneath (capture phase, before the game's own listeners).
      ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend'].forEach(function (t) {
        ctx.listen(window, t, function (e) { if (shown && root && root.contains(e.target)) e.stopPropagation(); }, true);
      });

      ctx.onCleanup(function () { root = null; buttons = []; shown = false; });
    }
  });
})();
