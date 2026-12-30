// Doll TV reference engine: draws and plays the Doll TV show format (see FORMAT.md).
// Shared by the browser studio and by Node (seed data, tests). No DOM access in here:
// everything draws through a canvas-like 2D context that is already scaled to stage units.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DTV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 320, H = 240;
  const RAD = Math.PI / 180;

  // ---------- keyframes ----------
  function sample(track, t) {
    if (!track || !track.length) return 0;
    if (t <= track[0][0]) return track[0][1];
    for (let i = 1; i < track.length; i++) {
      if (t <= track[i][0]) {
        const a = track[i - 1], b = track[i];
        const span = b[0] - a[0];
        return span > 0 ? a[1] + (b[1] - a[1]) * (t - a[0]) / span : b[1];
      }
    }
    return track[track.length - 1][1];
  }

  function poseAt(action, t) {
    const pose = { angles: {}, lift: 0 };
    if (!action) return pose;
    for (const k in action.tracks || {}) pose.angles[k] = sample(action.tracks[k], t);
    pose.lift = sample(action.lift, t);
    return pose;
  }

  // ---------- rig ----------
  // Matrix [a,b,c,d,e,f] maps part-local points to puppet space: x' = a*x + c*y + e, y' = b*x + d*y + f
  function partMatrices(puppet, pose) {
    const out = {}, byId = {}, busy = {};
    for (const p of puppet.parts) byId[p.id] = p;
    function get(p) {
      if (out[p.id]) return out[p.id];
      let par = [1, 0, 0, 1, 0, 0];
      if (p.parent && byId[p.parent] && !busy[p.id]) {
        busy[p.id] = true;
        par = get(byId[p.parent]);
        busy[p.id] = false;
      }
      const ang = ((pose && pose.angles && pose.angles[p.name]) || 0) * RAD;
      const c = Math.cos(ang), s = Math.sin(ang);
      return (out[p.id] = [
        par[0] * c + par[2] * s, par[1] * c + par[3] * s,
        -par[0] * s + par[2] * c, -par[1] * s + par[3] * c,
        par[0] * p.x + par[2] * p.y + par[4], par[1] * p.x + par[3] * p.y + par[5],
      ]);
    }
    for (const p of puppet.parts) get(p);
    return out;
  }

  function apply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

  function invert(m) {
    const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
    const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
    return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
  }

  // ---------- shapes ----------
  function shapeBounds(s) {
    if (s.t === 'circle') return [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r];
    if (s.t === 'ellipse') return [s.x - s.rx, s.y - s.ry, s.x + s.rx, s.y + s.ry];
    if (s.t === 'rect') return [s.x, s.y, s.x + s.w, s.y + s.h];
    const pad = s.t === 'line' ? (s.w || 1) / 2 : 0;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const p of s.pts || []) {
      l = Math.min(l, p[0] - pad); r = Math.max(r, p[0] + pad);
      t = Math.min(t, p[1] - pad); b = Math.max(b, p[1] + pad);
    }
    return l === Infinity ? [0, 0, 0, 0] : [l, t, r, b];
  }

  function moveShape(s, dx, dy) {
    if (s.pts) for (const p of s.pts) { p[0] += dx; p[1] += dy; }
    else { s.x += dx; s.y += dy; }
  }

  // The "open mouth" used while talking: see FORMAT.md, "Roles".
  function openMouth(s) {
    const b = shapeBounds(s);
    return { t: 'circle', x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, r: Math.max(2, 0.35 * (b[2] - b[0])), c: s.c };
  }

  // The closed eye used while blinking.
  function closedEye(s) {
    const b = shapeBounds(s), y = (b[1] + b[3]) / 2;
    return { t: 'line', pts: [[b[0], y], [b[2], y]], w: Math.max(1, (b[3] - b[1]) / 4), c: s.c };
  }

  function drawShape(ctx, s, state) {
    if (state && s.role === 'eye' && state.blink) s = closedEye(s);
    if (state && s.role === 'mouth' && state.mouth) s = openMouth(s);
    ctx.fillStyle = ctx.strokeStyle = s.c;
    ctx.beginPath();
    if (s.t === 'circle') { ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
    else if (s.t === 'ellipse') { ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, 7); ctx.fill(); }
    else if (s.t === 'rect') { ctx.fillRect(s.x, s.y, s.w, s.h); }
    else if (s.pts && s.pts.length) {
      ctx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
      if (s.t === 'poly') { ctx.closePath(); ctx.fill(); }
      else {
        if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]);
        ctx.lineWidth = s.w || 2; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke();
      }
    }
  }

  // ---------- puppets ----------
  // st: { x, y, scale, face, pose, blink, mouth }
  function drawPuppet(ctx, puppet, st) {
    const pose = st.pose || null, scale = st.scale || 1;
    const ms = partMatrices(puppet, pose);
    ctx.save();
    ctx.translate(st.x, st.y - ((pose && pose.lift) || 0) * scale);
    ctx.scale(scale * (st.face || 1), scale);
    for (const part of puppet.parts) {
      ctx.save();
      ctx.transform.apply(ctx, ms[part.id]);
      for (const s of part.shapes || []) drawShape(ctx, s, st);
      ctx.restore();
    }
    ctx.restore();
  }

  // Bounding box of a puppet in its own space (rest pose unless a pose is given): {l,t,r,b}
  function puppetBounds(puppet, pose) {
    const ms = partMatrices(puppet, pose);
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const part of puppet.parts) {
      for (const s of part.shapes || []) {
        const q = shapeBounds(s);
        for (const c of [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]]) {
          const p = apply(ms[part.id], c[0], c[1]);
          l = Math.min(l, p[0]); r = Math.max(r, p[0]); t = Math.min(t, p[1]); b = Math.max(b, p[1]);
        }
      }
    }
    return l === Infinity ? { l: -10, t: -20, r: 10, b: 0 } : { l, t, r, b };
  }

  // ---------- backdrops ----------
  // opts.image(photoId) -> drawable image or null; opts.mosaic -> draw photos as devices do
  function drawBackdrop(ctx, backdrop, lib, opts) {
    opts = opts || {};
    ctx.fillStyle = '#222222';
    ctx.fillRect(0, 0, W, H);
    if (!backdrop) return;
    const bands = backdrop.bands || [];
    for (let i = 0; i < bands.length; i++) {
      const y1 = i + 1 < bands.length ? bands[i + 1].y : H;
      ctx.fillStyle = bands[i].c;
      ctx.fillRect(0, bands[i].y, W, y1 - bands[i].y);
    }
    const photo = backdrop.photo && lib && lib.uploads && lib.uploads[backdrop.photo];
    if (photo) {
      const img = !opts.mosaic && opts.image && opts.image(photo.id);
      if (img) {
        const k = Math.max(W / img.width, H / img.height);
        ctx.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
      } else if (photo.mosaic) {
        const m = photo.mosaic, cw = W / m.w, ch = H / m.h;
        for (let i = 0; i < m.w * m.h; i++) {
          ctx.fillStyle = '#' + m.data.substr(i * 6, 6);
          ctx.fillRect((i % m.w) * cw, Math.floor(i / m.w) * ch, cw + 0.5, ch + 0.5);
        }
      }
    }
    for (const s of backdrop.shapes || []) drawShape(ctx, s, null);
  }

  function drawBubble(ctx, text, x, top) {
    ctx.font = '9px sans-serif';
    const w = Math.ceil(ctx.measureText(text).width) + 14 || text.length * 5 + 14;
    const bx = Math.min(Math.max(2, x - w / 2), W - w - 2), by = Math.max(2, top - 30);
    const tx = Math.min(Math.max(bx + 8, x), bx + w - 8);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx - 5, by + 20); ctx.lineTo(tx, by + 28); ctx.lineTo(tx + 5, by + 20);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(bx, by, w, 21); ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, 20);
    ctx.fillRect(tx - 4, by + 18, 8, 3);
    ctx.fillStyle = '#000000'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 7, by + 11);
  }

  // ---------- player ----------
  class Player {
    constructor(lib) {
      this.lib = lib; this.scene = null; this.cast = []; this.playing = false;
      this.beat = -1; this.runners = []; this.queue = [];
      this.onBeat = null; this.onEnd = null; this.onScene = null;
    }

    // Put a scene on stage in its starting state, without playing it.
    load(scene) {
      this.scene = scene; this.beat = -1; this.runners = []; this.playing = false;
      this.cast = ((scene && scene.cast) || []).map((c) => ({
        key: c.key, puppet: this.lib.puppets[c.puppet], x: c.x, y: c.y, scale: c.scale || 1,
        face: c.face === -1 ? -1 : 1, visible: c.visible !== false,
        pose: null, bubble: null, mouth: 0, blink: 0, nextBlink: 1 + Math.random() * 4,
      })).filter((c) => c.puppet);
    }

    playScene(scene, fromBeat) {
      this.queue = [];
      this._start(scene, fromBeat || 0);
    }

    playShow(show) {
      const scenes = (show.scenes || []).map((id) => this.lib.scenes[id]).filter(Boolean);
      if (!scenes.length) return;
      this.queue = scenes.slice(1);
      this._start(scenes[0], 0);
    }

    _start(scene, fromBeat) {
      this.load(scene);
      const beats = scene.beats || [];
      for (let i = 0; i < fromBeat && i < beats.length; i++) {
        for (const step of beats[i].steps || []) { const r = this._runner(step); if (r) r.finish(); }
      }
      this.beat = Math.min(fromBeat, beats.length) - 1;
      this.playing = true;
      if (this.onScene) this.onScene(scene);
    }

    stop() {
      this.playing = false; this.queue = [];
      if (this.scene) this.load(this.scene);
    }

    who(key) { return this.cast.find((c) => c.key === key); }

    _runner(step) {
      const lib = this.lib, c = step.who ? this.who(step.who) : null;
      let t = 0;
      const instant = (fn) => ({ update() { fn(); return true; }, finish: fn });
      if (step.do === 'wait') {
        const total = step.secs > 0 ? step.secs : 1;
        return { update(dt) { t += dt; return t >= total; }, finish() {} };
      }
      if (!c) return null;
      if (step.do === 'walk') {
        const tx = step.x == null ? c.x : step.x, ty = step.y == null ? c.y : step.y;
        const speed = step.speed > 0 ? step.speed : 60;
        const action = lib.actions[step.action || 'walk'];
        const turn = () => { if (Math.abs(tx - c.x) > 0.5) c.face = tx > c.x ? 1 : -1; };
        return {
          update(dt) {
            const dx = tx - c.x, dy = ty - c.y, dist = Math.hypot(dx, dy), go = speed * dt;
            turn();
            if (dist <= go) { c.x = tx; c.y = ty; c.pose = null; return true; }
            c.x += dx / dist * go; c.y += dy / dist * go; t += dt;
            c.pose = action ? poseAt(action, (t / action.dur) % 1) : null;
            return false;
          },
          finish() { turn(); c.x = tx; c.y = ty; c.pose = null; },
        };
      }
      if (step.do === 'say') {
        const text = String(step.text || ''), total = step.secs > 0 ? step.secs : 1.2 + 0.07 * text.length;
        return {
          update(dt) {
            t += dt; c.bubble = text; c.mouth = Math.floor(t / 0.15) % 2;
            if (t >= total) { c.bubble = null; c.mouth = 0; return true; }
            return false;
          },
          finish() { c.bubble = null; c.mouth = 0; },
        };
      }
      if (step.do === 'act') {
        const action = lib.actions[step.action];
        if (!action) return null;
        const total = action.dur * (step.times > 0 ? step.times : 1);
        return {
          update(dt) {
            t += dt;
            if (t >= total) { c.pose = null; return true; }
            c.pose = poseAt(action, (t / action.dur) % 1);
            return false;
          },
          finish() { c.pose = null; },
        };
      }
      if (step.do === 'turn') return instant(() => { c.face = step.dir === 'left' ? -1 : step.dir === 'right' ? 1 : -c.face; });
      if (step.do === 'show') return instant(() => { c.visible = true; });
      if (step.do === 'hide') return instant(() => { c.visible = false; });
      return null;
    }

    tick(dt) {
      for (const c of this.cast) {
        if (c.blink > 0) c.blink -= dt;
        else if ((c.nextBlink -= dt) <= 0) { c.blink = 0.15; c.nextBlink = 2 + Math.random() * 4; }
      }
      if (!this.playing) return;
      if (!this.runners.length) {
        const beats = this.scene.beats || [];
        this.beat++;
        if (this.beat >= beats.length) {
          if (this.queue.length) this._start(this.queue.shift(), 0);
          else { this.playing = false; if (this.onEnd) this.onEnd(); }
          return;
        }
        this.runners = (beats[this.beat].steps || []).map((s) => this._runner(s)).filter(Boolean);
        if (this.onBeat) this.onBeat(this.beat);
      }
      this.runners = this.runners.filter((r) => !r.update(dt));
    }

    drawOrder() {
      return this.cast.map((c, i) => [c, i]).sort((a, b) => a[0].y - b[0].y || a[1] - b[1]).map((p) => p[0]);
    }

    draw(ctx, opts) {
      const scene = this.scene;
      drawBackdrop(ctx, scene && this.lib.backdrops[scene.backdrop], this.lib, opts);
      const order = this.drawOrder();
      for (const c of order) {
        if (c.visible) drawPuppet(ctx, c.puppet, { x: c.x, y: c.y, scale: c.scale, face: c.face, pose: c.pose, blink: c.blink > 0, mouth: c.mouth });
      }
      for (const c of order) {
        if (c.visible && c.bubble) {
          const b = puppetBounds(c.puppet);
          drawBubble(ctx, c.bubble, c.x, c.y + b.t * c.scale - ((c.pose && c.pose.lift) || 0) * c.scale);
        }
      }
    }

    // Topmost cast member under a stage point (for dragging in the scene editor)
    hit(x, y) {
      const order = this.drawOrder().reverse();
      for (const c of order) {
        const b = puppetBounds(c.puppet), s = c.scale;
        if (x >= c.x - Math.max(-b.l, b.r) * s - 4 && x <= c.x + Math.max(-b.l, b.r) * s + 4 && y >= c.y + b.t * s - 4 && y <= c.y + b.b * s + 4) return c;
      }
      return null;
    }
  }

  // ---------- templates (starting points for new puppets) ----------
  function person(o) {
    o = Object.assign({ skin: '#f5c6a5', hair: '#b5451b', top: '#ffd54f', bottom: '#26a69a', shoes: '#d32f2f', skirt: true }, o);
    const leg = (id, x) => ({
      id, name: id, parent: 'body', x, y: 0, shapes: [
        { t: 'line', pts: [[0, 0], [0, 36]], w: 6, c: o.skirt ? o.skin : o.bottom },
        { t: 'ellipse', x: x < 0 ? -2 : 2, y: 37, rx: 5, ry: 3, c: o.shoes }],
    });
    const arm = (id, x) => ({
      id, name: id, parent: 'body', x, y: -31, shapes: [
        { t: 'line', pts: [[0, 0], [0, 25]], w: 5, c: o.skin },
        { t: 'circle', x: 0, y: 0, r: 4, c: o.top }],
    });
    return {
      kind: 'character', parts: [
        leg('leg_l', -5), leg('leg_r', 5),
        {
          id: 'body', name: 'body', parent: null, x: 0, y: -40, shapes: [
            o.skirt ? { t: 'poly', pts: [[-10, -16], [10, -16], [18, 6], [-18, 6]], c: o.bottom } : { t: 'rect', x: -10, y: -16, w: 20, h: 18, c: o.bottom },
            { t: 'rect', x: -11, y: -35, w: 22, h: 21, c: o.top },
            { t: 'rect', x: -3, y: -41, w: 6, h: 7, c: o.skin }],
        },
        arm('arm_l', -12), arm('arm_r', 12),
        {
          id: 'head', name: 'head', parent: 'body', x: 0, y: -39, shapes: [
            { t: 'ellipse', x: 0, y: -15, rx: 16, ry: 15, c: o.hair },
            { t: 'circle', x: 0, y: -12, r: 13, c: o.skin },
            { t: 'ellipse', x: 0, y: -21, rx: 13, ry: 6, c: o.hair },
            { t: 'circle', x: -8, y: -7, r: 2, c: '#ff9e9e' }, { t: 'circle', x: 8, y: -7, r: 2, c: '#ff9e9e' },
            { t: 'circle', x: -5, y: -13, r: 2, c: '#000000', role: 'eye' },
            { t: 'circle', x: 5, y: -13, r: 2, c: '#000000', role: 'eye' },
            { t: 'line', pts: [[-3, -5], [3, -5]], w: 1.5, c: '#b0284f', role: 'mouth' }],
        }],
    };
  }

  function animal(o) {
    o = Object.assign({ fur: '#d7a86e', ear: '#8d6e63' }, o);
    const leg = (id, x) => ({ id, name: id, parent: 'body', x, y: 5, shapes: [{ t: 'line', pts: [[0, 0], [0, 13]], w: 4, c: o.fur }] });
    return {
      kind: 'character', parts: [
        leg('leg_bl', -11), leg('leg_br', -6), leg('leg_l', 7), leg('leg_r', 12),
        { id: 'tail', name: 'tail', parent: 'body', x: -15, y: -1, shapes: [{ t: 'line', pts: [[0, 0], [-9, -11]], w: 4, c: o.fur }] },
        { id: 'body', name: 'body', parent: null, x: 0, y: -19, shapes: [{ t: 'ellipse', x: 0, y: 0, rx: 17, ry: 8, c: o.fur }] },
        {
          id: 'head', name: 'head', parent: 'body', x: 14, y: -7, shapes: [
            { t: 'circle', x: 3, y: -4, r: 9, c: o.fur },
            { t: 'ellipse', x: 11, y: -1, rx: 6, ry: 4, c: o.fur },
            { t: 'circle', x: 16, y: -2, r: 2, c: '#000000' },
            { t: 'ellipse', x: -2, y: -3, rx: 4, ry: 8, c: o.ear },
            { t: 'circle', x: 5, y: -7, r: 2, c: '#000000', role: 'eye' },
            { t: 'line', pts: [[8, 3], [13, 3]], w: 1.5, c: '#7a3b2e', role: 'mouth' }],
        }],
    };
  }

  function blank(kind) {
    return { kind: kind || 'character', parts: [{ id: 'body', name: 'body', parent: null, x: 0, y: kind === 'prop' ? -15 : -40, shapes: [] }] };
  }

  // Part names that the starter actions know how to move.
  const PART_NAMES = ['body', 'head', 'arm_l', 'arm_r', 'leg_l', 'leg_r', 'leg_bl', 'leg_br', 'tail', 'hat', 'wing_l', 'wing_r', 'extra'];

  return {
    W, H, sample, poseAt, partMatrices, apply, invert, shapeBounds, moveShape, openMouth, closedEye,
    drawShape, drawPuppet, puppetBounds, drawBackdrop, drawBubble, Player,
    templates: { person, animal, blank }, PART_NAMES,
  };
});
