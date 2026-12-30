// Target: EMF Camp 2016 badge (TiLDA Mk3), MicroPython 1.8.1 with ugfx, 320x240.
// Compiles a show package into small text files that the player in runtime/ reads
// one scene at a time. File layout and line format are described in README.md here.
const fs = require('fs');
const path = require('path');
const bake = require('../../lib/bake');
const memory = require('./memory');

const DTV_VERSION = 1;     // version of the .dtv files; see README.md here and docs/CHANGELOG.md
const TICKS = 12;          // show ticks per second; the player paces itself to this

// Limits of this badge. The figures were measured on a real badge: see docs/STATUS.md
// ("Measured limits") and docs/STUDIO-REVIEW.md ("Results from a real badge").
const LIMITS = {
  // One scene is in memory at a time. In the worst case measured, 34.6 KB is free in the
  // TV before a scene loads (the heap is in pieces after flicking through the channels).
  // 10 KB of that stays spare for reading the file and for the work of each frame.
  sceneRam: 34600 - 10000,
  // The show moves on every 83 ms. Drawing everything at once took 52 ms at worst for the
  // starter scene's 43 pieces, about 1.2 ms a piece. Past the limit the show still plays, but slowly.
  msPerPiece: 52 / 43,
  tickMs: Math.round(1000 / TICKS),
  // The badge's drive has about 370 KB free; leave room for the TV's own files to grow.
  storage: 300000,
  near: 0.75,   // a meter turns amber at this share of its limit
};
const WHEN = { 'always': 0, 'eye-open': 1, 'eye-shut': 2, 'mouth-shut': 3, 'mouth-open': 4 };

const R = Math.round;
const hex = (c) => c.slice(1);
const ticks = (secs) => Math.max(1, R(secs * TICKS));

// kind and numbers for one primitive, scaled
function numbers(prim, k) {
  if (prim.k === 'circle') return [0, [R(prim.x * k), R(prim.y * k), Math.max(1, R(prim.r * k))]];
  if (prim.k === 'poly') return [1, prim.pts.flatMap((p) => [R(p[0] * k), R(p[1] * k)])];
  if (prim.pts.length === 1) return [0, [R(prim.pts[0][0] * k), R(prim.pts[0][1] * k), Math.max(1, R(prim.w * k / 2))]];
  return [2, [Math.max(1, R(prim.w * k)), ...prim.pts.flatMap((p) => [R(p[0] * k), R(p[1] * k)])]];
}

function keys(track, scale) {
  const k = track.map((p) => [R(p[0] * 1000), R(p[1] * scale)]);
  if (k[0][0] > 0) k.unshift([0, k[0][1]]);
  if (k[k.length - 1][0] < 1000) k.push([1000, k[k.length - 1][1]]);
  if (k.length < 2) k.push([1000, k[0][1]]);
  return k.flat().join(' ');
}

