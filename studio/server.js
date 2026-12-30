// Doll TV Studio server. No dependencies: run with `node server.js`, open http://<this-pc>:8377
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Store } = require('./lib/store');
const { Invalid } = require('./lib/schema');
const { pack } = require('./lib/pack');
const { Agent } = require('./lib/agent');
const mcp = require('./lib/mcp');
const targets = require('./targets');
const { Videos } = require('./lib/video');

const PORT = Number(process.env.PORT) || 8377;
const DATA = process.env.DOLLTV_DATA || path.join(__dirname, 'data');
const BUILD = path.join(DATA, 'build');
const PUBLIC = path.join(__dirname, 'public');
const MAX_BODY = 12 * 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.py': 'text/plain; charset=utf-8', '.dtv': 'text/plain; charset=utf-8' };

fs.mkdirSync(DATA, { recursive: true });
const store = new Store(DATA);
const videos = new Videos(path.join(DATA, 'videos'));

// ---------- who may come in ----------
// This PC is always let in. Any other device (the tablet) must type the PIN once; it is
// then remembered in a cookie for a year. The PIN is printed when the server starts and
// kept in data/pin.txt: delete that file to get a new one. DOLLTV_PIN=off turns the check off.
const PIN_FILE = path.join(DATA, 'pin.txt');
if (!fs.existsSync(PIN_FILE)) fs.writeFileSync(PIN_FILE, String(crypto.randomInt(0, 1000000)).padStart(6, '0'));
const PIN = fs.readFileSync(PIN_FILE, 'utf8').trim();
const PIN_ON = process.env.DOLLTV_PIN !== 'off';
const tries = new Map();
// A tunnel or reverse proxy on this PC (Cloudflare Tunnel, Tailscale Serve, Caddy) connects from
// 127.0.0.1 on behalf of someone elsewhere, so a request that carries a proxy's headers is not local.
const PROXIED = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'forwarded', 'cf-connecting-ip', 'cf-ray', 'via', 'tailscale-user-login'];
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !PROXIED.some((h) => h in req.headers);
function allowed(req) {
  if (!PIN_ON || isLocal(req)) return true;
  const m = /(?:^|;\s*)dolltv=(\d+)/.exec(req.headers.cookie || '');
  return !!m && m[1] === PIN;
}
const PIN_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Doll TV Studio</title>
<body style="font:22px system-ui;background:#2b2540;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><form style="text-align:center">
<h1>📺 Doll TV Studio</h1><p>Ask a grown-up for the secret number.</p>
<input name="pin" inputmode="numeric" autocomplete="off" autofocus style="font:32px system-ui;width:7em;text-align:center;border-radius:12px;border:0;padding:8px">
<p><button style="font:24px system-ui;padding:8px 28px;border-radius:12px;border:0;background:#3fb950;color:#fff">Go</button></p><p id="m"></p></form>
<script>document.forms[0].onsubmit = async (e) => { e.preventDefault();
const r = await fetch('/api/pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: e.target.pin.value }) });
if (r.ok) location.reload(); else document.getElementById('m').textContent = (await r.json()).error; };</script>`;

// ---------- live link to open screens (server-sent events) ----------
const screens = new Set();
function broadcast(event, data) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of screens) res.write(frame);
}
store.onChange = () => broadcast('lib', {});

const snaps = new Map();
let snapSeq = 0;
const ui = {
  screens: () => screens.size,
  command: (obj) => broadcast('ui', obj),
  snapshot() {
    if (!screens.size) return Promise.resolve(null);
    const id = String(++snapSeq);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { snaps.delete(id); resolve(null); }, 5000);
      snaps.set(id, (dataUrl) => { clearTimeout(timer); snaps.delete(id); resolve(dataUrl); });
      broadcast('ui', { cmd: 'snap', id });
    });
  },
};

// ---------- chat ----------
const chatLog = [];
function chat(msg) {
  chatLog.push(msg);
  if (chatLog.length > 200) chatLog.shift();
  broadcast('chat', msg);
}
const agent = new Agent({
  dir: DATA, mcpUrl: `http://127.0.0.1:${PORT}/mcp`, promptFile: path.join(__dirname, 'agent-prompt.md'),
  onChat: chat, onBusy: (busy) => broadcast('busy', { busy }),
});

