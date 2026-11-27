// Onboarding (first launch) and the mascot editor it shares with the project settings.
import { mascot, randomGel, SHAPES, EYES, EXTRAS, PALETTE, CHARACTERS, ATTRACTORS, CREW } from './mascot.js';
import { t, setLang, getLang } from './i18n.js';

export const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

export const slug = (s) => (String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project') + '-' + Math.random().toString(36).slice(2, 6);
// projects that already have a character get it by default
export const defaultMascot = (name, folder, color) => (/\bnova\b|nova-/i.test(`${name} ${folder}`) ? { kind: 'character', name: 'nova', color: '#5AD8F2' }
  : /\bluka\b|luka-/i.test(`${name} ${folder}`) ? { kind: 'character', name: 'luka', color: '#2EDC86' } : randomGel(color));
const base = (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

// ── mascot editor ──────────────────────────────────────────────────────────────────────────────────
// mascotEditor(container, spec, onChange) → { get spec(), destroy() }
export function mascotEditor(root, initial, onChange = () => {}) {
  let spec = initial || randomGel();
  let preview = null, previewState = 'waiting';
  let tab = { gel: 'build', character: 'chars', attractor: 'attractors', svg: 'claude', image: 'logo' }[spec.kind] || 'build';
  const minis = [];
  const stage = h('div', { class: 'me-stage' });
  const states = h('div', { class: 'me-states' }, ['waiting', 'working', 'attention', 'done', 'sleeping'].map((s) =>
    h('button', { class: 'chip small' + (s === previewState ? ' on' : ''), 'data-s': s, onclick: () => { previewState = s; preview.setState(s); states.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === s)); } }, t('st_' + s))));
  const tabs = h('div', { class: 'tabs' });
  const body = h('div', { class: 'me-body' });
  root.replaceChildren(h('div', { class: 'mascot-editor' }, h('div', { class: 'me-left' }, stage, states), h('div', { class: 'me-right' }, tabs, body)));

  function set(next, rebuild = false) {
    spec = next; onChange(spec);
    if (preview) preview.destroy();
    preview = mascot(spec, 168); preview.setState(previewState); stage.replaceChildren(preview.el);
    if (rebuild) draw(); else mark();
  }
  function mark() {
    body.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', spec.kind === 'gel' && String(spec[b.dataset.k]) === b.dataset.v));
  }
  const row = (label, ...items) => h('div', { class: 'me-row' }, h('label', {}, label), h('div', { class: 'me-items' }, ...items));

  function draw() {
    minis.splice(0).forEach((m) => m.destroy());
    tabs.replaceChildren(...[['build', t('tabBuild')], ['chars', t('tabChars')], ['attractors', t('tabAttractors')], ['claude', t('tabClaude')], ['logo', t('tabLogo')]].map(([k, l]) =>
      h('button', { class: 'tab' + (tab === k ? ' on' : ''), onclick: () => { tab = k; draw(); } }, l)));
    const g = spec.kind === 'gel' ? spec : randomGel(spec.color);
    const cur = () => (spec.kind === 'gel' ? spec : g);   // controls always edit the current mascot
    if (tab === 'build') {
      const shapeBtns = SHAPES.map((s) => { const m = mascot({ ...g, shape: s, extra: 'none' }, 40); minis.push(m); return h('button', { class: 'chip shape', 'data-k': 'shape', 'data-v': s, title: t('o_' + s), onclick: () => set({ ...cur(), kind: 'gel', shape: s }) }, m.el); });
      const swatches = PALETTE.map((c) => h('button', { class: 'swatch', style: `--c:${c}`, 'data-k': 'color', 'data-v': c, onclick: () => set({ ...cur(), kind: 'gel', color: c }) }));
      const custom = h('input', { type: 'color', class: 'swatch-custom', value: g.color, oninput: (e) => set({ ...cur(), kind: 'gel', color: e.target.value }) });
      body.replaceChildren(
        row(t('shape'), ...shapeBtns),
        row(t('color'), ...swatches, custom),
        row(t('eyes'), ...EYES.map((v) => h('button', { class: 'chip', 'data-k': 'eyes', 'data-v': v, onclick: () => set({ ...cur(), kind: 'gel', eyes: v }) }, t('o_' + v)))),
        row(t('extra'), ...EXTRAS.map((v) => h('button', { class: 'chip', 'data-k': 'extra', 'data-v': v, onclick: () => set({ ...cur(), kind: 'gel', extra: v }) }, t('o_' + v)))),
        h('button', { class: 'btn ghost', onclick: () => set(randomGel(undefined), true) }, '🎲 ', t('surprise')),
      );
      if (spec.kind !== 'gel') set(g);
      mark();
    } else if (tab === 'chars') {
      body.replaceChildren(h('div', { class: 'gallery chars' }, Object.entries(CHARACTERS).map(([key, C]) => {
        const m = mascot({ kind: 'character', name: key }, 96); m.setState('waiting'); minis.push(m);
        return h('button', { class: 'gcard' + (spec.kind === 'character' && spec.name === key ? ' on' : ''), style: `--c:${C.color}`,
          onclick: () => set({ kind: 'character', name: key, color: C.color }, true) }, m.el, h('b', {}, C.name), h('small', {}, C.by));
      })));
    } else if (tab === 'attractors') {
      const color = spec.kind === 'attractor' ? spec.color : spec.color || '#5AD8F2';
      const swatches = PALETTE.map((c) => h('button', { class: 'swatch' + (c === color ? ' on' : ''), style: `--c:${c}`,
        onclick: () => set({ kind: 'attractor', key: spec.kind === 'attractor' ? spec.key : 'lorenz', color: c }, true) }));
      const grid = h('div', { class: 'gallery attractors' }, ATTRACTORS.map((A) => {
        const m = mascot({ kind: 'attractor', key: A.key, color }, 72); minis.push(m);
        const crew = CREW[A.key];
        return h('button', { class: 'gcard' + (spec.kind === 'attractor' && spec.key === A.key ? ' on' : ''), style: `--c:${color}`, title: `${A.name} · ${A.author}, ${A.year}\n${(A.eq || []).join('\n')}`,
          onclick: () => set({ kind: 'attractor', key: A.key, color }, true) }, m.el, h('b', {}, A.name), crew ? h('small', { class: 'crew' }, crew.join(' · ')) : h('small', {}, `${A.year}`));
      }));
      body.replaceChildren(row(t('color'), ...swatches), grid);
    } else if (tab === 'claude') {
      const ta = h('textarea', { class: 'input', rows: 3, placeholder: t('claudePh') });
      const status = h('div', { class: 'hint' }, t('claudeHint'));
      const go = h('button', { class: 'btn primary' }, '✨ ', t('claudeGo'));
      go.onclick = async () => {
        const d = ta.value.trim(); if (!d) { ta.focus(); return; }
        go.disabled = true; status.className = 'hint working'; status.textContent = t('claudeWorking');
        try {
          const svg = await window.ada.designMascot(d, spec.color);
          set({ kind: 'svg', svg, color: spec.color || '#5AD8F2', prompt: d });
          status.className = 'hint'; status.textContent = t('claudeHint');
        } catch (e) {
          status.className = 'hint error'; status.textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
        } finally { go.disabled = false; }
      };
      if (spec.kind === 'svg' && spec.prompt) ta.value = spec.prompt;
      body.replaceChildren(ta, h('div', { class: 'me-actions' }, go), status);
    } else {
      const status = h('div', { class: 'hint' }, t('logoHint'));
      body.replaceChildren(h('button', { class: 'btn', onclick: async () => {
        try { const dataUrl = await window.ada.pickImage(); if (dataUrl) set({ kind: 'image', dataUrl, color: spec.color || '#5AD8F2' }); }
        catch (e) { status.className = 'hint error'; status.textContent = String(e.message || e); }
      } }, '🖼  ', t('logoPick')), status);
    }
  }
  set(spec, true);
  return { get spec() { return spec; }, destroy() { minis.forEach((m) => m.destroy()); preview && preview.destroy(); } };
}

