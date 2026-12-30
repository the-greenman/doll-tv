// Puppet editor: draw into a puppet's parts with pen, finger or mouse, and set up its joints.
'use strict';

App.editors.puppets = class {
  mount(el, item) {
    this.el = el; this.item = item;
    this.sel = (item.parts.find((p) => !p.parent) || item.parts[0]).id;
    this.wiggle = 0; this.tryAction = ''; this.t = 0; this.drag = null;
    this.sketch = new App.Sketch(this, [['eye', '👁 Eye'], ['mouth', '👄 Mouth'], ['joint', '📍 Joint']]);
    this.fit();
    this.render();
  }

  setItem(item) {
    this.item = item;
    if (!item.parts.some((p) => p.id === this.sel)) this.sel = item.parts[0].id;
    this.render();
  }

  unmount() { App.hint(''); }
  busy() { return !!(this.drag || this.sketch.cur); }
  part() { return this.item.parts.find((p) => p.id === this.sel); }

  // Where the puppet sits on the stage while editing. Worked out once, so it does not jump about while drawing.
  fit() {
    const b = DTV.puppetBounds(this.item);
    const k = Math.min(190 / Math.max(40, b.b - b.t), 260 / Math.max(40, b.r - b.l), 4);
    this.v = { x: 160, y: 222, k };
  }

  pose() {
    const a = this.tryAction && App.lib.actions[this.tryAction];
    if (a) return DTV.poseAt(a, (this.t / a.dur) % 1);
    if (this.wiggle) return { angles: { [this.part().name]: this.wiggle }, lift: 0 };
    return null;
  }

  toPuppet(p) { return { x: (p.x - this.v.x) / this.v.k, y: (p.y - this.v.y) / this.v.k }; }

  // ---- what the drawing tools need ----
  target() { return { shapes: this.part().shapes, m: DTV.partMatrices(this.item, this.pose())[this.sel] }; }

  hit(p) {
    const ms = DTV.partMatrices(this.item, this.pose());
    for (let n = this.item.parts.length - 1; n >= 0; n--) {
      const part = this.item.parts[n], i = App.hitShapes(part.shapes, ms[part.id], p, 2);
      if (i >= 0) {
        if (this.sel !== part.id) { this.sel = part.id; this.wiggle = 0; this.render(); }
        return { shapes: part.shapes, i, m: ms[part.id] };
      }
    }
    return null;
  }

  commit() { App.save(); }
  owns(shapes) { return this.item.parts.some((p) => p.shapes === shapes); }

  toolChanged(tool) {
    if (tool === 'joint') App.hint('Drag the pin to where this part bends');
    else if (tool === 'eye' || tool === 'mouth') App.hint('Tap where the ' + tool + ' goes');
  }

  // ---- pointer ----
  down(p) {
    if (this.tryAction) { this.tryAction = ''; this.render(); }
    const q = this.toPuppet(p), tool = this.sketch.tool;
    if (tool === 'eye' || tool === 'mouth') {
      const tg = this.target(), at = DTV.apply(DTV.invert(tg.m), q.x, q.y), R = App.Sketch.round;
      const size = Math.max(1.5, this.sketch.size / 2);
      tg.shapes.push(tool === 'eye'
        ? { t: 'circle', x: R(at[0]), y: R(at[1]), r: size, c: '#000000', role: 'eye' }
        : { t: 'line', pts: [[R(at[0] - size * 1.5), R(at[1])], [R(at[0] + size * 1.5), R(at[1])]], w: 1.5, c: this.sketch.color, role: 'mouth' });
      return this.commit();
    }
    if (tool === 'joint') {
      if (this.wiggle) { this.wiggle = 0; this.render(); }
      this.drag = { last: q, moved: false };
      return;
    }
    this.sketch.down(q);
  }

  move(p) {
    const q = this.toPuppet(p);
    if (!this.drag) return this.sketch.move(q);
    // In the rest pose every part is only shifted, never turned, so moving a pivot is plain sums:
    // the pivot moves, and the part's own shapes and its children move back to stay where they were.
    const dx = q.x - this.drag.last.x, dy = q.y - this.drag.last.y, part = this.part();
    part.x += dx; part.y += dy;
    for (const s of part.shapes) DTV.moveShape(s, -dx, -dy);
    for (const c of this.item.parts) if (c.parent === part.id) { c.x -= dx; c.y -= dy; }
    this.drag.last = q; this.drag.moved = true;
  }

  up() {
    if (!this.drag) return this.sketch.up();
    const moved = this.drag.moved;
    this.drag = null;
    if (moved) this.commit();
  }

  // ---- drawing ----
  draw(ctx, dt) {
    this.t += dt;
    const v = this.v, pose = this.pose();
    ctx.fillStyle = '#f3f0fa'; ctx.fillRect(0, 0, 320, 240);
    ctx.fillStyle = '#dcd6ee'; ctx.fillRect(0, v.y, 320, 240 - v.y);
    const img = this.item.trace && App.image(this.item.trace);
    if (img) {
      const k = Math.min(200 / img.height, 300 / img.width);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(img, 160 - img.width * k / 2, v.y - img.height * k, img.width * k, img.height * k);
      ctx.globalAlpha = 1;
    }
    DTV.drawPuppet(ctx, this.item, { x: v.x, y: v.y, scale: v.k, face: 1, pose });
    ctx.save();
    ctx.translate(v.x, v.y - ((pose && pose.lift) || 0) * v.k); ctx.scale(v.k, v.k);
    this.sketch.preview(ctx);
    const m = DTV.partMatrices(this.item, pose)[this.sel];
    ctx.lineWidth = 1.2 / v.k; ctx.strokeStyle = '#e5484d'; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(m[4], m[5], 4 / v.k, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(m[4], m[5], 1 / v.k, 0, 7); ctx.fillStyle = '#e5484d'; ctx.fill();
    ctx.restore();
  }

  // ---- controls ----
  render() {
    const item = this.item, part = this.part();
    const actions = Object.values(App.lib.actions).sort((a, b) => a.name.localeCompare(b.name));
    const photos = Object.values(App.lib.uploads);
    const reorder = (d) => {
      const i = item.parts.indexOf(part), j = i + d;
      if (j < 0 || j >= item.parts.length) return;
      item.parts.splice(i, 1); item.parts.splice(j, 0, part);
      this.commit(); this.render();
    };
    this.el.replaceChildren(
      this.sketch.toolbar(),
      h('div', { class: 'row' }, h('b', {}, 'Draw on'),
        item.parts.map((p) => h('button', { class: p.id === this.sel ? 'on' : '', onclick: () => { this.sel = p.id; this.wiggle = 0; this.render(); } }, p.name.replace(/_/g, ' '))),
        h('button', { class: 'extra', onclick: () => this.addPart() }, '＋ Part'),
        h('button', { class: 'small extra', title: 'Bring this part to the front', onclick: () => reorder(1) }, '⬆ Front'),
        h('button', { class: 'small extra', title: 'Send this part to the back', onclick: () => reorder(-1) }, '⬇ Back'),
        h('button', { class: 'small extra', title: 'Delete this part', onclick: () => this.deletePart() }, '🗑 Part')),
      h('div', { class: 'row extra' }, h('b', {}, 'Try it'),
        h('label', {}, 'Wiggle ', h('input', { type: 'range', min: -180, max: 180, value: this.wiggle, oninput: (e) => { this.wiggle = Number(e.target.value); this.tryAction = ''; } })),
        h('select', { onchange: (e) => { this.tryAction = e.target.value; this.t = 0; } }, h('option', { value: '' }, 'Try a move…'), actions.map((a) => h('option', { value: a.id, selected: a.id === this.tryAction }, a.name))),
        h('button', { class: 'small', onclick: () => this.fit() }, '🔍 Fit')),
      h('div', { class: 'row extra' }, h('b', {}, 'This is'),
        h('select', { onchange: (e) => { item.kind = e.target.value; this.commit(); } }, h('option', { value: 'character', selected: item.kind !== 'prop' }, 'a puppet'), h('option', { value: 'prop', selected: item.kind === 'prop' }, 'a prop')),
        photos.length ? h('label', {}, ' Trace over ', h('select', { onchange: (e) => { if (e.target.value) item.trace = e.target.value; else delete item.trace; this.commit(); } },
          h('option', { value: '' }, 'nothing'), photos.map((u) => h('option', { value: u.id, selected: item.trace === u.id }, u.name)))) : null));
  }

  addPart() {
    const used = new Set(this.item.parts.map((p) => p.name));
    const names = DTV.PART_NAMES.filter((n) => !used.has(n));
    const parent = this.part();
    const add = (name) => {
      App.closeDialog();
      let id = name;
      for (let n = 2; this.item.parts.some((p) => p.id === id); n++) id = name + n;
      this.item.parts.push({ id, name, parent: parent.id, x: 0, y: 0, shapes: [] });
      this.sel = id; this.wiggle = 0;
      this.sketch.tool = 'joint'; this.toolChanged('joint');
      this.commit(); this.render();
    };
    App.dialog(h('h2', {}, 'New part, joined to the ' + parent.name.replace(/_/g, ' ')),
      h('p', { class: 'note' }, 'Parts with these names can do the ready-made moves.'),
      h('div', { class: 'grid' }, names.map((n) => h('button', { onclick: () => add(n) }, n.replace(/_/g, ' ')))),
      h('div', { class: 'foot' }, h('button', { onclick: () => App.closeDialog() }, 'Cancel')));
  }

  deletePart() {
    const part = this.part();
    if (this.item.parts.length < 2) return App.oops('A puppet needs at least one part.');
    if (!confirm('Delete the ' + part.name.replace(/_/g, ' ') + ' and everything drawn on it?')) return;
    for (const c of this.item.parts) if (c.parent === part.id) { c.parent = part.parent; c.x += part.x; c.y += part.y; }
    this.item.parts.splice(this.item.parts.indexOf(part), 1);
    this.sel = this.item.parts[0].id;
    this.commit(); this.render();
  }
};
