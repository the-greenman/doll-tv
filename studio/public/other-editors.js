// The smaller editors: shows, backdrops ("places"), actions ("moves") and photos.
'use strict';

// ---------- shows: scenes in order ----------
App.editors.shows = class {
  mount(el, item) {
    this.el = el; this.item = item;
    App.player.onBeat = null;
    App.player.onScene = (scene) => this.mark(scene);
    App.player.onEnd = () => { this.rest(); this.mark(null); };
    this.rest(); this.render();
  }

  unmount() { App.player.onScene = App.player.onEnd = null; }
  setItem(item) { this.item = item; if (!App.player.playing) this.rest(); this.render(); }
  libChanged() { if (!App.player.playing) this.rest(); this.render(); }
  rest() { const first = App.lib.scenes[this.item.scenes[0]]; if (first) App.player.load(first); else { App.player.scene = null; App.player.cast = []; } }
  play() { App.player.playShow(this.item); }
  stop() { App.player.stop(); this.rest(); this.mark(null); }
  changed() { App.save(); this.rest(); this.render(); }
  // Light up the scene that is playing, and keep it in view as the story moves along.
  mark(scene) {
    this.el.querySelectorAll('.sceneCard').forEach((c) => {
      const now = !!scene && c.dataset.id === scene.id && App.player.playing;
      c.classList.toggle('now', now);
      if (now && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    });
  }

  draw(ctx, dt) {
    App.player.tick(dt);
    if (App.player.scene) return App.player.draw(ctx, App.drawOpts());
    ctx.fillStyle = '#ffffff'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('This show has no scenes yet.', 160, 120); ctx.textAlign = 'left';
  }

  render() {
    const item = this.item, scenes = Object.values(App.lib.scenes).sort((a, b) => a.name.localeCompare(b.name));
    const swap = (i, j) => { if (j < 0 || j >= item.scenes.length) return; [item.scenes[i], item.scenes[j]] = [item.scenes[j], item.scenes[i]]; this.changed(); };
    // The story as one line of scenes that slides sideways: swipe it, drag it with the mouse, or roll the wheel.
    const old = this.el.querySelector('#story'), at = old ? old.scrollLeft : 0;
    const story = h('div', { id: 'story' },
      item.scenes.map((id, i) => {
        const s = App.lib.scenes[id];
        return s && h('div', { class: 'sceneCard', 'data-id': id },
          h('button', { class: 'pic', title: 'Open this scene', onclick: () => App.open('scenes', id) }, App.thumb('scenes', s)),
          h('div', { class: 'label' }, (i + 1) + '. ' + s.name),
          h('div', { class: 'row' },
            h('button', { class: 'small', title: 'Move it earlier', onclick: () => swap(i, i - 1) }, '◀'),
            h('button', { class: 'small', title: 'Move it later', onclick: () => swap(i, i + 1) }, '▶'),
            h('button', { class: 'small extra', title: 'Take out of the show', onclick: () => { item.scenes.splice(i, 1); this.changed(); } }, '✕')));
      }),
      h('div', { class: 'sceneCard add extra' },
        h('select', { onchange: (e) => { if (e.target.value) { item.scenes.push(e.target.value); this.changed(); } } }, h('option', { value: '' }, '＋ Add a scene…'), scenes.map((s) => h('option', { value: s.id }, s.name)))));
    this.el.replaceChildren(story);
    App.dragScroll(story);
    story.scrollLeft = at;
  }
};

// ---------- backdrops: colour stripes, drawn scenery, or a photo ----------
App.editors.backdrops = class {
  mount(el, item) { this.el = el; this.item = item; this.sketch = new App.Sketch(this); this.render(); }
  setItem(item) { this.item = item; this.render(); }
  busy() { return !!this.sketch.cur; }
  target() { return { shapes: this.item.shapes, m: [1, 0, 0, 1, 0, 0] }; }
  hit(p) { const i = App.hitShapes(this.item.shapes, [1, 0, 0, 1, 0, 0], p, 3); return i < 0 ? null : { shapes: this.item.shapes, i, m: [1, 0, 0, 1, 0, 0] }; }
  commit() { App.save(); }
  owns(shapes) { return shapes === this.item.shapes; }
  // Paint on the bare background: the stripe under the finger changes colour.
  paintAt(p, color) {
    if (this.item.photo) return;
    const band = this.item.bands.filter((b) => b.y <= p.y).pop() || this.item.bands[0];
    if (band && band.c !== color) { band.c = color; this.commit(); this.render(); }
  }
  down(p) { this.sketch.down(p); }
  move(p) { this.sketch.move(p); }
  up() { this.sketch.up(); }
  draw(ctx) { DTV.drawBackdrop(ctx, this.item, App.lib, App.drawOpts()); this.sketch.preview(ctx); }

  render() {
    const item = this.item, photos = Object.values(App.lib.uploads);
    const save = () => { item.bands.sort((a, b) => a.y - b.y); this.commit(); };
    this.el.replaceChildren(
      this.sketch.toolbar(),
      h('div', { class: 'row extra' }, h('b', {}, 'Stripes'),
        item.bands.map((b, i) => h('span', { class: 'row' },
          h('input', { type: 'color', value: b.c, onchange: (e) => { b.c = e.target.value; save(); } }),
          i ? h('input', { type: 'range', min: 5, max: 235, value: b.y, style: 'width:90px', title: 'Where this stripe starts', oninput: (e) => { b.y = Number(e.target.value); }, onchange: () => { save(); this.render(); } }) : null,
          i ? h('button', { class: 'small', onclick: () => { item.bands.splice(i, 1); save(); this.render(); } }, '✕') : null)),
        item.bands.length < 8 ? h('button', { class: 'small', onclick: () => { item.bands.push({ y: Math.min(230, item.bands[item.bands.length - 1].y + 40), c: '#a1887f' }); save(); this.render(); } }, '＋ Stripe') : null),
      photos.length ? h('div', { class: 'row extra' }, h('b', {}, 'Photo'),
        h('select', { onchange: (e) => { item.photo = e.target.value || null; this.commit(); } }, h('option', { value: '' }, 'no photo'), photos.map((u) => h('option', { value: u.id, selected: u.id === item.photo }, u.name))),
        h('span', { class: 'note' }, 'Tiny TVs show photos as big blocks. Tick “Tiny TV look” to see.')) : null);
  }
};

// ---------- actions: watch a move on a puppet ----------
App.editors.actions = class {
  mount(el, item) {
    this.el = el; this.item = item; this.t = 0;
    const names = Object.keys(item.tracks);
    const puppets = Object.values(App.lib.puppets);
    const best = puppets.find((p) => names.length && names.every((n) => p.parts.some((q) => q.name === n))) || puppets.find((p) => p.parts.some((q) => names.includes(q.name))) || puppets[0];
    this.puppet = best ? best.id : null;
    this.render();
  }

  setItem(item) { this.item = item; this.render(); }

  draw(ctx, dt) {
    this.t += dt;
    const p = App.lib.puppets[this.puppet];
    ctx.fillStyle = '#f3f0fa'; ctx.fillRect(0, 0, 320, 240);
    if (p) App.drawPuppetFit(ctx, p, null, DTV.poseAt(this.item, (this.t / this.item.dur) % 1));
  }

  render() {
    const item = this.item, puppets = Object.values(App.lib.puppets).sort((a, b) => a.name.localeCompare(b.name));
    const moves = Object.keys(item.tracks).map((n) => n.replace(/_/g, ' '));
    if (item.lift.length) moves.push('jumping up');
    const secs = h('span', {}, item.dur + 's');
    this.el.replaceChildren(
      h('div', { class: 'row' }, h('b', {}, 'Show on'),
        h('select', { onchange: (e) => { this.puppet = e.target.value; } }, puppets.map((p) => h('option', { value: p.id, selected: p.id === this.puppet }, p.name)))),
      h('div', { class: 'row' }, h('b', {}, 'Speed'), '🐇',
        h('input', { type: 'range', min: 0.2, max: 3, step: 0.1, value: item.dur, oninput: (e) => { item.dur = Number(e.target.value); secs.textContent = item.dur + 's'; }, onchange: () => App.save() }), '🐢', secs),
      h('p', { class: 'note' }, 'This move uses: ' + (moves.join(', ') || 'nothing yet') + '. To change a move or invent a new one, ask Claude. For example: “Make the wave bigger.”'));
  }
};

// ---------- photos: her drawings, ready to become puppets or places ----------
App.editors.uploads = class {
  mount(el, item) { this.el = el; this.item = item; this.render(); }
  setItem(item) { this.item = item; this.render(); }

  draw(ctx) {
    const img = App.image(this.item.id);
    ctx.fillStyle = '#f3f0fa'; ctx.fillRect(0, 0, 320, 240);
    if (!img) return;
    const k = Math.min(320 / img.width, 240 / img.height);
    ctx.drawImage(img, 160 - img.width * k / 2, 120 - img.height * k / 2, img.width * k, img.height * k);
  }

  render() {
    const u = this.item, T = DTV.templates;
    const ask = (what) => App.sendChat(`Please look at my photo "${u.name}" and make ${what} that looks just like my drawing.`);
    this.el.replaceChildren(
      h('div', { class: 'row' }, h('b', {}, 'Claude'),
        h('button', { onclick: () => ask('a puppet') }, '🧍 Make it a puppet'),
        h('button', { onclick: () => ask('a prop') }, '🧸 Make it a prop'),
        h('button', { onclick: () => ask('a place (a backdrop)') }, '🖼 Make it a place')),
      h('div', { class: 'row' }, h('b', {}, 'Me'),
        h('button', { onclick: () => App.create('puppets', Object.assign({ name: u.name, trace: u.id }, T.blank('character'))) }, '✏ Trace it as a puppet'),
        h('button', { onclick: () => App.create('puppets', Object.assign({ name: u.name, trace: u.id }, T.blank('prop'))) }, '✏ Trace it as a prop'),
        h('button', { onclick: () => App.create('backdrops', { name: u.name, bands: [{ y: 0, c: '#8fd3f4' }], shapes: [], photo: u.id }) }, '🖼 Use the photo as a place')));
  }
};
