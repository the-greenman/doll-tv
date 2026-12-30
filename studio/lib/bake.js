// Helpers for device targets: reduce the show format to what small screens can draw.
// A target is free to ignore these and read the package its own way.
const { partMatrices, apply, shapeBounds, poseAt, openMouth, closedEye } = require('../public/engine.js');

const rgb = (c) => parseInt(c.slice(1), 16);
const rgb565 = (c) => { const v = rgb(c); return ((v >> 19) << 11) | (((v >> 10) & 63) << 5) | ((v >> 3) & 31); };

function ellipsePoints(x, y, rx, ry, n) {
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([x + rx * Math.cos(i / n * 2 * Math.PI), y + ry * Math.sin(i / n * 2 * Math.PI)]);
  return pts;
}

// Drop the points that matter least until at most max are left.
function simplify(pts, max) {
  pts = pts.slice();
  const area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  while (pts.length > max) {
    let best = 1, bestArea = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = area(pts[i - 1], pts[i], pts[i + 1]);
      if (a < bestArea) { bestArea = a; best = i; }
    }
    pts.splice(best, 1);
  }
  return pts;
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function isConvex(pts) {
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const z = cross(pts[i], pts[(i + 1) % pts.length], pts[(i + 2) % pts.length]);
    if (Math.abs(z) < 1e-9) continue;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}

// Ear clipping. Good enough for hand-drawn blobs; a self-crossing outline gives a rough result.
function triangulate(pts) {
  pts = pts.slice();
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts.reverse();
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const tris = [];
  let guard = pts.length * pts.length;
  while (pts.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (cross(a, b, c) <= 0) continue;
      if (pts.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      tris.push([a, b, c]); pts.splice(i, 1); clipped = true;
      break;
    }
    if (!clipped) pts.splice(0, 1);
  }
  if (pts.length === 3) tris.push(pts);
  return tris;
}

// One format shape -> primitives a device can draw: circles, convex polygons, thick lines.
// opts: maxPoly (points per polygon), maxLine (points per line), ellipseSides
function primitives(s, opts) {
  const o = Object.assign({ maxPoly: 12, maxLine: 12, ellipseSides: 10 }, opts);
  const base = { c: s.c };
  if (s.t === 'circle') return [Object.assign({ k: 'circle', x: s.x, y: s.y, r: s.r }, base)];
  if (s.t === 'ellipse') {
    if (Math.abs(s.rx - s.ry) <= 0.15 * Math.max(s.rx, s.ry)) return [Object.assign({ k: 'circle', x: s.x, y: s.y, r: (s.rx + s.ry) / 2 }, base)];
    return [Object.assign({ k: 'poly', pts: ellipsePoints(s.x, s.y, s.rx, s.ry, o.ellipseSides) }, base)];
  }
  if (s.t === 'rect') return [Object.assign({ k: 'poly', pts: [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]] }, base)];
  if (s.t === 'line') return [Object.assign({ k: 'line', pts: simplify(s.pts, o.maxLine), w: s.w }, base)];
  const pts = simplify(s.pts, o.maxPoly);
  if (isConvex(pts)) return [Object.assign({ k: 'poly', pts }, base)];
  return triangulate(pts).map((t) => Object.assign({ k: 'poly', pts: t }, base));
}

// A puppet as flat lists: parts ordered parent-first with index parents, and
// draw items in drawing order. Each draw item has a "when":
//   always | eye-open | eye-shut | mouth-shut | mouth-open
function flatten(puppet, opts) {
  const order = [], index = {};
  const byId = {};
  for (const p of puppet.parts) byId[p.id] = p;
  const visit = (p) => {
    if (index[p.id] != null) return;
    if (p.parent && byId[p.parent]) visit(byId[p.parent]);
    index[p.id] = order.length; order.push(p);
  };
  puppet.parts.forEach(visit);
  const parts = order.map((p) => ({ name: p.name, parent: p.parent && byId[p.parent] ? index[p.parent] : -1, x: p.x, y: p.y }));
  const draw = [];
  for (const p of puppet.parts) {
    for (const s of p.shapes) {
      const add = (shape, when) => { for (const prim of primitives(shape, opts)) draw.push(Object.assign({ part: index[p.id], when }, prim)); };
      if (s.role === 'eye') { add(s, 'eye-open'); add(closedEye(s), 'eye-shut'); }
      else if (s.role === 'mouth') { add(s, 'mouth-shut'); add(openMouth(s), 'mouth-open'); }
      else add(s, 'always');
    }
  }
  return { parts, draw };
}

// How far a puppet can reach from its origin over the rest pose and the given actions: {l,t,r,b}.
// Symmetric left/right so it also holds when the puppet faces the other way.
function reach(puppet, actions) {
  let l = 0, t = 0, r = 0, b = 0;
  const poses = [null];
  for (const a of actions) for (let i = 0; i <= 16; i++) poses.push(poseAt(a, i / 16));
  for (const pose of poses) {
    const ms = partMatrices(puppet, pose), lift = (pose && pose.lift) || 0;
    for (const part of puppet.parts) {
      for (const s of part.shapes) {
        const q = shapeBounds(s);
        for (const c of [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]]) {
          const p = apply(ms[part.id], c[0], c[1]);
          l = Math.min(l, p[0]); r = Math.max(r, p[0]); t = Math.min(t, p[1] - lift); b = Math.max(b, p[1] - lift);
        }
      }
    }
  }
  const half = Math.max(-l, r);
  return { l: -half, t, r: half, b };
}

// The actions each cast member of a scene uses, by action id.
function actionsUsed(scene, pkg) {
  const used = {};
  for (const c of scene.cast) used[c.key] = [];
  for (const beat of scene.beats) {
    for (const st of beat.steps) {
      const id = st.do === 'walk' ? st.action || 'walk' : st.do === 'act' ? st.action : null;
      if (id && pkg.actions[id] && used[st.who] && !used[st.who].includes(id)) used[st.who].push(id);
    }
  }
  return used;
}

module.exports = { rgb, rgb565, ellipsePoints, simplify, isConvex, triangulate, primitives, flatten, reach, actionsUsed };
