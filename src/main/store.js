// Persistent state: one JSON file in the app's user-data folder.
// Small, human-readable and easy to back up or edit by hand.
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const FILE = () => path.join(app.getPath('userData'), 'ada.json');

const DEFAULTS = {
  version: 1,
  onboarded: false,
  profile: {
    name: '',
    lang: 'en',
    mascot: null,            // { kind: 'gel', ... } | { kind: 'svg', svg } | { kind: 'image', dataUrl }
    xp: 0,
  },
  projects: [],              // { id, name, folder, color, mascot, xp }
  settings: {
    command: 'claude',       // what runs in each new session
    args: '',                // extra arguments for every session (e.g. --permission-mode auto)
    shell: '',               // empty = system default
    sleepAfterMin: 10,       // a waiting session falls asleep after this many minutes
    notify: true,            // system notification when a session needs you
  },
  stats: { prompts: 0, turns: 0, sessions: 0 },
};

let cache = null;

function load() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
    cache = { ...DEFAULTS, ...raw, profile: { ...DEFAULTS.profile, ...raw.profile }, settings: { ...DEFAULTS.settings, ...raw.settings }, stats: { ...DEFAULTS.stats, ...raw.stats } };
  } catch {
    cache = structuredClone(DEFAULTS);
  }
  return cache;
}

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    fs.mkdirSync(path.dirname(FILE()), { recursive: true });
    const tmp = FILE() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, FILE());   // atomic: never leaves a half-written file
  }, 150);
}

function get() { return load(); }
function patch(fn) { const s = load(); fn(s); save(); return s; }
function flush() { if (timer) { clearTimeout(timer); timer = null; if (cache) fs.writeFileSync(FILE(), JSON.stringify(cache, null, 2)); } }

module.exports = { get, patch, flush, FILE };
