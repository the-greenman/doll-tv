// Doll TV Studio: the "how full is the tiny TV" gauge.
// The server works out how every scene and show measures up against the TV's limits
// (GET /api/fit); this file shows the answer next to the stage, in the library list,
// and in the Send to TV box.
(function () {
  const WORDS = { ok: 'Fits the TV', near: 'TV nearly full', over: 'Too big for the TV' };
  const bar = (pct, level) => h('span', { class: 'fitbar ' + level }, h('i', { style: `width:${Math.max(4, Math.min(100, pct))}%` }));
  const kb = (n) => (n / 1000).toFixed(1) + ' KB';

  Object.assign(App, {
    fit: null,

    async loadFit() {
      try { this.fit = await this.api('GET', '/api/fit'); } catch (e) { this.fit = null; }
      this.showFit();
      this.renderList();
    },

    // What the gauge should say about an item: { level, pct } or null when the TV has no opinion.
    fitOf(kind, id) {
      const f = this.fit;
      if (!f) return null;
      if (kind === 'scenes' && f.scenes[id]) return f.scenes[id];
      if (kind === 'shows' && f.shows[id]) {
        const scenes = this.lib.shows[id].scenes.map((s) => f.scenes[s]).filter(Boolean);
        return { level: f.shows[id].level, pct: Math.max(0, ...scenes.map((s) => s.pct), ...f.shows[id].meters.map((m) => m.pct)) };
      }
      return null;
    },

    showFit() {
      const b = $('tvfit'), v = this.view, f = v && this.fitOf(v.kind, v.id);
      b.hidden = !f;
      if (!f) return;
      b.className = 'fit ' + f.level;
      b.replaceChildren('📺 ', WORDS[f.level], bar(f.pct, f.level));
    },

    fitDetails() {
      const v = this.view, f = this.fit;
      if (!v || !f) return;
      const kids = [];
      const sceneBox = (id, link) => {
        const s = f.scenes[id];
        if (!s) return null;
        const mem = s.meters.find((m) => m.id === 'memory'), speed = s.meters.find((m) => m.id === 'speed');
        const head = h('div', { class: 'fitrow' }, link ? h('button', { onclick: () => { this.closeDialog(); this.open('scenes', id); } }, s.name) : h('b', {}, 'This scene'), bar(s.pct, mem ? mem.level : 'ok'), h('span', {}, WORDS[mem ? mem.level : 'ok']));
        const out = [head];
        if (mem && (!link || mem.level !== 'ok')) {
          out.push(h('p', { class: 'note' }, 'What takes up the room:'));
          for (const p of mem.parts.slice(0, 6)) out.push(h('div', { class: 'fitrow small' }, h('span', {}, p.name + (p.count > 1 ? ` ×${p.count}` : '')), bar(p.used / mem.limit * 100, 'part')));
        }
        if (mem && mem.level === 'over') out.push(h('p', {}, '🛑 This scene will not play on the TV. Ask Claude to make it two scenes, or take a puppet out.'));
        else if (mem && mem.level === 'near') out.push(h('p', {}, '⚠ There is not much room left in this scene. To do more, start a new scene.'));
        if (speed && speed.level === 'over' && !link) out.push(h('p', {}, '🐢 There is a lot to draw here, so it may play slowly on the TV.'));
        if (mem) out.push(h('p', { class: 'note' }, `For grown-ups: about ${kb(mem.used)} of ${kb(mem.limit)} scene memory` + (speed ? `; drawing about ${speed.used} ms of a ${speed.limit} ms tick at worst.` : '.')));
        return out;
      };
      if (v.kind === 'scenes') kids.push(sceneBox(v.id, false));
      else if (v.kind === 'shows') {
        kids.push(h('p', {}, 'The TV holds one scene at a time, so each scene has its own gauge.'));
        for (const id of this.lib.shows[v.id].scenes) kids.push(sceneBox(id, true));
        for (const m of f.shows[v.id].meters) kids.push(h('div', { class: 'fitrow' }, h('b', {}, 'Whole show'), bar(m.pct, m.level), h('span', {}, m.level === 'over' ? 'Too many scenes to store' : 'Room to store it')));
      }
      this.dialog(h('h2', {}, '📺 How full is the tiny TV?'), ...kids.flat(3).filter(Boolean), h('p', { class: 'note' }, 'Checked for: ' + f.targetName),
        h('div', { class: 'foot' }, h('button', { class: 'go', onclick: () => this.closeDialog() }, 'OK')));
    },

    // The same gauges for a finished build, for the Send to TV box.
    fitReport(r) {
      const scenes = r.meters.filter((m) => m.id === 'memory');
      if (!scenes.length) return null;
      return h('div', {}, scenes.map((m) => h('div', { class: 'fitrow small' }, h('span', {}, m.sceneName), bar(m.pct, m.level), h('span', {}, WORDS[m.level]))));
    },
  });

  // A small dot on scenes and shows in the library list that are nearly full or too big.
  const renderList = App.renderList;
  App.renderList = function () {
    renderList.call(this);
    const tab = this.tab;
    if (tab !== 'scenes' && tab !== 'shows') return;
    for (const b of $('list').querySelectorAll('.fold[data-show]')) {
      const f = this.fitOf('shows', b.dataset.show);
      if (f && f.level !== 'ok') b.append(h('span', { class: 'fitdot ' + f.level, title: WORDS[f.level] }));
    }
    for (const b of $('list').querySelectorAll('.item')) {
      const f = this.fitOf(tab, b.dataset.id);
      if (f && f.level !== 'ok') b.append(h('span', { class: 'fitdot ' + f.level, title: WORDS[f.level] }));
    }
  };
  for (const name of ['open', 'close']) {
    const fn = App[name];
    App[name] = function (...a) { const r = fn.apply(this, a); this.showFit(); return r; };
  }
})();
