// Doll TV Studio: the page shell. Library list, stage, chat, and the link to the server.
// Each kind of item has an editor (see the *-editor.js files) registered in App.editors:
//   new Editor() -> { mount(el, item), setItem(item), draw(ctx, dt), unmount?(),
//                     down?/move?/up?(point, event), play?(), stop?(), busy?() }
'use strict';

// Tiny DOM builder: h('button', {class: 'go', onclick: fn}, 'Play')
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const kid of kids.flat(3)) if (kid != null && kid !== false) e.append(kid);
  return e;
}
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));

const TABS = [
  { id: 'shows', icon: '🎬', label: 'Shows', kind: 'shows' },
  { id: 'scenes', icon: '🎭', label: 'Scenes', kind: 'scenes' },
  { id: 'characters', icon: '🧍', label: 'Puppets', kind: 'puppets', filter: (p) => p.kind !== 'prop' },
  { id: 'props', icon: '🧸', label: 'Props', kind: 'puppets', filter: (p) => p.kind === 'prop' },
  { id: 'backdrops', icon: '🖼', label: 'Places', kind: 'backdrops' },
  { id: 'actions', icon: '🤸', label: 'Moves', kind: 'actions' },
  { id: 'uploads', icon: '📷', label: 'Photos', kind: 'uploads' },
];

