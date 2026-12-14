/*!
 * OvO Mod Loader - mod menu
 * In-game panel for turning mods on/off and changing their settings.
 * Open/close with the ` key (top-left, under Esc) or the floating "Mods" button.
 * MIT License
 */
(function (global) {
  'use strict';

  var M = global.OvOMods;
  if (!M) { console.error('[OvOMods] menu.js needs ovo-mods.js to load first'); return; }
  if (global.__ovoModMenuLoaded) return;
  global.__ovoModMenuLoaded = true;

  var store = M._store;
  var HOTKEY = 'Backquote';

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.fab{position:fixed;right:12px;bottom:12px;z-index:2147483646;background:#151a22;color:#e9eef5;border:1px solid #2f3a4a;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer;opacity:.75;transition:opacity .15s}',
    '.fab:hover{opacity:1}',
    '.fab.hidden{display:none}',
    '.panel{position:fixed;z-index:2147483647;width:340px;max-height:min(560px,calc(100vh - 24px));display:flex;flex-direction:column;background:#11151c;color:#e9eef5;border:1px solid #2f3a4a;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.5);font-size:13px;overflow:hidden}',
    '.panel[hidden]{display:none}',
    '.head{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#18202b;cursor:move;user-select:none;border-bottom:1px solid #2f3a4a}',
    '.title{font-weight:700;font-size:14px;flex:1}',
    '.sub{color:#8b98a9;font-size:11px;font-weight:500}',
    '.x{background:none;border:0;color:#8b98a9;font-size:18px;cursor:pointer;line-height:1;padding:2px 6px;border-radius:6px}',
    '.x:hover{background:#243040;color:#fff}',
    '.search{margin:10px 12px 6px;padding:7px 10px;border-radius:8px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:13px;outline:none}',
    '.search:focus{border-color:#4a90e2}',
    '.list{overflow:auto;padding:4px 8px 8px;flex:1}',
    '.empty{color:#8b98a9;padding:16px 8px;text-align:center;line-height:1.5}',
    '.mod{border:1px solid #222b38;border-radius:10px;margin:6px 4px;background:#151b24}',
    '.row{display:flex;align-items:center;gap:10px;padding:9px 10px}',
    '.info{flex:1;min-width:0;cursor:pointer}',
    '.name{font-weight:600}',
    '.desc{color:#8b98a9;font-size:12px;margin-top:2px;line-height:1.35}',
    '.err{color:#ff8a80;font-size:12px;margin-top:3px}',
    '.switch{position:relative;width:38px;height:22px;flex:none}',
    '.switch input{opacity:0;width:0;height:0;position:absolute}',
    '.track{position:absolute;inset:0;background:#2a3442;border-radius:999px;cursor:pointer;transition:background .15s}',
    '.track:after{content:"";position:absolute;width:16px;height:16px;left:3px;top:3px;background:#fff;border-radius:50%;transition:transform .15s}',
    '.switch input:checked + .track{background:#3fb950}',
    '.switch input:checked + .track:after{transform:translateX(16px)}',
    '.switch input:focus-visible + .track{outline:2px solid #4a90e2;outline-offset:2px}',
    '.settings{border-top:1px solid #222b38;padding:8px 10px 10px;display:grid;gap:8px}',
    '.settings[hidden]{display:none}',
    '.field{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}',
    '.field label{color:#c4cdd8}',
    '.field input[type=text],.field input[type=number],.field select{width:130px;padding:5px 7px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px}',
    '.field input[type=range]{width:130px}',
    '.field input[type=color]{width:44px;height:26px;border:0;background:none;padding:0}',
    '.keybtn{width:130px;padding:5px 7px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px;cursor:pointer}',
    '.keybtn.listening{border-color:#4a90e2;color:#7cb8ff}',
    '.small{background:none;border:1px solid #2f3a4a;color:#c4cdd8;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;justify-self:start}',
    '.small:hover{background:#1e2733}',
    '.foot{border-top:1px solid #2f3a4a;padding:10px 12px;display:grid;gap:6px;background:#141a22}',
    '.addrow{display:flex;gap:6px}',
    '.addrow input{flex:1;padding:6px 8px;border-radius:6px;border:1px solid #2f3a4a;background:#0b0e13;color:#e9eef5;font-size:12px;min-width:0}',
    '.btn{background:#2563eb;border:0;color:#fff;border-radius:6px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer}',
    '.btn:hover{background:#1d4ed8}',
    '.msg{font-size:11px;color:#8b98a9;min-height:14px}',
    '.msg.bad{color:#ff8a80}',
    '.extra{display:flex;align-items:center;gap:6px;font-size:11px;color:#8b98a9}',
    '.extra span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.hint{font-size:11px;color:#6b7788}',
    'kbd{background:#222b38;border-radius:4px;padding:0 5px;font-size:11px}'
  ].join('');

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function build() {
    var host = el('div', { id: 'ovo-mod-menu-host' });
    var root = host.attachShadow({ mode: 'open' });
    root.appendChild(el('style', { text: CSS }));

    var fab = el('button', { class: 'fab', title: 'Open mod menu (` key)', text: '⚙ Mods' });
    var panel = el('div', { class: 'panel', hidden: true, role: 'dialog', 'aria-label': 'OvO mod menu' });

    var head = el('div', { class: 'head' }, [
      el('div', { class: 'title' }, ['OvO Mods ', el('span', { class: 'sub', text: 'v' + M.version + (M.game.version ? ' · OvO ' + M.game.version : '') })]),
      el('button', { class: 'x', title: 'Close', text: '×', onclick: function () { setOpen(false); } })
    ]);
    var search = el('input', { class: 'search', type: 'text', placeholder: 'Search mods…' });
    var listEl = el('div', { class: 'list' });

    var urlInput = el('input', { type: 'text', placeholder: 'Mod URL (https://…/my-mod.js)' });
    var msg = el('div', { class: 'msg' });
    var extraEl = el('div');
    var foot = el('div', { class: 'foot' }, [
      el('div', { class: 'addrow' }, [urlInput, el('button', { class: 'btn', text: 'Add', onclick: addByUrl })]),
      msg,
      extraEl,
      el('div', { class: 'hint' }, ['Press ', el('kbd', { text: '`' }), ' to open or close this menu.'])
    ]);

    panel.appendChild(head);
    panel.appendChild(search);
    panel.appendChild(listEl);
    panel.appendChild(foot);
    root.appendChild(fab);
    root.appendChild(panel);

    // --- position + dragging (remembered) -----------------------------------
    var pos = store.menu.pos || { x: 16, y: 16 };
    function applyPos() {
      var maxX = Math.max(0, global.innerWidth - 340 - 8);
      var maxY = Math.max(0, global.innerHeight - 120);
      pos.x = Math.min(Math.max(8, pos.x), maxX);
      pos.y = Math.min(Math.max(8, pos.y), maxY);
      panel.style.left = pos.x + 'px';
      panel.style.top = pos.y + 'px';
    }
    applyPos();
    global.addEventListener('resize', applyPos);
    var drag = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      drag = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', function (e) {
      if (!drag) return;
      pos.x = e.clientX - drag.dx; pos.y = e.clientY - drag.dy; applyPos();
    });
    head.addEventListener('pointerup', function () {
      if (!drag) return;
      drag = null; store.menu.pos = pos; M._save();
    });

    // --- open / close --------------------------------------------------------
    function setOpen(open) {
      panel.hidden = !open;
      fab.classList.toggle('hidden', open);
      if (open) { render(); setTimeout(function () { search.focus(); }, 0); }
      else if (root.activeElement) root.activeElement.blur();
    }
    fab.addEventListener('click', function () { setOpen(true); });

    var listeningKeyBtn = null;
    global.addEventListener('keydown', function (e) {
      if (listeningKeyBtn) return;
      if (e.code === HOTKEY && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        setOpen(panel.hidden);
      } else if (e.code === 'Escape' && !panel.hidden) {
        setOpen(false);
      }
    }, true);

    // Keep keys typed into the menu from reaching the game.
    ['keydown', 'keyup', 'keypress'].forEach(function (type) {
      panel.addEventListener(type, function (e) {
        if (e.code === HOTKEY && type === 'keydown') return;
        e.stopPropagation();
      });
    });

    search.addEventListener('input', render);

    // --- rendering -------------------------------------------------------------
    var expanded = {};

    function settingField(mod, s) {
      var value = M.getSetting(mod.id, s.key);
      var input;
      var set = function (v) { M.setSetting(mod.id, s.key, v); };
      switch (s.type) {
        case 'toggle':
          input = el('label', { class: 'switch' }, [
            el('input', { type: 'checkbox', checked: value ? 'checked' : null, onchange: function (e) { set(e.target.checked); } }),
            el('span', { class: 'track' })
          ]);
          break;
        case 'slider':
          input = el('input', { type: 'range', min: s.min, max: s.max, step: s.step || 1, value: value, title: String(value),
            oninput: function (e) { e.target.title = e.target.value; set(e.target.value); } });
          break;
        case 'number':
          input = el('input', { type: 'number', min: s.min, max: s.max, step: s.step || 'any', value: value,
            onchange: function (e) { set(e.target.value); e.target.value = M.getSetting(mod.id, s.key); } });
          break;
        case 'select':
          input = el('select', { onchange: function (e) { set(e.target.value); } },
            s.options.map(function (o) {
              var ov = typeof o === 'object' ? o.value : o;
              var ol = typeof o === 'object' ? o.label : o;
              return el('option', { value: ov, selected: String(ov) === String(value) ? 'selected' : null, text: ol });
            }));
          break;
        case 'color':
          input = el('input', { type: 'color', value: value || '#ffffff', oninput: function (e) { set(e.target.value); } });
          break;
        case 'key':
          input = el('button', { class: 'keybtn', text: value || 'None', onclick: function (e) {
            var btn = e.currentTarget;
            btn.textContent = 'Press a key…'; btn.classList.add('listening');
            listeningKeyBtn = btn;
            var handler = function (ev) {
              ev.preventDefault(); ev.stopPropagation();
              global.removeEventListener('keydown', handler, true);
              listeningKeyBtn = null;
              var code = ev.code === 'Escape' ? (value || '') : ev.code;
              set(code); btn.textContent = code || 'None'; btn.classList.remove('listening');
            };
            global.addEventListener('keydown', handler, true);
          } });
          break;
        default:
          input = el('input', { type: 'text', value: value == null ? '' : value, onchange: function (e) { set(e.target.value); } });
      }
      return el('div', { class: 'field', title: s.description }, [el('label', { text: s.label }), input]);
    }

    function render() {
      if (panel.hidden) return;
      var q = search.value.trim().toLowerCase();
      var all = M.list();
      var shown = all.filter(function (m) {
        return !q || (m.name + ' ' + m.description + ' ' + m.author).toLowerCase().indexOf(q) !== -1;
      });
      listEl.textContent = '';
      if (!all.length) {
        listEl.appendChild(el('div', { class: 'empty' }, ['No mods loaded yet.', el('br'), 'Add one by URL below, or put mod files in the ', el('kbd', { text: 'mods/' }), ' folder.']));
      } else if (!shown.length) {
        listEl.appendChild(el('div', { class: 'empty', text: 'No mods match "' + q + '".' }));
      }
      shown.forEach(function (mod) {
        var keys = Object.keys(mod.settings);
        var toggle = el('label', { class: 'switch', title: mod.enabled ? 'Turn off' : 'Turn on' }, [
          el('input', { type: 'checkbox', 'aria-label': 'Enable ' + mod.name, checked: mod.enabled ? 'checked' : null,
            onchange: function (e) { if (e.target.checked) M.enable(mod.id); else M.disable(mod.id); } }),
          el('span', { class: 'track' })
        ]);
        var info = el('div', { class: 'info', onclick: function () { expanded[mod.id] = !expanded[mod.id]; render(); } }, [
          el('div', { class: 'name', text: mod.name + (mod.version ? '  ' : '') }, mod.version ? [el('span', { class: 'sub', text: 'v' + mod.version })] : []),
          mod.description ? el('div', { class: 'desc', text: mod.description }) : null,
          mod.error ? el('div', { class: 'err', text: '⚠ ' + mod.error }) : null,
          keys.length ? el('div', { class: 'desc', text: (expanded[mod.id] ? '▾ ' : '▸ ') + keys.length + ' setting' + (keys.length > 1 ? 's' : '') }) : null
        ]);
        var box = el('div', { class: 'mod' }, [el('div', { class: 'row' }, [info, toggle])]);
        if (keys.length) {
          var settings = el('div', { class: 'settings', hidden: expanded[mod.id] ? null : true },
            keys.map(function (k) { return settingField(mod, mod.settings[k]); }));
          settings.appendChild(el('button', { class: 'small', text: 'Reset to defaults', onclick: function () { M.resetSettings(mod.id); render(); } }));
          box.appendChild(settings);
        }
        listEl.appendChild(box);
      });

      extraEl.textContent = '';
      M.extraMods.forEach(function (url) {
        extraEl.appendChild(el('div', { class: 'extra' }, [
          el('span', { text: url, title: url }),
          el('button', { class: 'small', text: 'Remove', title: 'Stop loading this mod (takes effect after reload)',
            onclick: function () { M.forgetModUrl(url); setMsg('Removed. Reload the game to unload it.'); render(); } })
        ]));
      });
    }

    function setMsg(text, bad) { msg.textContent = text; msg.className = 'msg' + (bad ? ' bad' : ''); }

    function addByUrl() {
      var url = urlInput.value.trim();
      if (!url) return;
      if (!/^(https?:)?\/\//i.test(url) && !/^[\w./-]+\.js$/i.test(url)) { setMsg('That does not look like a .js link.', true); return; }
      if (M.extraMods.indexOf(url) !== -1) { setMsg('That mod is already added.', true); return; }
      setMsg('Loading…');
      M.loadModFromUrl(url, { remember: true }).then(function () {
        urlInput.value = ''; setMsg('Added! It will load every time.'); render();
      }, function (err) { setMsg(err.message, true); });
    }
    urlInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') addByUrl(); });

    M.on('modRegistered', render);
    M.on('modChanged', render);

    (document.body || document.documentElement).appendChild(host);
    M.menu = { open: function () { setOpen(true); }, close: function () { setOpen(false); }, render: render };
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})(window);