function compileScene(scene, pkg, index, warnings) {
  // The file is written in sections so that each one's share of the badge's memory can be reported.
  const sections = [];
  let out = [];
  const section = (name) => { out = []; sections.push({ name, lines: out, extra: 0 }); return sections[sections.length - 1]; };
  const bg = section('The place');
  out.push(`V ${DTV_VERSION}`);
  let pieces = 0;
  const backdrop = pkg.backdrops[scene.backdrop];
  const files = [];
  if (backdrop) {
    if (backdrop.photo && backdrop.photo.mosaic) {
      const m = backdrop.photo.mosaic, buf = Buffer.alloc(m.w * m.h * 2);
      for (let i = 0; i < m.w * m.h; i++) buf.writeUInt16BE(bake.rgb565('#' + m.data.substr(i * 6, 6)), i * 2);
      files.push({ path: `tv/show/s${index}.bg`, data: buf });
      out.push(`I tv/show/s${index}.bg`);
      bg.extra = buf.length;
    } else {
      for (const b of backdrop.bands) out.push(`G ${hex(b.c)} ${R(b.y)}`);
    }
    for (const s of backdrop.shapes) {
      for (const prim of bake.primitives(s)) {
        const [kind, n] = numbers(prim, 1);
        const xs = [], ys = [];
        if (kind === 0) { xs.push(n[0] - n[2], n[0] + n[2]); ys.push(n[1] - n[2], n[1] + n[2]); }
        else for (let i = kind === 2 ? 1 : 0; i < n.length; i += 2) { const pad = kind === 2 ? n[0] : 0; xs.push(n[i] - pad, n[i] + pad); ys.push(n[i + 1] - pad, n[i + 1] + pad); }
        const x = Math.min(...xs), y = Math.min(...ys);
        out.push(`D ${x} ${y} ${Math.max(...xs) - x + 1} ${Math.max(...ys) - y + 1} ${hex(prim.c)} ${kind} ${n.join(' ')}`);
        pieces++;
      }
    }
  } else out.push('G 222222 0');

  const used = bake.actionsUsed(scene, pkg);
  const castIndex = {}, actIndex = {};
  scene.cast.forEach((c, ci) => {
    const puppet = pkg.puppets[c.puppet];
    castIndex[c.key] = ci;
    actIndex[c.key] = {};
    const k = c.scale;
    section(puppet.name);
    const flat = bake.flatten(puppet);
    const acts = used[c.key].map((id) => pkg.actions[id]);
    const box = bake.reach(puppet, acts);
    const eyes = flat.draw.some((d) => d.when === 'eye-open') ? 1 : 0;
    out.push(`P ${R(c.x)} ${R(c.y)} ${c.face} ${c.visible === false ? 0 : 1} ${Math.floor(box.l * k) - 2} ${Math.floor(box.t * k) - 2} ${Math.ceil(box.r * k) + 2} ${Math.ceil(box.b * k) + 2} ${eyes}`);
    for (const p of flat.parts) out.push(`J ${p.parent} ${R(p.x * k)} ${R(p.y * k)}`);
    for (const d of flat.draw) {
      const [kind, n] = numbers(d, k);
      out.push(`S ${d.part} ${hex(d.c)} ${kind} ${WHEN[d.when]} ${n.join(' ')}`);
      pieces++;
    }
    if (flat.draw.length > 45) warnings.push(`"${puppet.name}" has ${flat.draw.length} pieces to draw; it may be slow on this badge. Under 45 is better.`);
    acts.forEach((a, ai) => {
      actIndex[c.key][a.id] = ai;
      const lines = [];
      for (const name in a.tracks) {
        const pi = flat.parts.findIndex((p) => p.name === name);
        if (pi >= 0) lines.push(`K ${pi} ${keys(a.tracks[name], 1)}`);
      }
      if (a.lift.length) lines.push(`K -1 ${keys(a.lift, k)}`);
      out.push(`A ${ai} ${Math.max(2, ticks(a.dur))}`, ...lines);
    });
  });

  section('What happens');
  for (const beat of scene.beats) {
    out.push('B');
    for (const st of beat.steps) {
      const ci = castIndex[st.who];
      if (st.do === 'wait') out.push(`Z ${ticks(st.secs || 1)}`);
      else if (st.do === 'walk') {
        const ai = actIndex[st.who][st.action || 'walk'];
        // 32767 = "stay where you are" for an axis the step does not name
        out.push(`W ${ci} ${st.x == null ? 32767 : R(st.x)} ${st.y == null ? 32767 : R(st.y)} ${Math.max(1, R((st.speed || 60) / TICKS))} ${ai == null ? -1 : ai}`);
      } else if (st.do === 'say') {
        let text = st.text.replace(/[^\x20-\x7e]/g, '?');
        if (text !== st.text) warnings.push(`"${st.text}" has letters this badge cannot show; they will appear as "?".`);
        out.push(`Y ${ci} ${ticks(st.secs || 1.2 + 0.07 * text.length)} ${text}`);
      } else if (st.do === 'act') {
        const ai = actIndex[st.who][st.action];
        if (ai != null) out.push(`C ${ci} ${ai} ${R(st.times || 1)}`);
      } else if (st.do === 'turn') out.push(`T ${ci} ${st.dir === 'left' ? -1 : st.dir === 'right' ? 1 : 0}`);
      else if (st.do === 'show' || st.do === 'hide') out.push(`H ${ci} ${st.do === 'show' ? 1 : 0}`);
    }
  }
  files.push({ path: `tv/show/s${index}.dtv`, data: sections.flatMap((s) => s.lines).join('\n') + '\n' });

  // Two puppets with the same name are listed once, with their memory added together.
  const parts = [];
  for (const s of sections) {
    const used = memory.bytes(s.lines, s.extra);
    const same = parts.find((p) => p.name === s.name);
    if (same) { same.used += used; same.count++; } else parts.push({ name: s.name, used, count: 1 });
  }
  parts.sort((a, b) => b.used - a.used);
  const ram = parts.reduce((n, p) => n + p.used, memory.FIXED);
  const biggest = parts[0];
  const meters = [
    meter('memory', scene, ram, LIMITS.sceneRam, 'bytes', true, parts,
      `The biggest part is "${biggest.name}". Use fewer puppets, draw them with fewer shapes, or split the scene into two scenes.`),
    meter('speed', scene, R(pieces * LIMITS.msPerPiece), LIMITS.tickMs, 'ms', false, null,
      `There are ${pieces} pieces to draw. With fewer shapes in the puppets and the place, it will move more smoothly.`),
  ];
  for (const mt of meters) {
    if (mt.level === 'over') warnings.push(mt.id === 'memory'
      ? `Scene "${scene.name}" is too big for this TV's memory (${mt.pct}% of what it can hold). ${mt.advice}`
      : `Scene "${scene.name}" has a lot to draw, so it may play slowly on this TV. ${mt.advice}`);
  }
  return { files, ram, meters };
}

