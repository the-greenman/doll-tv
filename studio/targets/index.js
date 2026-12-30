// Device targets. Each folder here with an index.js is one device model.
//
// A target exports: { id, name, screen: {w, h}, build(pkg) -> { files, warnings, notes, meters }, limits?, install? }
//   pkg      a show package, exactly as FORMAT.md describes it; the target must not need anything else
//   files    [{ path, data }] relative to the device's drive or sync folder; data is a string or Buffer
//   warnings things the author should fix or know, in plain words
//   notes    extra facts for grown-ups (memory use and so on)
//   meters   how close the show comes to each of the device's limits, so the studio can warn before
//            anything is sent. Each is { id: 'memory' | 'speed' | 'storage', scene, sceneName (null for
//            the whole show), used, limit, unit, pct, level: 'ok' | 'near' | 'over', hard, parts?, advice? }.
//            hard means going over will not work at all; otherwise it only works badly.
//   limits   the device's own numbers, for the record
//   install  lines telling a grown-up how to get a build onto the device; {dir} is the build folder
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pack } = require('../lib/pack');

const targets = {
  package: {
    id: 'package', name: 'Show package (plain JSON, any device)', screen: { w: 320, h: 240 },
    build: (pkg) => ({ files: [{ path: 'show.json', data: JSON.stringify(pkg) }], warnings: [], notes: [] }),
  },
};
for (const d of fs.readdirSync(__dirname, { withFileTypes: true })) {
  if (d.isDirectory() && fs.existsSync(path.join(__dirname, d.name, 'index.js'))) {
    const t = require(path.join(__dirname, d.name));
    targets[t.id] = t;
  }
}

// The device the studio checks against while she works: DOLLTV_TARGET, or the first real device.
function defaultId() {
  if (targets[process.env.DOLLTV_TARGET]) return process.env.DOLLTV_TARGET;
  return Object.keys(targets).find((id) => id !== 'package') || 'package';
}

const list = () => Object.values(targets).map((t) => ({ id: t.id, name: t.name, screen: t.screen, default: t.id === defaultId() }));

const RANK = { ok: 0, near: 1, over: 2 };
const worse = (a, b) => (RANK[b] > RANK[a] ? b : a);
// A scene's overall level comes from its hard limits only. Slow is not broken, and the speed
// figure is a rough worst case, so it is reported beside the level and never changes it.
const sceneLevel = (meters) => meters.reduce((lv, m) => (m.hard ? worse(lv, m.level) : lv), 'ok');

// How every scene and show in the library measures up against one device, without writing anything.
function fit(lib, targetId) {
  const target = targets[targetId || defaultId()];
  if (!target) throw new Error(`Unknown device "${targetId}". Known devices: ${Object.keys(targets).join(', ')}.`);
  const out = { target: target.id, targetName: target.name, scenes: {}, shows: {} };
  const run = (scenes) => target.build(pack({ ...lib, shows: { '~': { id: '~', name: '', scenes } } }, '~')).meters || [];
  for (const id of Object.keys(lib.scenes)) {
    try {
      const meters = run([id]).filter((m) => m.scene === id);
      const mem = meters.find((m) => m.id === 'memory');
      out.scenes[id] = { name: lib.scenes[id].name, level: sceneLevel(meters), pct: mem ? mem.pct : 0, meters };
    } catch (e) { out.scenes[id] = { name: lib.scenes[id].name, level: 'ok', pct: 0, meters: [], error: e.message }; }
  }
  for (const show of Object.values(lib.shows)) {
    let level = 'ok', meters = [];
    try { meters = run(show.scenes).filter((m) => !m.scene); } catch (e) { /* reported per scene */ }
    for (const m of meters) level = worse(level, m.level);
    for (const id of show.scenes) if (out.scenes[id]) level = worse(level, out.scenes[id].level);
    out.shows[show.id] = { name: show.name, level, meters };
  }
  return out;
}

// Build a show for a target. With outRoot the files are written to outRoot/<target>/<show>/
// together with manifest.json, which a device can fetch to sync itself.
function build(lib, targetId, showId, outRoot) {
  const target = targets[targetId];
  if (!target) throw new Error(`Unknown device "${targetId}". Known devices: ${Object.keys(targets).join(', ')}.`);
  const pkg = pack(lib, showId);
  const result = target.build(pkg);
  const files = result.files.map((f) => {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    return { path: f.path, data, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  });
  const report = {
    target: target.id, targetName: target.name, show: pkg.show.id, showName: pkg.show.name,
    files: files.map(({ path: p, size, sha256 }) => ({ path: p, size, sha256 })),
    bytes: files.reduce((n, f) => n + f.size, 0), warnings: result.warnings, notes: result.notes,
    meters: result.meters || [],
  };
  report.fits = !report.meters.some((m) => m.hard && m.level === 'over');
  if (outRoot) {
    const dir = path.join(outRoot, target.id, pkg.show.id);
    fs.rmSync(dir, { recursive: true, force: true });
    for (const f of files) {
      const p = path.join(dir, f.path);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, f.data);
    }
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ format: 'dolltv-build', version: 1, target: target.id, show: pkg.show.id, files: report.files }, null, 1));
    report.dir = dir;
    report.install = (target.install || []).map((line) => line.replace('{dir}', dir));
  }
  return report;
}

module.exports = { targets, list, build, fit, defaultId };
