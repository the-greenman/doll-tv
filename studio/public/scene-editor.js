// Scene editor: choose the place and the cast, drag puppets to their starting spots,
// and build the timeline. Beats run left to right; the cards inside one beat happen together.
'use strict';

App.stepLabel = function (st) {
  const a = st.action && App.lib.actions[st.action];
  switch (st.do) {
    case 'walk': return (st.y != null ? '🕊 ' : '🚶 ') + st.who + ' goes';
    case 'say': return '💬 ' + st.who + ': ' + st.text;
    case 'act': return '⭐ ' + st.who + ': ' + (a ? a.name : '?') + (st.times > 1 ? ' ×' + st.times : '');
    case 'turn': return '↩ ' + st.who + ' turns';
    case 'wait': return '⏱ wait ' + st.secs + 's';
    case 'hide': return '🙈 ' + st.who + ' hides';
    case 'show': return '👀 ' + st.who + ' appears';
  }
  return '?';
};

App.editors.scenes = class {
  mount(el, item) {
    this.el = el; this.item = item; this.sel = null; this.pick = null; this.drag = null;
    App.player.onBeat = (i) => this.mark(i);
    App.player.onEnd = () => { this.mark(-1); App.player.load(this.item); };
    App.player.load(item);
    this.render();
  }

  unmount() { App.player.onBeat = App.player.onEnd = null; App.hint(''); }
  setItem(item) { this.item = item; if (!App.player.playing) App.player.load(item); this.render(); }
  libChanged() { if (!App.player.playing) App.player.load(this.item); }
  busy() { return !!this.drag; }
  play(from) { this.cancelPick(); App.player.playScene(this.item, from || 0); }
  stop() { App.player.stop(); this.mark(-1); }
  changed() { App.save(); if (!App.player.playing) App.player.load(this.item); this.render(); }
  cancelPick() { this.pick = null; App.hint(''); }

  mark(i) {
    const cols = this.el.querySelectorAll('.beat');
    cols.forEach((c, n) => c.classList.toggle('now', n === i));
    if (cols[i]) cols[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- stage ----
  draw(ctx, dt) {
    const pl = App.player;
    pl.tick(dt);
    pl.draw(ctx, App.drawOpts());
    const c = !pl.playing && this.sel && pl.who(this.sel);
    if (c) {
      const b = DTV.puppetBounds(c.puppet), half = Math.max(-b.l, b.r) * c.scale;
      ctx.setLineDash([4, 3]); ctx.lineWidth = 1; ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(c.x - half - 2, c.y + b.t * c.scale - 2, half * 2 + 4, (b.b - b.t) * c.scale + 4);
      ctx.setLineDash([]);
    }
  }

  down(p) {
    const pl = App.player;
    if (pl.playing) return;
    if (this.pick) {
      const k = this.pick, step = k.step || { who: k.who, do: 'walk' };
      step.x = Math.round(p.x);
      if (k.fly) step.y = Math.round(p.y); else delete step.y;
      if (!k.step) this.item.beats[k.beat].steps.push(step);
      this.cancelPick();
      return this.changed();
    }
    const c = pl.hit(p.x, p.y), was = this.sel;
    this.sel = c ? c.key : null;
    if (c) this.drag = { key: c.key, dx: c.x - p.x, dy: c.y - p.y, moved: false };
    if (was !== this.sel) this.render();
  }

  move(p) {
    const d = this.drag, c = d && App.player.who(d.key);
    if (!c) return;
    c.x = Math.round(p.x + d.dx); c.y = Math.round(p.y + d.dy); d.moved = true;
  }

  up() {
    const d = this.drag, c = d && App.player.who(d.key);
    this.drag = null;
    if (!c || !d.moved) return;
    const entry = this.item.cast.find((x) => x.key === d.key);
    entry.x = c.x; entry.y = c.y;
    App.save();
  }

  // ---- controls ----
  render() {
    const item = this.item;
    const places = Object.values(App.lib.backdrops).sort((a, b) => a.name.localeCompare(b.name));
    const sel = item.cast.find((c) => c.key === this.sel);
    const size = (f) => { sel.scale = Math.round(Math.max(0.3, Math.min(3, sel.scale * f)) * 100) / 100; this.changed(); };
    const oldBeats = this.el.querySelector('#beats'), beatsAt = oldBeats ? oldBeats.scrollLeft : 0;
    this.el.replaceChildren(
      h('div', { class: 'row' }, h('b', {}, 'Place'),
        h('select', { onchange: (e) => { item.backdrop = e.target.value || null; this.changed(); } }, h('option', { value: '' }, 'none'), places.map((b) => h('option', { value: b.id, selected: b.id === item.backdrop }, b.name)))),
      h('div', { class: 'row' }, h('b', {}, 'Cast'),
        item.cast.map((c) => h('button', { class: c.key === this.sel ? 'on' : '', onclick: () => { this.sel = c.key === this.sel ? null : c.key; this.render(); } }, c.key)),
        h('button', { onclick: () => this.addCast() }, '＋ Add'),
        sel ? [
          h('button', { class: 'small', onclick: () => size(1 / 1.15) }, '➖ Smaller'),
          h('button', { class: 'small', onclick: () => size(1.15) }, '➕ Bigger'),
          h('button', { class: 'small', onclick: () => { sel.face = -sel.face; this.changed(); } }, '⇄ Flip'),
          h('button', { class: 'small', onclick: () => this.removeCast(sel) }, '🗑 Take out'),
        ] : h('span', { class: 'note' }, item.cast.length ? 'Drag puppets on the stage to where they start.' : 'Add puppets and props to the scene.')),
      h('div', { id: 'beats' },
        item.beats.map((beat, i) => h('div', { class: 'beat' },
          h('div', { class: 'head' }, h('span', {}, String(i + 1)),
            h('button', { class: 'small', title: 'Play from here', onclick: () => this.play(i) }, '▶'),
            h('button', { class: 'small', title: 'Delete this beat', onclick: () => { if (!beat.steps.length || confirm('Delete beat ' + (i + 1) + '?')) { item.beats.splice(i, 1); this.changed(); } } }, '✕')),
          beat.steps.map((st, n) => h('button', { class: 'step', onclick: () => this.editStep(i, n) }, App.stepLabel(st))),
          h('button', { class: 'addStep', title: 'Add something that happens at the same time', onclick: () => this.addStep(i) }, '＋'))),
        h('button', { id: 'addBeat', title: 'Add what happens next', onclick: () => { item.beats.push({ steps: [] }); this.changed(); this.addStep(item.beats.length - 1); } }, '＋ Then…')));
    const beats = this.el.querySelector('#beats');
    App.dragScroll(beats);
    beats.scrollLeft = beatsAt;
  }

  addCast() {
    const add = (p) => {
      App.closeDialog();
      const base = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'puppet';
      let key = base;
      for (let n = 2; this.item.cast.some((c) => c.key === key); n++) key = base + n;
      this.item.cast.push({ key, puppet: p.id, x: 160, y: 222, scale: 1, face: 1 });
      this.sel = key;
      this.changed();
    };
    const puppets = Object.values(App.lib.puppets).sort((a, b) => a.name.localeCompare(b.name));
    App.dialog(h('h2', {}, 'Who joins the scene?'),
      h('div', { class: 'grid' }, puppets.map((p) => h('button', { onclick: () => add(p) }, App.thumb('puppets', p), h('div', {}, p.name)))),
      h('div', { class: 'foot' }, h('button', { onclick: () => App.closeDialog() }, 'Cancel')));
  }

  removeCast(c) {
    if (!confirm('Take ' + c.key + ' out of this scene?')) return;
    this.item.cast.splice(this.item.cast.indexOf(c), 1);
    for (const b of this.item.beats) b.steps = b.steps.filter((s) => s.who !== c.key);
    this.sel = null;
    this.changed();
  }

  addStep(i) {
    const item = this.item, steps = item.beats[i].steps;
    const whoSel = h('select', {}, item.cast.map((c) => h('option', { value: c.key, selected: c.key === this.sel }, c.key)));
    const push = (st) => { App.closeDialog(); steps.push(st); this.changed(); };
    const go = (fly) => { App.closeDialog(); this.pick = { beat: i, who: whoSel.value, fly }; App.hint('Tap where ' + whoSel.value + ' should go'); };
    const say = () => {
      const text = prompt('What does ' + whoSel.value + ' say? (short!)', '');
      if (text && text.trim()) push({ who: whoSel.value, do: 'say', text: text.trim().slice(0, 38) });
    };
    const act = () => {
      const actions = Object.values(App.lib.actions).sort((a, b) => a.name.localeCompare(b.name));
      App.dialog(h('h2', {}, 'Which move does ' + whoSel.value + ' do?'),
        h('div', { class: 'grid' }, actions.map((a) => h('button', { onclick: () => push({ who: whoSel.value, do: 'act', action: a.id, times: 1 }) }, a.name))),
        h('div', { class: 'foot' }, h('button', { onclick: () => App.closeDialog() }, 'Cancel')));
    };
    const B = (label, fn) => h('button', { onclick: fn }, label);
    App.dialog(h('h2', {}, 'What happens?'),
      item.cast.length ? h('label', {}, 'Who', whoSel) : h('p', { class: 'note' }, 'There is nobody in the scene yet, so all that can happen is waiting. Add puppets with “＋ Add”.'),
      h('div', { class: 'grid' }, item.cast.length ? [
        B('🚶 Walk to…', () => go(false)), B('🕊 Fly to…', () => go(true)), B('💬 Say…', say), B('⭐ Do a move', act),
        B('↩ Turn round', () => push({ who: whoSel.value, do: 'turn', dir: 'flip' })),
        B('🙈 Hide', () => push({ who: whoSel.value, do: 'hide' })), B('👀 Appear', () => push({ who: whoSel.value, do: 'show' })),
      ] : null, B('⏱ Wait', () => push({ do: 'wait', secs: 1 }))),
      h('div', { class: 'foot' }, h('button', { onclick: () => App.closeDialog() }, 'Cancel')));
  }

  editStep(i, n) {
    const item = this.item, steps = item.beats[i].steps, st = steps[n];
    const done = () => { App.closeDialog(); this.changed(); };
    const again = () => { this.changed(); this.editStep(i, n); };
    const B = (label, fn, cls) => h('button', { class: cls || '', onclick: fn }, label);
    const shift = (d) => {
      const j = i + d;
      if (j < 0) return;
      if (j >= item.beats.length) item.beats.push({ steps: [] });
      steps.splice(n, 1); item.beats[j].steps.push(st);
      done();
    };
    const rows = [];
    if (st.do === 'walk') {
      const speed = st.speed || 60;
      rows.push(h('div', { class: 'row' }, B('📍 Change where', () => { App.closeDialog(); this.pick = { step: st, fly: st.y != null }; App.hint('Tap where ' + st.who + ' should go'); })),
        h('div', { class: 'row' }, h('b', {}, 'Speed'), [[30, '🐢 Slow'], [60, '🚶 Normal'], [130, '🐇 Fast']].map(([v, label]) => B(label, () => { st.speed = v; again(); }, speed === v ? 'on' : ''))),
        h('label', {}, 'Moving like', h('select', { onchange: (e) => { if (e.target.value === 'walk') delete st.action; else st.action = e.target.value; this.changed(); } },
          Object.values(App.lib.actions).map((a) => h('option', { value: a.id, selected: a.id === (st.action || 'walk') }, a.name)))));
    } else if (st.do === 'say') {
      rows.push(B('✏ Change the words', () => { const t = prompt('What does ' + st.who + ' say?', st.text); if (t && t.trim()) { st.text = t.trim().slice(0, 38); again(); } }));
    } else if (st.do === 'act') {
      rows.push(h('div', { class: 'row' }, h('b', {}, 'Times'), B('➖', () => { st.times = Math.max(1, (st.times || 1) - 1); again(); }), h('span', {}, String(st.times || 1)), B('➕', () => { st.times = Math.min(20, (st.times || 1) + 1); again(); })));
    } else if (st.do === 'wait') {
      rows.push(h('div', { class: 'row' }, h('b', {}, 'Seconds'), B('➖', () => { st.secs = Math.max(0.5, st.secs - 0.5); again(); }), h('span', {}, String(st.secs)), B('➕', () => { st.secs = Math.min(30, st.secs + 0.5); again(); })));
    }
    App.dialog(h('h2', {}, App.stepLabel(st)), rows,
      h('div', { class: 'row', style: 'margin-top:10px' }, B('◀ Sooner', () => shift(-1)), B('Later ▶', () => shift(1)), B('🗑 Delete', () => { steps.splice(n, 1); done(); }, 'stop')),
      h('div', { class: 'foot' }, B('Done', () => App.closeDialog(), 'go')));
  }
};
