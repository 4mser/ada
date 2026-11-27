// ADA — the cockpit: sidebar with you and your projects, and every Claude Code session alive in a grid.
import { mascot, mix } from './mascot.js';
import { t, setLang } from './i18n.js';
import { h, runOnboarding, mascotEditor, slug } from './onboarding.js';

const { Terminal } = window;                 // xterm.js (UMD)
const { FitAddon } = window.FitAddon;
const { WebLinksAddon } = window.WebLinksAddon;

let S = null;                                // persistent state (profile, projects, settings, stats)
const sessions = new Map();                  // id → session view
let layout = 'grid', focused = null;
const $ = (sel) => document.querySelector(sel);
const project = (id) => S.projects.find((p) => p.id === id);
const level = (xp) => Math.floor(Math.sqrt((xp || 0) / 40)) + 1;
const levelProgress = (xp) => { const l = level(xp), a = 40 * (l - 1) ** 2, b = 40 * l ** 2; return (xp - a) / (b - a); };

// ── boot ───────────────────────────────────────────────────────────────────────────────────────────
async function boot() {
  const info = await window.ada.info();
  document.body.classList.add(info.platform);
  S = await window.ada.state.get();
  setLang(S.profile.lang);
  if (!S.onboarded) {
    const r = await runOnboarding($('#root'), S);
    S = await window.ada.state.get();
    render();
    if (r.openFirst && S.projects[0]) openSession(S.projects[0].id);
  } else render();
}

// ── layout ─────────────────────────────────────────────────────────────────────────────────────────
let sideMascots = [];
function render() {
  setLang(S.profile.lang);
  $('#root').replaceChildren(
    h('aside', { class: 'side' },
      h('div', { class: 'side-drag' }),
      h('div', { class: 'brand' }, h('b', {}, 'ADA'), h('span', {}, t('tagline'))),
      h('div', { id: 'me' }),
      h('div', { class: 'side-title' }, t('projects')),
      h('nav', { id: 'projects' }),
      h('button', { class: 'side-add', onclick: () => editProject(null) }, '＋ ', t('addProject')),
      h('div', { class: 'side-foot' }, h('button', { class: 'icon-btn', title: t('settings'), onclick: openSettings }, '⚙'))),
    h('main', { class: 'main' },
      h('header', { class: 'top' },
        h('div', { class: 'seg', id: 'layouts' }, [['grid', t('layoutGrid')], ['columns', t('layoutColumns')], ['focus', t('layoutFocus')]].map(([k, l]) =>
          h('button', { 'data-l': k, class: layout === k ? 'on' : '', onclick: () => setLayout(k) }, l))),
        h('div', { class: 'top-stats', id: 'stats' }),
        h('button', { class: 'btn primary', onclick: (e) => pickProject(e.currentTarget) }, '＋ ', t('newSession'))),
      h('section', { id: 'grid', class: 'grid layout-' + layout })));
  drawSide();
  for (const s of sessions.values()) $('#grid').append(s.card);
  drawEmpty(); drawStats();
}

