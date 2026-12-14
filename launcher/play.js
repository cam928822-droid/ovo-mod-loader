// OvO Mod Loader - play page: loads one game version in a frame and injects the mod loader into it.
(function () {
  'use strict';

  var frame = document.getElementById('frame');
  var titleEl = document.getElementById('title');
  var msg = document.getElementById('msg');
  var msgText = document.getElementById('msg-text');
  var id = new URLSearchParams(location.search).get('v');

  function say(text) { msgText.textContent = text; msg.hidden = false; }
  document.getElementById('msg-x').onclick = function () { msg.hidden = true; };

  function abs(path) { return new URL(path, location.href).href; }

  function findVersion() {
    var custom = [];
    try { custom = JSON.parse(localStorage.getItem('ovoLauncher:customVersions')) || []; } catch (e) { /* ignore */ }
    return fetch('versions.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { versions: [] }; })
      .then(function (data) {
        var all = (data.versions || []).concat(custom);
        for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
        return null;
      });
  }

  function loadModList() {
    return fetch('mods/mods.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { return (d.mods || []).map(function (m) { return /^(https?:)?\/\//.test(m) ? m : abs('mods/' + m); }); })
      .catch(function () { return []; });
  }

  function injectScript(doc, src) {
    return new Promise(function (resolve) {
      var s = doc.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(true); };
      s.onerror = function () { console.warn('[launcher] could not load', src); resolve(false); };
      (doc.head || doc.documentElement).appendChild(s);
    });
  }

  function injectLoader(version) {
    var win, doc;
    try {
      win = frame.contentWindow;
      doc = frame.contentDocument;
      if (!doc) throw new Error('no access');
    } catch (e) {
      say('This version is loaded from another website, so mods can\'t be added from here. ' +
        'Copy the game into the games/ folder instead, or use the userscript (see README).');
      return;
    }
    if (win.OvOMods) return; // already injected (e.g. the game navigated within the frame)
    win.__OVO_VERSION__ = version.id;

    var scripts = [abs('src/ovo-mods.js'), abs('src/ovo-api.js'), abs('src/fx.js'), abs('src/client.js')];
    loadModList().then(function (modUrls) {
      var chain = Promise.resolve();
      scripts.concat(modUrls).forEach(function (src) {
        chain = chain.then(function () { return injectScript(doc, src); });
      });
      return chain.then(function () {
        // Mods the player added by URL from the in-game menu.
        var extra = (win.OvOMods && win.OvOMods.extraMods) || [];
        extra.forEach(function (u) {
          win.OvOMods.loadModFromUrl(u).catch(function (e) { console.warn(e); });
        });
      });
    });
  }

  findVersion().then(function (version) {
    if (!version) {
      titleEl.textContent = 'Unknown version';
      say('No version called "' + id + '" was found. Go back and pick one from the list.');
      return;
    }
    document.title = version.name + ' · OvO Mod Loader';
    titleEl.innerHTML = '';
    titleEl.appendChild(document.createTextNode(version.name + ' '));
    var sub = document.createElement('span');
    sub.textContent = '· mods: press ` in game';
    titleEl.appendChild(sub);

    frame.addEventListener('load', function () { injectLoader(version); frame.focus(); });
    frame.src = version.path;
  });

  // --- bar buttons -----------------------------------------------------------
  document.getElementById('mods-btn').onclick = function () {
    try {
      var m = frame.contentWindow.OvOMods;
      if (m && m.client) { m.client.open(); return; }
    } catch (e) { /* cross-origin */ }
    say('The mod menu isn\'t available for this version yet.');
  };
  document.getElementById('bar-btn').onclick = function () {
    document.body.classList.add('hide-bar');
    say('Bar hidden. Move your mouse to the very top of the screen to bring it back.');
    setTimeout(function () { msg.hidden = true; }, 2500);
    frame.focus();
  };
  // The frame swallows mouse events, so a thin strip above it brings the bar back.
  document.getElementById('hot').addEventListener('mouseenter', function () {
    document.body.classList.remove('hide-bar');
  });
  document.getElementById('fs-btn').onclick = function () {
    var el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
  };
})();
