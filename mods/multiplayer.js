// OvO Client - Multiplayer: play together over PeerJS (peer-to-peer, the host relays).
// Rooms with a short code, see each other as see-through runners, races with a countdown,
// quick chat and item hits. Only game state and chat are ever sent; every incoming
// message is checked and dropped if it looks wrong. Nothing touches the game's save.
(function () {
  'use strict';
  var M = OvOMods;
  var O = function () { return M.ovo; };
  var CAT = 'Multiplayer';
  var MOD = 'multiplayer';
  var PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  var PREFIX = 'ovoclient-';
  var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
  var HZ = 15, MAX_PLAYERS = 8, INTERP_MS = 100, VCAP = 2000;
  var MAX_CODE = 200000; // biggest race map code; fits in one data-channel message
  var COLORS = ['#ff4d6d', '#22d3ee', '#3ee08f', '#ffd166', '#a78bfa', '#ff9f43', '#f472b6', '#60a5fa'];

  // ---------------------------------------------------------------------------
  // Saved profile (name + colour)
  // ---------------------------------------------------------------------------
  function prof() {
    var d = M._store.data; d.multiplayer = d.multiplayer || {};
    var p = d.multiplayer;
    if (!p.name) { p.name = 'Player' + String(100 + Math.floor(Math.random() * 900)); M._save(); }
    if (!/^#[0-9a-f]{6}$/i.test(p.color || '')) { p.color = COLORS[Math.floor(Math.random() * COLORS.length)]; M._save(); }
    return p;
  }

  // ---------------------------------------------------------------------------
  // Validation helpers (everything from the network goes through these)
  // ---------------------------------------------------------------------------
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function num(v, lim) { return typeof v === 'number' && isFinite(v) && Math.abs(v) <= (lim || 1e7); }
  function int(v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; }
  function str(v, max) { return typeof v === 'string' && v.length <= max; }
  function cleanText(v, max) { return String(v).replace(/[\u0000-\u001f\u007f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
  function cleanName(v) { return str(v, 64) ? (cleanText(v, 16) || 'Player') : null; }
  function cleanColor(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null; }
  function cleanWhere(v) { return str(v, 80) ? v : null; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------------------------------------------------------------------------
  // Loading PeerJS (once, from the CDN)
  // ---------------------------------------------------------------------------
  var peerLib = null;
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerLib) return peerLib;
    peerLib = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var fail = function (why) { if (done) return; done = true; peerLib = null; if (s.parentNode) s.parentNode.removeChild(s); reject(new Error(why)); };
      var t = setTimeout(function () { fail('Loading PeerJS timed out. Check your connection (cdn.jsdelivr.net must be reachable).'); }, 15000);
      s.src = PEERJS_URL;
      s.async = true;
      s.onload = function () { clearTimeout(t); if (done) return; if (window.Peer) { done = true; resolve(window.Peer); } else fail('PeerJS loaded but did not start.'); };
      s.onerror = function () { clearTimeout(t); fail('Could not load PeerJS from cdn.jsdelivr.net (offline, blocked by an ad blocker or by the network?).'); };
      (document.head || document.documentElement).appendChild(s);
    });
    return peerLib;
  }

  function newCode() { var c = ''; for (var i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function normCode(v) { var c = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null; }

  // ---------------------------------------------------------------------------
  // Session state
  // ---------------------------------------------------------------------------
  var S = null; // { role, code, peer, conn (joiner), conns {id: conn} (host), myId, nextId, players {}, status }
  var status = 'idle', statusText = ''; // idle | connecting | connected
  var race = null;   // { rid, kind, level, map, code, name, where, phase: 'load'|'count'|'go', n, t0, done: {id: time}, finished }
  var frozen = false;
  var netTimer = 0, offDraw = null, offTick = null, offBlast = null, offLevel = null, hudEl = null, chatEl = null, lastSent = { t: 0, key: '' };
  var lastFacing = 1, countText = '', countUntil = 0;

  function me() { return S && S.players[S.myId]; }
  function isHost() { return !!(S && S.role === 'host'); }
  function connected() { return !!(S && status === 'connected'); }
  function refreshUi() { if (M.client && M.client.ui) M.client.ui.render(); }
  function setStatus(s, text) { status = s; statusText = text || ''; refreshUi(); }

  // --- where am I (and how to turn local positions into shared ones) --------------
  /** A built-in map by id, or null. Own properties only: ids can come from other players ('__proto__'...). */
  function builtin(id) {
    var b = M.maps && M.maps.builtins;
    return typeof id === 'string' && b && Object.prototype.hasOwnProperty.call(b, id) ? b[id] : null;
  }
  function mapKey(a) { return 'map:' + (builtin(a.id) ? a.id : String(a.map.name || 'map')).slice(0, 70); }
  /** { where, ox, oy, ok } - ok is false while a custom map is being rebuilt. */
  function place() {
    var o = O(), a = M.maps && M.maps.active();
    if (a && o.layoutName() === M.maps.HOST) {
      if (!a.origin) return { where: mapKey(a), ox: 0, oy: 0, ok: false };
      return { where: mapKey(a), ox: a.origin.x, oy: a.origin.y, ok: true };
    }
    return { where: o.layoutName() || '', ox: 0, oy: 0, ok: true };
  }
  function whereLabel(w) {
    if (!w) return 'menu';
    if (w.indexOf('map:') === 0) {
      var id = w.slice(4), b = builtin(id);
      return 'Map: ' + (b && typeof b.name === 'string' ? b.name.replace('Only Up: ', '') : id);
    }
    return w;
  }

  // ---------------------------------------------------------------------------
  // Sending
  // ---------------------------------------------------------------------------
  function sendTo(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) { /* closed */ } }
  /** Host: send to every joiner except one id. */
  function toOthers(msg, exceptId) {
    if (!isHost()) return;
    Object.keys(S.conns).forEach(function (id) { if (Number(id) !== exceptId) sendTo(S.conns[id], msg); });
  }
  /** Host: send to every joiner and handle it here too. */
  function toAll(msg) { toOthers(msg, -1); onFromHost(msg); }
  /** Player -> host (the host handles its own messages directly). */
  function up(msg) {
    if (!S) return;
    if (isHost()) onFromPlayer(S.myId, msg); else sendTo(S.conn, msg);
  }

  function myState() {
    var o = O(), p = o.player(), b = o.platform(), pl = place();
    var st = { t: 'st', w: pl.where };
    if (p && pl.ok) {
      st.x = Math.round(p.x - pl.ox); st.y = Math.round(p.y - pl.oy);
      var dx = b ? b.dx : 0;
      if (dx > 5) lastFacing = 1; else if (dx < -5) lastFacing = -1;
      st.f = lastFacing; st.m = Math.abs(dx) > 10 ? 1 : 0; st.a = o.onFloor() ? 0 : 1;
    }
    return st;
  }
  function sendState(force) {
    if (!connected()) return;
    var st = myState(), key = JSON.stringify(st), now = performance.now();
    var m = me(); if (m) applyState(m, st, now);
    if (!force && key === lastSent.key && now - lastSent.t < 500) return;
    lastSent = { t: now, key: key };
    if (isHost()) { st.id = S.myId; toOthers(st, -1); } else sendTo(S.conn, st);
  }

  // ---------------------------------------------------------------------------
  // Receiving: validation
  // ---------------------------------------------------------------------------
  /** State fields shared by player->host and host->player 'st'. Returns a clean copy or null. */
  function cleanState(m) {
    var w = cleanWhere(m.w); if (w === null) return null;
    var st = { w: w };
    if (m.x !== undefined || m.y !== undefined) {
      if (!num(m.x, 1e6) || !num(m.y, 1e6)) return null;
      st.x = m.x; st.y = m.y;
      st.f = m.f === -1 ? -1 : 1; st.m = m.m === 1 ? 1 : 0; st.a = m.a === 1 ? 1 : 0;
    }
    return st;
  }
  function applyState(p, st, now) {
    if (p.w !== st.w || st.x === undefined) p.buf = [];
    p.w = st.w; p.seen = now;
    if (st.x === undefined) { p.x = p.y = undefined; return; }
    var last = p.buf[p.buf.length - 1];
    if (last && (Math.abs(last.x - st.x) > 600 || Math.abs(last.y - st.y) > 600)) p.buf = []; // teleport / respawn: snap
    p.x = st.x; p.y = st.y; p.f = st.f; p.m = st.m; p.a = st.a;
    p.buf.push({ t: now, x: st.x, y: st.y });
    if (p.buf.length > 12) p.buf.shift();
  }
  function addPlayer(id, name, color) {
    var p = S.players[id] || (S.players[id] = { id: id, buf: [], seen: performance.now() });
    p.name = name; p.color = color;
    return p;
  }

  // Simple per-sender rate limits.
  function bucket(obj, key, perSec, burst) {
    var now = performance.now(), b = obj[key] || (obj[key] = { n: burst, t: now });
    b.n = Math.min(burst, b.n + (now - b.t) / 1000 * perSec); b.t = now;
    if (b.n < 1) return false;
    b.n -= 1; return true;
  }

  // --- host side: messages from a player (or from the host itself) -----------------
  function onFromPlayer(id, m) {
    if (!S || !isObj(m) || typeof m.t !== 'string') return;
    var p = S.players[id]; if (!p) return;
    var lim = S.limits[id] || (S.limits[id] = {});
    if (id !== S.myId && !bucket(lim, 'all', 60, 120)) return;
    switch (m.t) {
      case 'st': {
        var st = cleanState(m); if (!st) return;
        applyState(p, st, performance.now());
        st.t = 'st'; st.id = id;
        toOthers(st, id);
        return;
      }
      case 'info': {
        var n = cleanName(m.name), c = cleanColor(m.color); if (!n || !c) return;
        toAll({ t: 'info', id: id, name: n, color: c });
        return;
      }
      case 'chat': {
        if (!str(m.text, 400)) return;
        var text = cleanText(m.text, 80); if (!text) return;
        if (!bucket(lim, 'chat', 0.5, 5)) return;
        toAll({ t: 'chat', id: id, text: text });
        return;
      }
      case 'blast': {
        var w = cleanWhere(m.w);
        if (w === null || !num(m.x, 1e6) || !num(m.y, 1e6) || !num(m.r, 1e6) || m.r <= 0 || !num(m.fx, 1e6) || !num(m.fy, 1e6)) return;
        if (!bucket(lim, 'blast', 20, 40)) return;
        var r = Math.min(m.r, 3000), fx = clamp(m.fx, -VCAP, VCAP), fy = clamp(m.fy, -VCAP, VCAP);
        Object.keys(S.players).forEach(function (k) {
          var q = S.players[k], qid = Number(k);
          if (qid === id || q.w !== w || q.x === undefined) return;
          var dx = q.x - m.x, dy = q.y - m.y;
          if (dx * dx + dy * dy > r * r) return;
          var hit = { t: 'hit', id: id, fx: fx, fy: fy };
          if (qid === S.myId) onFromHost(hit); else sendTo(S.conns[qid], hit);
        });
        return;
      }
      case 'fin': {
        if (!race || race.phase !== 'go' || m.rid !== race.rid || !num(m.time, 1e5) || m.time < 1 || race.done[id] !== undefined) return;
        toAll({ t: 'fin', id: id, rid: race.rid, time: Math.round(m.time * 1000) / 1000 });
        return;
      }
    }
  }

  // --- player side: messages from the host (the host also runs these for itself) ---
  function onFromHost(m) {
    if (!S || !isObj(m) || typeof m.t !== 'string') return;
    var now = performance.now();
    switch (m.t) {
      case 'welcome': {
        if (isHost() || !int(m.id, 1, 1e6) || !Array.isArray(m.players) || m.players.length > MAX_PLAYERS) return;
        S.myId = m.id;
        var mine = prof();
        addPlayer(m.id, cleanName(mine.name), mine.color).me = true;
        m.players.forEach(function (q) {
          if (!isObj(q) || !int(q.id, 1, 1e6) || q.id === m.id) return;
          var n = cleanName(q.name), c = cleanColor(q.color); if (!n || !c) return;
          addPlayer(q.id, n, c).host = q.id === 1;
        });
        clearTimeout(S.joinTimer);
        startSession();
        M.notify('Multiplayer', 'Joined room ' + S.code, 'on');
        return;
      }
      case 'join': {
        if (!int(m.id, 1, 1e6) || m.id === S.myId || S.players[m.id]) return;
        if (Object.keys(S.players).length >= MAX_PLAYERS) return;
        var jn = cleanName(m.name), jc = cleanColor(m.color); if (!jn || !jc) return;
        addPlayer(m.id, jn, jc); M.notify('Multiplayer', jn + ' joined', 'info');
        refreshUi(); return;
      }
      case 'info': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id]) return;
        var inn = cleanName(m.name), ic = cleanColor(m.color); if (!inn || !ic) return;
        S.players[m.id].name = inn; S.players[m.id].color = ic;
        refreshUi(); return;
      }
      case 'leave': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id] || m.id === S.myId) return;
        M.notify('Multiplayer', S.players[m.id].name + ' left', 'off');
        delete S.players[m.id];
        refreshUi(); return;
      }
      case 'st': {
        if (!int(m.id, 1, 1e6) || m.id === S.myId || !S.players[m.id]) return;
        var st = cleanState(m); if (!st) return;
        applyState(S.players[m.id], st, now);
        return;
      }
      case 'chat': {
        if (!int(m.id, 1, 1e6) || !S.players[m.id] || !str(m.text, 400)) return;
        var text = cleanText(m.text, 80); if (!text) return;
        showChat(S.players[m.id], text);
        return;
      }
      case 'hit': {
        if (!num(m.fx, 1e6) || !num(m.fy, 1e6)) return;
        if (M.getSetting(MOD, 'allowHits') === false || frozen) return;
        var b = O().platform(); if (!b) return;
        b.dx = clamp(b.dx + clamp(m.fx, -VCAP, VCAP), -VCAP, VCAP);
        b.dy = clamp(b.dy + clamp(m.fy, -VCAP, VCAP), -VCAP, VCAP);
        S.hits = (S.hits || 0) + 1;
        return;
      }
      case 'race': return startRace(m);
      case 'cd': {
        if (!race || m.rid !== race.rid || !int(m.n, 0, 3)) return;
        if (m.n > 0) { race.phase = 'count'; race.n = m.n; frozen = true; freezeTick(); countText = String(m.n); countUntil = now + 1200; }
        else { race.phase = 'go'; race.t0 = now; frozen = false; unfreeze(); countText = 'GO!'; countUntil = now + 900; }
        renderHud(); return;
      }
      case 'fin': {
        if (!race || m.rid !== race.rid || !int(m.id, 1, 1e6) || !S.players[m.id] || !num(m.time, 1e5) || race.done[m.id] !== undefined) return;
        race.done[m.id] = m.time;
        var who = S.players[m.id], rank = Object.keys(race.done).length;
        M.notify('Race', (who ? who.name : 'Someone') + ' finished ' + ordinal(rank) + ' · ' + m.time.toFixed(2) + 's', m.id === S.myId ? 'on' : 'info');
        renderHud(); refreshUi(); return;
      }
      case 'bye': return end('Host left', 'off');
      case 'full': return end('That room is full (' + MAX_PLAYERS + ' players)', 'error');
    }
  }

  function ordinal(n) { return n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'); }

  // ---------------------------------------------------------------------------
  // Creating / joining / leaving
  // ---------------------------------------------------------------------------
  function create(tries) {
    if (S) return;
    tries = tries || 0;
    setStatus('connecting', 'Loading PeerJS…');
    loadPeerJS().then(function (Peer) {
      if (S) return;
      var code = newCode(), p = prof();
      S = { role: 'host', code: code, myId: 1, nextId: 2, conns: {}, players: {}, limits: {}, peer: null };
      addPlayer(1, cleanName(p.name), p.color).me = true;
      S.players[1].host = true;
      setStatus('connecting', 'Creating room…');
      var peer = S.peer = new Peer(PREFIX + code, { debug: 0 });
      var mySession = S;
      peer.on('open', function () {
        if (S !== mySession) return;
        startSession();
        M.notify('Multiplayer', 'Room ' + code + ' is open', 'on');
      });
      peer.on('connection', function (conn) { if (S === mySession) hostAccept(conn); });
      peer.on('disconnected', function () { if (S === mySession && !peer.destroyed) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
      peer.on('error', function (err) {
        if (S !== mySession) return;
        var type = err && err.type;
        if (type === 'unavailable-id' && tries < 3) { teardown(); create(tries + 1); return; }
        if (status === 'connected' && (type === 'peer-unavailable' || type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed')) return; // joins can still work
        end('Could not create a room: ' + errText(err), 'error');
      });
    }, function (e) { setStatus('idle', e.message); M.notify('Multiplayer', e.message, 'error'); });
  }

  function hostAccept(conn) {
    var id = null;
    // Connections that don't say hello within 5 s are closed.
    var helloTimer = setTimeout(function () { if (id === null) { try { conn.close(); } catch (e) { /* ignore */ } } }, 5000);
    conn.on('data', function (m) {
      if (!S) return;
      if (id === null) {
        clearTimeout(helloTimer);
        // First message must be a valid hello.
        if (!isObj(m) || m.t !== 'hello') { conn.close(); return; }
        var n = cleanName(m.name), c = cleanColor(m.color);
        if (!n || !c) { conn.close(); return; }
        if (Object.keys(S.players).length >= MAX_PLAYERS) { sendTo(conn, { t: 'full' }); setTimeout(function () { conn.close(); }, 300); return; }
        id = S.nextId++;
        S.conns[id] = conn;
        var list = Object.keys(S.players).map(function (k) { var q = S.players[k]; return { id: q.id, name: q.name, color: q.color }; });
        sendTo(conn, { t: 'welcome', id: id, players: list });
        toAll({ t: 'join', id: id, name: n, color: c });
        addPlayer(id, n, c);
        sendState(true);
        // Players who are already here re-send their state so the new one sees them at once.
        Object.keys(S.players).forEach(function (k) {
          var q = S.players[k], qid = Number(k);
          if (qid === id || qid === S.myId || q.w === undefined) return;
          var st = { t: 'st', id: qid, w: q.w };
          if (q.x !== undefined) { st.x = q.x; st.y = q.y; st.f = q.f; st.m = q.m; st.a = q.a; }
          sendTo(conn, st);
        });
        return;
      }
      onFromPlayer(id, m);
    });
    var gone = function () {
      if (!S || id === null || !S.conns[id]) return;
      delete S.conns[id]; delete S.limits[id];
      toAll({ t: 'leave', id: id });
    };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  function join(codeIn) {
    if (S) return;
    var code = normCode(codeIn);
    if (!code) { setStatus('idle', 'Room codes are 6 letters/numbers'); M.notify('Multiplayer', 'Room codes are 6 letters/numbers', 'error'); return; }
    setStatus('connecting', 'Loading PeerJS…');
    loadPeerJS().then(function (Peer) {
      if (S) return;
      S = { role: 'join', code: code, myId: 0, players: {}, limits: {}, peer: null, conn: null };
      var mySession = S;
      setStatus('connecting', 'Joining ' + code + '…');
      var peer = S.peer = new Peer({ debug: 0 });
      S.joinTimer = setTimeout(function () { if (S === mySession && status !== 'connected') end('Room ' + code + ' not found (no answer in 15 s)', 'error'); }, 15000);
      peer.on('open', function () {
        if (S !== mySession) return;
        var conn = S.conn = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
        conn.on('open', function () { var p = prof(); sendTo(conn, { t: 'hello', v: 1, name: cleanName(p.name), color: p.color }); });
        conn.on('data', function (m) { if (S === mySession && bucket(S.limits, 'host', 200, 400)) onFromHost(m); });
        conn.on('close', function () { if (S === mySession) end(status === 'connected' ? 'Host left' : 'Could not join room ' + code, 'off'); });
        conn.on('error', function () { if (S === mySession) end(status === 'connected' ? 'Host left' : 'Could not join room ' + code, 'off'); });
      });
      peer.on('disconnected', function () { /* the data connection keeps working without the signalling server */ });
      peer.on('error', function (err) {
        if (S !== mySession) return;
        if (err && err.type === 'peer-unavailable') return end('Room ' + code + ' not found', 'error');
        if (status === 'connected' && err && /^(network|server-error|socket-error|socket-closed)$/.test(err.type)) return;
        end('Connection failed: ' + errText(err), 'error');
      });
    }, function (e) { setStatus('idle', e.message); M.notify('Multiplayer', e.message, 'error'); });
  }

  function errText(err) { return cleanText(err && (err.message || err.type) || 'unknown error', 120); }

  function leave() {
    if (!S) return;
    if (isHost()) toOthers({ t: 'bye' }, -1);
    teardown(); // the peer is destroyed a moment later, so the goodbye still goes out
    setStatus('idle', '');
    M.notify('Multiplayer', 'Left the room', 'off');
  }
  /** Something ended the session (host left, error). */
  function end(text, kind) {
    if (!S) return;
    teardown();
    setStatus('idle', text);
    M.notify('Multiplayer', text, kind || 'off');
  }
  /** Stop everything that runs while connected. Safe to call twice. */
  function teardown() {
    var s = S;
    S = null; race = null; countText = '';
    if (s) {
      clearTimeout(s.joinTimer);
      (s.raceTimers || []).forEach(clearTimeout);
      var peer = s.peer;
      setTimeout(function () { try { if (peer && !peer.destroyed) peer.destroy(); } catch (e) { /* ignore */ } }, 250);
    }
    stopSession();
  }

  // ---------------------------------------------------------------------------
  // Running while connected: state timer, drawing, hits, finish detection
  // ---------------------------------------------------------------------------
  function startSession() {
    status = 'connected'; statusText = '';
    if (!netTimer) netTimer = setInterval(netTick, Math.round(1000 / HZ));
    if (!offDraw) offDraw = O().onDraw(draw, 6);
    if (!offTick) offTick = O().onBeforeTick(freezeTick);
    if (!offBlast) offBlast = M.on('item:blast', onBlast);
    if (!offLevel) offLevel = M.on('levelComplete', onLevelComplete);
    ensureHud();
    sendState(true);
    refreshUi();
  }
  function stopSession() {
    if (netTimer) { clearInterval(netTimer); netTimer = 0; }
    if (offDraw) { offDraw(); offDraw = null; }
    if (offTick) { offTick(); offTick = null; }
    if (offBlast) { offBlast(); offBlast = null; }
    if (offLevel) { offLevel(); offLevel = null; }
    if (frozen) { frozen = false; unfreeze(); }
    if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl);
    if (chatEl && chatEl.parentNode) chatEl.parentNode.removeChild(chatEl);
    hudEl = null; chatEl = null; lastSent = { t: 0, key: '' };
    closeChatInput();
  }

  var hudAt = 0;
  function netTick() {
    if (!connected()) return;
    freezeTick(); // also here, in case the game's tick hook isn't in place yet
    sendState(false);
    checkMapFinish();
    var now = performance.now();
    // Drop joiners the host hasn't heard from in 20 s (their tab died without closing).
    if (isHost()) Object.keys(S.conns).forEach(function (k) {
      var q = S.players[k];
      if (q && now - q.seen > 20000) { try { S.conns[k].close(); } catch (e) { /* ignore */ } delete S.conns[k]; toAll({ t: 'leave', id: Number(k) }); }
    });
    // Host lost the signalling server (e.g. the tab slept): keep trying so new players can still join.
    if (isHost() && S.peer && S.peer.disconnected && !S.peer.destroyed && now - (S.reconnectAt || 0) > 5000) {
      S.reconnectAt = now;
      try { S.peer.reconnect(); } catch (e) { /* try again later */ }
    }
    if (now - hudAt > 250) { hudAt = now; renderHud(); }
  }

  function freezeTick() {
    if (!frozen) return;
    var b = O().platform(); if (!b) return;
    b.enabled = false; b.dx = 0; b.dy = 0;
  }
  function unfreeze() { var b = O().platform(); if (b) b.enabled = true; }

  function onBlast(e) {
    if (!connected() || !isObj(e)) return;
    if (!num(e.x) || !num(e.y) || !num(e.r) || e.r <= 0 || !num(e.fx) || !num(e.fy)) return;
    var pl = place(); if (!pl.ok) return;
    up({ t: 'blast', w: pl.where, x: Math.round(e.x - pl.ox), y: Math.round(e.y - pl.oy), r: e.r, fx: e.fx, fy: e.fy });
  }

  function finish() {
    if (!race || race.phase !== 'go' || race.finished) return;
    race.finished = true;
    up({ t: 'fin', rid: race.rid, time: (performance.now() - race.t0) / 1000 });
  }
  function onLevelComplete(name) {
    if (race && race.kind === 'level' && name === 'Level ' + race.level) finish();
  }
  function checkMapFinish() {
    if (!race || race.kind !== 'map' || race.phase !== 'go' || race.finished) return;
    var a = M.maps.active();
    if (a && a.won && mapKey(a) === race.where) finish();
  }

  // ---------------------------------------------------------------------------
  // Races
  // ---------------------------------------------------------------------------
  /** Host: start a race. target = { level: n } or { map: builtinId } or { code, name }. */
  function hostRace(target) {
    if (!isHost() || !connected()) return false;
    var rid = (race ? race.rid : 0) + 1;
    var msg = { t: 'race', rid: rid };
    if (target.level !== undefined) {
      var n = Number(target.level);
      if (!int(n, 1, 999) || O().levels().indexOf('Level ' + n) < 0) { M.notify('Race', 'There is no level ' + target.level, 'error'); return false; }
      msg.kind = 'level'; msg.level = n;
    } else if (builtin(target.map)) {
      msg.kind = 'map'; msg.map = target.map;
    } else if (typeof target.code === 'string' && target.code) {
      if (target.code.length > MAX_CODE) { M.notify('Race', 'That map is too big to send (' + Math.round(target.code.length / 1000) + ' KB, the limit is ' + Math.round(MAX_CODE / 1000) + ' KB). Use a smaller map.', 'error'); return false; }
      msg.kind = 'map'; msg.code = target.code;
    } else return false;
    toAll(msg);
    if (!race || race.rid !== rid) return false;
    var s = S;
    s.raceTimers = [3, 2, 1, 0].map(function (n, i) {
      return setTimeout(function () { if (S === s && race && race.rid === rid) toAll({ t: 'cd', rid: rid, n: n }); }, 1500 + i * 1000);
    });
    return true;
  }

  function startRace(m) {
    if (!int(m.rid, 1, 1e6)) return;
    var r = { rid: m.rid, phase: 'load', done: {}, finished: false };
    if (m.kind === 'level') {
      if (!int(m.level, 1, 999)) return;
      if (O().levels().indexOf('Level ' + m.level) < 0) { M.notify('Race', 'This version has no level ' + m.level, 'error'); return; }
      r.kind = 'level'; r.level = m.level; r.where = 'Level ' + m.level; r.name = 'Level ' + m.level;
      if (M.maps && M.maps.active()) M.maps.stop(false);
      O().goToLevel(m.level);
    } else if (m.kind === 'map') {
      var def = null;
      if (str(m.map, 80) && builtin(m.map)) def = builtin(m.map);
      else if (str(m.code, MAX_CODE)) {
        try { def = M.maps.fromCode(m.code); } catch (e) { M.notify('Race', 'Could not load the race map: ' + e.message, 'error'); return; }
        delete def.id; delete def.ghost;
      }
      if (!def) return;
      r.kind = 'map'; r.name = def.name; r.where = def.id ? 'map:' + def.id : 'map:' + String(def.name || 'map').slice(0, 70);
      M.client && M.client.close && M.client.close();
      M.maps.play(def);
    } else return;
    race = r;
    frozen = true;
    freezeTick();
    countText = 'Get ready'; countUntil = performance.now() + 2500;
    M.notify('Race', 'Race to ' + (r.kind === 'level' ? r.name : r.name) + '! Get ready…', 'info');
    renderHud(); refreshUi();
  }

  // ---------------------------------------------------------------------------
  // Drawing other players (see-through runners, like the map ghost)
  // ---------------------------------------------------------------------------
  function viewScale(o, L, x, y) {
    var a = o.toScreen(L, x, y), b = o.toScreen(L, x + 100, y);
    return a && b ? (b.x - a.x) / 100 || 1 : 1;
  }
  /** Interpolated position, rendered ~100 ms behind the newest update. */
  function interp(p, now) {
    var buf = p.buf; if (!buf.length) return null;
    var t = now - INTERP_MS;
    if (t <= buf[0].t) return { x: buf[0].x, y: buf[0].y };
    for (var i = buf.length - 1; i > 0; i--) {
      var a = buf[i - 1], b = buf[i];
      if (t >= a.t && t <= b.t) { var k = (t - a.t) / Math.max(1, b.t - a.t); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
    }
    var l = buf[buf.length - 1]; return { x: l.x, y: l.y };
  }
  function drawRunner(g, s, sc, p, now) {
    var u = 10 * sc, f = p.f || 1;
    var swing = p.m && !p.a ? Math.sin(now / 1000 * 14) * 9 * sc : 0;
    g.save();
    g.globalAlpha = 0.55; g.strokeStyle = g.fillStyle = p.color || '#ffffff';
    g.lineWidth = 3 * sc; g.lineCap = 'round';
    g.beginPath(); g.arc(s.x + f * 0.25 * u, s.y - 2.2 * u, 1.1 * u, 0, 6.283); g.fill();
    g.beginPath();
    g.moveTo(s.x, s.y - 1.1 * u); g.lineTo(s.x, s.y + 0.9 * u);                       // body
    if (p.a) {                                                                          // tucked legs in the air
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + f * 0.9 * u, s.y + 1.5 * u); g.lineTo(s.x + f * 0.3 * u, s.y + 2.2 * u);
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - f * 0.5 * u, s.y + 1.8 * u);
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + f * 1.1 * u, s.y - 1.2 * u);       // arms up
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - f * 0.9 * u, s.y - 1.0 * u);
    } else {
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x - swing, s.y + 2.3 * u);              // legs
      g.moveTo(s.x, s.y + 0.9 * u); g.lineTo(s.x + swing, s.y + 2.3 * u);
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x + swing * 0.8, s.y + 0.6 * u);        // arms
      g.moveTo(s.x, s.y - 0.5 * u); g.lineTo(s.x - swing * 0.8, s.y + 0.6 * u);
    }
    g.stroke();
    if (M.getSetting(MOD, 'names') !== false) {
      g.globalAlpha = 0.95;
      g.font = '700 ' + Math.round(clamp(12 * sc, 10, 18)) + 'px "Segoe UI",system-ui,sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)';
      g.strokeText(p.name, s.x, s.y - 3.6 * u);
      g.fillText(p.name, s.x, s.y - 3.6 * u);
    }
    g.restore();
  }
  function draw(g, info) {
    if (!connected()) return;
    var o = O(), now = performance.now();
    if (info.player) {
      var pl = place(), L = info.player.layer;
      if (pl.ok) Object.keys(S.players).forEach(function (k) {
        var p = S.players[k];
        if (p.me || p.w !== pl.where || p.x === undefined || now - p.seen > 5000) return;
        var q = interp(p, now); if (!q) return;
        p.drawX = q.x; p.drawY = q.y;
        var lx = pl.ox + q.x, ly = pl.oy + q.y, s = o.toScreen(L, lx, ly); if (!s) return;
        drawRunner(g, s, viewScale(o, L, lx, ly), p, now);
      });
    }
    // Race countdown in the middle of the screen.
    if (countText && now < countUntil) {
      g.save();
      var big = countText.length <= 3;
      g.font = '900 ' + (big ? 120 : 56) + 'px "Segoe UI",system-ui,sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.globalAlpha = clamp((countUntil - now) / 400, 0, 1);
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.55)'; g.fillStyle = '#ffffff';
      g.strokeText(countText, info.width / 2, info.height * 0.38);
      g.fillText(countText, info.width / 2, info.height * 0.38);
      g.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Player list HUD
  // ---------------------------------------------------------------------------
  function ensureHud() {
    if (hudEl || M.getSetting(MOD, 'hud') === false) return;
    hudEl = document.createElement('div');
    hudEl.className = 'ovo-hud';
    hudEl.setAttribute('data-mod', MOD);
    var pos = M._store.hud[MOD] || { x: 80, y: 14 };
    hudEl.style.left = pos.x + '%'; hudEl.style.top = pos.y + '%';
    var label = document.createElement('div'); label.className = 'ovo-hud-label'; label.textContent = 'Multiplayer';
    hudEl.appendChild(label);
    hudEl.body = document.createElement('div');
    hudEl.appendChild(hudEl.body);
    M.hudLayer().appendChild(hudEl);
  }
  function el(tag, text, css) { var e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (css) e.style.cssText = css; return e; }
  function renderHud() {
    if (!hudEl || !S) return;
    var b = hudEl.body; b.textContent = '';
    var head = el('div', '', 'font-weight:800;margin-bottom:2px');
    head.appendChild(el('span', 'Room ', 'opacity:.65')); head.appendChild(el('span', S.code, 'font-family:ui-monospace,Consolas,monospace;font-weight:900'));
    b.appendChild(head);
    sortedPlayers().forEach(function (p) {
      var row = el('div', '', 'display:flex;gap:6px;align-items:center');
      row.appendChild(el('span', '', 'width:12px;height:12px;border-radius:50%;flex:none;border:2px solid #000;background:' + (cleanColor(p.color) || '#fff')));
      row.appendChild(el('b', p.name + (p.host ? ' ★' : '') + (p.me ? ' (you)' : '')));
      var t = race && race.done[p.id] !== undefined ? race.done[p.id].toFixed(2) + 's' : whereLabel(p.w);
      row.appendChild(el('span', t, 'opacity:.65;font-size:12px'));
      b.appendChild(row);
    });
    if (race) b.appendChild(el('div', race.phase === 'go' ? 'Race: ' + race.name : 'Race: ' + race.name + ' · ' + (race.phase === 'count' ? race.n + '…' : 'get ready'), 'margin-top:3px;font-size:12px;font-weight:900;text-transform:uppercase;border-top:2px solid #000;padding-top:3px'));
  }
  function sortedPlayers() {
    var list = Object.keys(S.players).map(function (k) { return S.players[k]; });
    if (race) list.sort(function (a, b) {
      var ta = race.done[a.id], tb = race.done[b.id];
      if (ta !== undefined && tb !== undefined) return ta - tb;
      if (ta !== undefined) return -1; if (tb !== undefined) return 1;
      return a.id - b.id;
    });
    else list.sort(function (a, b) { return a.id - b.id; });
    return list;
  }

  // ---------------------------------------------------------------------------
  // Quick chat
  // ---------------------------------------------------------------------------
  var lastChatAt = 0, chatInput = null;
  function sendChat(text) {
    if (!connected()) { M.notify('Chat', 'Join a room first', 'error'); return false; }
    text = cleanText(text || '', 80);
    if (!text) return false;
    var now = performance.now();
    if (now - lastChatAt < 1000) { M.notify('Chat', 'Slow down a little', 'error'); return false; }
    lastChatAt = now;
    up({ t: 'chat', text: text });
    return true;
  }
  function showChat(p, text) {
    if (!chatEl) {
      chatEl = document.createElement('div');
      chatEl.setAttribute('data-ovo-ui', '');
      chatEl.style.cssText = 'position:fixed;left:16px;bottom:70px;z-index:2147483640;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:360px;font-family:system-ui,sans-serif';
      document.body.appendChild(chatEl);
    }
    var row = el('div', '', 'padding:6px 10px;border-radius:3px;background:#fff;color:#000;font-weight:700;font-size:13px;line-height:1.35;box-shadow:3px 3px 0 #000;border:3px solid #000;border-left:10px solid ' + (cleanColor(p.color) || '#fff') + ';transition:opacity .4s;word-wrap:break-word');
    row.appendChild(el('b', p.name + ': ', 'color:#000;text-transform:uppercase;font-weight:900'));
    row.appendChild(el('span', text));
    chatEl.appendChild(row);
    while (chatEl.children.length > 6) chatEl.removeChild(chatEl.firstChild);
    setTimeout(function () { row.style.opacity = '0'; setTimeout(function () { if (row.parentNode) row.parentNode.removeChild(row); }, 450); }, 7000);
  }
  function openChatInput() {
    if (chatInput || !connected()) return;
    chatInput = document.createElement('input');
    chatInput.setAttribute('data-ovo-ui', '');
    chatInput.maxLength = 80;
    chatInput.placeholder = 'Say something (Enter to send, Esc to cancel)';
    chatInput.style.cssText = 'position:fixed;left:16px;bottom:24px;width:340px;z-index:2147483641;padding:8px 11px;border-radius:3px;border:4px solid #000;box-shadow:4px 4px 0 #000;background:#fff;color:#000;font:700 13px system-ui,sans-serif;outline:none';
    var stop = function (e) { e.stopPropagation(); };
    chatInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { sendChat(chatInput.value); closeChatInput(); }
      else if (e.key === 'Escape') closeChatInput();
    });
    chatInput.addEventListener('keyup', stop);
    chatInput.addEventListener('keypress', stop);
    chatInput.addEventListener('blur', function () { setTimeout(closeChatInput, 0); });
    document.body.appendChild(chatInput);
    chatInput.focus();
  }
  function closeChatInput() {
    var i = chatInput; chatInput = null;
    if (i && i.parentNode) i.parentNode.removeChild(i);
  }
  function typingTarget(e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    for (var i = 0; i < path.length; i++) { var n = path[i]; if (n && n.tagName && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) return true; }
    return false;
  }
  window.addEventListener('keydown', function (e) {
    if (!connected() || chatInput || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typingTarget(e)) return;
    var key = M.getSetting(MOD, 'chatKey') || 'Enter';
    if (e.code !== key) return;
    if (document.querySelector('#ovo-client-host') && document.querySelector('#ovo-client-host').shadowRoot && document.querySelector('#ovo-client-host').shadowRoot.querySelector('.root.open')) return;
    e.preventDefault(); e.stopPropagation();
    openChatInput();
  }, true);
  window.addEventListener('pagehide', function () { if (S && isHost()) toOthers({ t: 'bye' }, -1); });

  // ---------------------------------------------------------------------------
  // Menu: module + Multiplayer page panel
  // ---------------------------------------------------------------------------
  M.register({
    id: MOD, name: 'Multiplayer', category: CAT, kind: 'action',
    description: 'Play with friends: make a room, share its code, see each other run, race and chat. Opens the Multiplayer page.',
    settings: {
      allowHits: { type: 'toggle', label: 'Allow hits', default: true, description: 'Let other players knock you around with items' },
      names: { type: 'toggle', label: 'Name tags', default: true, description: 'Show names above other players' },
      hud: { type: 'toggle', label: 'Player list', default: true, description: 'Show the room and player list on screen' },
      chatKey: { type: 'key', label: 'Chat key', default: 'Enter', description: 'Opens the chat box while in a room' }
    },
    onRun: function () { if (M.client) { M.client.open(); M.client.go('Multiplayer'); } }
  });
  M.on('settingChanged', function (id, key) {
    if (id !== MOD || !connected()) return;
    if (key === 'hud' || key === null) {
      if (M.getSetting(MOD, 'hud') === false) { if (hudEl && hudEl.parentNode) hudEl.parentNode.removeChild(hudEl); hudEl = null; }
      else { ensureHud(); renderHud(); }
    }
  });

  function copyText(text) {
    var fallback = function () { window.prompt('Room code:', text); };
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
      navigator.clipboard.writeText(text).then(function () { M.notify('Multiplayer', 'Room code copied', 'info'); }, fallback);
    } catch (e) { fallback(); }
  }

  var chatDraft = '';
  function panel(box, ui) {
    var h = ui.h, p = prof();
    var nameIn = h('input', { class: 'inp', maxlength: '16', value: p.name, placeholder: 'Your name' });
    var colIn = h('input', { type: 'color', value: p.color, style: 'width:42px;height:30px;border:0;background:none;padding:0;cursor:pointer' });
    function saveProfile() {
      var n = cleanName(nameIn.value) || p.name, c = cleanColor(colIn.value) || p.color;
      p.name = n; p.color = c; M._save();
      if (connected()) { var m = me(); if (m) { m.name = n; m.color = c; } up({ t: 'info', name: n, color: c }); }
    }
    nameIn.addEventListener('change', saveProfile);
    colIn.addEventListener('change', saveProfile);
    var sects = [];
    sects.push(h('div', { class: 'row' }, [h('div', { class: 'lb', text: 'You' }), nameIn, colIn]));

    if (!S) {
      var codeIn = h('input', { class: 'inp', maxlength: '8', placeholder: 'Room code', style: 'text-transform:uppercase;width:120px' });
      codeIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') join(codeIn.value); });
      sects.push(h('div', { class: 'btns' }, [
        h('button', { class: 'btn pri', text: 'Create room', onclick: function () { saveProfile(); create(); } }),
        codeIn,
        h('button', { class: 'btn', text: 'Join', onclick: function () { saveProfile(); join(codeIn.value); } })
      ]));
      if (statusText) sects.push(h('div', { class: 'hint', text: statusText }));
      sects.push(h('div', { class: 'hint', text: 'Peer-to-peer through PeerJS. Only your name, colour, position and chat are sent. Your game save is never touched.' }));
    } else if (status !== 'connected') {
      sects.push(h('div', { class: 'hint', text: statusText || 'Connecting…' }));
      sects.push(h('div', { class: 'btns' }, [h('button', { class: 'btn bad', text: 'Cancel', onclick: function () { leave(); } })]));
    } else {
      sects.push(h('div', { class: 'row' }, [
        h('div', { class: 'lb', text: 'Room' }),
        h('b', { text: S.code, style: 'font-family:ui-monospace,Consolas,monospace;font-size:18px;letter-spacing:.12em' }),
        h('button', { class: 'btn', text: 'Copy', onclick: function () { copyText(S.code); } }),
        h('button', { class: 'btn bad', text: 'Leave', onclick: function () { leave(); } })
      ]));
      var rows = h('div', { class: 'col' });
      sortedPlayers().forEach(function (q) {
        var t = race && race.done[q.id] !== undefined ? ordinal(Object.keys(race.done).sort(function (a, b) { return race.done[a] - race.done[b]; }).indexOf(String(q.id)) + 1) + ' · ' + race.done[q.id].toFixed(2) + 's' : whereLabel(q.w);
        rows.appendChild(h('div', { class: 'listrow' }, [
          h('span', { style: 'width:14px;height:14px;border-radius:50%;flex:none;border:2px solid #000;background:' + (cleanColor(q.color) || '#fff') }),
          h('div', { class: 'grow' }, [h('b', { text: q.name + (q.me ? ' (you)' : '') }), h('small', { text: (q.host ? 'Host · ' : '') + t })])
        ]));
      });
      sects.push(rows);
      if (isHost()) {
        var lvlIn = h('input', { class: 'inp', type: 'number', min: '1', max: '999', value: String(O().levelNumber() || 1), style: 'width:70px' });
        var mapSel = h('select', { class: 'inp', style: 'width:200px' });
        Object.keys(M.maps.builtins).forEach(function (id) { mapSel.appendChild(h('option', { value: 'b:' + id, text: M.maps.builtins[id].name })); });
        var L = M.maps.library();
        Object.keys(L).forEach(function (id) { mapSel.appendChild(h('option', { value: 'u:' + id, text: L[id].name + ' (my map)' })); });
        sects.push(h('h4', { text: 'Race' }));
        sects.push(h('div', { class: 'btns' }, [
          h('span', { class: 'hint', text: 'Level' }), lvlIn,
          h('button', { class: 'btn pri', text: 'Race level', onclick: function () { M.client.close(); hostRace({ level: Number(lvlIn.value) }); } })
        ]));
        sects.push(h('div', { class: 'btns' }, [
          mapSel,
          h('button', { class: 'btn pri', text: 'Race map', onclick: function () {
            var v = mapSel.value || '';
            if (v.indexOf('b:') === 0) { M.client.close(); hostRace({ map: v.slice(2) }); return; }
            var d = M.maps.library()[v.slice(2)]; if (!d) return;
            M.client.close(); hostRace({ code: M.maps.toCode(d) });
          } })
        ]));
        sects.push(h('div', { class: 'hint', text: 'Everyone is sent there, frozen for a 3-2-1 countdown, then it\'s GO. Finish times show up in the player list.' }));
      } else if (race) {
        sects.push(h('div', { class: 'hint', text: 'Race: ' + race.name + (race.phase === 'go' ? '' : ' (starting…)') }));
      }
      sects.push(h('h4', { text: 'Chat' }));
      var chatIn = h('input', { class: 'inp', maxlength: '80', value: chatDraft, placeholder: 'Message (or press ' + ui.keyName(M.getSetting(MOD, 'chatKey') || 'Enter') + ' in game)', style: 'flex:1;width:auto' });
      chatIn.addEventListener('input', function () { chatDraft = chatIn.value; });
      var doSend = function () { if (sendChat(chatIn.value)) { chatIn.value = ''; chatDraft = ''; } };
      chatIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSend(); });
      sects.push(h('div', { class: 'row' }, [chatIn, h('button', { class: 'btn', text: 'Send', onclick: doSend })]));
    }
    box.appendChild(h('div', { class: 'sect' }, [h('h4', { text: 'Multiplayer' })].concat(sects)));
  }
  if (M.client && M.client.addExtra) M.client.addExtra(CAT, panel);

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  M.mp = {
    connected: connected,
    isHost: isHost,
    room: function () { return S ? S.code : null; },
    status: function () { return { status: status, text: statusText }; },
    players: function () {
      if (!S) return [];
      return sortedPlayers().map(function (p) {
        return { id: p.id, name: p.name, color: p.color, where: p.w, x: p.x, y: p.y, facing: p.f, moving: !!p.m, air: !!p.a, me: !!p.me, host: !!p.host, drawX: p.drawX, drawY: p.drawY, seen: p.seen };
      });
    },
    /** send('chat', text) | send('blast', {x, y, r, fx, fy}) | send('state'). Other types are refused. */
    send: function (type, data) {
      if (!connected()) return false;
      if (type === 'chat') return sendChat(data);
      if (type === 'blast') { onBlast(data); return true; }
      if (type === 'state') { sendState(true); return true; }
      return false;
    },
    create: create, join: join, leave: leave,
    race: function (target) { return hostRace(target || {}); },
    raceState: function () { return race ? { rid: race.rid, kind: race.kind, name: race.name, where: race.where, phase: race.phase, done: JSON.parse(JSON.stringify(race.done)), frozen: frozen } : null; },
    _debug: function () { return { signalling: !!(S && S.peer && S.peer.open && !S.peer.disconnected), timer: !!netTimer, drawing: !!offDraw, tickHook: !!offTick, blastHook: !!offBlast, levelHook: !!offLevel, hud: !!hudEl, chat: !!chatEl, frozen: frozen, session: !!S, hits: S ? S.hits || 0 : 0 }; }
  };
})();
