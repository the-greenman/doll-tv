// Doll TV Studio: make a video (mp4) of a show.
// The show is drawn here frame by frame, as fast as the device can manage and not in real time,
// and the frames are posted to the studio PC, where ffmpeg turns them into the video.
(function () {
  const FPS = 25, SCALE = 3, BATCH = 25, END_HOLD = 1.5, MAX_SECS = 30 * 60;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // How many frames the show lasts: play it through without drawing.
  function countFrames(lib, show) {
    const p = new DTV.Player(lib);
    p.playShow(show);
    let n = 0;
    while (p.playing && n < MAX_SECS * FPS) { p.tick(1 / FPS); n++; }
    return n;
  }

  async function photosReady(app, show) {
    const ids = new Set();
    for (const id of show.scenes) {
      const sc = app.lib.scenes[id], bd = sc && app.lib.backdrops[sc.backdrop];
      if (bd && bd.photo && app.lib.uploads[bd.photo]) ids.add(bd.photo);
    }
    for (let i = 0; i < 50 && [...ids].some((id) => !app.image(id)); i++) await sleep(100);
  }

  // The quick way: the browser squeezes the frames into H.264 itself (WebCodecs; needs https or
  // this PC). Gives null when it cannot, and then each frame is sent as a JPEG picture instead.
  async function h264(canvas, out) {
    if (!window.VideoEncoder || !window.VideoFrame) return null;
    const config = { codec: 'avc1.4d0020', width: canvas.width, height: canvas.height, framerate: FPS, bitrate: 4000000, avc: { format: 'annexb' } };
    try { if (!(await VideoEncoder.isConfigSupported(config)).supported) return null; } catch (e) { return null; }
    let failed = null, n = 0;
    const enc = new VideoEncoder({
      output: (chunk) => { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); out.push(b); },
      error: (e) => { failed = e; },
    });
    enc.configure(config);
    return {
      async add() {
        if (failed) throw failed;
        const f = new VideoFrame(canvas, { timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: n % (FPS * 2) === 0 });
        f.close(); n++;
        while (enc.encodeQueueSize > 4 && !failed) await sleep(2);
      },
      async end() { await enc.flush(); enc.close(); if (failed) throw failed; },
    };
  }

  Object.assign(App, {
    async makeVideo() {
      const show = this.lib.shows[this.workingShow()];
      if (!show) return this.oops('Open a show first, then press Video.');
      if (!show.scenes.some((id) => this.lib.scenes[id])) return this.oops('This show has no scenes yet.');

      const bar = h('div', { class: 'vbar' }, h('i', {})), note = h('p', {}, 'Getting ready…');
      let stopped = false, job = null;
      const cancel = h('button', { onclick: () => { stopped = true; this.closeDialog(); } }, 'Cancel');
      const dlg = this.dialog(h('h2', {}, `🎞 Making a video of “${show.name}”`), bar, note, h('div', { class: 'foot' }, cancel));
      const onClose = () => { stopped = true; };
      dlg.addEventListener('close', onClose, { once: true });

      const post = async (url, body) => {
        const r = await fetch(url, { method: 'POST', body });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'The video could not be made.');
        return j;
      };

      try {
        await photosReady(this, show);
        const total = countFrames(this.lib, show) + Math.round(END_HOLD * FPS);
        const canvas = h('canvas', { width: DTV.W * SCALE, height: DTV.H * SCALE }), ctx = canvas.getContext('2d');
        ctx.scale(SCALE, SCALE);
        const opts = { image: (id) => this.image(id), mosaic: false };
        const player = new DTV.Player(this.lib);
        player.playShow(show);

        let frames = [], done = 0, hold = Math.round(END_HOLD * FPS);
        const fast = await h264(canvas, frames);
        job = await this.api('POST', '/api/video', { show: show.id, fps: FPS, format: fast ? 'h264' : 'jpeg' });
        const flush = async () => {
          if (!frames.length) return;
          const body = new Blob(frames.splice(0), { type: 'application/octet-stream' });
          await post(`/api/video/${job.id}/frames`, body);
        };
        while (!stopped && done < total) {
          player.draw(ctx, opts);
          if (fast) await fast.add(); else frames.push(await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.95)));
          done++;
          if (player.playing) player.tick(1 / FPS); else if (--hold <= 0) break;
          if (done % BATCH === 0) {
            await flush();
            bar.firstChild.style.width = Math.min(100, 100 * done / total) + '%';
            note.textContent = `Drawing the pictures… ${Math.floor(done / FPS)} of ${Math.ceil(total / FPS)} seconds`;
          }
        }
        if (stopped) throw new Error('stopped');
        if (fast) await fast.end();
        await flush();
        bar.firstChild.style.width = '100%';
        note.textContent = 'Putting the video together…';
        const v = await post(`/api/video/${job.id}/done`);
        job = null;
        if (stopped) return;

        dlg.removeEventListener('close', onClose);
        const src = v.url + '?t=' + Date.now();
        this.dialog(h('h2', {}, `🎞 “${show.name}” is a video now!`),
          h('video', { class: 'vshow', src, controls: true, playsInline: true }),
          h('p', { class: 'note' }, `${Math.ceil(total / FPS)} seconds, ${(v.bytes / 1048576).toFixed(1)} MB. For grown-ups: also kept on the studio PC at `, h('code', {}, v.path), '. It has no sound.'),
          h('div', { class: 'foot' },
            h('a', { class: 'btn go', href: v.url + '?save=1', download: v.file }, '⬇ Save the video'),
            h('button', { onclick: () => this.closeDialog() }, 'Done')));
      } catch (e) {
        if (job) fetch(`/api/video/${job.id}/cancel`, { method: 'POST' }).catch(() => {});
        if (!stopped) { this.closeDialog(); this.oops(e); }
      }
    },
  });

  $('mkvideo').onclick = () => App.makeVideo();
})();