// ── onboarding ─────────────────────────────────────────────────────────────────────────────────────
export function runOnboarding(root, state) {
  return new Promise((resolve) => {
    const data = { name: state.profile.name || '', lang: state.profile.lang || getLang(), mascot: state.profile.mascot || randomGel(), projects: [...state.projects],
      console: (state.projects.find((p) => p.id === 'personal') || {}).mascot || { kind: 'attractor', key: 'lorenz', color: '#B8BFCC' } };
    let step = 0, editor = null, demos = [];
    const STEPS = 7;
    const shell = h('div', { class: 'onboarding' });
    root.replaceChildren(shell);

    function cleanup() { if (editor) { editor.destroy(); editor = null; } demos.forEach((m) => m.destroy()); demos = []; }
    const dots = () => h('div', { class: 'ob-dots' }, Array.from({ length: STEPS }, (_, i) => h('i', { class: i === step ? 'on' : i < step ? 'past' : '' })));
    const footer = (nextLabel, onNext, { canBack = true, disabled = false } = {}) => h('div', { class: 'ob-footer' },
      canBack ? h('button', { class: 'btn ghost', onclick: () => go(step - 1) }, t('back')) : h('span'),
      dots(),
      h('button', { class: 'btn primary', disabled, onclick: onNext }, nextLabel));

    // Each person connects their own Claude Code: ADA only checks that it is installed and signed in here.
    let loginId = null, poll = 0;
    function stopLogin() { clearInterval(poll); if (loginId) { window.ada.session.kill(loginId); loginId = null; } }
    async function connectStep(card) {
      const box = h('div', { class: 'ck' }, h('div', { class: 'hint working' }, t('ckChecking')));
      const next = h('button', { class: 'btn primary', disabled: true, onclick: () => { stopLogin(); go(2); } }, t('next'));
      card.append(h('h1', {}, t('connectTitle')), h('p', { class: 'lead' }, t('connectBody')), box,
        h('div', { class: 'ob-footer' }, h('button', { class: 'btn ghost', onclick: () => { stopLogin(); go(0); } }, t('back')), dots(), next));
      const row = (ok, title, detail) => h('div', { class: 'ck-row ' + (ok ? 'ok' : 'no') }, h('i', {}, ok ? '✓' : '•'), h('div', {}, h('b', {}, title), detail ? h('span', {}, detail) : null));
      const check = async () => {
        const st = await window.ada.claudeStatus();
        const win = st.platform === 'win32';
        const rows = [];
        if (!st.installed) rows.push(row(false, t('ckMissing'), h('span', {}, t('ckInstallHint'), h('code', { class: 'copy' }, win ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash'))));
        else rows.push(row(true, t('ckInstalled', { v: st.version })));
        if (st.installed) rows.push(st.loggedIn ? row(true, t('ckSignedIn', { who: st.account || '' })) : row(false, t('ckSignedOut'), t('ckSignHint')));
        if (!st.curl) rows.push(row(false, t('ckCurlMissing')));
        const actions = h('div', { class: 'ob-actions' });
        if (st.installed && !st.loggedIn && !loginId) actions.append(h('button', { class: 'btn primary', onclick: () => login(box) }, t('signIn')));
        actions.append(h('button', { class: 'btn ghost', onclick: check }, '↻ ', t('checkAgain')));
        const termHost = box.querySelector('.ck-term');
        box.replaceChildren(...rows, termHost || h('span'), actions, h('p', { class: 'hint' }, t('ckPrivacy')));
        next.disabled = !(st.installed && st.loggedIn);
        if (st.loggedIn && loginId) stopLogin(), box.querySelector('.ck-term')?.remove();
        return st;
      };
      async function login() {
        const host = h('div', { class: 'ck-term' });
        box.insertBefore(host, box.querySelector('.ob-actions'));
        const term = new window.Terminal({ fontFamily: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace', fontSize: 12, theme: { background: '#05070b' }, cursorBlink: true });
        const fit = new window.FitAddon.FitAddon(); term.loadAddon(fit); term.loadAddon(new window.WebLinksAddon.WebLinksAddon());
        term.open(host); try { fit.fit(); } catch {}
        const { id } = await window.ada.session.create({ login: true, cols: term.cols, rows: term.rows });
        loginId = id;
        const off = window.ada.session.onData(({ id: i, data }) => { if (i === id) term.write(data); });
        term.onData((d) => window.ada.session.write(id, d));
        term.focus();
        clearInterval(poll);
        poll = setInterval(async () => { const st = await check(); if (st.loggedIn) { off(); term.dispose(); } }, 3000);
      }
      check();
    }

    function go(n) { cleanup(); step = Math.max(0, Math.min(STEPS - 1, n)); draw(); }

    async function draw() {
      const card = h('div', { class: 'ob-card step-' + step });
      shell.replaceChildren(h('div', { class: 'ob-brand' }, h('b', {}, 'ADA'), h('span', {}, t('tagline'))), card);

      if (step === 0) {
        const row = h('div', { class: 'ob-demo' });
        [['working', { kind: 'character', name: 'nova' }], ['waiting', { kind: 'attractor', key: 'chenlee', color: '#9B7CF0' }], ['attention', { kind: 'character', name: 'luka' }],
          ['working', { kind: 'attractor', key: 'lorenz', color: '#5AD8F2' }], ['sleeping', { kind: 'attractor', key: 'aizawa', color: '#F06BA8' }]].forEach(([s, spec]) => {
          const m = mascot(spec, 96); m.setState(s); demos.push(m);
          row.append(h('div', { class: 'ob-demo-item' }, m.el, h('span', {}, t('st_' + s))));
        });
        const langs = h('div', { class: 'seg' }, [['en', 'English'], ['es', 'Español']].map(([k, l]) =>
          h('button', { class: data.lang === k ? 'on' : '', onclick: () => { data.lang = k; setLang(k); draw(); } }, l)));
        card.append(row, h('h1', {}, t('welcomeTitle')), h('p', { class: 'lead' }, t('welcomeBody')),
          h('div', { class: 'ob-lang' }, h('span', {}, t('langLabel')), langs),
          footer(t('start'), () => go(1), { canBack: false }));
      }

      if (step === 1) {
        connectStep(card);
      }

      if (step === 2) {
        const input = h('input', { class: 'input big', placeholder: t('namePh'), value: data.name, maxlength: 40 });
        const next = () => { data.name = input.value.trim(); if (data.name) go(3); else input.focus(); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
        card.append(h('h1', {}, t('nameTitle')), input, footer(t('next'), next));
        setTimeout(() => input.focus(), 50);
      }

      if (step === 3) {
        const host = h('div');
        card.append(h('h1', {}, t('mascotTitle')), h('p', { class: 'lead' }, t('mascotBody')), host, footer(t('next'), () => go(4)));
        editor = mascotEditor(host, data.mascot, (s) => { data.mascot = s; });
      }

      if (step === 4) {
        const host = h('div');
        card.append(h('h1', {}, t('consoleTitle')), h('p', { class: 'lead' }, t('consoleBody')), host, footer(t('next'), () => {
          // the personal console is a project in the home folder that wears the chosen attractor
          const p = data.projects.find((q) => q.id === 'personal');
          if (p) p.mascot = data.console;
          else data.projects.unshift({ id: 'personal', name: t('consoleName'), folder: '~', color: data.console.color || '#B8BFCC', mascot: data.console, xp: 0 });
          go(5);
        }));
        editor = mascotEditor(host, data.console, (s) => { data.console = s; });
      }

      if (step === 5) {
        const list = h('div', { class: 'ob-projects' });
        const redraw = () => {
          demos.forEach((m) => m.destroy()); demos = [];
          list.replaceChildren(...data.projects.map((p, i) => {
            const m = mascot(p.mascot, 44); demos.push(m);
            const name = h('input', { class: 'input slim', value: p.name, oninput: (e) => { p.name = e.target.value; } });
            const sw = h('div', { class: 'mini-swatches' }, PALETTE.slice(0, 8).map((c) => h('button', { class: 'swatch tiny' + (p.color === c ? ' on' : ''), style: `--c:${c}`,
              onclick: () => { p.color = c; if (p.mascot && p.mascot.kind === 'gel') p.mascot = { ...p.mascot, color: c }; redraw(); } })));
            return h('div', { class: 'ob-project', style: `--c:${p.color}` }, m.el,
              h('div', { class: 'ob-project-main' }, name, h('code', {}, p.folder), sw),
              h('button', { class: 'icon-btn', title: t('remove'), onclick: () => { data.projects.splice(i, 1); redraw(); } }, '✕'));
          }));
        };
        const used = () => new Set(data.projects.map((p) => p.color));
        const nextColor = () => PALETTE.find((c) => !used().has(c)) || PALETTE[data.projects.length % PALETTE.length];
        const add = async () => {
          const folder = await window.ada.pickFolder(); if (!folder) return;
          const color = nextColor();
          data.projects.push({ id: slug(base(folder)), name: base(folder), folder, color, mascot: defaultMascot(base(folder), folder, color), xp: 0 });
          redraw();
        };
        const actions = h('div', { class: 'ob-actions' }, h('button', { class: 'btn' , onclick: add }, '＋ ', t('addFolder')));
        const imported = await window.ada.importAda();
        const fresh = imported.filter((p) => !data.projects.some((q) => q.folder === p.folder || (/^personal$/i.test(p.name) && q.id === 'personal')));
        if (fresh.length) actions.append(h('button', { class: 'btn ghost', onclick: (e) => {
          for (const p of fresh) data.projects.push({ id: /^personal$/i.test(p.name) ? 'personal' : slug(p.name), name: p.name, folder: p.folder, color: p.color, mascot: /^personal$/i.test(p.name) ? data.console : defaultMascot(p.name, p.folder, p.color), xp: 0 });
          e.target.remove(); redraw();
        } }, '⇣ ', t('importAda', { n: fresh.length })));
        card.append(h('h1', {}, t('projectsTitle')), h('p', { class: 'lead' }, t('projectsBody')), list, actions, footer(t('next'), () => go(6)));
        redraw();
      }

      if (step === 6) {
        const m = mascot(data.mascot, 150); m.setState('done'); demos.push(m);
        setTimeout(() => m.setState('waiting'), 3200);
        const finish = async () => {
          const profile = { ...state.profile, name: data.name, lang: data.lang, mascot: data.mascot };
          await window.ada.state.patch({ onboarded: true, profile });
          await window.ada.state.setProjects(data.projects);
          cleanup(); resolve({ openFirst: data.projects.length > 0 });
        };
        card.append(h('div', { class: 'ob-hero' }, m.el), h('h1', {}, t('readyTitle', { name: data.name })), h('p', { class: 'lead' }, t('readyBody')),
          footer(data.projects.length ? t('openFirst') : t('done'), finish));
      }
    }
    setLang(data.lang);
    draw();
  });
}