// ---------- http ----------
function send(res, code, body, type) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(code, { 'Content-Type': type || 'application/json', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Invalid('That is too big to send.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new Invalid('Could not read the request.')); } });
    req.on('error', reject);
  });
}

function sendFile(res, root, rel) {
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
}

// The line put in front of each chat message: what she is looking at, and where it sits in her shows,
// so the helper can keep the whole story in mind.
function screenNote(b) {
  const lib = store.lib, v = b.view;
  const item = v && lib[v.kind] && lib[v.kind][v.id];
  if (!item) return b.screen ? `[On her screen now: ${String(b.screen).slice(0, 200)}]\n` : '';
  let note = `On her screen now: ${v.kind} "${item.name}" (id ${v.id}).`;
  const order = (show) => show.scenes.map((s, i) => `${i + 1}. "${lib.scenes[s] ? lib.scenes[s].name : s}" (id ${s})${v.kind === 'scenes' && s === v.id ? ' <- this one' : ''}`).join(', ');
  if (v.kind === 'shows') note += ` Its scenes in order: ${order(item) || 'none yet'}.`;
  if (v.kind === 'scenes') {
    const shows = Object.values(lib.shows).filter((s) => s.scenes.includes(v.id));
    note += shows.length
      ? shows.map((s) => ` It is part of show "${s.name}" (id ${s.id}), whose scenes in order are: ${order(s)}.`).join('')
      : ' It is not in any show yet.';
  }
  return `[${note.slice(0, 1500)}]\n`;
}

