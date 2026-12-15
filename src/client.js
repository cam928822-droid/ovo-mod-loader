/*!
 * OvO Mod Loader - "OvO Client" GUI
 * Category sidebar, module grid, per-module keybinds and settings, theme
 * settings, HUD editor and toasts. Hides the host site's own mod menu.
 * Open/close with ` (changeable in Client Settings).
 * MIT License
 */
(function (global) {
  'use strict';

  var M = global.OvOMods;
  if (!M) { console.error('[OvOMods] client.js needs ovo-mods.js first'); return; }
  if (global.__ovoClientLoaded) return;
  global.__ovoClientLoaded = true;

  var store = M._store;
  var CATEGORIES = ['Movement', 'Player', 'World', 'Render', 'HUD', 'Skins', 'Glitch', 'Fun', 'Effects', 'Challenges', 'Maps', 'Misc'];
  var ICONS = {
    Movement: '<path d="M13 4l7 8-7 8M4 12h15"/>',
    Player: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c1.2-4 4-6 7-6s5.8 2 7 6"/>',
    World: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5S14.6 18.1 12 20.5M12 3.5C9.4 5.9 8.2 8.7 8.2 12s1.2 6.1 3.8 8.5"/>',
    Render: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    HUD: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>',
    Misc: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
    Glitch: '<path d="M4 7h6M14 7h6M4 12h3M10 12h10M4 17h9M16 17h4"/>',
    Fun: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>',
    Effects: '<path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/>',
    Challenges: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3"/>',
    Maps: '<path d="M12 3l7 18H5zM9.5 14h5M8 18h8"/>',
    Skins: '<path d="M8 3l-5 4 3 4 2-1v11h8V10l2 1 3-4-5-4c-.6 1.7-2.1 2.8-4 2.8S8.6 4.7 8 3z"/>',
    Favorites: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    Recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    Keybinds: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
    Settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    HUDEdit: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    Search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    Close: '<path d="M6 6l12 12M18 6L6 18"/>',
    Bolt: '<path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12z"/>'
  };
  function icon(name, size) {
    return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  var CHANGELOG = [
    'Skins page: equip any OvO skin, mix parts from different skins, and add hats, accessories, a cape and an outline.',
    'Custom skins and custom maps can be shared with a simple OVOSKIN- / OVOMAP- code.',
    'Map editor: build your own maps with platforms, spikes, checkpoints, gems, start and goal, then test-play them.',
    'Favorites (click ☆ on any module), Recent, and a full Keybinds page with clash warnings.',
    'Profiles: save and switch whole setups. Turn every module in a category off in one click.',
    'Fixed: sliders, text boxes and mouse-wheel scrolling in the menu.'
  ];
  var DEFAULTS = {
    accent: '#7c5cff', accent2: '#22d3ee', menuKey: 'Backquote', guiScale: 1, blur: true, dim: 0.5,
    animations: true, toasts: true, toastPos: 'bottom-right', hudScale: 1, hudOpacity: 0.62, hudRadius: 10,
    // Keep OvO Mod Hub's own menu visible when we were added as one of its custom mods,
    // so you can still open its custom mods tab.
    hideSiteMenu: !global.__OVO_CUSTOM_MOD__, cardStyle: 'grid'
  };
  function cfg(k) { return store.client.hasOwnProperty(k) ? store.client[k] : DEFAULTS[k]; }
  function setCfg(k, v) { store.client[k] = v; M._save(); applyTheme(); }

  function keyName(code) {
    if (!code) return 'None';
    return String(code).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, '↑').replace('↑Up', '↑').replace('↑Down', '↓').replace('↑Left', '←').replace('↑Right', '→')
      .replace('Backquote', '`').replace('ShiftLeft', 'LShift').replace('ShiftRight', 'RShift').replace('ControlLeft', 'LCtrl').replace('ControlRight', 'RCtrl')
      .replace('AltLeft', 'LAlt').replace('AltRight', 'RAlt').replace('BracketLeft', '[').replace('BracketRight', ']').replace('Semicolon', ';').replace('Quote', "'")
      .replace('Comma', ',').replace('Period', '.').replace('Slash', '/').replace('Backslash', '\\').replace('Minus', '-').replace('Equal', '=').replace('Numpad', 'Num ');
  }

  // ---------------------------------------------------------------------------
  // Styles
  // ---------------------------------------------------------------------------
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:"Segoe UI Variable","Segoe UI",system-ui,-apple-system,Roboto,sans-serif}',
    '.root{--a:#7c5cff;--a2:#22d3ee;--bg:rgba(13,15,24,.86);--panel:rgba(255,255,255,.035);--panel2:rgba(255,255,255,.06);--line:rgba(255,255,255,.08);--text:#eef0fb;--muted:#9aa3bd;--dim:#69708a;--scale:1;color:var(--text);font-size:13px}',
    '.backdrop{position:fixed;inset:0;z-index:2147483640;background:rgba(5,6,12,var(--dimv,.5));opacity:0;pointer-events:none;transition:opacity .22s ease}',
    '.root.blur .backdrop{backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}',
    '.root.open .backdrop{opacity:1;pointer-events:auto}',
    '.win{position:fixed;left:50%;top:50%;z-index:2147483641;width:min(1080px,calc(100vw - 32px));height:min(680px,calc(100vh - 32px));display:grid;grid-template-columns:218px 1fr;border-radius:18px;overflow:hidden;background:var(--bg);border:1px solid var(--line);box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.02) inset,0 0 60px -20px var(--a);transform:translate(-50%,-50%) scale(calc(var(--scale)*.96));opacity:0;pointer-events:none;transition:transform .24s cubic-bezier(.2,.8,.2,1),opacity .2s ease}',
    '.root.blur .win{backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%)}',
    '.root.open .win{opacity:1;pointer-events:auto;transform:translate(-50%,-50%) scale(var(--scale))}',
    '.root.noanim *{transition:none!important;animation:none!important}',
    '.win:before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--a),var(--a2));opacity:.9}',
    /* sidebar */
    '.side{display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;padding:16px 12px;background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.01));border-right:1px solid var(--line);min-height:0}',
    '.brand{display:flex;align-items:center;gap:10px;padding:2px 8px 12px;flex:none}',
    '.logo{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:linear-gradient(135deg,var(--a),var(--a2));color:#fff;font-weight:900;font-size:13px;letter-spacing:-.5px;box-shadow:0 6px 20px -6px var(--a)}',
    '.brand b{display:block;font-size:15px;letter-spacing:.02em;background:linear-gradient(90deg,#fff,#c9cdf5);-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.brand small{display:block;color:var(--dim);font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}',
    '.navlbl{color:var(--dim);font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;padding:8px 10px 4px;flex:none}',
    '.nav{display:flex;align-items:center;gap:11px;width:100%;border:0;background:none;color:var(--muted);padding:7px 10px;flex:none;border-radius:10px;font-size:13.5px;font-weight:600;cursor:pointer;text-align:left;position:relative;transition:background .15s,color .15s}',
    '.nav:hover{background:var(--panel2);color:var(--text)}',
    '.nav.on{background:linear-gradient(90deg,color-mix(in srgb,var(--a) 26%,transparent),transparent);color:#fff}',
    '.nav.on:before{content:"";position:absolute;left:-12px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--a);box-shadow:0 0 12px var(--a)}',
    '.nav .cnt{margin-left:auto;font-size:11px;color:var(--dim);font-weight:700;background:var(--panel);border-radius:999px;padding:1px 7px;min-width:22px;text-align:center}',
    '.nav.on .cnt{color:#fff;background:color-mix(in srgb,var(--a) 45%,transparent)}',
    '.side .grow{flex:1;min-height:8px}',
    '.foot{color:var(--dim);font-size:11px;padding:10px 10px 0;line-height:1.5}',
    /* main */
    '.main{display:flex;flex-direction:column;min-width:0;min-height:0}',
    '.top{display:flex;align-items:center;gap:10px;padding:16px 18px 12px}',
    '.top h2{margin:0;font-size:19px;font-weight:750;letter-spacing:-.01em;flex:none}',
    '.top .sub{color:var(--dim);font-size:12px;font-weight:600}',
    '.search{display:flex;align-items:center;gap:8px;margin-left:auto;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:0 10px;color:var(--dim);width:min(280px,40%);transition:border-color .15s,background .15s}',
    '.search:focus-within{border-color:color-mix(in srgb,var(--a) 70%,transparent);background:var(--panel2)}',
    '.search input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--text);font-size:13px;padding:8px 0}',
    '.chip{border:1px solid var(--line);background:var(--panel);color:var(--muted);border-radius:999px;padding:6px 11px;font-size:12px;font-weight:650;cursor:pointer;white-space:nowrap}',
    '.chip.on{border-color:transparent;background:color-mix(in srgb,var(--a) 30%,transparent);color:#fff}',
    '.iconbtn{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--muted);cursor:pointer;flex:none}',
    '.iconbtn:hover{color:#fff;background:var(--panel2)}',
    '.body{flex:1;display:grid;grid-template-columns:1fr 0px;min-height:0;transition:grid-template-columns .25s cubic-bezier(.2,.8,.2,1)}',
    '.body.detail{grid-template-columns:1fr 330px}',
    '.grid{overflow:auto;padding:4px 18px 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));grid-auto-rows:max-content;gap:10px;align-content:start}',
    '.grid.list{grid-template-columns:1fr}',
    '.grid::-webkit-scrollbar,.detail-pane::-webkit-scrollbar,.page::-webkit-scrollbar{width:8px}',
    '.grid::-webkit-scrollbar-thumb,.detail-pane::-webkit-scrollbar-thumb,.page::-webkit-scrollbar-thumb{background:rgba(255,255,255,.1);border-radius:8px}',
    '.card{position:relative;display:flex;flex-direction:column;gap:6px;padding:13px 13px 11px;border-radius:13px;background:var(--panel);border:1px solid var(--line);cursor:pointer;transition:transform .15s,background .15s,border-color .15s,box-shadow .15s;min-height:96px;outline:none}',
    '.card:hover,.card:focus-visible{background:var(--panel2);transform:translateY(-1px);border-color:rgba(255,255,255,.14)}',
    '.card.sel{border-color:color-mix(in srgb,var(--a) 70%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--a) 40%,transparent) inset}',
    '.card.en{background:linear-gradient(160deg,color-mix(in srgb,var(--a) 20%,transparent),color-mix(in srgb,var(--a2) 6%,transparent) 70%);border-color:color-mix(in srgb,var(--a) 45%,transparent)}',
    '.card .hd{display:flex;align-items:center;gap:8px}',
    '.card .nm{font-weight:700;font-size:13.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.card .ds{flex:none;color:var(--muted);font-size:12px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.card .hd,.card .ft{flex:none}',
    '.card .ft{display:flex;align-items:center;gap:6px;margin-top:auto;padding-top:2px}',
    '.kbd{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;font-weight:700;color:var(--muted);background:rgba(255,255,255,.06);border:1px solid var(--line);border-bottom-width:2px;border-radius:6px;padding:1px 6px}',
    '.tag{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--dim)}',
    '.tag.act{color:var(--a2)}',
    '.err{color:#ff8f8f;font-size:11.5px}',
    '.sw{position:relative;width:38px;height:22px;flex:none;border-radius:999px;background:rgba(255,255,255,.12);border:0;cursor:pointer;transition:background .18s;padding:0}',
    '.sw:after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.4);transition:transform .2s cubic-bezier(.3,1.4,.5,1)}',
    '.sw.on{background:linear-gradient(90deg,var(--a),var(--a2))}',
    '.sw.on:after{transform:translateX(16px)}',
    '.sw:focus-visible{outline:2px solid var(--a2);outline-offset:2px}',
    '.run{border:0;border-radius:8px;padding:5px 12px;font-size:12px;font-weight:750;color:#fff;background:linear-gradient(90deg,var(--a),var(--a2));cursor:pointer;flex:none;box-shadow:0 4px 14px -6px var(--a)}',
    '.run:active{transform:scale(.96)}',
    '.empty{grid-column:1/-1;color:var(--muted);text-align:center;padding:50px 10px;line-height:1.6}',
    /* detail pane */
    '.detail-pane{overflow:auto;border-left:1px solid var(--line);background:rgba(255,255,255,.02);min-width:0}',
    '.dp{padding:16px 16px 22px;display:grid;gap:14px}',
    '.dp-hd{display:flex;align-items:flex-start;gap:10px}',
    '.dp-hd h3{margin:0;font-size:16px;font-weight:750}',
    '.dp-hd p{margin:4px 0 0;color:var(--muted);font-size:12.5px;line-height:1.45}',
    '.sect{display:grid;gap:10px;padding:12px;border-radius:12px;background:var(--panel);border:1px solid var(--line)}',
    '.sect h4{margin:0;font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}',
    '.row{display:flex;align-items:center;gap:10px;min-height:28px}',
    '.row .lb{flex:1;min-width:0;color:#d9ddf0;font-size:12.5px;font-weight:550}',
    '.row .lb small{display:block;color:var(--dim);font-weight:500;font-size:11px;margin-top:1px}',
    '.col{display:grid;gap:6px}',
    '.col .top2{display:flex;align-items:center;justify-content:space-between;color:#d9ddf0;font-size:12.5px;font-weight:550}',
    '.val{font-family:ui-monospace,Consolas,monospace;font-size:11.5px;color:#fff;background:rgba(255,255,255,.07);border-radius:6px;padding:1px 7px}',
    'input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:999px;background:linear-gradient(90deg,var(--a) 0,var(--a2) var(--p,50%),rgba(255,255,255,.1) var(--p,50%));outline:none;cursor:pointer}',
    'input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 35%,transparent),0 2px 6px rgba(0,0,0,.4)}',
    'input[type=range]::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--a) 35%,transparent)}',
    '.seg{display:flex;background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:9px;padding:2px;gap:2px;flex-wrap:wrap}',
    '.seg button{flex:1;border:0;background:none;color:var(--muted);font-size:11.5px;font-weight:700;padding:5px 8px;border-radius:7px;cursor:pointer;white-space:nowrap}',
    '.seg button.on{background:linear-gradient(90deg,var(--a),color-mix(in srgb,var(--a2) 60%,var(--a)));color:#fff}',
    '.inp,select.inp{width:150px;background:rgba(0,0,0,.25);border:1px solid var(--line);color:var(--text);border-radius:8px;padding:6px 8px;font-size:12px;outline:none}',
    '.inp:focus{border-color:var(--a)}',
    '.color{display:flex;align-items:center;gap:8px}',
    '.color input{width:34px;height:26px;border:1px solid var(--line);border-radius:8px;background:none;padding:2px;cursor:pointer}',
    '.color code{font-size:11px;color:var(--muted)}',
    '.keybtn{min-width:86px;border:1px solid var(--line);background:rgba(0,0,0,.25);color:var(--text);border-radius:8px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:ui-monospace,Consolas,monospace}',
    '.keybtn.listen{border-color:var(--a2);color:var(--a2);box-shadow:0 0 0 3px color-mix(in srgb,var(--a2) 25%,transparent)}',
    '.btn{border:1px solid var(--line);background:var(--panel2);color:var(--text);border-radius:9px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer}',
    '.btn:hover{border-color:rgba(255,255,255,.2)}',
    '.btn.pri{border:0;background:linear-gradient(90deg,var(--a),var(--a2));color:#fff}',
    '.btn.bad{color:#ffb4b4}',
    '.btns{display:flex;gap:8px;flex-wrap:wrap}',
    '.hint{color:var(--dim);font-size:11.5px;line-height:1.5}',
    /* settings page */
    '.page{overflow:auto;padding:4px 18px 22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-content:start}',
    'textarea.inp{width:100%;height:70px;resize:vertical;font-family:ui-monospace,Consolas,monospace;font-size:11px}',
    /* hud editor bar + toasts + fab */
    '.editbar{position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483645;display:none;align-items:center;gap:12px;padding:8px 10px 8px 16px;border-radius:12px;background:var(--bg);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.5);color:var(--text);font-weight:650}',
    '.editbar.show{display:flex}',
    '.toasts{position:fixed;z-index:2147483646;display:flex;flex-direction:column;gap:8px;pointer-events:none;width:270px}',
    '.toasts.bottom-right{right:16px;bottom:16px}',
    '.toasts.top-right{right:16px;top:16px;flex-direction:column-reverse}',
    '.toasts.bottom-left{left:16px;bottom:16px}',
    '.toasts.top-left{left:16px;top:16px;flex-direction:column-reverse}',
    '.toast{position:relative;overflow:hidden;display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--bg);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.45);animation:tin .28s cubic-bezier(.2,.8,.2,1)}',
    '.root.blur .toast{backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}',
    '.toast .dot{width:9px;height:9px;border-radius:50%;flex:none;background:var(--dim)}',
    '.toast.on .dot{background:#3ee08f;box-shadow:0 0 10px #3ee08f}',
    '.toast.off .dot{background:#ff6b6b;box-shadow:0 0 10px #ff6b6b}',
    '.toast.info .dot{background:var(--a2);box-shadow:0 0 10px var(--a2)}',
    '.toast.error .dot{background:#ff6b6b}',
    '.toast b{display:block;font-size:12.5px}',
    '.toast span{display:block;color:var(--muted);font-size:11.5px;margin-top:1px}',
    '.toast i{position:absolute;left:0;bottom:0;height:2px;background:linear-gradient(90deg,var(--a),var(--a2));animation:tbar 2.4s linear forwards}',
    '.toast.out{animation:tout .25s ease forwards}',
    '@keyframes tin{from{opacity:0;transform:translateX(30px)}to{opacity:1;transform:none}}',
    '@keyframes tout{to{opacity:0;transform:translateX(30px)}}',
    '@keyframes tbar{from{width:100%}to{width:0}}',
    '.fab{position:fixed;right:14px;bottom:14px;z-index:2147483630;display:flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--bg);color:var(--text);border-radius:999px;padding:7px 13px 7px 9px;font-size:12px;font-weight:750;cursor:pointer;opacity:.55;transition:opacity .15s}',
    '.fab:hover{opacity:1}',
    '.fab .k{color:var(--dim);font-weight:600}',
    '.root.open .fab,.root.hidefab .fab{display:none}',
    '.star{border:0;background:none;color:var(--dim);font-size:16px;line-height:1;cursor:pointer;padding:2px 3px;border-radius:6px;flex:none}',
    '.star:hover{color:#ffd166}',
    '.star.on{color:#ffd166;text-shadow:0 0 10px rgba(255,209,102,.6)}',
    '.extra-wide{grid-column:1/-1;display:grid;gap:10px}',
    '.kbtable{display:grid;gap:4px}',
    '.kbrow{display:grid;grid-template-columns:1fr 110px 130px 28px;gap:8px;align-items:center;padding:6px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}',
    '.kbrow.conflict{border-color:#ff6b6b;background:rgba(255,107,107,.08)}',
    '.kbrow.game{border-color:#ffd166}',
    '.kbrow .nm2{font-weight:650;font-size:12.5px}',
    '.kbrow .nm2 small{display:block;color:var(--dim);font-weight:500;font-size:11px}',
    '.kbcat{color:var(--dim);font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:10px 4px 2px}',
    '.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}',
    '.tile{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 6px;border-radius:12px;background:var(--panel);border:1px solid var(--line);cursor:pointer;color:var(--text);font-size:11.5px;font-weight:650;text-align:center}',
    '.tile:hover{background:var(--panel2);border-color:rgba(255,255,255,.18)}',
    '.tile.on{border-color:var(--a);box-shadow:0 0 0 1px var(--a) inset;background:color-mix(in srgb,var(--a) 18%,transparent)}',
    '.tile canvas{width:56px;height:56px;image-rendering:pixelated}',
    '.listrow{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}',
    '.listrow .grow{flex:1;min-width:0}',
    '.listrow b{display:block;font-size:13px}',
    '.listrow small{color:var(--dim);font-size:11px}'
  ].join('\n');

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  // ---------------------------------------------------------------------------
  // Build
  // ---------------------------------------------------------------------------
  var host, root, win, gridEl, bodyEl, detailEl, titleEl, subEl, searchInput, navEls = {}, toastsEl, editbar, fab, siteStyle;
  var state = {
    open: false,
    page: store.menu.page || 'Movement', // a category, "Settings", or "All"
    selected: null,
    query: '',
    enabledOnly: false
  };

  function build() {
    host = h('div', { id: 'ovo-client-host', 'data-ovo-ui': '' });
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(h('style', { text: CSS }));
    root = h('div', { class: 'root' });
    shadow.appendChild(root);

    var backdrop = h('div', { class: 'backdrop', onclick: function () { setOpen(false); } });

    // sidebar
    var side = h('div', { class: 'side' });
    side.appendChild(h('div', { class: 'brand' }, [
      h('div', { class: 'logo', text: 'OvO' }),
      h('div', null, [h('b', { text: 'OvO Client' }), h('small', { text: 'Mod Loader ' + M.version })])
    ]));
    side.appendChild(h('div', { class: 'navlbl', text: 'Modules' }));
    ['All', 'Favorites', 'Recent'].concat(CATEGORIES).forEach(function (c) {
      var b = h('button', { class: 'nav', onclick: function () { go(c); } });
      b.innerHTML = icon(c === 'All' ? 'Bolt' : c) + '<span>' + c + '</span><span class="cnt"></span>';
      navEls[c] = b;
      side.appendChild(b);
    });
    side.appendChild(h('div', { class: 'grow' }));
    side.appendChild(h('div', { class: 'navlbl', text: 'Client' }));
    var kbBtn = h('button', { class: 'nav', onclick: function () { go('Keybinds'); } });
    kbBtn.innerHTML = icon('Keybinds') + '<span>Keybinds</span>';
    navEls.Keybinds = kbBtn;
    side.appendChild(kbBtn);
    var hudBtn = h('button', { class: 'nav', onclick: function () { startHudEdit(); } });
    hudBtn.innerHTML = icon('HUDEdit') + '<span>Edit HUD layout</span>';
    side.appendChild(hudBtn);
    var setBtn = h('button', { class: 'nav', onclick: function () { go('Settings'); } });
    setBtn.innerHTML = icon('Settings') + '<span>Client Settings</span>';
    navEls.Settings = setBtn;
    side.appendChild(setBtn);
    side.appendChild(h('div', { class: 'foot', html: 'Press <b>' + keyName(cfg('menuKey')) + '</b> to open/close.<br>Not affiliated with Dedra Games.' }));

    // main
    var main = h('div', { class: 'main' });
    titleEl = h('h2');
    subEl = h('span', { class: 'sub' });
    var searchWrap = h('label', { class: 'search' });
    searchWrap.innerHTML = icon('Search', 16);
    searchInput = h('input', { type: 'text', placeholder: 'Search modules…  (Ctrl+F)', oninput: function () { state.query = searchInput.value.trim().toLowerCase(); if (state.query && state.page === 'Settings') state.page = 'All'; render(); } });
    searchWrap.appendChild(searchInput);
    var enChip = h('button', { class: 'chip', text: 'Enabled', title: 'Only show enabled modules', onclick: function () { state.enabledOnly = !state.enabledOnly; enChip.classList.toggle('on', state.enabledOnly); render(); } });
    var layoutChip = h('button', { class: 'chip', text: cfg('cardStyle') === 'list' ? 'List' : 'Grid', title: 'Switch between grid and list', onclick: function () { setCfg('cardStyle', cfg('cardStyle') === 'list' ? 'grid' : 'list'); layoutChip.textContent = cfg('cardStyle') === 'list' ? 'List' : 'Grid'; render(); } });
    var closeBtn = h('button', { class: 'iconbtn', title: 'Close', onclick: function () { setOpen(false); } });
    closeBtn.innerHTML = icon('Close', 16);
    main.appendChild(h('div', { class: 'top' }, [h('div', null, [titleEl, subEl]), searchWrap, enChip, layoutChip, closeBtn]));
    bodyEl = h('div', { class: 'body' });
    gridEl = h('div', { class: 'grid' });
    detailEl = h('div', { class: 'detail-pane' });
    bodyEl.appendChild(gridEl);
    bodyEl.appendChild(detailEl);
    main.appendChild(bodyEl);

    win = h('div', { class: 'win', role: 'dialog', 'aria-label': 'OvO Client' }, [side, main]);

    toastsEl = h('div', { class: 'toasts' });
    editbar = h('div', { class: 'editbar' }, [
      h('span', { text: 'Drag HUD elements to move them' }),
      h('button', { class: 'btn', text: 'Reset positions', onclick: function () { store.hud = {}; M._save(); reloadHud(); } }),
      h('button', { class: 'btn pri', text: 'Done', onclick: stopHudEdit })
    ]);
    fab = h('button', { class: 'fab', onclick: function () { setOpen(true); } });
    fab.innerHTML = '<span class="logo" style="width:20px;height:20px;border-radius:6px;font-size:8px">OvO</span>Client <span class="k">' + keyName(cfg('menuKey')) + '</span>';

    root.appendChild(backdrop);
    root.appendChild(win);
    root.appendChild(toastsEl);
    root.appendChild(editbar);
    root.appendChild(fab);

    // The game (and OvO Mod Hub) cancel mouse-down and wheel events on the whole page,
    // which stops sliders, text boxes and scrolling from working. Keep those events
    // inside the menu so the page never sees them.
    ['wheel', 'mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(function (t) {
      root.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true });
    });

    // Keep keys typed in the GUI away from the game.
    ['keydown', 'keyup', 'keypress'].forEach(function (t) {
      win.addEventListener(t, function (e) { e.stopPropagation(); });
    });

    (document.body || document.documentElement).appendChild(host);
    applyTheme();
    go(state.page, true);
  }

  function applyTheme() {
    if (!root) return;
    root.style.setProperty('--a', cfg('accent'));
    root.style.setProperty('--a2', cfg('accent2'));
    root.style.setProperty('--scale', cfg('guiScale'));
    root.style.setProperty('--dimv', cfg('dim'));
    root.classList.toggle('blur', !!cfg('blur'));
    root.classList.toggle('noanim', !cfg('animations'));
    toastsEl.className = 'toasts ' + cfg('toastPos');
    var hud = M.hudLayer();
    hud.style.setProperty('--ovo-accent', cfg('accent'));
    hud.style.setProperty('--ovo-accent2', cfg('accent2'));
    hud.style.setProperty('--ovo-hud-scale', cfg('hudScale'));
    hud.style.setProperty('--ovo-hud-bg', 'rgba(12,14,22,' + cfg('hudOpacity') + ')');
    hud.style.setProperty('--ovo-hud-radius', cfg('hudRadius') + 'px');
    if (fab) fab.querySelector('.k').textContent = keyName(cfg('menuKey'));
    var foot = root.querySelector('.foot b');
    if (foot) foot.textContent = keyName(cfg('menuKey'));
    // Hide the host site's own mod menu (OvO Mod Hub etc.).
    if (!siteStyle) { siteStyle = document.createElement('style'); siteStyle.setAttribute('data-ovo-ui', ''); (document.head || document.documentElement).appendChild(siteStyle); }
    siteStyle.textContent = cfg('hideSiteMenu')
      ? '#menu-button,#cheat-indicator,#banner-container,#modloader-menu,#modloader-container,.modloader-menu{display:none!important}'
      : '';
  }

  // ---------------------------------------------------------------------------
  // Open / close / navigation
  // ---------------------------------------------------------------------------
  function setOpen(open) {
    state.open = open;
    root.classList.toggle('open', open);
    M.pauseKeybinds(open);
    if (open) { render(); setTimeout(function () { if (!state.selected) searchInput.focus(); }, 60); }
    else if (host.shadowRoot.activeElement) host.shadowRoot.activeElement.blur();
  }

  function go(page, silent) {
    state.page = page;
    store.menu.page = page; M._save();
    if (page !== 'Settings' && state.selected) {
      var sel = M.get(state.selected);
      if (!sel || (page !== 'All' && sel.category !== page)) state.selected = null;
    }
    if (page === 'Settings') state.selected = null;
    if (!silent) { searchInput.value = ''; state.query = ''; }
    Object.keys(navEls).forEach(function (k) { navEls[k].classList.toggle('on', k === page); });
    render();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function favs() { store.favorites = store.favorites || {}; return store.favorites; }
  function recent() { store.recent = store.recent || []; return store.recent; }
  function modsFor(page) {
    var all = M.list();
    if (page === 'Recent') {
      var byId = {}; all.forEach(function (m) { byId[m.id] = m; });
      all = recent().map(function (id) { return byId[id]; }).filter(Boolean);
    }
    return all.filter(function (m) {
      if (page === 'Favorites') { if (!favs()[m.id]) return false; }
      else if (page !== 'All' && page !== 'Recent' && page !== 'Settings' && m.category !== page) return false;
      if (state.enabledOnly && !m.enabled) return false;
      if (state.query) {
        var hay = (m.name + ' ' + m.description + ' ' + m.category).toLowerCase();
        return hay.indexOf(state.query) !== -1;
      }
      return true;
    });
  }

  function updateCounts() {
    var all = M.list();
    ['All', 'Favorites', 'Recent'].concat(CATEGORIES).forEach(function (c) {
      var list = c === 'All' ? all : c === 'Favorites' ? all.filter(function (m) { return favs()[m.id]; }) : c === 'Recent' ? recent() : all.filter(function (m) { return m.category === c; });
      var on = list.filter(function (m) { return m.enabled; }).length;
      var el = navEls[c] && navEls[c].querySelector('.cnt');
      if (el) el.textContent = c === 'Recent' ? (list.length ? String(list.length) : '') : (on ? on + '/' + list.length : String(list.length));
    });
  }

  function render() {
    if (!root) return;
    updateCounts();
    if (!state.open) return;
    if (state.page === 'Settings') return renderSettings();
    if (state.page === 'Keybinds') return renderKeybinds();
    titleEl.textContent = state.query ? 'Search' : state.page;
    var list = modsFor(state.query ? 'All' : state.page);
    subEl.textContent = '  ' + list.length + ' module' + (list.length === 1 ? '' : 's');
    var onHere = list.filter(function (m) { return m.enabled; });
    if (onHere.length && !state.query) {
      subEl.appendChild(h('button', { class: 'chip', style: 'margin-left:10px;padding:2px 9px;font-size:11px', text: 'Turn all ' + onHere.length + ' off', onclick: function () { onHere.forEach(function (m) { M.disable(m.id, { silent: true }); }); M.notify(state.page, 'Turned ' + onHere.length + ' off', 'off'); render(); } }));
    }
    gridEl.className = 'grid' + (cfg('cardStyle') === 'list' ? ' list' : '');
    bodyEl.firstChild !== gridEl && bodyEl.replaceChild(gridEl, bodyEl.firstChild);
    gridEl.textContent = '';
    if (!state.query && extras[state.page]) {
      extras[state.page].forEach(function (fn) {
        var box = h('div', { class: 'extra-wide' });
        try { fn(box, ui); } catch (e) { console.error('[OvO Client] page panel failed', e); }
        gridEl.appendChild(box);
      });
    }
    if (!list.length) {
      var emptyText = state.query ? 'No modules match “' + escapeHtml(state.query) + '”.' : state.enabledOnly ? 'Nothing enabled here yet.' :
        state.page === 'Favorites' ? 'No favorites yet.<br>Click the ☆ on any module to pin it here.' : state.page === 'Recent' ? 'Modules you turn on or run show up here.' : 'No modules in this category.';
      gridEl.appendChild(h('div', { class: 'empty', html: emptyText }));
    }
    list.forEach(function (m) { gridEl.appendChild(card(m)); });
    renderDetail();
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function card(m) {
    var c = h('div', { class: 'card' + (m.enabled ? ' en' : '') + (state.selected === m.id ? ' sel' : ''), tabindex: '0', 'data-id': m.id });
    var control;
    if (m.kind === 'action') {
      control = h('button', { class: 'run', text: 'Run', onclick: function (e) { e.stopPropagation(); M.run(m.id); } });
    } else {
      control = h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', 'aria-label': 'Toggle ' + m.name,
        onclick: function (e) { e.stopPropagation(); M.toggle(m.id); } });
    }
    var star = h('button', { class: 'star' + (favs()[m.id] ? ' on' : ''), title: favs()[m.id] ? 'Remove from favorites' : 'Add to favorites', text: favs()[m.id] ? '★' : '☆',
      onclick: function (e) { e.stopPropagation(); toggleFav(m.id); } });
    c.appendChild(h('div', { class: 'hd' }, [h('div', { class: 'nm', text: m.name }), star, control]));
    c.appendChild(h('div', { class: 'ds', text: m.description }));
    var ft = h('div', { class: 'ft' });
    if (m.keybind) ft.appendChild(h('span', { class: 'kbd', text: keyName(m.keybind) + (m.bindMode === 'hold' ? ' (hold)' : '') }));
    if (m.kind === 'action') ft.appendChild(h('span', { class: 'tag act', text: 'Action' }));
    var nset = Object.keys(m.settings).length;
    if (nset) ft.appendChild(h('span', { class: 'tag', text: nset + ' setting' + (nset > 1 ? 's' : '') }));
    if (state.page === 'All' || state.query) ft.appendChild(h('span', { class: 'tag', style: 'margin-left:auto', text: m.category }));
    c.appendChild(ft);
    if (m.error) c.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));
    c.addEventListener('click', function () { select(m.id); });
    c.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') select(m.id);
      if (e.key === ' ') { e.preventDefault(); M.toggle(m.id); }
    });
    return c;
  }

  function toggleFav(id) {
    if (favs()[id]) delete favs()[id]; else favs()[id] = true;
    M._save(); render();
  }

  function select(id) {
    state.selected = state.selected === id ? null : id;
    render();
  }

  function renderDetail() {
    detailEl.textContent = '';
    var m = state.selected && M.get(state.selected);
    bodyEl.classList.toggle('detail', !!m);
    if (!m) return;
    var dp = h('div', { class: 'dp' });
    var ctrl = m.kind === 'action'
      ? h('button', { class: 'run', text: 'Run', onclick: function () { M.run(m.id); } })
      : h('button', { class: 'sw' + (m.enabled ? ' on' : ''), role: 'switch', 'aria-checked': m.enabled ? 'true' : 'false', onclick: function () { M.toggle(m.id); } });
    var closeX = h('button', { class: 'iconbtn', title: 'Close panel', style: 'width:28px;height:28px', onclick: function () { state.selected = null; render(); } });
    closeX.innerHTML = icon('Close', 14);
    dp.appendChild(h('div', { class: 'dp-hd' }, [
      h('div', { style: 'flex:1;min-width:0' }, [h('h3', { text: m.name }), h('p', { text: m.description })]),
      h('button', { class: 'star' + (favs()[m.id] ? ' on' : ''), title: 'Favorite', text: favs()[m.id] ? '★' : '☆', onclick: function () { toggleFav(m.id); } }),
      ctrl, closeX
    ]));
    if (m.error) dp.appendChild(h('div', { class: 'err', text: '⚠ ' + m.error }));

    // keybind section
    var kb = h('div', { class: 'sect' }, [h('h4', { text: 'Keybind' })]);
    kb.appendChild(h('div', { class: 'row' }, [
      h('div', { class: 'lb', html: m.kind === 'action' ? 'Run with key' : 'Toggle with key<small>Backspace clears · Esc cancels</small>' }),
      keyButton(m.keybind, function (code) { M.setKeybind(m.id, code); })
    ]));
    if (m.kind === 'toggle') {
      kb.appendChild(h('div', { class: 'row' }, [
        h('div', { class: 'lb', html: 'Bind mode<small>Hold = on only while the key is held</small>' }),
        seg(['toggle', 'hold'], m.bindMode, function (v) { M.setBindMode(m.id, v); }, { toggle: 'Toggle', hold: 'Hold' })
      ]));
    }
    dp.appendChild(kb);

    // settings, grouped
    var keys = Object.keys(m.settings);
    if (keys.length) {
      var groups = {};
      var orderG = [];
      keys.forEach(function (k) {
        var g = m.settings[k].group || 'Settings';
        if (!groups[g]) { groups[g] = []; orderG.push(g); }
        groups[g].push(m.settings[k]);
      });
      orderG.forEach(function (g) {
        var sect = h('div', { class: 'sect' }, [h('h4', { text: g })]);
        groups[g].forEach(function (s) {
          if (s.showIf && !M.getSetting(m.id, s.showIf)) return;
          sect.appendChild(settingRow(m, s));
        });
        dp.appendChild(sect);
      });
      dp.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: 'Reset settings', onclick: function () { M.resetSettings(m.id); render(); } })
      ]));
    }
    detailEl.appendChild(dp);
  }

  function seg(values, current, onPick, labels) {
    var wrap = h('div', { class: 'seg' });
    values.forEach(function (v) {
      var val = typeof v === 'object' ? v.value : v;
      var lab = typeof v === 'object' ? v.label : (labels && labels[v]) || v;
      wrap.appendChild(h('button', { class: String(val) === String(current) ? 'on' : '', text: lab, onclick: function () { onPick(val); } }));
    });
    return wrap;
  }

  var listening = null;
  function keyButton(code, onSet) {
    var b = h('button', { class: 'keybtn', text: keyName(code) });
    b.addEventListener('click', function () {
      if (listening) return;
      listening = b;
      b.classList.add('listen');
      b.textContent = 'Press a key…';
      M.pauseKeybinds(true);
      var handler = function (e) {
        e.preventDefault(); e.stopPropagation();
        global.removeEventListener('keydown', handler, true);
        listening = null;
        b.classList.remove('listen');
        if (e.code === 'Escape') { b.textContent = keyName(code); return; }
        var next = (e.code === 'Backspace' || e.code === 'Delete') ? '' : e.code;
        if (next === cfg('menuKey') && onSet !== setMenuKey) { M.notify('Keybind', 'That key opens the menu. Pick another.', 'error'); b.textContent = keyName(code); return; }
        code = next;
        b.textContent = keyName(code);
        onSet(code);
      };
      global.addEventListener('keydown', handler, true);
    });
    return b;
  }

  function settingRow(m, s) {
    var v = M.getSetting(m.id, s.key);
    var set = function (val) { M.setSetting(m.id, s.key, val); };
    var lb = h('div', { class: 'lb', text: s.label });
    if (s.description) lb.appendChild(h('small', { text: s.description }));
    switch (s.type) {
      case 'toggle':
        return h('div', { class: 'row' }, [lb, h('button', { class: 'sw' + (v ? ' on' : ''), role: 'switch', 'aria-checked': v ? 'true' : 'false', onclick: function () { set(!v); render(); } })]);
      case 'slider':
      case 'number': {
        if (s.type === 'number' && (typeof s.min !== 'number' || typeof s.max !== 'number')) {
          return h('div', { class: 'row' }, [lb, h('input', { class: 'inp', type: 'number', value: v, step: s.step || 'any', onchange: function (e) { set(e.target.value); } })]);
        }
        var valEl = h('span', { class: 'val', text: fmt(v, s) });
        var r = h('input', { type: 'range', min: s.min, max: s.max, step: s.step || 1, value: v });
        var pct = function (x) { r.style.setProperty('--p', ((x - s.min) / (s.max - s.min) * 100) + '%'); };
        pct(v);
        r.addEventListener('input', function () { pct(Number(r.value)); valEl.textContent = fmt(Number(r.value), s); set(r.value); });
        var top = h('div', { class: 'top2' }, [h('span', { text: s.label }), valEl]);
        var col = h('div', { class: 'col' }, [top, r]);
        if (s.description) col.appendChild(h('div', { class: 'hint', text: s.description }));
        return col;
      }
      case 'select': {
        var opts = s.options.map(function (o) { return typeof o === 'object' ? o : { value: o, label: o }; });
        if (opts.length <= 4) {
          var col2 = h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: s.label })]), seg(opts, v, function (val) { set(val); render(); })]);
          if (s.description) col2.appendChild(h('div', { class: 'hint', text: s.description }));
          return col2;
        }
        var sel = h('select', { class: 'inp', onchange: function (e) { set(e.target.value); } }, opts.map(function (o) {
          return h('option', { value: o.value, selected: String(o.value) === String(v), text: o.label });
        }));
        return h('div', { class: 'row' }, [lb, sel]);
      }
      case 'color': {
        var code = h('code', { text: v });
        return h('div', { class: 'row' }, [lb, h('div', { class: 'color' }, [code, h('input', { type: 'color', value: v || '#ffffff', oninput: function (e) { code.textContent = e.target.value; set(e.target.value); } })])]);
      }
      case 'key':
        return h('div', { class: 'row' }, [lb, keyButton(v, set)]);
      case 'button':
        return h('div', { class: 'row' }, [lb, h('button', { class: 'btn', text: s.default || 'Run', onclick: function () { M.clickSettingButton(m.id, s.key); render(); } })]);
      default:
        return h('div', { class: 'row' }, [lb, h('input', { class: 'inp', type: 'text', value: v == null ? '' : v, onchange: function (e) { set(e.target.value); } })]);
    }
  }

  function fmt(v, s) {
    var n = Number(v);
    var step = s.step || 1;
    var dec = step < 1 ? Math.min(3, String(step).split('.')[1].length) : 0;
    return n.toFixed(dec) + (s.unit || '');
  }

  // ---------------------------------------------------------------------------
  // Keybinds page
  // ---------------------------------------------------------------------------
  var GAME_KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, Space: 1 };
  var kbState = { q: '', boundOnly: false };
  function renderKeybinds() {
    titleEl.textContent = 'Keybinds';
    var all = M.list();
    var count = {};
    all.forEach(function (m) { if (m.keybind) count[m.keybind] = (count[m.keybind] || 0) + 1; });
    var conflicts = Object.keys(count).filter(function (k) { return count[k] > 1; });
    subEl.textContent = '  ' + all.filter(function (m) { return m.keybind; }).length + ' keys bound' + (conflicts.length ? ' · ' + conflicts.length + ' clash' + (conflicts.length > 1 ? 'es' : '') : '');
    bodyEl.classList.remove('detail');
    detailEl.textContent = '';
    var page = h('div', { class: 'page', style: 'grid-template-columns:1fr' });
    var q = h('input', { class: 'inp', style: 'width:220px', placeholder: 'Filter…', value: kbState.q, oninput: function (e) { kbState.q = e.target.value.toLowerCase(); renderKeybinds(); var again = bodyEl.querySelector('input.inp'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } } });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Controls' }),
      h('div', { class: 'row' }, [h('div', { class: 'lb', html: 'Menu key<small>Opens and closes OvO Client</small>' }), keyButton(cfg('menuKey'), setMenuKey)]),
      h('div', { class: 'hint', html: 'Red = two modules share a key. Yellow = the game also uses that key (moving or jumping). Backspace clears a key, Esc cancels.' }),
      h('div', { class: 'btns' }, [
        q,
        h('button', { class: 'chip' + (kbState.boundOnly ? ' on' : ''), text: 'Only bound keys', onclick: function () { kbState.boundOnly = !kbState.boundOnly; renderKeybinds(); } }),
        h('button', { class: 'btn', text: 'Reset to defaults', onclick: function () { if (global.confirm('Put every keybind back to its default?')) { M.resetKeybinds(); M.notify('Keybinds', 'Back to defaults', 'info'); } } }),
        h('button', { class: 'btn bad', text: 'Clear all', onclick: function () { if (global.confirm('Remove every keybind?')) { M.clearKeybinds(); M.notify('Keybinds', 'All cleared', 'info'); } } })
      ])
    ]));
    var table = h('div', { class: 'kbtable' });
    CATEGORIES.forEach(function (cat) {
      var rows = all.filter(function (m) {
        return m.category === cat && (!kbState.boundOnly || m.keybind) && (!kbState.q || (m.name + ' ' + keyName(m.keybind)).toLowerCase().indexOf(kbState.q) !== -1);
      });
      if (!rows.length) return;
      table.appendChild(h('div', { class: 'kbcat', text: cat }));
      rows.forEach(function (m) {
        var cls = 'kbrow' + (m.keybind && count[m.keybind] > 1 ? ' conflict' : m.keybind && GAME_KEYS[m.keybind] ? ' game' : '');
        var mode = m.kind === 'toggle'
          ? seg(['toggle', 'hold'], m.bindMode, function (v) { M.setBindMode(m.id, v); }, { toggle: 'Toggle', hold: 'Hold' })
          : h('span', { class: 'tag act', text: 'Action' });
        table.appendChild(h('div', { class: cls }, [
          h('div', { class: 'nm2', html: escapeHtml(m.name) + (m.keybind && count[m.keybind] > 1 ? '<small style="color:#ff8f8f">Same key as another module</small>' : m.keybind && GAME_KEYS[m.keybind] ? '<small style="color:#ffd166">The game uses this key too</small>' : '') }),
          keyButton(m.keybind, function (code) { M.setKeybind(m.id, code); }),
          mode,
          h('button', { class: 'iconbtn', style: 'width:26px;height:26px', title: 'Clear', html: icon('Close', 12), onclick: function () { M.setKeybind(m.id, ''); } })
        ]));
      });
    });
    page.appendChild(table);
    if (bodyEl.firstChild !== page) bodyEl.replaceChild(page, bodyEl.firstChild);
  }

  // ---------------------------------------------------------------------------
  // Page panels other files can add (Skins gallery, custom maps…)
  // ---------------------------------------------------------------------------
  var extras = {};
  function addExtra(page, fn) { (extras[page] = extras[page] || []).push(fn); queueRender(); }

  // ---------------------------------------------------------------------------
  // Client settings page
  // ---------------------------------------------------------------------------
  function setMenuKey(code) { if (code) setCfg('menuKey', code); }

  function renderSettings() {
    titleEl.textContent = 'Client Settings';
    subEl.textContent = '';
    bodyEl.classList.remove('detail');
    detailEl.textContent = '';
    var page = h('div', { class: 'page' });

    function cRow(label, desc, control) {
      var lb = h('div', { class: 'lb', text: label });
      if (desc) lb.appendChild(h('small', { text: desc }));
      return h('div', { class: 'row' }, [lb, control]);
    }
    function cSw(k) { var on = !!cfg(k); return h('button', { class: 'sw' + (on ? ' on' : ''), onclick: function () { setCfg(k, !on); render(); } }); }
    function cSlider(label, k, min, max, step, unit) {
      var v = cfg(k);
      var valEl = h('span', { class: 'val', text: Number(v).toFixed(step < 1 ? 2 : 0) + (unit || '') });
      var r = h('input', { type: 'range', min: min, max: max, step: step, value: v });
      var pct = function (x) { r.style.setProperty('--p', ((x - min) / (max - min) * 100) + '%'); };
      pct(v);
      r.addEventListener('input', function () { pct(Number(r.value)); valEl.textContent = Number(r.value).toFixed(step < 1 ? 2 : 0) + (unit || ''); setCfg(k, Number(r.value)); });
      return h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: label }), valEl]), r]);
    }
    function cColor(label, k) {
      return cRow(label, '', h('div', { class: 'color' }, [h('input', { type: 'color', value: cfg(k), oninput: function (e) { setCfg(k, e.target.value); } })]));
    }

    var presets = [['Violet', '#7c5cff', '#22d3ee'], ['Crimson', '#ff3d6e', '#ff9f43'], ['Emerald', '#10b981', '#a3e635'], ['Ocean', '#3b82f6', '#06b6d4'], ['Gold', '#f59e0b', '#fde047'], ['Mono', '#e5e7eb', '#9ca3af']];
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Theme' }),
      cColor('Accent color', 'accent'),
      cColor('Second accent', 'accent2'),
      h('div', { class: 'btns' }, presets.map(function (p) {
        return h('button', { class: 'btn', style: 'background:linear-gradient(90deg,' + p[1] + ',' + p[2] + ');border:0;color:#fff', text: p[0], onclick: function () { store.client.accent = p[1]; store.client.accent2 = p[2]; M._save(); applyTheme(); render(); } });
      })),
      cSlider('Menu size', 'guiScale', 0.75, 1.25, 0.05, '×'),
      cSlider('Background dim', 'dim', 0, 0.85, 0.05),
      cRow('Glass blur', 'Frosted-glass background', cSw('blur')),
      cRow('Animations', '', cSw('animations'))
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Controls' }),
      cRow('Menu key', 'Opens and closes this menu', keyButton(cfg('menuKey'), setMenuKey)),
      cRow('Hide the site’s mod menu', 'Hides OvO Mod Hub’s own menu button', cSw('hideSiteMenu')),
      cRow('Notifications', 'Pop-ups when modules turn on/off', cSw('toasts')),
      h('div', { class: 'col' }, [h('div', { class: 'top2' }, [h('span', { text: 'Notification position' })]),
        seg(['top-left', 'top-right', 'bottom-left', 'bottom-right'], cfg('toastPos'), function (v) { setCfg('toastPos', v); render(); }, { 'top-left': '↖', 'top-right': '↗', 'bottom-left': '↙', 'bottom-right': '↘' })]),
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn bad', text: 'Panic: turn everything off', onclick: function () { M.disableAll(); M.notify('Panic', 'All modules turned off', 'off'); render(); } })
      ])
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'HUD' }),
      cSlider('HUD size', 'hudScale', 0.6, 1.6, 0.05, '×'),
      cSlider('HUD background', 'hudOpacity', 0, 1, 0.02),
      cSlider('HUD corner radius', 'hudRadius', 0, 18, 1, 'px'),
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn pri', text: 'Edit HUD layout', onclick: startHudEdit }),
        h('button', { class: 'btn', text: 'Reset HUD positions', onclick: function () { store.hud = {}; M._save(); reloadHud(); M.notify('HUD', 'Positions reset', 'info'); } })
      ])
    ]));

    var cfgBox = h('textarea', { class: 'inp', placeholder: 'Paste a config here to import it…' });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Config' }),
      h('div', { class: 'hint', text: 'Copy your setup (modules, settings, keybinds, theme) to share it or move it to another browser.' }),
      cfgBox,
      h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: 'Export', onclick: function () {
          cfgBox.value = M.exportConfig();
          cfgBox.select();
          try { navigator.clipboard.writeText(cfgBox.value); M.notify('Config', 'Copied to clipboard', 'info'); } catch (e) { /* ignore */ }
        } }),
        h('button', { class: 'btn', text: 'Import', onclick: function () {
          try { M.importConfig(cfgBox.value); applyTheme(); M.notify('Config', 'Imported', 'info'); render(); } catch (e) { M.notify('Config', e.message, 'error'); }
        } }),
        h('button', { class: 'btn bad', text: 'Reset everything', onclick: function () {
          if (!global.confirm('Reset all modules, keybinds and theme to defaults?')) return;
          M.resetAll(); applyTheme(); M.notify('Config', 'Everything reset', 'info'); render();
        } })
      ])
    ]));

    var urlInput = h('input', { class: 'inp', style: 'width:100%', placeholder: 'https://…/my-mod.js' });
    var extra = h('div', { class: 'col' });
    M.extraMods.forEach(function (u) {
      extra.appendChild(h('div', { class: 'row' }, [h('div', { class: 'lb', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: u, title: u }),
        h('button', { class: 'btn', text: 'Remove', onclick: function () { M.forgetModUrl(u); M.notify('Mods', 'Removed. Reload to unload it.', 'info'); render(); } })]));
    });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Add a mod from a link' }),
      urlInput,
      h('div', { class: 'btns' }, [h('button', { class: 'btn pri', text: 'Add mod', onclick: function () {
        var u = urlInput.value.trim();
        if (!/^https?:\/\/.+\.js(\?.*)?$/i.test(u)) { M.notify('Mods', 'That doesn’t look like a .js link', 'error'); return; }
        M.loadModFromUrl(u, { remember: true }).then(function () { M.notify('Mods', 'Added', 'info'); render(); }, function (e) { M.notify('Mods', e.message, 'error'); });
      } })]),
      extra
    ]));

    var PROFILE_KEY = 'ovoModLoader:profiles';
    var profiles = {};
    try { profiles = JSON.parse(global.localStorage.getItem(PROFILE_KEY)) || {}; } catch (e) { profiles = {}; }
    function saveProfiles() { try { global.localStorage.setItem(PROFILE_KEY, JSON.stringify(profiles)); } catch (e) { M.notify('Profiles', 'Could not save', 'error'); } }
    var pname = h('input', { class: 'inp', style: 'flex:1', placeholder: 'Profile name (e.g. Speedrun, Chill)' });
    var plist = h('div', { class: 'col' });
    Object.keys(profiles).sort().forEach(function (name) {
      plist.appendChild(h('div', { class: 'listrow' }, [
        h('div', { class: 'grow' }, [h('b', { text: name })]),
        h('button', { class: 'btn pri', text: 'Load', onclick: function () { try { M.importConfig(profiles[name]); applyTheme(); M.notify('Profile', name + ' loaded', 'info'); render(); } catch (e) { M.notify('Profile', e.message, 'error'); } } }),
        h('button', { class: 'btn bad', text: 'Delete', onclick: function () { delete profiles[name]; saveProfiles(); render(); } })
      ]));
    });
    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'Profiles' }),
      h('div', { class: 'hint', text: 'Save your whole setup (modules, settings, keybinds, theme) under a name and switch between setups in one click.' }),
      h('div', { class: 'row' }, [pname, h('button', { class: 'btn pri', text: 'Save current', onclick: function () {
        var n = pname.value.trim(); if (!n) return M.notify('Profiles', 'Type a name first', 'error');
        profiles[n] = M.exportConfig(); saveProfiles(); M.notify('Profile', n + ' saved', 'info'); render();
      } })]),
      plist
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: "What's new in " + M.version }),
      h('div', { class: 'hint', html: CHANGELOG.map(function (l) { return '• ' + escapeHtml(l); }).join('<br>') })
    ]));

    page.appendChild(h('div', { class: 'sect' }, [
      h('h4', { text: 'About' }),
      h('div', { class: 'hint', html: 'OvO Client · Mod Loader ' + M.version + ' · ' + M.list().length + ' modules<br>Game version: ' + escapeHtml(M.game.version || 'unknown') + '<br>Fan-made. Not affiliated with Dedra Games.' })
    ]));

    if (bodyEl.firstChild !== page) bodyEl.replaceChild(page, bodyEl.firstChild);
  }

  // ---------------------------------------------------------------------------
  // HUD editor
  // ---------------------------------------------------------------------------
  function startHudEdit() {
    setOpen(false);
    M.hudLayer().classList.add('editing');
    editbar.classList.add('show');
    root.classList.add('hidefab');
    var any = M.list().some(function (m) { return m.enabled && m.category === 'HUD'; });
    if (!any) M.notify('HUD', 'Turn on some HUD modules first to see them here.', 'info');
  }
  function stopHudEdit() {
    M.hudLayer().classList.remove('editing');
    editbar.classList.remove('show');
    root.classList.remove('hidefab');
  }
  function reloadHud() {
    M.list().forEach(function (m) {
      if (m.enabled && m.category === 'HUD') { M.disable(m.id, { silent: true }); M.enable(m.id, { silent: true }); }
    });
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------
  function toast(title, text, kind) {
    if (!cfg('toasts') || !toastsEl) return;
    var t = h('div', { class: 'toast ' + (kind || 'info') }, [h('div', { class: 'dot' }), h('div', null, [h('b', { text: title }), text ? h('span', { text: text }) : null]), h('i')]);
    toastsEl.appendChild(t);
    while (toastsEl.children.length > 5) toastsEl.removeChild(toastsEl.firstChild);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 260); }, 2400);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  global.addEventListener('keydown', function (e) {
    if (listening) return;
    if (e.code === cfg('menuKey') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (M.hudLayer().classList.contains('editing')) stopHudEdit();
      setOpen(!state.open);
    } else if (e.code === 'Escape' && state.open) {
      e.stopPropagation();
      if (state.selected) { state.selected = null; render(); } else setOpen(false);
    } else if (state.open && (e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
      e.preventDefault(); searchInput.focus(); searchInput.select();
    }
  }, true);

  var renderQueued = false;
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    global.requestAnimationFrame(function () { renderQueued = false; render(); });
  }
  M.on('modRegistered', queueRender);
  M.on('modChanged', queueRender);
  M.on('keybindChanged', queueRender);
  M.on('configLoaded', function () { applyTheme(); queueRender(); });
  function pushRecent(id) { var r = recent(); var i = r.indexOf(id); if (i >= 0) r.splice(i, 1); r.unshift(id); r.length = Math.min(r.length, 12); M._save(); }
  M.on('modToggled', function (m) { if (m.enabled) pushRecent(m.id); toast(m.name, m.enabled ? 'Enabled' : 'Disabled', m.enabled ? 'on' : 'off'); });
  M.on('modRan', function (m) { pushRecent(m.id); });
  M.on('notify', function (n) { toast(n.title, n.text, n.kind); });

  var ui = { h: h, icon: icon, keyName: keyName, seg: seg, keyButton: keyButton, toast: toast, render: function () { queueRender(); }, escape: escapeHtml };
  M.client = { open: function () { setOpen(true); }, close: function () { setOpen(false); }, render: render, toast: toast, go: go, addExtra: addExtra, ui: ui };
  setTimeout(function () {
    if (store.client.lastVersion !== M.version) {
      var first = !store.client.lastVersion;
      store.client.lastVersion = M.version; M._save();
      toast(first ? 'Welcome to OvO Client ' + M.version : 'Updated to ' + M.version, first ? 'Press ' + keyName(cfg('menuKey')) + ' to open the menu' : "See what's new in Client Settings", 'info');
    }
  }, 1500);
  M.menu = M.client; // backward compatibility

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})(window);