const App = {
  lib: null, tab: 'shows', view: null, item: null, editor: null, editors: {}, folds: {}, curShow: null,
  player: null, images: {}, saving: 0, saveChain: Promise.resolve(), aloud: false,

  async api(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  },

  oops(msg) {
    const o = $('oops');
    o.textContent = String(msg && msg.message || msg);
    o.hidden = false;
    clearTimeout(this.oopsTimer);
    this.oopsTimer = setTimeout(() => { o.hidden = true; }, 5000);
  },

  hint(text) { $('hint').textContent = text || ''; $('hint').hidden = !text; },

  // ---------- library ----------
  async loadLib() {
    this.lib = await this.api('GET', '/api/lib');
    this.player.lib = this.lib;
    this.adopt();
    this.renderList();
  },

  // Take the server's copy of the open item, unless we are in the middle of changing it.
  adopt() {
    if (!this.view) return;
    const fresh = this.lib[this.view.kind][this.view.id];
    if (!fresh) return this.close();
    if (this.saving || (this.editor.busy && this.editor.busy())) return;
    if (JSON.stringify(fresh) !== JSON.stringify(this.item)) {
      this.item = clone(fresh);
      this.editor.setItem(this.item);
    } else if (this.editor.libChanged) this.editor.libChanged();
    $('crumb').textContent = fresh.name;
  },

  // Save the open item. Saves go one at a time, in order.
  save() {
    if (!this.view || this.view.kind === 'uploads') return;
    const kind = this.view.kind, body = clone(this.item);
    this.lib[kind][body.id] = body;
    this.saving++;
    this.saveChain = this.saveChain
      .then(() => this.api('PUT', '/api/item/' + kind, body))
      .catch((e) => this.oops(e))
      .then(() => { if (--this.saving === 0) return this.loadLib(); });
    return this.saveChain;
  },

  open(kind, id) {
    const item = this.lib[kind] && this.lib[kind][id];
    if (!item || !this.editors[kind]) return;
    this.close(true);
    this.view = { kind, id };
    document.body.dataset.kind = kind;   // lets the layout suit what is open
    this.item = clone(item);
    const tab = TABS.find((t) => t.kind === kind && (!t.filter || t.filter(item)));
    if (tab) this.tab = tab.id;
    this.editor = new this.editors[kind]();
    this.editor.mount($('editor'), this.item);
    $('crumb').textContent = item.name;
    $('play').hidden = !this.editor.play;
    $('itemTools').hidden = false;
    $('itemTools').querySelector('[data-do=copy]').hidden = kind === 'uploads';
    history.replaceState(null, '', '#' + kind + '/' + id);
    this.renderList();
  },

  close(quiet) {
    if (this.editor && this.editor.unmount) this.editor.unmount();
    this.player.stop(); this.player.scene = null; this.player.cast = [];
    this.editor = null; this.view = null; this.item = null;
    $('editor').replaceChildren();
    $('crumb').textContent = '';
    $('play').hidden = true; $('itemTools').hidden = true;
    this.hint('');
    if (!quiet) { history.replaceState(null, '', '#'); this.renderList(); }
  },

  image(id) {
    const u = this.lib.uploads[id];
    if (!u) return null;
    let img = this.images[id];
    if (!img) {
      img = this.images[id] = new Image();
      img.onload = () => { img.ready = true; this.renderList(); };
      img.src = '/uploads/' + u.file;
    }
    return img.ready ? img : null;
  },

  drawOpts() { return { image: (id) => this.image(id), mosaic: $('tvlook').checked }; },

  thumb(kind, item) {
    if (kind === 'uploads') return h('img', { src: '/uploads/' + item.file, alt: '' });
    const c = h('canvas', { width: 104, height: 78 }), ctx = c.getContext('2d');
    ctx.scale(104 / 320, 104 / 320);
    try {
      if (kind === 'puppets') this.drawPuppetFit(ctx, item, '#e9e4f5');
      else if (kind === 'backdrops') DTV.drawBackdrop(ctx, item, this.lib, this.drawOpts());
      else if (kind === 'scenes' || kind === 'shows') {
        const scene = kind === 'scenes' ? item : this.lib.scenes[item.scenes[0]];
        const p = new DTV.Player(this.lib);
        if (scene) { p.load(scene); p.draw(ctx, this.drawOpts()); } else { ctx.fillStyle = '#2b2540'; ctx.fillRect(0, 0, 320, 240); }
      } else {
        ctx.fillStyle = '#e9e4f5'; ctx.fillRect(0, 0, 320, 240);
        ctx.font = '150px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🤸', 160, 130);
      }
    } catch (e) { console.error(e); }
    return c;
  },

  // Draw a puppet as large as fits the stage; returns the placement used.
  drawPuppetFit(ctx, puppet, bg, pose) {
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, 320, 240); }
    const b = DTV.puppetBounds(puppet);
    const k = Math.min(200 / Math.max(10, b.b - b.t), 280 / Math.max(10, b.r - b.l), 4);
    const st = { x: 160 - (b.l + b.r) / 2 * k, y: 120 - (b.t + b.b) / 2 * k, scale: k, face: 1, pose: pose || null };
    DTV.drawPuppet(ctx, puppet, st);
    return st;
  },

  renderList() {
    $('tabs').replaceChildren(...TABS.map((t) => h('button', { class: t.id === this.tab ? 'on' : '', onclick: () => { this.tab = t.id; this.renderList(); } }, t.icon, h('span', {}, t.label))));
    const tab = TABS.find((t) => t.id === this.tab);
    this.renderShowBar();
    const out = [];
    for (const sec of this.sections(tab)) {
      // A section with a title folds away. Unless she has tapped it, it is open when it is
      // the show being worked on, or when it holds the item that is open.
      const holdsOpen = !!this.view && this.view.kind === tab.kind && sec.items.some((it) => it.id === this.view.id);
      const open = !sec.title || (sec.key in this.folds ? this.folds[sec.key] : sec.open || holdsOpen);
      if (sec.title) {
        out.push(h('button', { class: 'fold' + (open ? ' open' : ''), 'data-show': sec.show || null, onclick: () => { this.folds[sec.key] = !open; this.renderList(); } },
          h('span', { class: 'arrow' }, open ? '▾' : '▸'), h('span', { class: 'name' }, sec.title), h('span', { class: 'count' }, String(sec.items.length))));
      }
      if (!open) continue;
      sec.items.forEach((it, n) => {
        const on = this.view && this.view.kind === tab.kind && this.view.id === it.id;
        out.push(h('button', { class: 'item' + (on ? ' on' : ''), 'data-id': it.id, onclick: () => this.open(tab.kind, it.id) }, this.thumb(tab.kind, it), h('span', {}, (sec.numbered ? (n + 1) + '. ' : '') + it.name)));
      });
    }
    if (!out.length) out.push(h('div', { class: 'empty' }, 'Nothing here yet. Tap New, or ask Claude!'));
    $('list').replaceChildren(...out);
    const lit = $('list').querySelector('.item.on');
    if (lit && lit.scrollIntoView) lit.scrollIntoView({ block: 'nearest' });
    $('newItem').textContent = tab.id === 'uploads' ? '📷 Add photo' : '＋ New';
  },

  // The show being worked on: the open show, or the show the open scene belongs to.
  // It stays the same while she looks at puppets and places, so the scene list does not jump about.
  workingShow() {
    const v = this.view, before = this.curShow;
    if (v && v.kind === 'shows') this.curShow = v.id;
    else if (v && v.kind === 'scenes') {
      const homes = Object.values(this.lib.shows).filter((s) => s.scenes.includes(v.id));
      if (homes.length && !homes.some((s) => s.id === this.curShow)) this.curShow = homes[0].id;
    }
    if (!this.lib.shows[this.curShow]) this.curShow = null;
    if (this.curShow !== before) this.folds = {};   // moving to another show folds the old one away again
    return this.curShow;
  },

  // The library list for one tab, as sections: { key, title, items, open, numbered, show }.
  sections(tab) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    if (tab.kind === 'scenes') {
      // Scenes are sorted into their shows, in story order. The show being worked on comes first.
      const cur = this.workingShow(), placed = new Set(), out = [];
      const shows = Object.values(this.lib.shows).sort((a, b) => (b.id === cur) - (a.id === cur) || byName(a, b));
      for (const show of shows) {
        const items = [...new Set(show.scenes)].map((id) => this.lib.scenes[id]).filter(Boolean);
        items.forEach((s) => placed.add(s.id));
        if (items.length) out.push({ key: 'show:' + show.id, title: show.name, items, open: show.id === cur, numbered: true, show: show.id });
      }
      const loose = Object.values(this.lib.scenes).filter((s) => !placed.has(s.id)).sort(byName);
      if (loose.length) out.push({ key: 'loose', title: out.length ? 'Not in a show yet' : '', items: loose, open: !cur });
      return out;
    }
    // Puppets, props and places: the ones in the show being worked on come first, and the rest fold away.
    const show = this.lib.shows[this.workingShow()], used = new Set();
    if (show && (tab.kind === 'puppets' || tab.kind === 'backdrops')) {
      for (const sc of show.scenes.map((id) => this.lib.scenes[id]).filter(Boolean)) {
        if (tab.kind === 'backdrops') used.add(sc.backdrop); else sc.cast.forEach((c) => used.add(c.puppet));
      }
    }
    const all = Object.values(this.lib[tab.kind]).filter(tab.filter || (() => true));
    const mine = all.filter((it) => used.has(it.id)).sort(byName), groups = {};
    for (const it of all.filter((it) => !used.has(it.id))) (groups[it.group || ''] = groups[it.group || ''] || []).push(it);
    const rest = Object.keys(groups).sort().map((g) => ({ key: tab.id + ':' + g, title: g || (mine.length ? 'Others' : ''), items: groups[g].sort(byName), open: !mine.length }));
    return (mine.length ? [{ key: tab.id + ':inshow', title: 'In ' + show.name, items: mine, open: true }] : []).concat(rest);
  },

  // The bar along the bottom that says which show is being worked on, with its scenes in order as small pictures.
  // It stays while she looks at a puppet or a place, so she can always get back.
  renderShowBar() {
    const bar = $('showBar'), show = this.lib.shows[this.workingShow()], v = this.view;
    bar.hidden = !show || (!!v && v.kind === 'shows');   // the story view is itself the line of scenes
    if (v && this.item) {
      const n = show && v.kind === 'scenes' ? show.scenes.indexOf(v.id) : -1;
      $('crumb').textContent = n >= 0 ? `${show.name}  ›  ${n + 1}. ${this.item.name}` : this.item.name;
    }
    if (!show) return;
    const scenes = [...new Set(show.scenes)].map((id) => this.lib.scenes[id]).filter(Boolean);
    const at = v && v.kind === 'scenes' ? scenes.findIndex((s) => s.id === v.id) : -1;
    const step = (d) => { const s = scenes[at + d]; if (s) this.open('scenes', s.id); };
    bar.replaceChildren(
      h('button', { class: 'showName' + (v && v.kind === 'shows' && v.id === show.id ? ' on' : ''), title: 'Open the whole show', onclick: () => this.open('shows', show.id) }, '🎬 ', h('span', {}, show.name)),
      h('button', { class: 'small', title: 'The scene before', disabled: at <= 0, onclick: () => step(-1) }, '◀'),
      h('div', { class: 'strip' }, scenes.map((s, i) => h('button', { class: 'frame' + (i === at ? ' on' : ''), title: s.name, onclick: () => this.open('scenes', s.id) }, this.thumb('scenes', s), h('span', {}, String(i + 1))))),
      h('button', { class: 'small', title: 'The next scene', disabled: at < 0 || at >= scenes.length - 1, onclick: () => step(1) }, '▶'));
    this.dragScroll(bar.querySelector('.strip'));
    const lit = bar.querySelector('.frame.on');
    if (lit && lit.scrollIntoView) lit.scrollIntoView({ block: 'nearest', inline: 'center' });
  },

  // Make a sideways strip easy to move with a mouse: drag it, or roll the wheel. (Fingers already can.)
  dragScroll(el) {
    let from = null, moved = false;
    el.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { from = { x: e.clientX, left: el.scrollLeft }; moved = false; } });
    el.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (Math.abs(e.clientX - from.x) > 5) { moved = true; el.classList.add('dragging'); }
      if (moved) el.scrollLeft = from.left - (e.clientX - from.x);
    });
    const done = () => { from = null; el.classList.remove('dragging'); };
    el.addEventListener('pointerup', done);
    el.addEventListener('pointerleave', done);
    // a drag must not also count as a tap on the scene under the mouse
    el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  },

  groupNames() {
    const s = new Set();
    for (const kind in this.lib) for (const it of Object.values(this.lib[kind])) if (it.group) s.add(it.group);
    return [...s].sort();
  },

  // ---------- dialogs ----------
  dialog(...kids) {
    const d = $('dlg');
    d.replaceChildren(...kids);
    if (!d.open) d.showModal();
    return d;
  },
  closeDialog() { if ($('dlg').open) $('dlg').close(); },

  async create(kind, item) {
    try {
      const saved = await this.api('PUT', '/api/item/' + kind, item);
      await this.loadLib();
      this.open(kind, saved.id);
    } catch (e) { this.oops(e); }
  },

  newItem() {
    const tab = this.tab, T = DTV.templates;
    if (tab === 'uploads') return $('photoInput').click();
    if (tab === 'shows') return this.create('shows', { name: 'New show', scenes: [] });
    if (tab === 'scenes') return this.create('scenes', { name: 'New scene', backdrop: Object.keys(this.lib.backdrops)[0] || null, cast: [], beats: [{ steps: [] }] });
    if (tab === 'backdrops') return this.create('backdrops', { name: 'New place', bands: [{ y: 0, c: '#8fd3f4' }, { y: 180, c: '#66bb6a' }], shapes: [] });
    if (tab === 'props') return this.create('puppets', Object.assign({ name: 'New prop' }, T.blank('prop')));
    if (tab === 'actions') {
      return this.dialog(h('h2', {}, 'New move'), h('p', {}, 'Claude is good at inventing moves. Try saying: “Make a new move where the arms flap like a bird.”'),
        h('div', { class: 'foot' }, h('button', { onclick: () => this.closeDialog() }, 'OK')));
    }
    const pick = (label, make) => h('button', { onclick: () => { this.closeDialog(); this.create('puppets', Object.assign({ name: 'New puppet' }, make())); } }, label);
    this.dialog(h('h2', {}, 'New puppet: start from…'),
      h('div', { class: 'grid' }, pick('🧍 A person', () => T.person({})), pick('🐕 An animal', () => T.animal({})), pick('✏ A blank page', () => T.blank('character'))),
      h('div', { class: 'foot' }, h('button', { onclick: () => this.closeDialog() }, 'Cancel')));
  },

  async itemTool(what) {
    const { kind, id } = this.view, item = this.lib[kind][id];
    const put = (name, group) => (kind === 'uploads'
      ? this.api('PUT', '/api/upload/' + id, { name, group }).then(() => this.loadLib())
      : (Object.assign(this.item, { name, group }), this.save()));
    try {
      if (what === 'rename') {
        const name = prompt('What should it be called?', item.name);
        if (name && name.trim()) await put(name.trim(), item.group);
      } else if (what === 'group') {
        const names = this.groupNames();
        const g = prompt('Which group does it belong to?' + (names.length ? '\nGroups so far: ' + names.join(', ') : '') + '\n(Leave empty for no group)', item.group || '');
        if (g !== null) await put(item.name, g.trim());
      } else if (what === 'copy') {
        const copy = clone(this.item); delete copy.id; copy.name = (item.name + ' copy').slice(0, 40);
        await this.create(kind, copy);
      } else if (what === 'delete') {
        if (!confirm('Delete "' + item.name + '"?')) return;
        await this.api('DELETE', '/api/item/' + kind + '/' + id);
        this.close();
      }
    } catch (e) { this.oops(e); }
  },

  // Shrink a photo in the browser and work out its mosaic (FORMAT.md, "Photos"), then upload it.
  async addPhoto(file) {
    try {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('That file is not a picture.')); i.src = URL.createObjectURL(file); });
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const big = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      big.getContext('2d').drawImage(img, 0, 0, big.width, big.height);
      const small = h('canvas', { width: 32, height: 24 }), sc = small.getContext('2d');
      const f = Math.max(32 / img.width, 24 / img.height);
      sc.drawImage(img, (32 - img.width * f) / 2, (24 - img.height * f) / 2, img.width * f, img.height * f);
      const px = sc.getImageData(0, 0, 32, 24).data;
      let data = '';
      for (let i = 0; i < 32 * 24; i++) for (let j = 0; j < 3; j++) data += px[i * 4 + j].toString(16).padStart(2, '0');
      URL.revokeObjectURL(img.src);
      const name = (prompt('What is this a picture of?', 'My drawing') || 'My drawing').trim();
      const saved = await this.api('POST', '/api/upload', { name, dataUrl: big.toDataURL('image/jpeg', 0.85), mosaic: { w: 32, h: 24, data } });
      await this.loadLib();
      this.open('uploads', saved.id);
    } catch (e) { this.oops(e); }
  },

  // ---------- chat ----------
  addMsg(m) {
    const box = $('msgs'), last = box.lastElementChild;
    if (m.role === 'doing' && last && last.classList.contains('doing')) last.textContent = m.text + '…';
    else box.append(h('div', { class: 'msg ' + m.role }, m.role === 'doing' ? m.text + '…' : m.text));
    box.scrollTop = box.scrollHeight;
  },

  setBusy(busy) { $('busy').hidden = !busy; const box = $('msgs'); box.scrollTop = box.scrollHeight; },

  sendChat(text) {
    text = (text == null ? $('say').value : text).trim();
    if (!text) return;
    $('say').value = '';
    const v = this.view;
    const screen = v ? `${v.kind} "${this.lib[v.kind][v.id].name}" (id ${v.id})` : 'nothing is open';
    this.api('POST', '/api/chat', { text, screen, view: v ? { kind: v.kind, id: v.id } : null }).catch((e) => this.oops(e));
  },

  setupMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Browsers only allow the microphone on https pages or on localhost.
    if (!SR || !window.isSecureContext) return;
    const mic = $('mic');
    mic.hidden = false;
    let rec = null;
    let quiet = false;
    // hold = true while the space bar is held: keep listening through pauses until it is let go.
    const listen = (hold) => {
      if (rec) return rec.stop();
      quiet = !!hold;
      rec = new SR();
      rec.continuous = !!hold;
      rec.lang = navigator.language || 'en-GB';
      rec.interimResults = true;
      rec.onresult = (e) => { $('say').value = [...e.results].map((r) => r[0].transcript).join(' '); };
      const hint = $('say').placeholder;
      let problem = '';
      rec.onend = () => {
        rec = null; mic.classList.remove('on'); $('say').placeholder = hint;
        if (problem) this.addMsg({ role: 'error', text: problem });
        else if ($('say').value.trim()) this.sendChat();
        else if (!quiet) this.addMsg({ role: 'doing', text: 'I did not hear anything. Tap the microphone and try again.' });
      };
      rec.onerror = (e) => {
        console.warn('speech recognition error:', e.error, e.message);
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        problem = {
          'not-allowed': 'The microphone is switched off for this page. A grown-up can allow it with the padlock next to the web address.',
          'service-not-allowed': 'This browser does not allow talking to type. Try Chrome or Edge.',
          'audio-capture': 'I cannot find a microphone on this computer.',
          'network': 'Talking to type does not work in this browser (it needs Chrome or Edge, and the internet).',
          'language-not-supported': 'Talking to type does not know this language.',
        }[e.error] || `The microphone did not work (${e.error}).`;
      };
      mic.classList.add('on');
      $('say').placeholder = hold ? 'Listening… let go of the space bar when you finish' : 'Listening… tap the microphone again when you finish';
      try { rec.start(); } catch (e) { problem = `The microphone did not start (${e.message}).`; rec.onend(); }
    };
    mic.onclick = () => listen(false);
    mic.title = 'Talk (or hold the space bar)';

    // Push to talk: hold the space bar anywhere except while typing.
    const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    let held = false;
    const letGo = () => { if (!held) return; held = false; if (rec) rec.stop(); };
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || (!held && typing(e.target))) return;
      e.preventDefault();               // no page scroll, no pressing of whichever button was last clicked
      if (e.repeat || held) return;
      held = true;
      if (!rec) listen(true);
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && held) { e.preventDefault(); letGo(); } });
    window.addEventListener('blur', letGo);
  },

  stopAll() {
    if (this.editor && this.editor.stop) this.editor.stop();
    this.player.playing = false;
    if (window.speechSynthesis) speechSynthesis.cancel();
    this.api('POST', '/api/chat/stop').catch(() => {});
  },

  onUi(c) {
    if (c.cmd === 'show' || c.cmd === 'play') {
      // The library event for a change may still be on its way; make sure we have the item first.
      const go = () => { this.open(c.kind, c.id); if (c.cmd === 'play' && this.editor && this.editor.play) this.editor.play(); };
      if (this.lib[c.kind] && this.lib[c.kind][c.id] && !this.saving) this.loadLib().then(go); else this.loadLib().then(go);
    } else if (c.cmd === 'stop') { if (this.editor && this.editor.stop) this.editor.stop(); }
    else if (c.cmd === 'snap') {
      requestAnimationFrame(() => this.api('POST', '/api/snap', { id: c.id, dataUrl: $('stage').toDataURL('image/jpeg', 0.8) }).catch(() => {}));
    }
  },

  // ---------- send to TV ----------
  async sendToTv() {
    const targets = await this.api('GET', '/api/targets');
    const shows = Object.values(this.lib.shows);
    if (!shows.length) return this.oops('Make a show first!');
    const showSel = h('select', {}, shows.map((s) => h('option', { value: s.id, selected: this.view && this.view.id === s.id }, s.name)));
    const last = localStorage.getItem('dolltv-target');
    const pick = targets.some((t) => t.id === last) ? last : (targets.find((t) => t.default) || targets[0]).id;
    const tSel = h('select', {}, targets.map((t) => h('option', { value: t.id, selected: t.id === pick }, t.name)));
    const out = h('div', {});
    const build = async () => {
      localStorage.setItem('dolltv-target', tSel.value);
      try {
        const r = await this.api('POST', '/api/build', { target: tSel.value, show: showSel.value });
        out.replaceChildren(
          h('p', {}, r.fits ? `✅ “${r.showName}” is ready: ${r.files.length} files, ${Math.ceil(r.bytes / 1024)} KB.` : `🛑 “${r.showName}” is too big for this TV. It needs fixing before it will play.`),
          this.fitReport(r),
          r.warnings.length ? h('div', {}, h('b', {}, 'Things to know:'), h('ul', {}, r.warnings.map((w) => h('li', {}, w)))) : null,
          h('p', { class: 'note' }, 'For grown-ups: files are in ', h('code', {}, r.dir), ' and served at ', h('code', {}, `${location.origin}/tv/${r.target}/${r.show}/manifest.json`), '. ', r.notes.join(' ')),
          r.install && r.install.length ? h('p', { class: 'note' }, 'To put it on the TV, from the doll-tv folder:', r.install.map((l) => [h('br'), h('code', {}, l)])) : null);
      } catch (e) { out.replaceChildren(h('p', {}, '⚠ ' + e.message)); }
    };
    this.dialog(h('h2', {}, '📺 Send to TV'), h('label', {}, 'Show', showSel), h('label', {}, 'Which TV', tSel), out,
      h('div', { class: 'foot' }, h('button', { onclick: () => this.closeDialog() }, 'Close'), h('button', { class: 'go', onclick: build }, 'Get it ready')));
  },

  // ---------- start ----------
  async start() {
    window.addEventListener('error', (e) => this.oops(e.message));
    window.addEventListener('unhandledrejection', (e) => this.oops(e.reason));
    this.player = new DTV.Player({ puppets: {}, actions: {}, backdrops: {}, scenes: {}, shows: {}, uploads: {} });
    const canvas = $('stage'), ctx = canvas.getContext('2d');

    $('newItem').onclick = () => this.newItem();
    $('undo').onclick = () => this.api('POST', '/api/undo').catch((e) => this.oops(e));
    $('sendtv').onclick = () => this.sendToTv().catch((e) => this.oops(e));
    $('play').onclick = () => this.editor && this.editor.play && this.editor.play();
    $('stopAll').onclick = () => this.stopAll();
    $('itemTools').onclick = (e) => { const b = e.target.closest('button'); if (b && this.view) this.itemTool(b.dataset.do); };
    $('photoInput').onchange = (e) => { if (e.target.files[0]) this.addPhoto(e.target.files[0]); e.target.value = ''; };
    $('sendMsg').onclick = () => this.sendChat();
    $('say').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.sendChat(); } };
    $('newChat').onclick = () => { if (confirm('Start a fresh chat with Claude? (Your shows are kept.)')) this.api('POST', '/api/chat/new'); };
    this.aloud = localStorage.getItem('dolltv-aloud') === '1';
    const aloudBtn = $('aloud');
    const showAloud = () => { aloudBtn.textContent = this.aloud ? '🔊' : '🔈'; aloudBtn.classList.toggle('on', this.aloud); };
    aloudBtn.onclick = () => { this.aloud = !this.aloud; localStorage.setItem('dolltv-aloud', this.aloud ? '1' : '0'); showAloud(); };
    showAloud();
    $('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) this.closeDialog(); });
    $('tvlook').onchange = () => this.renderList();
    $('tvfit').onclick = () => this.fitDetails();
    // The fiddly controls (class "extra") stay out of the way until More is tapped.
    const more = (on) => { document.body.classList.toggle('more', on); $('moreBtn').textContent = on ? '⚙ Less' : '⚙ More'; $('moreBtn').classList.toggle('on', on); localStorage.setItem('dolltv-more', on ? '1' : '0'); };
    $('moreBtn').onclick = () => more(!document.body.classList.contains('more'));
    more(localStorage.getItem('dolltv-more') === '1');
    this.setupMic();

    // pen, finger and mouse all arrive as pointer events, in stage units
    const point = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left - canvas.clientLeft) * 320 / canvas.clientWidth, y: (e.clientY - r.top - canvas.clientTop) * 240 / canvas.clientHeight };
    };
    let held = false;
    canvas.addEventListener('pointerdown', (e) => { if (!this.editor || !this.editor.down) return; held = true; canvas.setPointerCapture(e.pointerId); this.editor.down(point(e), e); e.preventDefault(); });
    canvas.addEventListener('pointermove', (e) => { if (held && this.editor && this.editor.move) this.editor.move(point(e), e); });
    const lift = (e) => { if (!held) return; held = false; if (this.editor && this.editor.up) this.editor.up(point(e), e); };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);

    await this.loadLib();
    this.loadFit();
    const chat = await this.api('GET', '/api/chat');
    chat.log.forEach((m) => this.addMsg(m));
    this.setBusy(chat.busy);
    if (!chat.log.length) this.addMsg({ role: 'claude', text: 'Hi! I can help you make puppet shows. Tell me what you would like to make!' });

    const es = new EventSource('/api/events');
    es.addEventListener('lib', () => { if (!this.saving) this.loadLib().catch(() => {}); clearTimeout(this.fitTimer); this.fitTimer = setTimeout(() => this.loadFit(), 300); });
    es.addEventListener('ui', (e) => this.onUi(JSON.parse(e.data)));
    es.addEventListener('chat', (e) => {
      const m = JSON.parse(e.data);
      this.addMsg(m);
      if (m.role === 'claude' && this.aloud && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(m.text));
    });
    es.addEventListener('busy', (e) => this.setBusy(JSON.parse(e.data).busy));
    es.addEventListener('chatreset', () => { $('msgs').replaceChildren(); });

    const m = /^#(\w+)\/(.+)$/.exec(location.hash);
    if (m && this.lib[m[1]] && this.lib[m[1]][decodeURIComponent(m[2])]) this.open(m[1], decodeURIComponent(m[2]));
    else { const first = Object.keys(this.lib.shows)[0]; if (first) this.open('shows', first); else this.close(); }

    let last = performance.now();
    const frame = (t) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      ctx.setTransform(3, 0, 0, 3, 0, 0);
      ctx.fillStyle = '#2b2540'; ctx.fillRect(0, 0, 320, 240);
      try { if (this.editor) this.editor.draw(ctx, dt); } catch (e) { console.error(e); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },
};
