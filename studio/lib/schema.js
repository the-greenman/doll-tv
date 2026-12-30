// Checks and tidies library items so that everything stored follows FORMAT.md,
// whether it came from the editor or from Claude. Errors are written to be read
// by whoever made the mistake, so they say what to do instead.
const KINDS = ['puppets', 'actions', 'backdrops', 'scenes', 'shows'];
const STEP_DOES = ['walk', 'say', 'act', 'turn', 'wait', 'show', 'hide'];
const MAX_SAY = 38;

class Invalid extends Error {}
const fail = (msg) => { throw new Invalid(msg); };

const num = (v, def, lo, hi) => {
  v = Number(v);
  if (!isFinite(v)) v = def;
  return Math.round(Math.max(lo, Math.min(hi, v)) * 100) / 100;
};
const colour = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '#888888');
const text = (v, max) => String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const slug = (s) => text(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'thing';
const points = (pts, max) => (Array.isArray(pts) ? pts : []).slice(0, max)
  .filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [num(p[0], 0, -400, 720), num(p[1], 0, -400, 640)]);

function shape(s) {
  if (!s || typeof s !== 'object') fail('Each shape must be an object like {"t":"circle","x":0,"y":0,"r":5,"c":"#ff0000"}.');
  const out = { t: s.t, c: colour(s.c) };
  const P = (k, def, lo, hi) => { out[k] = num(s[k], def, lo, hi); };
  if (s.t === 'circle') { P('x', 0, -400, 720); P('y', 0, -400, 640); P('r', 5, 0.5, 200); }
  else if (s.t === 'ellipse') { P('x', 0, -400, 720); P('y', 0, -400, 640); P('rx', 5, 0.5, 200); P('ry', 5, 0.5, 200); }
  else if (s.t === 'rect') { P('x', 0, -400, 720); P('y', 0, -400, 640); P('w', 10, 0.5, 400); P('h', 10, 0.5, 400); }
  else if (s.t === 'poly') { out.pts = points(s.pts, 40); if (out.pts.length < 3) fail('A "poly" shape needs at least 3 points in "pts".'); }
  else if (s.t === 'line') { out.pts = points(s.pts, 60); P('w', 2, 0.5, 30); if (!out.pts.length) fail('A "line" shape needs points in "pts".'); }
  else fail(`Unknown shape type "${s.t}". Use circle, ellipse, rect, poly or line.`);
  if (s.role === 'eye' || s.role === 'mouth') out.role = s.role;
  return out;
}

const shapes = (list, max) => (Array.isArray(list) ? list : []).slice(0, max).map(shape);

function track(t) {
  const keys = (Array.isArray(t) ? t : []).filter((k) => Array.isArray(k) && k.length >= 2)
    .map((k) => [num(k[0], 0, 0, 1), num(k[1], 0, -720, 720)]).sort((a, b) => a[0] - b[0]).slice(0, 16);
  return keys;
}