// One reading against one limit. hard: going over means it will not work, not just work badly.
function meter(id, scene, used, limit, unit, hard, parts, advice) {
  const share = used / limit;
  const m = { id, scene: scene ? scene.id : null, sceneName: scene ? scene.name : null, used, limit, unit, hard,
    pct: R(share * 100), level: share > 1 ? 'over' : share >= LIMITS.near ? 'near' : 'ok' };
  if (parts) m.parts = parts;
  if (m.level !== 'ok') m.advice = advice;
  return m;
}

module.exports = {
  id: 'tilda-mk3',
  name: 'EMF 2016 badge (TiLDA Mk3)',
  screen: { w: 320, h: 240 },
  limits: LIMITS,
  // For the grown-up: how a finished build gets onto the badge. {dir} is the build folder.
  install: [
    'python tools/install_build.py "{dir}"   (copies the show and the player into badge/)',
    '.\\deploy.ps1   (sends badge/ to the badge over USB, checks every file, and restarts it)',
  ],
  build(pkg) {
    const warnings = [], notes = [], meters = [];
    const files = [];
    const scenes = pkg.show.scenes.map((id) => pkg.scenes[id]).filter(Boolean);
    files.push({ path: 'tv/show/show.dtv', data: `V ${DTV_VERSION}\nN ${scenes.length} ${Math.round(1000 / TICKS)} ${pkg.show.name}\n` });
    scenes.forEach((scene, i) => {
      const r = compileScene(scene, pkg, i, warnings);
      files.push(...r.files);
      meters.push(...r.meters);
      notes.push(`Scene "${scene.name}": about ${R(r.ram / 100) / 10} KB of the ${R(LIMITS.sceneRam / 100) / 10} KB of memory a scene may use on the badge.`);
    });
    const showBytes = files.reduce((n, f) => n + Buffer.byteLength(f.data), 0);
    const st = meter('storage', null, showBytes, LIMITS.storage, 'bytes', true, null, 'The show has too many scenes or photos to fit on the badge. Take some scenes out, or use fewer photo places.');
    meters.push(st);
    if (st.level === 'over') warnings.push(`This show is too big to store on this TV. ${st.advice}`);
    const rt = path.join(__dirname, 'runtime');
    for (const f of fs.readdirSync(rt)) if (f.endsWith('.py')) files.push({ path: 'apps/dolltv/' + f, data: fs.readFileSync(path.join(rt, f), 'utf8') });
    return { files, warnings, notes, meters };
  },
};
