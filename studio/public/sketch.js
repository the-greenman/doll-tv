// Drawing tools shared by the puppet editor and the backdrop editor.
// The host editor says where shapes go and converts pointer positions into its own space:
//   host.target() -> { shapes, m }     where new shapes are added; m maps shape space to host space
//   host.hit(p)   -> { shapes, i, m }  the topmost shape under a point, or null
//   host.commit()                      called after every finished change
'use strict';

App.PALETTE = ['#000000', '#ffffff', '#9e9e9e', '#6d4c41', '#e53935', '#ff7043', '#ffd600', '#66bb6a', '#2e7d32', '#26a69a', '#42a5f5', '#1e3a8a', '#8e24aa', '#ff6f91', '#f5c6a5', '#c68642'];

// Index of the topmost shape in a list under host-space point p, or -1.
App.hitShapes = function (shapes, m, p, margin) {
  const q = DTV.apply(DTV.invert(m), p.x, p.y);
  for (let i = shapes.length - 1; i >= 0; i--) {
    const b = DTV.shapeBounds(shapes[i]);
    if (q[0] >= b[0] - margin && q[0] <= b[2] + margin && q[1] >= b[1] - margin && q[1] <= b[3] + margin) return i;
  }
  return -1;
};

App.Sketch = class {
  constructor(host, extraTools) {
    this.host = host;
    this.tool = 'pen'; this.color = '#e53935'; this.size = 4; this.cur = null;
    this.picked = null;   // the shape last tapped with Move: tapping a colour changes it
    // [id, label, extra]: extra tools only show when More is on
    this.tools = [['pen', '✏ Pen'], ['fill', '🖌 Blob'], ['circle', '⚪ Circle'], ['box', '⬛ Box'], ['paint', '🎨 Paint'], ['move', '✋ Move'], ['rubber', '🧽 Rub out']]
      .concat((extraTools || []).map((t) => [t[0], t[1], true]));
  }

  static HINTS = { paint: 'Tap something to paint it this colour', move: 'Drag to move it. Or tap it, then tap a colour' };

  // The picked shape, as long as it is still part of what is being edited.
  pickedShape() {
    const p = this.picked;
    if (p && p.shapes.includes(p.shape) && (!this.host.owns || this.host.owns(p.shapes))) return p;
    this.picked = null;
    return null;
  }

  // Change the colour in use; a picked shape takes it too.
  setColor(c) {
    this.color = c;
    const p = this.pickedShape();
    if (p && p.shape.c !== c) { p.shape.c = c; this.host.commit(); }
  }

  static round(v) { return Math.round(v * 2) / 2; }

  // Ramer-Douglas-Peucker: keep only the points that shape the line
  static simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const a = pts[0], b = pts[pts.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let worst = 0, at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst <= eps) return [a, b];
    return App.Sketch.simplify(pts.slice(0, at + 1), eps).slice(0, -1).concat(App.Sketch.simplify(pts.slice(at), eps));
  }

  down(p) {
    if (this.tool === 'move' || this.tool === 'rubber' || this.tool === 'paint') {
      const hit = this.host.hit(p);
      this.picked = null;
      if (this.tool === 'paint') {
        if (hit) { if (hit.shapes[hit.i].c !== this.color) { hit.shapes[hit.i].c = this.color; this.host.commit(); } }
        else if (this.host.paintAt) this.host.paintAt(p, this.color);
        return;
      }
      if (!hit) return;
      if (this.tool === 'rubber') { hit.shapes.splice(hit.i, 1); this.host.commit(); return; }
      const inv = DTV.invert(hit.m);
      this.picked = { shapes: hit.shapes, shape: hit.shapes[hit.i], m: hit.m };
      this.cur = { kind: 'move', shape: hit.shapes[hit.i], inv, last: DTV.apply(inv, p.x, p.y) };
      return;
    }
    this.picked = null;
    const tg = this.host.target();
    if (!tg) return;
    const inv = DTV.invert(tg.m), q = DTV.apply(inv, p.x, p.y);
    this.cur = { kind: this.tool, tg, inv, pts: [q] };
  }

  move(p) {
    const c = this.cur;
    if (!c) return;
    const q = DTV.apply(c.inv, p.x, p.y);
    if (c.kind === 'move') { DTV.moveShape(c.shape, q[0] - c.last[0], q[1] - c.last[1]); c.last = q; c.moved = true; }
    else c.pts.push(q);
  }

  up() {
    const c = this.cur, R = App.Sketch.round;
    this.cur = null;
    if (!c) return;
    if (c.kind === 'move') {
      if (!c.moved) return;
      const s = c.shape;
      if (s.pts) s.pts = s.pts.map((p) => [R(p[0]), R(p[1])]); else { s.x = R(s.x); s.y = R(s.y); }
      return this.host.commit();
    }
    const s = this.shape(c);
    if (s) { c.tg.shapes.push(s); this.host.commit(); }
  }

  // The shape a stroke in progress would become
  shape(c) {
    const R = App.Sketch.round, a = c.pts[0], b = c.pts[c.pts.length - 1];
    const tidy = (pts) => pts.map((p) => [R(p[0]), R(p[1])]);
    if (c.kind === 'pen') return { t: 'line', pts: tidy(App.Sketch.simplify(c.pts, 0.5)).slice(0, 60), w: this.size, c: this.color };
    if (c.kind === 'fill') {
      const pts = tidy(App.Sketch.simplify(c.pts, 0.7)).slice(0, 40);
      return pts.length >= 3 ? { t: 'poly', pts, c: this.color } : null;
    }
    if (c.kind === 'circle') {
      const r = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { t: 'circle', x: R(a[0]), y: R(a[1]), r: R(r < 1 ? this.size * 1.5 : r), c: this.color };
    }
    if (c.kind === 'box') {
      const w = Math.abs(b[0] - a[0]), hgt = Math.abs(b[1] - a[1]);
      return w >= 1 && hgt >= 1 ? { t: 'rect', x: R(Math.min(a[0], b[0])), y: R(Math.min(a[1], b[1])), w: R(w), h: R(hgt), c: this.color } : null;
    }
    return null;
  }

  // Call with ctx already in host space
  preview(ctx) {
    const c = this.cur, pk = this.pickedShape();
    if (pk) {
      // a dashed box round the picked shape
      const b = DTV.shapeBounds(pk.shape);
      ctx.save(); ctx.transform.apply(ctx, pk.m);
      const t = ctx.getTransform(), px = 1 / Math.hypot(t.a, t.b);
      ctx.lineWidth = 3 * px; ctx.setLineDash([9 * px, 6 * px]); ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(b[0] - 4 * px, b[1] - 4 * px, b[2] - b[0] + 8 * px, b[3] - b[1] + 8 * px);
      ctx.lineDashOffset = 7.5 * px; ctx.strokeStyle = '#2b2540';
      ctx.strokeRect(b[0] - 4 * px, b[1] - 4 * px, b[2] - b[0] + 8 * px, b[3] - b[1] + 8 * px);
      ctx.restore();
    }
    if (!c || c.kind === 'move') return;
    const s = this.shape(c) || (c.kind === 'fill' ? { t: 'line', pts: c.pts, w: 1, c: this.color } : null);
    if (!s) return;
    ctx.save(); ctx.transform.apply(ctx, c.tg.m); DTV.drawShape(ctx, s, null); ctx.restore();
  }

  // Tool, colour and size pickers
  toolbar() {
    const box = h('div', { style: 'display:flex;flex-direction:column;gap:6px' });
    const render = () => {
      box.replaceChildren(
        h('div', { class: 'row' }, h('b', {}, 'Tool'), this.tools.map(([id, label, extra]) => h('button', { class: (this.tool === id ? 'on' : '') + (extra && this.tool !== id ? ' extra' : ''), onclick: () => {
          this.tool = id; if (id !== 'move') this.picked = null;
          App.hint(App.Sketch.HINTS[id] || '');
          if (this.host.toolChanged) this.host.toolChanged(id);
          render();
        } }, label))),
        h('div', { class: 'row' }, h('b', {}, 'Colour'),
          App.PALETTE.map((c) => h('button', { class: 'swatch' + (this.color === c ? ' on' : ''), style: 'background:' + c, onclick: () => { this.setColor(c); render(); } })),
          h('input', { type: 'color', class: 'extra', value: this.color, title: 'Mix any colour', oninput: (e) => { this.color = e.target.value; }, onchange: (e) => { this.setColor(e.target.value); render(); } })),
        ['pen', 'eye', 'mouth'].includes(this.tool) ? h('div', { class: 'row' }, h('b', {}, 'Size'), [[2, 'Thin'], [4, 'Medium'], [8, 'Fat'], [14, 'Huge']].map(([n, label]) => h('button', { class: this.size === n ? 'on' : '', onclick: () => { this.size = n; render(); } }, label))) : null);
    };
    render();
    return box;
  }
};
