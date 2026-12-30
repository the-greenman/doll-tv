// Quick checks that need no browser, server or badge: `npm test`.
// Covers the data rules, the reference player, the show package and every device target.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DTV = require('../public/engine.js');
const { Store } = require('../lib/store');
const { pack } = require('../lib/pack');
const bake = require('../lib/bake');
const targets = require('../targets');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dolltv-test-'));
const store = new Store(dir);

// --- data rules
assert.throws(() => store.save('scenes', { name: 'x', cast: [{ key: 'a', puppet: 'nobody' }] }), /does not exist/);
assert.throws(() => store.save('puppets', { name: 'x', parts: [{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }] }), /loop/);
assert.throws(() => store.remove('puppets', 'poppy'), /still used/);
const made = store.save('puppets', { name: 'Robot Cat', parts: [{ id: 'body', shapes: [{ t: 'circle', x: 0, y: -10, r: 10, c: '#FF0000' }] }] });
assert.strictEqual(made.id, 'robot-cat');
assert.strictEqual(made.parts[0].shapes[0].c, '#ff0000');
assert.ok(store.undo());
assert.ok(!store.lib.puppets['robot-cat']);   // undo swaps in the earlier library, so always read store.lib afresh

// --- keyframes and rig
assert.strictEqual(DTV.sample([[0, 0], [1, 10]], 0.5), 5);
assert.strictEqual(DTV.sample([[0.2, 4], [0.8, 8]], 0), 4);
const m = DTV.partMatrices(store.lib.puppets.poppy, { angles: { arm_r: 90 } });
const hand = DTV.apply(m['arm-r'], 0, 25);      // the arm hangs down 25; turned 90 degrees clockwise it points left
assert.ok(Math.abs(hand[0] - (12 - 25)) < 1e-6 && Math.abs(hand[1] - (-71)) < 1e-6, 'arm rotation');
const inv = DTV.invert(m['arm-r']), back = DTV.apply(inv, hand[0], hand[1]);
assert.ok(Math.abs(back[0]) < 1e-6 && Math.abs(back[1] - 25) < 1e-6, 'matrix inverse');

// --- the reference player runs the starter scene to the end
const calls = {};
const ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 40 }) : (...a) => { calls[k] = (calls[k] || 0) + 1; }), set: () => true });
const player = new DTV.Player(store.lib);
let ended = false, beats = 0;
player.onEnd = () => { ended = true; };
player.onBeat = () => { beats++; };
player.playShow(store.lib.shows['my-first-show']);
for (let i = 0; i < 3000 && !ended; i++) { player.tick(1 / 30); player.draw(ctx, {}); }
assert.ok(ended, 'show finishes');
assert.strictEqual(beats, store.lib.scenes.hello.beats.length);
assert.strictEqual(Math.round(player.who('poppy').x), 80);
assert.ok(calls.arc > 100 && calls.fillRect > 100, 'things were drawn');
player.playScene(store.lib.scenes.hello, 3);                 // starting part-way puts everyone where they would be
assert.strictEqual(player.who('biscuit').x, 215);

// --- baking
assert.ok(bake.isConvex([[0, 0], [10, 0], [10, 10], [0, 10]]));
const arrow = [[0, 0], [10, 0], [10, 10], [5, 4], [0, 10]];
assert.ok(!bake.isConvex(arrow));
assert.strictEqual(bake.triangulate(arrow).length, 3);
for (const p of Object.values(store.lib.puppets)) {
  const flat = bake.flatten(p);
  flat.parts.forEach((part, i) => assert.ok(part.parent < i, 'parents come first'));
  for (const d of flat.draw) if (d.k === 'poly') assert.ok(d.pts.length <= 12 && bake.isConvex(d.pts));
}

// --- package and targets
const pkg = pack(store.lib, 'my-first-show');
assert.strictEqual(pkg.format, 'dolltv-show');
assert.deepStrictEqual(Object.keys(pkg.puppets).sort(), ['ball', 'biscuit', 'poppy', 'tree']);
assert.ok(pkg.actions.walk && !pkg.actions.dance && !('group' in pkg.puppets.poppy));
for (const t of targets.list()) {
  const report = targets.build(store.lib, t.id, 'my-first-show', path.join(dir, 'build'));
  assert.ok(report.files.length && fs.existsSync(path.join(report.dir, 'manifest.json')), t.id);
  if (t.id === 'tilda-mk3') {
    for (const f of report.files) if (f.path.endsWith('.py')) assert.ok(f.size < 5000, f.path + ' must stay under 5 KB for the badge');
    const scene = fs.readFileSync(path.join(report.dir, 'tv/show/s0.dtv'), 'utf8').split('\n');
    assert.strictEqual(scene[0], 'V 1');
    for (const line of scene) if (line[0] === 'S' && line.split(' ')[3] === '1') assert.ok(line.split(' ').length - 5 <= 24, 'polygons have at most 12 points');
  }
}

// --- how full the tiny TV is
// The starter scene is the one measured on a real badge: 9.6 KB (docs/STUDIO-REVIEW.md).
// If this fails after a change to the loader or the .dtv format, the memory model in
// targets/tilda-mk3/memory.js needs a fresh measurement, not a new number here.
const fit = targets.fit(store.lib, 'tilda-mk3');
const mem = fit.scenes.hello.meters.find((m) => m.id === 'memory');
assert.ok(Math.abs(mem.used - 9600) < 300, `starter scene should come out near the measured 9.6 KB, got ${mem.used}`);
assert.strictEqual(fit.scenes.hello.level, 'ok');
assert.strictEqual(fit.shows['my-first-show'].level, 'ok');
assert.strictEqual(mem.parts[0].name, 'Poppy');
assert.strictEqual(targets.defaultId(), 'tilda-mk3');
// a crowd is too much: the scene, and any show it is in, must say so
const crowd = store.save('scenes', { name: 'Crowd', backdrop: 'park', beats: [],
  cast: Array.from({ length: 8 }, (_, i) => ({ key: 'p' + i, puppet: i % 2 ? 'theo' : 'poppy', x: 20 + i * 38, y: 222, scale: 1, face: 1 })) });
const show = store.lib.shows['my-first-show'];
store.save('shows', { ...show, scenes: [...show.scenes, crowd.id] });
const fit2 = targets.fit(store.lib, 'tilda-mk3');
assert.notStrictEqual(fit2.scenes[crowd.id].level, 'ok');
assert.strictEqual(fit2.shows['my-first-show'].level, fit2.scenes[crowd.id].level);
assert.strictEqual(fit2.scenes.hello.level, 'ok', 'one big scene does not make the others big');
const big = store.save('puppets', { ...store.lib.puppets.poppy, id: undefined, name: 'Fancy',
  parts: store.lib.puppets.poppy.parts.map((p) => ({ ...p, shapes: [...p.shapes, ...p.shapes, ...p.shapes, ...p.shapes] })) });
store.save('scenes', { ...store.lib.scenes[crowd.id], cast: store.lib.scenes[crowd.id].cast.map((c) => ({ ...c, puppet: big.id })) });
const report = targets.build(store.lib, 'tilda-mk3', 'my-first-show', null);
assert.strictEqual(report.fits, false);
assert.ok(report.warnings.some((w) => /too big for this TV/.test(w)), 'an over-full scene is reported in plain words');

fs.rmSync(dir, { recursive: true, force: true });
console.log('all smoke checks passed');
