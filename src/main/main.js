// ADA — a cockpit for your Claude Code sessions.
// Main process: window, persistent state, sessions (pseudo-terminals), Claude-designed mascots and notifications.
const { app, BrowserWindow, ipcMain, dialog, Notification, shell, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync, execFile } = require('node:child_process');
const store = require('./store');
const sessions = require('./sessions');
const designer = require('./designer');

// Apps opened from the Finder or the Dock get a minimal PATH; take the one from the user's login shell
// so `claude`, `git`, `node`… are found exactly as in a terminal.
if (process.platform !== 'win32') {
  try {
    const sh = process.env.SHELL || '/bin/zsh';
    const out = execFileSync(sh, ['-ilc', 'printf "__ADA__%s__ADA__" "$PATH"'], { encoding: 'utf8', timeout: 4000 });
    const m = out.match(/__ADA__(.*)__ADA__/);
    if (m && m[1]) process.env.PATH = m[1];
  } catch {}
}

// ADA_DATA=<folder> keeps a separate profile (tests, demos, a second identity)
if (process.env.ADA_DATA) app.setPath('userData', path.resolve(process.env.ADA_DATA));

let win = null;
const send = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };

function createWindow() {
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#07090d',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'win32' ? { color: '#07090d', symbolColor: '#c9d3e0', height: 40 } : undefined,
    trafficLightPosition: { x: 16, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
  });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  // links open in the browser, never inside ADA
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

// ── IPC ────────────────────────────────────────────────────────────────────────────────────────────
ipcMain.handle('state:get', () => store.get());
ipcMain.handle('state:patch', (_e, changes) => store.patch((s) => deepMerge(s, changes)));
ipcMain.handle('state:set-projects', (_e, projects) => store.patch((s) => { s.projects = projects; }));

ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:image', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp', 'gif'] }] });
  if (r.canceled) return null;
  const f = r.filePaths[0], ext = path.extname(f).slice(1).toLowerCase();
  const buf = fs.readFileSync(f);
  if (buf.length > 2e6) throw new Error('Image is larger than 2 MB');
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  return `data:${mime};base64,${buf.toString('base64')}`;
});

ipcMain.handle('mascot:design', (_e, { description, color }) => designer.design({ description, color, command: store.get().settings.command }));

ipcMain.handle('session:create', (_e, opts) => {
  const s = store.get();
  const project = s.projects.find((p) => p.id === opts.projectId);
  if (!opts.login) store.patch((st) => { st.stats.sessions++; });
  if (opts.login) return sessions.create({ ...opts, folder: os.homedir(), settings: s.settings, raw: `${s.settings.command || 'claude'} auth login` });
  return sessions.create({ ...opts, folder: project ? project.folder : opts.folder, settings: s.settings });
});
ipcMain.on('session:write', (_e, { id, data }) => sessions.write(id, data));
ipcMain.on('session:resize', (_e, { id, cols, rows }) => sessions.resize(id, cols, rows));
ipcMain.handle('session:kill', (_e, id) => sessions.kill(id));

ipcMain.handle('notify', (_e, { title, body, silent }) => {
  if (!Notification.isSupported() || (win && win.isFocused())) return;
  const n = new Notification({ title, body, silent: !!silent });
  n.on('click', () => { if (win) { win.show(); win.focus(); } });
  n.show();
});
ipcMain.handle('open:folder', (_e, folder) => shell.openPath(expand(folder)));

// Projects from the original ADA for macOS (~/.ada/proyectos.json), offered during onboarding.
ipcMain.handle('import:ada', () => {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.ada', 'proyectos.json'), 'utf8'));
    return (j.proyectos || []).map((p) => ({ name: p.nombre, folder: p.carpeta, color: p.color }));
  } catch { return []; }
});
// Is Claude Code installed here, and signed in? Each person connects their own account: ADA never handles credentials,
// it only runs the `claude` that is installed on this computer.
ipcMain.handle('claude:status', async () => {
  const run = (cmd, args) => new Promise((resolve) => {
    execFile(cmd, args, { timeout: 15000, shell: process.platform === 'win32', env: cleanClaudeEnv() }, (err, out) => resolve(err ? null : String(out)));
  });
  const command = store.get().settings.command || 'claude';
  const version = (await run(command, ['--version']))?.trim().split(/\s+/)[0] || null;
  let auth = null;
  if (version) { try { auth = JSON.parse(await run(command, ['auth', 'status']) || 'null'); } catch {} }
  const curl = !!(await run(process.platform === 'win32' ? 'curl.exe' : 'curl', ['--version']));
  return { installed: !!version, version, loggedIn: !!(auth && auth.loggedIn), account: auth && (auth.email || auth.authMethod) || null, method: auth && auth.authMethod, curl, platform: process.platform };
});
ipcMain.handle('app:info', () => ({ platform: process.platform, version: app.getVersion(), home: os.homedir() }));

// ── utilities ──────────────────────────────────────────────────────────────────────────────────────
function cleanClaudeEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|CHILD_SESSION|SSE_PORT|SESSION.*))$/.test(k)));
}
function expand(p) { return p && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p; }
function deepMerge(t, s) {
  for (const [k, v] of Object.entries(s || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], v);
    else t[k] = v;
  }
  return t;
}

// ── lifecycle ──────────────────────────────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  await sessions.init(send);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { sessions.killAll(); app.quit(); });
app.on('before-quit', () => { sessions.killAll(); store.flush(); });
