// The tools Claude gets, served as a small MCP endpoint (JSON-RPC over HTTP POST).
// These are the ONLY things the chat agent can do: read and change the library,
// drive the studio screen, and look at pictures. No files, no shell, no web.
const fs = require('fs');
const path = require('path');
const { Invalid, KINDS } = require('./schema');

const kindProp = { type: 'string', enum: KINDS, description: 'Which shelf of the library' };
const idProp = { type: 'string', description: 'The item id' };

const TOOLS = [
  { name: 'library_overview', description: 'List everything in the library: ids, names, groups and a few facts about each item. Start here.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_item', description: 'Get one item in full, as JSON in the Doll TV format.', inputSchema: { type: 'object', properties: { kind: kindProp, id: idProp }, required: ['kind', 'id'] } },
  {
    name: 'save_item',
    description: 'Create or replace one item. Send the whole item in the Doll TV format. Leave out "id" to create a new item; include the id to replace an existing one. The item is checked first and an error says what to fix. The screen updates by itself.',
    inputSchema: { type: 'object', properties: { kind: kindProp, item: { type: 'object', description: 'The whole item' } }, required: ['kind', 'item'] },
  },
  { name: 'delete_item', description: 'Delete one item. Refused while something else still uses it. Only delete when she clearly asked for it.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: [...KINDS, 'uploads'] }, id: idProp }, required: ['kind', 'id'] } },
  { name: 'undo', description: 'Undo the last change to the library (hers or yours).', inputSchema: { type: 'object', properties: {} } },
  { name: 'show_on_screen', description: 'Open an item on her screen so she can see it.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: [...KINDS, 'uploads'] }, id: idProp }, required: ['kind', 'id'] } },
  { name: 'play', description: 'Play a scene or a whole show on her screen.', inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['scenes', 'shows'] }, id: idProp }, required: ['kind', 'id'] } },
  { name: 'stop', description: 'Stop whatever is playing on her screen.', inputSchema: { type: 'object', properties: {} } },
  { name: 'look_at_screen', description: 'See a picture of the stage exactly as it is on her screen right now. Use it to check your work.', inputSchema: { type: 'object', properties: {} } },
  { name: 'look_at_photo', description: 'See one of her uploaded photos (usually a drawing she made).', inputSchema: { type: 'object', properties: { id: idProp }, required: ['id'] } },
  { name: 'check_for_device', description: 'Check how full the tiny TV would be: for every scene and show, how much of the TV\'s memory it needs (as a percentage of the limit), whether it will play smoothly, and what takes the most room. Give "scene" or "show" for the details of one; give neither for a short list of everything. "device" is only needed when she has more than one kind of TV.', inputSchema: { type: 'object', properties: { scene: idProp, show: idProp, device: { type: 'string' } } } },
];

// What the tiny TV makes of one scene, in a line the helper can act on.
function sceneFit(id, f) {
  if (!f) return '';
  if (f.error) return `Scene "${f.name}" cannot be checked: ${f.error}`;
  const mem = f.meters.find((m) => m.id === 'memory'), speed = f.meters.find((m) => m.id === 'speed');
  let t = `Scene "${f.name}" (id ${id}) uses ${f.pct}% of the TV's memory`;
  t += mem && mem.level === 'over' ? ': TOO BIG, it will not play on the TV.' : mem && mem.level === 'near' ? ': nearly full.' : '.';
  if (mem && mem.level !== 'ok') t += ` Biggest parts: ${mem.parts.slice(0, 3).map((p) => `${p.name} ${Math.round(p.used / mem.limit * 100)}%`).join(', ')}.`;
  if (speed && speed.pct > 200) t += ` It has a great deal to draw (about ${Math.round(speed.pct / 100)} times what the TV can draw smoothly), so it may play slowly.`;
  return t;
}

// After a save: a note about the scenes the change touches, when the TV has something to say.
function fitNote(ctx, kind, id) {
  try {
    const lib = ctx.store.lib, fit = ctx.targets.fit(lib);
    const uses = (sc) => kind === 'scenes' ? sc.id === id
      : kind === 'puppets' ? sc.cast.some((c) => c.puppet === id)
      : kind === 'backdrops' ? sc.backdrop === id
      : kind === 'actions' ? sc.beats.some((b) => b.steps.some((st) => (st.do === 'walk' ? st.action || 'walk' : st.action) === id))
      : kind === 'shows' ? lib.shows[id].scenes.includes(sc.id) : false;
    const lines = Object.values(lib.scenes).filter(uses)
      .filter((sc) => (kind === 'scenes' && sc.id === id) || fit.scenes[sc.id].level !== 'ok')
      .map((sc) => sceneFit(sc.id, fit.scenes[sc.id]));
    if (kind === 'shows') for (const m of fit.shows[id].meters) if (m.level !== 'ok') lines.push(`The show uses ${m.pct}% of the TV's storage. ${m.advice}`);
    return lines.length ? `\nTiny TV check (${fit.targetName}): ${lines.join(' ')}` : '';
  } catch (e) { return ''; }
}

