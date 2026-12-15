// OvO Client - Map editor shapes: stairs, box room, ring, spike row and jump-through stairs.
// Each shape is made of ordinary pieces and is added in one edit (one undo step).
(function () {
  'use strict';
  var M = OvOMods;
  var I = M.maps && M.maps.editor && M.maps.editor._;
  if (!I) return;

  var LIST = [
    { id: 'stairs', icon: '📶', name: 'Stairs', help: 'Drag diagonally: solid steps rising toward where you let go' },
    { id: 'room', icon: '⬜', name: 'Box room', help: 'Drag a rectangle: a hollow box with 16 px walls' },
    { id: 'ring', icon: '⭕', name: 'Ring', help: 'Drag out from the centre to set the size of the ring' },
    { id: 'spikes', icon: '▲', name: 'Spike row', help: 'Drag along a platform: a spike every 32 px on top of it' },
    { id: 'thrustairs', icon: '┅', name: 'Jump-through stairs', help: 'Drag diagonally: jump-through steps rising toward where you let go' }
  ];
  var MAX = 300;

  /** Steps of one grid cell rise, going from a toward b (snapped points). */
  function stairs(t, h, a, b, c) {
    var g = c.grid, bx = c.snap(b.x), by = c.snap(b.y);
    var W = Math.abs(bx - a.x), H = Math.abs(by - a.y), sx = bx >= a.x ? 1 : -1, up = by <= a.y;
    var n = Math.max(1, Math.min(MAX, Math.round(H / g)));
    var sw = Math.max(g, Math.round(W / n / g) * g), out = [];
    for (var i = 0; i < n; i++) {
      out.push(c.newPiece(t, {
        x: sx > 0 ? a.x + i * sw : a.x - (i + 1) * sw,
        y: up ? a.y - (i + 1) * g : a.y + i * g,
        w: sw, h: h || g
      }));
    }
    return out;
  }
  function room(a, b, c) {
    var bx = c.snap(b.x), by = c.snap(b.y), T = 16;
    var x1 = Math.min(a.x, bx), y1 = Math.min(a.y, by), W = Math.max(T * 3, Math.abs(bx - a.x)), H = Math.max(T * 3, Math.abs(by - a.y));
    return [
      c.newPiece('solid', { x: x1, y: y1, w: W, h: T }),
      c.newPiece('solid', { x: x1, y: y1 + H - T, w: W, h: T }),
      c.newPiece('solid', { x: x1, y: y1 + T, w: T, h: H - 2 * T }),
      c.newPiece('solid', { x: x1 + W - T, y: y1 + T, w: T, h: H - 2 * T })
    ];
  }
  function ring(a, b, c) {
    var r = Math.max(24, Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)));
    var n = Math.max(6, Math.min(MAX, Math.round(2 * Math.PI * r / 24))), out = [];
    for (var i = 0; i < n; i++) {
      var th = i / n * 2 * Math.PI;
      out.push(c.newPiece('solid', { x: Math.round(a.x + r * Math.cos(th) - 8), y: Math.round(a.y + r * Math.sin(th) - 8), w: 16, h: 16 }));
    }
    return out;
  }
  function spikes(a, b, c) {
    var bx = c.snap(b.x), x1 = Math.min(a.x, bx), x2 = Math.max(a.x, bx);
    var pl = c.platformAt(a, 60), y = pl ? pl.y - 16 : a.y - 16;
    if (pl) { x1 = Math.max(x1, pl.x); x2 = Math.min(x2, pl.x + pl.w); }
    var n = Math.max(1, Math.min(MAX, Math.floor((x2 - x1) / 32))), out = [];
    for (var k = 0; k < n; k++) out.push(c.newPiece('spike', { x: x1 + 16 + k * 32, y: y, w: 32, h: 32 }));
    return out;
  }

  /** Pieces for a shape dragged from a (snapped) to b (raw mouse point). */
  function build(kind, a, b, c) {
    switch (kind) {
      case 'stairs': return stairs('solid', 0, a, b, c);
      case 'thrustairs': return stairs('jumpthrough', 8, a, b, c);
      case 'room': return room(a, b, c);
      case 'ring': return ring(a, b, c);
      case 'spikes': return spikes(a, b, c);
    }
    return [];
  }
  function help(kind) { var s = LIST.filter(function (x) { return x.id === kind; })[0]; return s ? s.name + ': ' + s.help : ''; }

  I.shapes = { list: function () { return LIST.slice(); }, build: build, help: help };
})();
