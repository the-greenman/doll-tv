// The library: everything the studio knows, kept in one JSON file plus a folder of photos.
// Every change goes through here, so undo and "tell every open screen" live here too.
const fs = require('fs');
const path = require('path');
const { KINDS, Invalid, clean, usedBy, slug, text } = require('./schema');
const seed = require('./seed');

const UNDO_STEPS = 40;

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'library.json');
    this.uploadDir = path.join(dir, 'uploads');
    fs.mkdirSync(this.uploadDir, { recursive: true });
    this.undoStack = [];
    this.onChange = () => {};
    this.lib = { puppets: {}, actions: {}, backdrops: {}, scenes: {}, shows: {}, uploads: {} };
    if (fs.existsSync(this.file)) {
      Object.assign(this.lib, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } else {
      for (const kind of ['actions', 'puppets', 'backdrops', 'scenes', 'shows']) {
        for (const item of seed[kind]) { const c = clean(kind, item, this.lib); this.lib[kind][c.id] = c; }
      }
      this.write();
    }
  }

  write() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.lib));
    fs.renameSync(tmp, this.file);
  }

  // Run a change; on success remember the state before it, save, and announce it.
  change(fn) {
    const before = JSON.stringify(this.lib);
    const result = fn();
    this.undoStack.push(before);
    if (this.undoStack.length > UNDO_STEPS) this.undoStack.shift();
    this.write();
    this.onChange();
    return result;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.lib = JSON.parse(this.undoStack.pop());
    this.write();
    this.onChange();
    return true;
  }

  save(kind, item) {
    const c = clean(kind, item, this.lib);
    return this.change(() => (this.lib[kind][c.id] = c));
  }

  remove(kind, id) {
    if (!KINDS.includes(kind) && kind !== 'uploads') throw new Invalid(`Unknown kind "${kind}".`);
    if (!this.lib[kind][id]) throw new Invalid(`There is no ${kind} item with id "${id}".`);
    const users = usedBy(kind, id, this.lib);
    if (users.length) throw new Invalid(`"${this.lib[kind][id].name}" is still used by ${users.join(', ')}. Take it out of there first.`);
    // Photo files are left on disk so that undo can bring the photo back.
    this.change(() => { delete this.lib[kind][id]; });
  }

  // A photo arrives already shrunk by the browser, with its mosaic worked out.
  addUpload(name, dataUrl, mosaic) {
    const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl || '');
    if (!m) throw new Invalid('The photo must be a JPEG or PNG.');
    if (!mosaic || mosaic.w !== 32 || mosaic.h !== 24 || !/^[0-9a-f]{4608}$/.test(mosaic.data)) throw new Invalid('The photo is missing its mosaic.');
    const base = slug(name || 'photo');
    let id = base;
    for (let n = 2; this.lib.uploads[id]; n++) id = base + '-' + n;
    const file = id + (m[1] === 'png' ? '.png' : '.jpg');
    fs.writeFileSync(path.join(this.uploadDir, file), Buffer.from(m[2], 'base64'));
    const item = { id, name: text(name, 40) || 'Photo', group: '', file, mosaic: { w: 32, h: 24, data: mosaic.data } };
    return this.change(() => (this.lib.uploads[id] = item));
  }

  renameUpload(id, name, group) {
    const u = this.lib.uploads[id];
    if (!u) throw new Invalid(`There is no photo with id "${id}".`);
    return this.change(() => Object.assign(u, { name: text(name, 40) || u.name, group: text(group, 30) }));
  }

  overview() {
    const out = {};
    for (const kind of [...KINDS, 'uploads']) {
      out[kind] = Object.values(this.lib[kind]).map((i) => {
        const o = { id: i.id, name: i.name };
        if (i.group) o.group = i.group;
        if (kind === 'puppets') { o.kind = i.kind; o.parts = i.parts.map((p) => p.name); }
        if (kind === 'actions') o.moves = [...Object.keys(i.tracks), ...(i.lift.length ? ['(lift)'] : [])];
        if (kind === 'scenes') { o.backdrop = i.backdrop; o.cast = i.cast.map((c) => `${c.key}=${c.puppet}`); o.beats = i.beats.length; }
        if (kind === 'shows') o.scenes = i.scenes;
        return o;
      });
    }
    return out;
  }
}

module.exports = { Store };