async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const m = req.method;

  // Claude's tools: only reachable from this machine.
  if (url.pathname === '/mcp') {
    if (!isLocal(req)) return send(res, 403, { error: 'Local only' });
    if (m !== 'POST') return send(res, 405, { error: 'POST only' });
    const reply = await mcp.handle(await readBody(req), { store, ui, targets });
    return reply ? send(res, 200, reply) : (res.writeHead(202), res.end());
  }

  if (url.pathname === '/api/pin' && m === 'POST') {
    const ip = req.socket.remoteAddress, t = tries.get(ip) || { n: 0, until: 0 };
    if (t.until > Date.now()) return send(res, 429, { error: 'Too many tries. Wait a minute, then try again.' });
    const b = await readBody(req);
    if (String(b.pin).trim() === PIN) {
      tries.delete(ip);
      res.setHeader('Set-Cookie', `dolltv=${PIN}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict`);
      return send(res, 200, { ok: true });
    }
    if (++t.n >= 8) { t.n = 0; t.until = Date.now() + 60000; }
    tries.set(ip, t);
    return send(res, 403, { error: 'That is not the right number.' });
  }
  // Built shows stay open so that devices can fetch them over Wi-Fi without a login.
  if (!allowed(req) && parts[0] !== 'tv') {
    if (m === 'GET' && (!parts.length || parts[0] === 'index.html')) return send(res, 200, PIN_PAGE, TYPES['.html']);
    return send(res, 401, { error: 'Type the secret number first.' });
  }

  if (parts[0] === 'api') {
    const a = parts.slice(1);
    if (m === 'GET' && a[0] === 'events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      screens.add(res);
      // A quiet line every 25 seconds: Cloudflare and other proxies drop a connection that says nothing for 100.
      const beat = setInterval(() => res.write(': still here\n\n'), 25000);
      req.on('close', () => { clearInterval(beat); screens.delete(res); });
      return;
    }
    if (m === 'GET' && a[0] === 'lib') return send(res, 200, store.lib);
    if (m === 'PUT' && a[0] === 'item') return send(res, 200, store.save(a[1], await readBody(req)));
    if (m === 'DELETE' && a[0] === 'item') { store.remove(a[1], a[2]); return send(res, 200, { ok: true }); }
    if (m === 'POST' && a[0] === 'undo') return send(res, 200, { ok: store.undo() });
    if (m === 'POST' && a[0] === 'upload') { const b = await readBody(req); return send(res, 200, store.addUpload(b.name, b.dataUrl, b.mosaic)); }
    if (m === 'PUT' && a[0] === 'upload') { const b = await readBody(req); return send(res, 200, store.renameUpload(a[1], b.name, b.group)); }
    if (m === 'POST' && a[0] === 'snap') { const b = await readBody(req); const done = snaps.get(String(b.id)); if (done) done(b.dataUrl); return send(res, 200, { ok: true }); }
    if (m === 'GET' && a[0] === 'chat') return send(res, 200, { log: chatLog, busy: agent.busy });
    if (m === 'POST' && a[0] === 'chat' && !a[1]) {
      const b = await readBody(req);
      const text = String(b.text || '').trim().slice(0, 2000);
      if (!text) return send(res, 200, { ok: false });
      chat({ role: 'you', text });
      agent.send(screenNote(b) + text);
      return send(res, 200, { ok: true });
    }
    if (m === 'POST' && a[0] === 'chat' && a[1] === 'stop') { agent.stop(); return send(res, 200, { ok: true }); }
    if (m === 'POST' && a[0] === 'chat' && a[1] === 'new') { agent.reset(); chatLog.length = 0; broadcast('chatreset', {}); return send(res, 200, { ok: true }); }
    if (m === 'GET' && a[0] === 'targets') return send(res, 200, targets.list());
    if (m === 'GET' && a[0] === 'fit') return send(res, 200, targets.fit(store.lib, url.searchParams.get('target')));
    if (m === 'GET' && a[0] === 'package') return send(res, 200, pack(store.lib, a[1]));
    if (m === 'POST' && a[0] === 'build') { const b = await readBody(req); return send(res, 200, targets.build(store.lib, b.target, b.show, BUILD)); }
    // Videos: the page draws the frames, ffmpeg (lib/video.js) makes the mp4, kept in data/videos.
    if (a[0] === 'video') {
      if (m === 'GET' && a[1] === 'file') return videos.send(req, res, a[2], url.searchParams.has('save'));
      if (m === 'POST' && !a[1]) { const b = await readBody(req); const show = store.lib.shows[b.show]; if (!show) throw new Invalid('That show is not there any more.'); return send(res, 200, videos.start(show.name, b.fps, b.format)); }
      if (m === 'POST' && a[2] === 'frames') return send(res, 200, await videos.feed(a[1], req));
      if (m === 'POST' && a[2] === 'done') { const v = await videos.finish(a[1]); return send(res, 200, { file: v.file, bytes: v.bytes, path: v.path, url: '/api/video/file/' + encodeURIComponent(v.file) }); }
      if (m === 'POST' && a[2] === 'cancel') { videos.cancel(a[1]); return send(res, 200, { ok: true }); }
    }
    return send(res, 404, { error: 'Not found' });
  }

  if (m !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  if (parts[0] === 'uploads') return sendFile(res, store.uploadDir, parts.slice(1).join('/'));
  // Built shows, for devices that fetch over Wi-Fi: /tv/<device>/<show>/manifest.json then each file
  if (parts[0] === 'tv') return sendFile(res, BUILD, parts.slice(1).join('/'));
  return sendFile(res, PUBLIC, parts.join('/') || 'index.html');
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    if (!(e instanceof Invalid)) console.error(e);
    if (!res.headersSent) send(res, e instanceof Invalid ? 400 : 500, { error: e instanceof Invalid ? e.message : 'Something went wrong on the server.' });
  });
});

server.listen(PORT, () => {
  console.log(`Doll TV Studio is running. On this PC: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`On the tablet:  http://${n.address}:${PORT}`);
  }
  console.log(PIN_ON ? `Secret number for the tablet (asked once): ${PIN}` : 'PIN check is OFF: anyone on the network can use the studio.');
  console.log(`Claude program: ${agent.exe}`);
});
