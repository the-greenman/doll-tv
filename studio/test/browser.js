// Drives the studio page in a headless browser over the DevTools protocol, for checking the UI.
// No dependencies (needs Node 22 for the built-in WebSocket).
//
//   node test/browser.js <base url> <out dir> [path to msedge or chrome]
//
// Opens a few screens, taps through the main editors, saves screenshots and reports any
// JavaScript errors. Exits with code 1 when there were errors.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [base, outDir, exeArg] = process.argv.slice(2);
const exe = exeArg || process.env.BROWSER || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dolltv-browser-'));
  const browser = spawn(exe, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1280,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch (e) { /* not up yet */ }
    }
    if (!target) throw new Error('Browser did not start');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
    let seq = 0;
    const waiting = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.description || a.value).join(' '));
    };
    const send = (method, params) => new Promise((ok) => { const id = ++seq; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) errors.push('in test step: ' + (r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text));
      return r.result.result && r.result.result.value;
    };
    const shot = async (name) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    // A drag across the stage, in stage units, as real pointer events
    const drag = (pts) => run(`
      const c = document.getElementById('stage'), r = c.getBoundingClientRect();
      const ev = (type, p) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: r.left + c.clientLeft + p[0] * c.clientWidth / 320, clientY: r.top + c.clientTop + p[1] * c.clientHeight / 240 }));
      const pts = ${JSON.stringify(pts)};
      c.setPointerCapture = () => {};
      ev('pointerdown', pts[0]); for (const p of pts.slice(1)) ev('pointermove', p); ev('pointerup', pts[pts.length - 1]);`);
    const click = (text) => run(`
      const b = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.textContent.includes(${JSON.stringify(text)})).pop();
      if (!b) throw new Error('No button: ' + ${JSON.stringify(text)}); b.click();`);

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: base + '/#shows/my-first-show' });
    await sleep(1500);
    await run(`window.prompt = () => 'Hello there'; window.confirm = () => true;`);
    await shot('1-show');

    await run(`App.open('scenes', 'hello'); App.editor.play();`);
    await sleep(2500);
    await shot('2-scene-playing');
    await run(`App.stopAll();`);
    await drag([[150, 225], [200, 215]]);            // drag the ball
    await click('＋ Then…');
    await sleep(200);
    await shot('3-step-dialog');
    await click('Say…');
    await sleep(600);
    await click('＋ Add');
    await sleep(200);
    await shot('4-cast-dialog');
    await click('Theo');
    await sleep(600);
    await shot('5-scene-edited');

    await run(`App.open('puppets', 'poppy');`);
    await sleep(300);
    await drag([[100, 60], [110, 50], [125, 45], [140, 50], [150, 60]]);   // pen stroke on the body part
    await click('Blob');
    await drag([[200, 60], [230, 60], [240, 90], [215, 110], [195, 85]]);
    await click('Circle');
    await drag([[60, 150], [75, 160]]);
    await sleep(600);
    await shot('6-puppet');
    await run(`App.editor.tryAction = 'dance';`);
    await sleep(700);
    await shot('7-puppet-dancing');

    await run(`App.open('backdrops', 'bedroom');`);
    await click('Box');
    await drag([[120, 120], [170, 160]]);
    await sleep(600);
    await shot('8-backdrop');
    await run(`App.open('actions', 'jump');`);
    await sleep(500);
    await shot('9-action');

    // a photo: made on a canvas here, then sent through the same path as a camera picture
    await run(`
      const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d');
      x.fillStyle = '#fffbe6'; x.fillRect(0, 0, 400, 300); x.fillStyle = '#7e57c2'; x.beginPath(); x.arc(200, 150, 90, 0, 7); x.fill();
      x.fillStyle = '#000'; x.beginPath(); x.arc(170, 130, 10, 0, 7); x.arc(230, 130, 10, 0, 7); x.fill();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      await App.addPhoto(new File([blob], 'drawing.png', { type: 'image/png' }));`);
    await sleep(800);
    await shot('10-photo');
    await click('Use the photo as a place');
    await sleep(800);
    await run(`document.getElementById('tvlook').click();`);
    await sleep(400);
    await shot('11-photo-place-tv-look');
    await run(`document.getElementById('tvlook').click(); await App.sendToTv();`);
    await click('Get it ready');
    await sleep(1000);
    await shot('12-send-to-tv');

    const state = await run(`return JSON.stringify({ scenes: App.lib.scenes.hello.beats.length, cast: App.lib.scenes.hello.cast.map((c) => c.key + '@' + c.x + ',' + c.y),
      poppyBody: App.lib.puppets.poppy.parts.find((p) => p.id === 'body').shapes.length, bedroom: App.lib.backdrops.bedroom.shapes.length, uploads: Object.keys(App.lib.uploads), oops: document.getElementById('oops').hidden ? '' : document.getElementById('oops').textContent });`);
    console.log('state:', state);
    ws.close();
  } finally {
    browser.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* the browser may still hold files */ }
  }
  if (errors.length) { console.log('ERRORS:\n' + errors.join('\n')); process.exit(1); }
  console.log('no JavaScript errors');
}

main().catch((e) => { console.error(e); process.exit(1); });
