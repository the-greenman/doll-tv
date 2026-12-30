// Runs the Claude CLI for the chat window: one headless `claude -p` run per message,
// resumed as one long conversation. The agent is boxed in:
//   --tools ""            no built-in tools at all (no files, shell or web)
//   --strict-mcp-config   only the studio's own tools, nothing from the machine's settings
//   --setting-sources ""  no user or project settings, hooks, memory or CLAUDE.md
// and it runs in an empty folder.
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');

function findClaude() {
  if (process.env.DOLLTV_CLAUDE) return process.env.DOLLTV_CLAUDE;
  if (process.platform !== 'win32') return 'claude';
  // On Windows the npm launcher is a .cmd file, which cannot take arguments safely; find the real program behind it.
  try {
    for (const p of execSync('where claude', { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)) {
      if (/\.exe$/i.test(p)) return p;
      const exe = path.join(path.dirname(p), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
      if (fs.existsSync(exe)) return exe;
    }
  } catch (e) { /* fall through */ }
  return 'claude';
}

const DOING = {
  library_overview: 'Looking through the library', get_item: 'Reading', save_item: 'Making changes', delete_item: 'Deleting',
  undo: 'Undoing', show_on_screen: 'Showing you', play: 'Pressing play', stop: 'Stopping', look_at_screen: 'Looking at the screen',
  look_at_photo: 'Looking at your photo', check_for_device: 'Checking it fits the TV',
};

class Agent {
  // opts: { dir, mcpUrl, promptFile, onChat(msg), onBusy(bool) }
  constructor(opts) {
    Object.assign(this, opts);
    this.cwd = path.join(this.dir, 'agent');
    fs.mkdirSync(this.cwd, { recursive: true });
    this.stateFile = path.join(this.dir, 'agent.json');
    this.mcpFile = path.join(this.dir, 'agent-mcp.json');
    this.sessionId = null;
    try { this.sessionId = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')).sessionId || null; } catch (e) { /* first run */ }
    this.proc = null;
    this.queue = [];
    this.exe = findClaude();
  }

  get busy() { return !!this.proc; }

  send(text) {
    this.queue.push(text);
    if (!this.proc) this.next();
  }

  stop() {
    this.queue = [];
    if (this.proc) { this.stopped = true; this.proc.kill(); }
  }

  reset() {
    this.stop();
    this.sessionId = null;
    try { fs.unlinkSync(this.stateFile); } catch (e) { /* nothing saved */ }
  }

  next() {
    const text = this.queue.shift();
    if (text == null) return;
    fs.writeFileSync(this.mcpFile, JSON.stringify({ mcpServers: { studio: { type: 'http', url: this.mcpUrl } } }));
    const args = ['-p', '--output-format', 'stream-json', '--verbose',
      '--mcp-config', this.mcpFile, '--strict-mcp-config',
      '--tools', '', '--allowedTools', 'mcp__studio',
      '--setting-sources', '',
      '--system-prompt', fs.readFileSync(this.promptFile, 'utf8')];
    if (process.env.DOLLTV_MODEL) args.push('--model', process.env.DOLLTV_MODEL);
    if (this.sessionId) args.push('--resume', this.sessionId);

    let said = false, buf = '', err = '';
    this.stopped = false;
    const proc = this.proc = spawn(this.exe, args, { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.onBusy(true);
    proc.on('error', (e) => { err += e.message; });
    proc.stderr.on('data', (d) => { err += d; });
    proc.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch (e) { continue; }
        if (ev.session_id && ev.type !== 'result' && !this.sessionId) this.remember(ev.session_id);
        if (ev.type === 'assistant' && ev.message && Array.isArray(ev.message.content)) {
          for (const c of ev.message.content) {
            if (c.type === 'text' && c.text.trim()) { said = true; this.onChat({ role: 'claude', text: c.text.trim() }); }
            if (c.type === 'tool_use') this.onChat({ role: 'doing', text: DOING[c.name.replace('mcp__studio__', '')] || 'Working' });
          }
        }
        if (ev.type === 'result') {
          if (ev.session_id) this.remember(ev.session_id);
          if (ev.is_error && !this.stopped) { console.error('claude result error:', ev.result || ev.subtype); this.onChat({ role: 'error', text: 'Something went wrong. Ask a grown-up to look at the server window.' }); said = true; }
        }
      }
    });
    proc.on('close', (code) => {
      this.proc = null;
      if (this.stopped) this.onChat({ role: 'doing', text: 'Stopped' });
      else if (!said) {
        console.error(`claude exited with code ${code}: ${err.trim()}`);
        // A saved conversation that can no longer be resumed should not block the chat for good.
        if (this.sessionId && /session|resume|conversation/i.test(err)) this.reset();
        this.onChat({ role: 'error', text: 'Claude could not answer. Ask a grown-up to look at the server window.' });
      }
      this.onBusy(false);
      if (this.queue.length) this.next();
    });
    proc.stdin.end(text);
  }

  remember(id) {
    this.sessionId = id;
    fs.writeFileSync(this.stateFile, JSON.stringify({ sessionId: id }));
  }
}

module.exports = { Agent };