function drawSide() {
  sideMascots.forEach((m) => m.destroy()); sideMascots = [];
  const me = mascot(S.profile.mascot, 52); sideMascots.push(me);
  const xp = S.profile.xp || 0;
  $('#me').replaceChildren(h('div', { class: 'me' }, me.el,
    h('div', { class: 'me-info' }, h('b', {}, S.profile.name || 'Pilot'),
      h('span', { class: 'lvl' }, t('level', { n: level(xp) }), ' · ', t('xp', { n: xp })),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(levelProgress(xp) * 100)}%` })))));
  me.setState(anyState('working') ? 'working' : anyState('attention') ? 'attention' : 'waiting');
  $('#projects').replaceChildren(...S.projects.map((p) => {
    const m = mascot(p.mascot, 34); sideMascots.push(m);
    const live = [...sessions.values()].filter((s) => s.projectId === p.id);
    const st = live.find((s) => s.state === 'attention') ? 'attention' : live.find((s) => s.state === 'working') ? 'working' : live.length ? 'waiting' : 'sleeping';
    m.setState(st);
    return h('div', { class: 'proj', style: `--c:${p.color}`, title: p.folder },
      h('button', { class: 'proj-main', onclick: () => openSession(p.id) }, m.el,
        h('span', { class: 'proj-name' }, p.name), live.length ? h('span', { class: 'proj-count' }, live.length) : null),
      h('button', { class: 'icon-btn proj-edit', title: t('editProject'), onclick: () => editProject(p) }, '✎'));
  }));
}
const anyState = (st) => [...sessions.values()].some((s) => s.state === st);
function drawEmpty() {
  const g = $('#grid'); g.querySelector('.empty')?.remove();
  if (!sessions.size) g.append(h('div', { class: 'empty' }, h('h2', {}, t('emptyTitle')), h('p', {}, t('emptyBody')),
    h('div', { class: 'empty-projects' }, S.projects.map((p) => h('button', { class: 'chip', style: `--c:${p.color}`, onclick: () => openSession(p.id) }, p.name)))));
}
function drawStats() {
  const counts = {}; for (const s of sessions.values()) counts[s.state] = (counts[s.state] || 0) + 1;
  $('#stats').replaceChildren(...['working', 'attention', 'waiting', 'sleeping'].filter((k) => counts[k]).map((k) => h('span', { class: 'stat st-' + k }, h('i'), `${counts[k]} ${t('st_' + k)}`)));
  const n = counts.attention || 0;
  document.title = n ? `(${n}) ADA` : 'ADA';
}
function setLayout(l) {
  layout = l; $('#grid').className = 'grid layout-' + l;
  document.querySelectorAll('#layouts button').forEach((b) => b.classList.toggle('on', b.dataset.l === l));
  if (l === 'focus' && !focused && sessions.size) focus([...sessions.keys()][0]);
  refit();
}
function pickProject(anchor) {
  document.querySelector('.popover')?.remove();
  if (!S.projects.length) { editProject(null); return; }
  const r = anchor.getBoundingClientRect();
  const pop = h('div', { class: 'popover', style: `top:${r.bottom + 6}px;right:${innerWidth - r.right}px` }, S.projects.map((p) =>
    h('button', { style: `--c:${p.color}`, onclick: () => { pop.remove(); openSession(p.id); } }, h('i'), p.name)));
  document.body.append(pop);
  setTimeout(() => document.addEventListener('click', () => pop.remove(), { once: true }), 0);
}

// ── sessions ───────────────────────────────────────────────────────────────────────────────────────
function termTheme(color) {
  return {
    background: mix('#0a0d13', color, .07), foreground: '#e6edf5', cursor: color, cursorAccent: '#0a0d13',
    selectionBackground: color + '55', black: '#1b1f27', brightBlack: '#5c6370',
  };
}
async function openSession(projectId, { resume = false } = {}) {
  const p = project(projectId); if (!p) return;
  const term = new Terminal({ fontFamily: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace', fontSize: 13, lineHeight: 1.15,
    theme: termTheme(p.color), cursorBlink: true, allowProposedApi: true, scrollback: 8000, macOptionIsMeta: true });
  const fit = new FitAddon(); term.loadAddon(fit); term.loadAddon(new WebLinksAddon());
  const m = mascot(p.mascot, 40);
  const stateEl = h('span', { class: 'pill' }), promptEl = h('span', { class: 'last' }), body = h('div', { class: 'term' });
  const card = h('article', { class: 'card', style: `--c:${p.color}` },
    h('header', { class: 'card-head', ondblclick: () => { setLayout(layout === 'focus' ? 'grid' : 'focus'); focus(view.id); } },
      h('div', { class: 'card-mascot' }, m.el),
      h('div', { class: 'card-title' }, h('b', {}, p.name), promptEl),
      stateEl,
      h('button', { class: 'icon-btn', title: t('layoutFocus'), onclick: () => { setLayout('focus'); focus(view.id); } }, '⤢'),
      h('button', { class: 'icon-btn', title: t('close'), onclick: () => closeSession(view.id) }, '✕')),
    body);
  $('#grid').querySelector('.empty')?.remove();
  $('#grid').append(card);
  term.open(body);
  try { fit.fit(); } catch {}
  const { id } = await window.ada.session.create({ projectId, cols: term.cols, rows: term.rows, resume });
  const view = { id, projectId, term, fit, card, mascot: m, stateEl, promptEl, state: 'waiting', idleAt: Date.now() };
  sessions.set(id, view);
  card.addEventListener('mousedown', () => focus(id));
  term.onData((d) => { window.ada.session.write(id, d); if (view.state === 'sleeping' || (view.state === 'attention' && d === '\r')) setState(view, 'waiting'); });
  term.onResize(({ cols, rows }) => window.ada.session.resize(id, cols, rows));
  new ResizeObserver(() => { try { fit.fit(); } catch {} }).observe(body);
  setState(view, 'waiting'); focus(id); drawSide();
  setTimeout(() => term.focus(), 60);
}
function setState(view, st, extra = {}) {
  view.state = st; view.idleAt = Date.now();
  view.mascot.setState(st === 'ended' ? 'sleeping' : st);
  view.stateEl.textContent = t('st_' + st); view.stateEl.className = 'pill st-' + st;
  view.card.classList.toggle('needs', st === 'attention');
  if (extra.prompt) view.promptEl.textContent = extra.prompt.replace(/\s+/g, ' ');
  drawStats(); drawSide();
}
function focus(id) {
  focused = id;
  for (const s of sessions.values()) s.card.classList.toggle('focused', s.id === id);
  if (layout === 'focus') refit();
  sessions.get(id)?.term.focus();
}
function refit() { requestAnimationFrame(() => { for (const s of sessions.values()) { try { s.fit.fit(); } catch {} } }); }
async function closeSession(id, ask = true) {
  const s = sessions.get(id); if (!s) return;
  if (ask && s.state !== 'ended' && !confirm(t('closeQ'))) return;
  await window.ada.session.kill(id);
  s.term.dispose(); s.mascot.destroy(); s.card.remove(); sessions.delete(id);
  if (focused === id) focused = sessions.keys().next().value || null;
  drawEmpty(); drawStats(); drawSide(); refit();
}

// Claude Code questions that no hook reports (trusting a new folder) also wake the mascot up
// (the screen is drawn with escape codes between words, so they are removed and the last bit of text is kept)
const ASKS = /trust\s*this\s*folder|Do\s*you\s*trust/i;
const plain = (d) => d.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b[()][\w]|[\x00-\x08\x0e-\x1f]/g, ' ');
window.ada.session.onData(({ id, data }) => {
  const s = sessions.get(id); if (!s) return;
  s.term.write(data);
  s.tail = ((s.tail || '') + plain(data)).replace(/\s+/g, ' ').slice(-400);
  if (s.state !== 'attention' && ASKS.test(s.tail)) { setState(s, 'attention'); s.tail = ''; }
});
window.ada.session.onExit(({ id }) => {
  const s = sessions.get(id); if (!s) return;
  setState(s, 'ended');
  s.card.append(h('div', { class: 'ended' }, h('p', {}, t('exited')),
    h('button', { class: 'btn', onclick: () => { closeSession(id, false); openSession(s.projectId); } }, '↻ ', t('reopen')),
    h('button', { class: 'btn ghost', onclick: () => closeSession(id, false) }, t('close'))));
});
window.ada.session.onEvent(async (e) => {
  const s = sessions.get(e.id); if (!s) return;
  const p = project(s.projectId);
  if (e.event === 'UserPromptSubmit') { S.stats.prompts++; setState(s, 'working', { prompt: e.prompt }); return; }
  if (e.state === 'working') { if (s.state !== 'working') setState(s, 'working'); return; }
  if (e.event === 'Notification') {
    setState(s, 'attention');
    if (S.settings.notify) window.ada.notify(t('needsYou', { project: p?.name }), e.message || '');
    return;
  }
  if (e.event === 'Stop') {
    // a finished turn is worth experience, for you and for the project
    S.profile.xp = (S.profile.xp || 0) + 10; if (p) p.xp = (p.xp || 0) + 10; S.stats.turns++;
    await window.ada.state.patch({ profile: { xp: S.profile.xp }, stats: S.stats });
    await window.ada.state.setProjects(S.projects);
    setState(s, 'done');
    if (S.settings.notify && !document.hasFocus()) window.ada.notify(t('finished', { project: p?.name }), s.promptEl.textContent || '');
    setTimeout(() => { if (s.state === 'done') setState(s, 'waiting'); }, 3200);
    return;
  }
  if (e.state === 'waiting' && s.state !== 'working') setState(s, 'waiting');
});
// mascots of idle sessions fall asleep
setInterval(() => {
  const limit = (S?.settings.sleepAfterMin || 10) * 60000;
  for (const s of sessions.values()) if (s.state === 'waiting' && Date.now() - s.idleAt > limit) setState(s, 'sleeping');
}, 30000);

// ── keyboard ───────────────────────────────────────────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || !S?.onboarded) return;
  const ids = [...sessions.keys()];
  if (/^[1-9]$/.test(e.key) && ids[+e.key - 1]) { e.preventDefault(); focus(ids[+e.key - 1]); }
  else if (e.key.toLowerCase() === 't' && e.shiftKey) { e.preventDefault(); const p = focused && sessions.get(focused)?.projectId; p ? openSession(p) : pickProject($('.top .btn.primary')); }
  else if (e.key === 'Enter' && e.shiftKey && focused) { e.preventDefault(); setLayout(layout === 'focus' ? 'grid' : 'focus'); }
}, true);
addEventListener('resize', refit);

// ── dialogs ────────────────────────────────────────────────────────────────────────────────────────
function modal(title, content, actions) {
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); back.dispatchEvent(new Event('closed')); };
  back.append(h('div', { class: 'modal' }, h('h2', {}, title), content, h('div', { class: 'modal-actions' }, actions(close))));
  document.body.append(back);
  return back;
}
async function editProject(p) {
  const isNew = !p;
  if (isNew) {
    const folder = await window.ada.pickFolder(); if (!folder) return;
    const name = folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    const used = new Set(S.projects.map((q) => q.color));
    const color = ['#5AD8F2', '#F06BA8', '#F5A524', '#9B7CF0', '#46D39A', '#F25555', '#2F8CF0', '#FF8A3D'].find((c) => !used.has(c)) || '#5AD8F2';
    p = { id: slug(name), name, folder, color, mascot: { kind: 'gel', shape: 'blob', color, eyes: 'dots', extra: 'none', seed: Date.now() % 1e6 }, xp: 0 };
  }
  const draft = structuredClone(p);
  const host = h('div');
  const name = h('input', { class: 'input', value: draft.name, oninput: (e) => { draft.name = e.target.value; } });
  const folder = h('code', {}, draft.folder);
  const content = h('div', { class: 'form' },
    h('label', {}, t('name'), name),
    h('label', {}, t('folder'), h('div', { class: 'row' }, folder,
      h('button', { class: 'btn ghost small', onclick: async () => { const f = await window.ada.pickFolder(); if (f) { draft.folder = f; folder.textContent = f; } } }, t('change')),
      h('button', { class: 'btn ghost small', onclick: () => window.ada.openFolder(draft.folder) }, t('openFolder')))),
    host);
  const ed = mascotEditor(host, draft.mascot, (m) => { draft.mascot = m; if (m.color) draft.color = m.color; });
  const dlg = modal(isNew ? t('addProject') : t('editProject'), content, (close) => [
    !isNew ? h('button', { class: 'btn ghost danger', onclick: async () => { S.projects = S.projects.filter((q) => q.id !== p.id); await window.ada.state.setProjects(S.projects); close(); drawSide(); } }, t('remove')) : h('span'),
    h('button', { class: 'btn ghost', onclick: close }, t('cancel')),
    h('button', { class: 'btn primary', onclick: async () => {
      if (isNew) S.projects.push(draft); else Object.assign(project(p.id), draft);
      await window.ada.state.setProjects(S.projects);
      for (const s of sessions.values()) if (s.projectId === draft.id) restyle(s);
      close(); drawSide();
    } }, t('save'))]);
  dlg.addEventListener('closed', () => ed.destroy());
}
function restyle(s) {
  const p = project(s.projectId); if (!p) return;
  s.card.style.setProperty('--c', p.color);
  s.card.querySelector('.card-title b').textContent = p.name;
  s.term.options.theme = termTheme(p.color);
  const m = mascot(p.mascot, 40); m.setState(s.mascot.state); s.mascot.destroy(); s.mascot = m;
  s.card.querySelector('.card-mascot').replaceChildren(m.el);
}
function openSettings() {
  const st = { ...S.settings };
  const field = (key, label, hint, type = 'text') => h('label', {}, label,
    type === 'checkbox' ? h('input', { type, checked: !!st[key], onchange: (e) => { st[key] = e.target.checked; } })
      : h('input', { class: 'input', type, value: st[key] ?? '', placeholder: hint || '', oninput: (e) => { st[key] = type === 'number' ? +e.target.value : e.target.value; } }));
  const langs = h('div', { class: 'seg' }, [['en', 'English'], ['es', 'Español']].map(([k, l]) => h('button', { class: S.profile.lang === k ? 'on' : '', onclick: async () => { S.profile.lang = k; await window.ada.state.patch({ profile: { lang: k } }); document.querySelector('.modal-back')?.remove(); render(); openSettings(); } }, l)));
  const meHost = h('div');
  let myMascot = S.profile.mascot;
  const content = h('div', { class: 'form' },
    h('label', {}, t('langLabel'), langs),
    field('command', t('command')), field('args', t('args'), t('argsHint')), field('shell', t('shell')),
    field('sleepAfterMin', t('sleepAfter'), '', 'number'), field('notify', t('notify'), '', 'checkbox'),
    h('h3', {}, t('mascotTitle')), meHost);
  const ed = mascotEditor(meHost, myMascot, (m) => { myMascot = m; });
  const dlg = modal(t('settings'), content, (close) => [h('span'), h('button', { class: 'btn ghost', onclick: close }, t('cancel')),
    h('button', { class: 'btn primary', onclick: async () => { S.settings = st; S.profile.mascot = myMascot; await window.ada.state.patch({ settings: st, profile: { mascot: myMascot } }); close(); drawSide(); } }, t('save'))]);
  dlg.addEventListener('closed', () => ed.destroy());
}

boot();
