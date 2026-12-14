// OvO Mod Loader - launcher page (version picker)
(function () {
  'use strict';

  var CUSTOM_KEY = 'ovoLauncher:customVersions';
  var grid = document.getElementById('grid');
  var search = document.getElementById('search');
  var notice = document.getElementById('notice');
  var form = document.getElementById('add-form');
  var versions = [];

  function showNotice(html) { notice.innerHTML = html; notice.hidden = false; }

  function readCustom() {
    try { return JSON.parse(localStorage.getItem(CUSTOM_KEY)) || []; } catch (e) { return []; }
  }
  function writeCustom(list) {
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function isRemote(path) { return /^(https?:)?\/\//i.test(path); }

  // Compare "1.4.5" > "1.4" > "1.3.2"; non-numeric ids go last.
  function compareIds(a, b) {
    var pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    var na = pa.some(isNaN), nb = pb.some(isNaN);
    if (na !== nb) return na ? 1 : -1;
    if (na) return String(a).localeCompare(String(b));
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var d = (pb[i] || 0) - (pa[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  function checkInstalled(v) {
    if (isRemote(v.path)) { v.status = 'remote'; return Promise.resolve(); }
    return fetch(v.path, { method: 'HEAD', cache: 'no-store' })
      .then(function (r) { v.status = r.ok ? 'ok' : 'missing'; })
      .catch(function () { v.status = 'missing'; });
  }

  function statusText(v) {
    if (v.status === 'ok') return 'Installed';
    if (v.status === 'remote') return 'Online link';
    if (v.status === 'missing') return 'Not installed';
    return 'Checking…';
  }

  function play(v) {
    if (v.status === 'missing') {
      alert('OvO ' + v.id + ' is not installed yet.\n\nPut the game files in:\n  ' + v.path.replace(/index\.html$/, '') +
        '\n\nSee docs/ADDING-VERSIONS.md for help.');
      return;
    }
    location.href = 'play.html?v=' + encodeURIComponent(v.id);
  }

  function render() {
    var q = search.value.trim().toLowerCase();
    grid.textContent = '';
    var shown = versions.filter(function (v) {
      return !q || (v.id + ' ' + v.name + ' ' + (v.tag || '')).toLowerCase().indexOf(q) !== -1;
    });
    if (!shown.length) {
      var p = document.createElement('p');
      p.style.color = 'var(--muted)';
      p.textContent = versions.length ? 'No versions match "' + q + '".' : 'No versions listed yet. Add one with "+ Add version".';
      grid.appendChild(p);
      return;
    }
    shown.forEach(function (v) {
      var card = document.createElement('div');
      card.className = 'card' + (v.status === 'missing' ? ' missing' : '');
      card.setAttribute('role', 'link');
      card.tabIndex = 0;
      card.title = v.status === 'missing' ? 'Not installed: put the game in ' + v.path : 'Play ' + v.name;
      card.innerHTML =
        (v.tag ? '<span class="pill"></span>' : '') +
        '<div class="ver"></div><div class="nm"></div>' +
        (v.description ? '<div class="desc"></div>' : '') +
        '<div class="row"><span class="status"></span><span class="play"></span></div>';
      if (v.tag) card.querySelector('.pill').textContent = v.tag;
      card.querySelector('.ver').textContent = v.id;
      card.querySelector('.nm').textContent = v.name;
      if (v.description) card.querySelector('.desc').textContent = v.description;
      var st = card.querySelector('.status');
      st.textContent = statusText(v);
      st.className = 'status ' + (v.status || '');
      card.querySelector('.play').textContent = v.status === 'missing' ? 'Setup' : '▶ Play';

      card.addEventListener('click', function () { play(v); });
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(v); }
      });

      if (v.custom) {
        var rm = document.createElement('button');
        rm.className = 'remove';
        rm.type = 'button';
        rm.textContent = 'remove';
        rm.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!confirm('Remove ' + v.name + ' from this list? (Game files are not deleted.)')) return;
          writeCustom(readCustom().filter(function (c) { return c.id !== v.id; }));
          load();
        });
        card.appendChild(rm);
      }
      grid.appendChild(card);
    });
  }

  function load() {
    return fetch('versions.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () {
        if (location.protocol === 'file:') {
          showNotice('This page was opened straight from a file, so the browser blocks it from reading the version list. ' +
            'Start it with <b>start.bat</b> (Windows) or <code>npm start</code> instead, then open <code>http://localhost:8080</code>.');
        } else {
          showNotice('Could not read <code>versions.json</code>. Check that the file exists and is valid JSON.');
        }
        return { versions: [] };
      })
      .then(function (data) {
        var base = (data.versions || []).map(function (v) { return Object.assign({}, v); });
        var ids = base.map(function (v) { return v.id; });
        readCustom().forEach(function (c) {
          if (ids.indexOf(c.id) === -1) base.push(Object.assign({ custom: true }, c));
        });
        base.sort(function (a, b) { return compareIds(a.id, b.id); });
        versions = base;
        sessionStorage.setItem('ovoLauncher:versions', JSON.stringify(versions));
        render();
        return Promise.all(versions.map(checkInstalled)).then(render);
      });
  }

  // --- add version form ---------------------------------------------------
  document.getElementById('add-toggle').addEventListener('click', function () {
    form.hidden = !form.hidden;
    if (!form.hidden) form.elements.id.focus();
  });
  document.getElementById('add-cancel').addEventListener('click', function () { form.reset(); form.hidden = true; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var id = form.elements.id.value.trim();
    var path = form.elements.path.value.trim();
    var name = form.elements.name.value.trim() || ('OvO ' + id);
    if (versions.some(function (v) { return v.id === id; })) { alert('There is already a version with id "' + id + '".'); return; }
    var list = readCustom();
    list.push({ id: id, name: name, path: path });
    writeCustom(list);
    form.reset();
    form.hidden = true;
    load();
  });

  search.addEventListener('input', render);

  // Show the loader version in the footer.
  fetch('package.json').then(function (r) { return r.json(); }).then(function (p) {
    document.getElementById('loader-version').textContent = 'v' + p.version;
  }).catch(function () {});

  load();
})();