const normalise = {
  puppets(p) {
    const out = { kind: p.kind === 'prop' ? 'prop' : 'character', parts: [] };
    if (p.trace) out.trace = text(p.trace, 60);
    const seen = {};
    for (const part of Array.isArray(p.parts) ? p.parts.slice(0, 16) : []) {
      const id = slug(part.id || part.name);
      if (seen[id]) fail(`Two parts share the id "${id}". Give every part its own id.`);
      seen[id] = true;
      out.parts.push({
        id, name: slug(part.name || id).replace(/-/g, '_'), parent: part.parent ? slug(part.parent) : null,
        x: num(part.x, 0, -300, 300), y: num(part.y, 0, -300, 300), shapes: shapes(part.shapes, 40),
      });
    }
    if (!out.parts.length) fail('A puppet needs at least one part.');
    for (const part of out.parts) {
      if (part.parent && !seen[part.parent]) fail(`Part "${part.id}" has parent "${part.parent}", which is not a part of this puppet.`);
      let hops = 0;
      for (let q = part; q && q.parent; q = out.parts.find((o) => o.id === q.parent)) {
        if (++hops > out.parts.length) fail(`Part "${part.id}" is its own ancestor. Parents must not form a loop.`);
      }
    }
    return out;
  },

  actions(a) {
    const out = { dur: num(a.dur, 1, 0.1, 10), tracks: {}, lift: track(a.lift) };
    for (const name in a.tracks || {}) {
      const keys = track(a.tracks[name]);
      if (keys.length) out.tracks[slug(name).replace(/-/g, '_')] = keys;
    }
    return out;
  },

  backdrops(b, lib) {
    const out = { bands: [], shapes: shapes(b.shapes, 60), photo: null };
    for (const band of Array.isArray(b.bands) ? b.bands.slice(0, 8) : []) out.bands.push({ y: num(band.y, 0, 0, 239), c: colour(band.c) });
    out.bands.sort((p, q) => p.y - q.y);
    if (!out.bands.length) out.bands.push({ y: 0, c: '#8fd3f4' });
    out.bands[0].y = 0;
    if (b.photo) {
      if (!lib.uploads[b.photo]) fail(`There is no photo with id "${b.photo}".`);
      out.photo = b.photo;
    }
    return out;
  },

  scenes(s, lib) {
    const out = { backdrop: null, cast: [], beats: [] };
    if (s.backdrop) {
      if (!lib.backdrops[s.backdrop]) fail(`There is no backdrop with id "${s.backdrop}".`);
      out.backdrop = s.backdrop;
    }
    const keys = {};
    for (const c of Array.isArray(s.cast) ? s.cast.slice(0, 8) : []) {
      if (!lib.puppets[c.puppet]) fail(`Cast member "${c.key}" uses puppet "${c.puppet}", which does not exist.`);
      const key = slug(c.key || c.puppet);
      if (keys[key]) fail(`Two cast members share the key "${key}". Give each its own key.`);
      keys[key] = true;
      out.cast.push({
        key, puppet: c.puppet, x: num(c.x, 160, -200, 520), y: num(c.y, 222, -100, 340),
        scale: num(c.scale, 1, 0.2, 3), face: c.face === -1 ? -1 : 1, visible: c.visible !== false,
      });
    }
    for (const beat of Array.isArray(s.beats) ? s.beats.slice(0, 80) : []) {
      const steps = [];
      for (const st of Array.isArray(beat.steps) ? beat.steps.slice(0, 8) : []) {
        if (!STEP_DOES.includes(st.do)) fail(`Unknown step "${st.do}". Use one of: ${STEP_DOES.join(', ')}.`);
        const o = { do: st.do };
        if (st.do !== 'wait') {
          o.who = slug(st.who);
          if (!keys[o.who]) fail(`A "${st.do}" step is for "${st.who}", who is not in this scene's cast (${Object.keys(keys).join(', ') || 'empty'}).`);
        }
        if (st.do === 'walk') {
          if (st.x != null) o.x = num(st.x, 160, -200, 520);
          if (st.y != null) o.y = num(st.y, 222, -100, 340);
          if (st.speed != null) o.speed = num(st.speed, 60, 5, 400);
          if (st.action) { if (!lib.actions[st.action]) fail(`There is no action with id "${st.action}".`); o.action = st.action; }
        } else if (st.do === 'say') {
          o.text = text(st.text, MAX_SAY);
          if (st.secs != null) o.secs = num(st.secs, 2, 0.2, 20);
        } else if (st.do === 'act') {
          if (!lib.actions[st.action]) fail(`There is no action with id "${st.action}".`);
          o.action = st.action; o.times = num(st.times, 1, 1, 20);
        } else if (st.do === 'turn') o.dir = ['left', 'right'].includes(st.dir) ? st.dir : 'flip';
        else if (st.do === 'wait') o.secs = num(st.secs, 1, 0.1, 30);
        steps.push(o);
      }
      out.beats.push({ steps });
    }
    return out;
  },

  shows(s, lib) {
    const out = { scenes: [] };
    for (const id of Array.isArray(s.scenes) ? s.scenes.slice(0, 40) : []) {
      if (!lib.scenes[id]) fail(`There is no scene with id "${id}".`);
      out.scenes.push(id);
    }
    return out;
  },
};

// Returns a clean copy of item, with id, name and group filled in.
function clean(kind, item, lib) {
  if (!KINDS.includes(kind)) fail(`Unknown kind "${kind}". Use one of: ${KINDS.join(', ')}.`);
  if (!item || typeof item !== 'object') fail('The item must be an object.');
  const out = normalise[kind](item, lib);
  out.name = text(item.name, 40) || 'Untitled';
  out.group = text(item.group, 30);
  let id = item.id ? slug(item.id) : '';
  if (!id) {
    id = slug(out.name);
    for (let n = 2; lib[kind][id]; n++) id = slug(out.name) + '-' + n;
  }
  return Object.assign({ id }, out);
}

// What still points at an item, so it is not deleted from under a scene or show.
function usedBy(kind, id, lib) {
  const users = [];
  const scenes = Object.values(lib.scenes), shows = Object.values(lib.shows);
  if (kind === 'puppets') for (const s of scenes) if (s.cast.some((c) => c.puppet === id)) users.push(`scene "${s.name}"`);
  if (kind === 'backdrops') for (const s of scenes) if (s.backdrop === id) users.push(`scene "${s.name}"`);
  if (kind === 'actions') for (const s of scenes) if (s.beats.some((b) => b.steps.some((st) => st.action === id))) users.push(`scene "${s.name}"`);
  if (kind === 'scenes') for (const s of shows) if (s.scenes.includes(id)) users.push(`show "${s.name}"`);
  if (kind === 'uploads') {
    for (const b of Object.values(lib.backdrops)) if (b.photo === id) users.push(`backdrop "${b.name}"`);
    for (const p of Object.values(lib.puppets)) if (p.trace === id) users.push(`puppet "${p.name}"`);
  }
  return users;
}

module.exports = { KINDS, STEP_DOES, MAX_SAY, Invalid, clean, usedBy, slug, text };
