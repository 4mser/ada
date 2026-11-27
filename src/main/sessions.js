// Sessions: one pseudo-terminal per session, running the user's shell with Claude Code started inside.
// Each session gets its own Claude Code hooks (passed with --settings) that report what Claude is doing
// to a tiny HTTP server on 127.0.0.1. The hooks use curl, which ships with macOS, Linux and Windows 10+,
// so no runtime has to be installed for this to work.
//
//   pty (shell → claude) ──hooks──▶ curl ──▶ http://127.0.0.1:<port>/hook/<session>/<event> ──▶ renderer
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const pty = require('node-pty');
const { app } = require('electron');

const WIN = process.platform === 'win32';
const sessions = new Map();     // id → { id, projectId, term, settingsFile }
let server = null, port = 0;
const token = crypto.randomBytes(18).toString('hex');
let emit = () => {};            // (channel, payload) → renderer

// Claude Code hook events → what the session is doing
const EVENTS = {
  SessionStart: 'waiting',
  UserPromptSubmit: 'working',
  PreToolUse: 'working',
  PostToolUse: 'working',
  Notification: 'attention',    // needs a permission, or has been idle waiting for you
  Stop: 'done',                 // finished its turn
  SessionEnd: 'ended',
};

function startHookServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const m = req.url.match(/^\/hook\/([\w-]+)\/(\w+)$/);
      if (req.method !== 'POST' || !m || req.headers['x-ada'] !== token) { res.writeHead(404).end(); return; }
      let body = '';
      req.on('data', (c) => { if (body.length < 1e6) body += c; });
      req.on('end', () => {
        res.writeHead(204).end();
        const [, id, event] = m;
        if (!sessions.has(id) || !EVENTS[event]) return;
        let data = {};
        try { data = JSON.parse(body); } catch {}
        emit('session:event', {
          id, event, state: EVENTS[event],
          prompt: event === 'UserPromptSubmit' ? String(data.prompt || '').slice(0, 300) : undefined,
          message: event === 'Notification' ? String(data.message || '').slice(0, 300) : undefined,
          tool: event === 'PreToolUse' ? String(data.tool_name || '') : undefined,
          claudeSession: data.session_id,
        });
      });
    });
    server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(port); });
  });
}

// The per-session settings file: one hook per event, each a curl that forwards the hook's JSON (stdin).
function writeSettings(id) {
  const curl = WIN ? 'curl.exe' : 'curl';
  const hook = (event) => [{ hooks: [{ type: 'command', timeout: 5,
    command: `${curl} -s -m 2 -X POST -H "x-ada: ${token}" -H "content-type: application/json" --data-binary @- http://127.0.0.1:${port}/hook/${id}/${event}` }] }];
  const settings = { hooks: Object.fromEntries(Object.keys(EVENTS).map((e) => [e, hook(e)])) };
  const dir = path.join(app.getPath('userData'), 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
  return file;
}

// The shell starts Claude Code as its first command (nothing is echoed) and stays open when Claude exits,
// so closing Claude leaves you in your project's terminal.
function launch(custom, cmd) {
  if (WIN) {
    const file = custom || 'powershell.exe';
    return /powershell|pwsh/i.test(file) ? { file, args: ['-NoLogo', '-NoExit', '-Command', cmd] } : { file, args: ['/K', cmd] };
  }
  const file = custom || process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  return { file, args: ['-l', '-c', `${cmd}; exec ${quote(file)} -l`] };
}

// A fresh environment for each session: if ADA itself was started from inside a Claude Code session, its
// markers must not leak into the new ones (Claude would think it is a sub-session and stop saving transcripts).
function cleanEnv(extra) {
  const env = { ...process.env, ...extra };
  for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|CHILD_SESSION|SSE_PORT|SESSION.*))$/.test(k) || k === 'ELECTRON_RUN_AS_NODE') delete env[k];
  return env;
}
const expand = (p) => (p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);
const quote = (s) => (WIN ? `"${s}"` : `'${s.replace(/'/g, `'\\''`)}'`);

function create({ projectId, folder, cols = 100, rows = 30, settings = {}, resume = false, raw = null }) {
  const id = crypto.randomUUID().slice(0, 8);
  const settingsFile = writeSettings(id);
  // quoting depends on who reads the line: PowerShell (single quotes), cmd.exe (double) or a POSIX shell
  const pwsh = WIN && (!settings.shell || /powershell|pwsh/i.test(settings.shell));
  const q = pwsh ? (x) => `'${x.replace(/'/g, "''")}'` : WIN ? (x) => `"${x}"` : quote;
  const cmd = [pwsh ? '&' : '', q(settings.command || 'claude'), '--settings', q(settingsFile), resume ? '--continue' : '', settings.args || ''].filter(Boolean).join(' ');
  const sh = launch(settings.shell, raw || cmd);
  const cwd = fs.existsSync(expand(folder) || '') ? expand(folder) : os.homedir();
  const term = pty.spawn(sh.file, sh.args, {
    name: 'xterm-256color', cols, rows, cwd,
    env: cleanEnv({ ADA_SESSION: id, ADA_PROJECT: projectId || '', COLORTERM: 'truecolor', TERM_PROGRAM: 'ADA' }),
  });
  const s = { id, projectId, term, settingsFile, cwd };
  sessions.set(id, s);
  term.onData((data) => emit('session:data', { id, data }));
  term.onExit(({ exitCode }) => { emit('session:exit', { id, exitCode }); cleanup(id); });
  return { id, cwd };
}

function write(id, data) { sessions.get(id)?.term.write(data); }
function resize(id, cols, rows) { try { sessions.get(id)?.term.resize(Math.max(2, cols), Math.max(2, rows)); } catch {} }
function cleanup(id) {
  const s = sessions.get(id); if (!s) return;
  sessions.delete(id);
  fs.rm(s.settingsFile, { force: true }, () => {});
}
function kill(id) { const s = sessions.get(id); if (!s) return; try { s.term.kill(); } catch {} cleanup(id); }
function killAll() { for (const id of [...sessions.keys()]) kill(id); }

function init(emitter) { emit = emitter; return startHookServer(); }

module.exports = { init, create, write, resize, kill, killAll, count: () => sessions.size };
