// Doll TV Studio: turning a show into an mp4 video.
// The page draws the show frame by frame and posts the frames here. They are piped straight into
// ffmpeg, which writes the video. Frames come in one of two forms:
//   h264  already squeezed by the browser (WebCodecs); ffmpeg only wraps them up. Fast.
//   jpeg  one JPEG picture per frame, for browsers that cannot do the above (or are not on https);
//         ffmpeg does the squeezing. ffmpeg is a separate
// program that must be installed on this PC (set DOLLTV_FFMPEG to its path if it is not on PATH).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Invalid } = require('./schema');

const MAX_BYTES = 3 * 1024 * 1024 * 1024;   // frames accepted for one video
const NO_FFMPEG = 'Making a video needs a program called ffmpeg on the studio PC. Ask a grown-up to install it.';

const slug = (name) => String(name || 'show').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'show';

class Videos {
  constructor(dir, exe) {
    this.dir = dir; this.exe = exe || process.env.DOLLTV_FFMPEG || 'ffmpeg';
    this.jobs = new Map();
  }

  start(name, fps, format) {
    fps = Math.min(60, Math.max(5, Math.round(Number(fps)) || 25));
    fs.mkdirSync(this.dir, { recursive: true });
    for (const j of this.jobs.values()) if (Date.now() - j.touched > 10 * 60 * 1000) this.cancel(j.id);   // abandoned
    const id = crypto.randomBytes(6).toString('hex');
    const part = path.join(this.dir, id + '.part.mp4');
    const input = format === 'h264'
      ? // the browser's stream carries no timing, so each frame is stamped by its number
      ['-f', 'h264', '-r', String(fps), '-i', '-', '-c', 'copy', '-bsf:v', `setts=pts=N/(${fps}*TB):dts=N/(${fps}*TB)`]
      : ['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
    const proc = spawn(this.exe, ['-y', '-loglevel', 'error', ...input, '-movflags', '+faststart', part], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    const job = { id, name: slug(name), part, proc, bytes: 0, touched: Date.now(), error: null, log: '' };
    job.exit = new Promise((resolve) => {
      proc.on('error', (e) => { job.error = e.code === 'ENOENT' ? NO_FFMPEG : 'The video maker would not start.'; resolve(-1); });
      proc.on('close', (code) => resolve(code));
    });
    proc.stderr.on('data', (d) => { job.log = (job.log + d).slice(-2000); });
    proc.stdin.on('error', () => {});   // ffmpeg gone: the exit code tells the story
    this.jobs.set(id, job);
    return { id, fps };
  }

  job(id) {
    const job = this.jobs.get(String(id));
    if (!job) throw new Invalid('That video is no longer being made.');
    if (job.error) { this.cancel(id); throw new Invalid(job.error); }
    job.touched = Date.now();
    return job;
  }

  // Pipe one request's worth of frames into ffmpeg; resolves when they have all been taken.
  feed(id, req) {
    const job = this.job(id);
    return new Promise((resolve, reject) => {
      const stdin = job.proc.stdin;
      req.on('data', (chunk) => {
        job.bytes += chunk.length;
        if (job.bytes > MAX_BYTES) { req.destroy(); this.cancel(id); return reject(new Invalid('That show is too long to make into one video.')); }
        if (stdin.writable && !stdin.write(chunk)) { req.pause(); stdin.once('drain', () => req.resume()); }
      });
      req.on('end', () => resolve({ ok: true }));
      req.on('error', reject);
    });
  }

  async finish(id) {
    const job = this.job(id);
    job.proc.stdin.end();
    const code = await job.exit;
    this.jobs.delete(job.id);
    if (job.error) { fs.rmSync(job.part, { force: true }); throw new Invalid(job.error); }
    if (code !== 0 || !fs.existsSync(job.part)) {
      console.error('ffmpeg failed:', job.log);
      fs.rmSync(job.part, { force: true });
      throw new Invalid('The video could not be made.');
    }
    const file = job.name + '.mp4';
    fs.renameSync(job.part, path.join(this.dir, file));   // a newer video of the same show replaces the older one
    return { file, bytes: fs.statSync(path.join(this.dir, file)).size, path: path.join(this.dir, file) };
  }

  cancel(id) {
    const job = this.jobs.get(String(id));
    if (!job) return;
    this.jobs.delete(job.id);
    try { job.proc.stdin.destroy(); job.proc.kill(); } catch (e) { /* already gone */ }
    job.exit.then(() => fs.rmSync(job.part, { force: true }));
  }

  // Send a finished video, honouring Range so that tablets can play it in the page.
  send(req, res, name, download) {
    const file = path.join(this.dir, path.basename(String(name)));
    if (!/\.mp4$/.test(file) || /\.part\.mp4$/.test(file) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const size = fs.statSync(file).size;
    const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (download) head['Content-Disposition'] = `attachment; filename="${path.basename(file)}"`;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let from = 0, to = size - 1, code = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); } else from = Math.max(0, size - Number(m[2]));
      if (from > to || from >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      code = 206; head['Content-Range'] = `bytes ${from}-${to}/${size}`;
    }
    head['Content-Length'] = to - from + 1;
    res.writeHead(code, head);
    fs.createReadStream(file, { start: from, end: to }).pipe(res);
  }
}

module.exports = { Videos };