// ctx: { store, ui: { command(obj), snapshot() -> Promise<dataUrl|null>, screens() }, targets, buildDir }
async function callTool(name, a, ctx) {
  const { store } = ctx;
  const json = (v) => [{ type: 'text', text: JSON.stringify(v) }];
  const say = (s) => [{ type: 'text', text: s }];
  const need = (kind, id) => {
    const item = store.lib[kind] && store.lib[kind][id];
    if (!item) throw new Invalid(`There is no ${kind} item with id "${id}". Use library_overview to see what exists.`);
    return item;
  };
  switch (name) {
    case 'library_overview': return json(store.overview());
    case 'get_item': return json(need(a.kind, a.id));
    case 'save_item': {
      const saved = store.save(a.kind, a.item);
      return say(`Saved ${a.kind} "${saved.name}" with id "${saved.id}".` + fitNote(ctx, a.kind, saved.id));
    }
    case 'delete_item': store.remove(a.kind, a.id); return say('Deleted. (undo brings it back)');
    case 'undo': return say(store.undo() ? 'Undone.' : 'There is nothing to undo.');
    case 'show_on_screen': need(a.kind, a.id); ctx.ui.command({ cmd: 'show', kind: a.kind, id: a.id }); return say(ctx.ui.screens() ? 'It is on her screen now.' : 'No screen is open right now.');
    case 'play': need(a.kind, a.id); ctx.ui.command({ cmd: 'play', kind: a.kind, id: a.id }); return say(ctx.ui.screens() ? 'Playing.' : 'No screen is open right now.');
    case 'stop': ctx.ui.command({ cmd: 'stop' }); return say('Stopped.');
    case 'look_at_screen': {
      const shot = await ctx.ui.snapshot();
      if (!shot) return say('No screen answered, so there is nothing to look at.');
      return [{ type: 'image', data: shot.replace(/^data:image\/\w+;base64,/, ''), mimeType: 'image/jpeg' }];
    }
    case 'look_at_photo': {
      const u = need('uploads', a.id);
      const data = fs.readFileSync(path.join(store.uploadDir, u.file)).toString('base64');
      return [{ type: 'image', data, mimeType: u.file.endsWith('.png') ? 'image/png' : 'image/jpeg' }];
    }
    case 'check_for_device': {
      const fit = ctx.targets.fit(store.lib, a.device);
      if (a.scene) { need('scenes', a.scene); return json(fit.scenes[a.scene]); }
      if (a.show) {
        const show = need('shows', a.show), r = ctx.targets.build(store.lib, fit.target, a.show, null);
        return json({ device: fit.targetName, show: show.name, fits: r.fits, level: fit.shows[a.show].level, warnings: r.warnings,
          scenes: show.scenes.filter((id) => fit.scenes[id]).map((id) => sceneFit(id, fit.scenes[id])), storage: fit.shows[a.show].meters });
      }
      return json({ device: fit.targetName, devices: ctx.targets.list().map((t) => t.id),
        scenes: Object.keys(fit.scenes).map((id) => sceneFit(id, fit.scenes[id])),
        shows: Object.entries(fit.shows).map(([id, sh]) => `Show "${sh.name}" (id ${id}): ${sh.level === 'ok' ? 'fits' : sh.level === 'near' ? 'nearly full' : 'TOO BIG'}`) });
    }
    default: throw new Invalid(`Unknown tool "${name}".`);
  }
}

// One JSON-RPC message in, one reply out (or null for notifications).
async function handle(msg, ctx) {
  const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case 'initialize':
      return reply({ protocolVersion: (msg.params && msg.params.protocolVersion) || '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'dolltv-studio', version: '1.0.0' } });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call':
      try {
        return reply({ content: await callTool(msg.params.name, msg.params.arguments || {}, ctx) });
      } catch (e) {
        if (!(e instanceof Invalid)) console.error('tool error', e);
        return reply({ content: [{ type: 'text', text: e.message }], isError: true });
      }
    default:
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found: ' + msg.method } };
  }
}

module.exports = { handle, callTool, TOOLS };
