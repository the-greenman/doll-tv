// Turns one show from the library into a self-contained show package (FORMAT.md, "Show package").
// A package is the only thing a device target ever sees.
const { Invalid } = require('./schema');

const FORMAT = 'dolltv-show';
const VERSION = 1;

function pack(lib, showId) {
  const show = lib.shows[showId];
  if (!show) throw new Invalid(`There is no show with id "${showId}".`);
  const pkg = {
    format: FORMAT, version: VERSION, stage: { w: 320, h: 240 },
    show: { id: show.id, name: show.name, scenes: show.scenes.slice() },
    scenes: {}, puppets: {}, actions: {}, backdrops: {},
  };
  const strip = (item) => { const o = JSON.parse(JSON.stringify(item)); delete o.group; delete o.trace; return o; };
  for (const sid of show.scenes) {
    const scene = lib.scenes[sid];
    if (!scene || pkg.scenes[sid]) continue;
    pkg.scenes[sid] = strip(scene);
    if (scene.backdrop && lib.backdrops[scene.backdrop] && !pkg.backdrops[scene.backdrop]) {
      const b = strip(lib.backdrops[scene.backdrop]);
      const photo = b.photo && lib.uploads[b.photo];
      b.photo = photo ? { file: photo.file, mosaic: photo.mosaic } : null;
      pkg.backdrops[b.id] = b;
    }
    for (const c of scene.cast) if (lib.puppets[c.puppet]) pkg.puppets[c.puppet] = strip(lib.puppets[c.puppet]);
    for (const beat of scene.beats) {
      for (const step of beat.steps) {
        const id = step.do === 'walk' ? step.action || 'walk' : step.do === 'act' ? step.action : null;
        if (id && lib.actions[id]) pkg.actions[id] = strip(lib.actions[id]);
      }
    }
  }
  return pkg;
}

module.exports = { pack, FORMAT, VERSION };
