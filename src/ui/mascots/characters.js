// Characters: hand-made mascots with their own engines (in ./legacy, loaded as plain scripts that define
// global functions). Each one draws an SVG string per frame from an expression blend; here a session state
// picks the expression, and the blend eases between them so changes look alive.
//
//   NOVA  mascotaOrbes  turquoise gel with orbiting orbs; turns magenta when it needs you
//   LUKA  mascotaLuka   green hamster-shaped gel with cheeks
const EXPRS = ['normal', 'feliz', 'pensativa', 'sorprendida', 'dormida'];

export const CHARACTERS = {
  nova: { name: 'NOVA', color: '#5AD8F2', by: 'NOVA · Space Apps 2026',
    draw: (o, st, k) => window.mascotaOrbes({ ...o, orbes: st === 'working' ? 6 : st === 'sleeping' ? 2 : 4, apertura: st === 'working' ? 1.08 : 1, alerta: k.alert }) },
  luka: { name: 'LUKA', color: '#2EDC86', by: 'LUKA · lukaia.cl',
    draw: (o, st, k) => window.mascotaLuka({ ...o, rojo: k.alert * .35 }) },
};

const EXPRESSION = { working: 'pensativa', waiting: 'feliz', attention: 'sorprendida', done: 'sorprendida', sleeping: 'dormida' };
const NS = 'http://www.w3.org/2000/svg';

export function character(spec, size, track, untrack) {
  const C = CHARACTERS[spec.name] || CHARACTERS.nova;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'mascot-svg'); svg.setAttribute('aria-hidden', 'true');
  const wrap = document.createElement('div'); wrap.className = 'mascot-char'; wrap.style.width = wrap.style.height = `${size}px`;
  const badge = document.createElement('span'); badge.className = 'mascot-badge';
  wrap.append(svg, badge);
  let state = 'waiting', since = 0, blinkAt = 2.5, alert = 0, look = [0, 0], lookTo = [0, 0], lookAt = 0;
  const weights = { normal: 0, feliz: 1, pensativa: 0, sorprendida: 0, dormida: 0 };
  const t0 = performance.now() / 1000;
  const m = {
    el: wrap,
    get state() { return state; },
    setState(s) { if (s === state) return; state = s; since = performance.now() / 1000 - t0; badge.textContent = s === 'attention' ? '!' : s === 'sleeping' ? 'z' : ''; wrap.dataset.state = s; },
    frame(now) {
      const t = now - t0;
      if (state === 'done' && t - since > 3) m.setState('waiting');
      const goal = EXPRESSION[state] || 'feliz';
      for (const k of EXPRS) weights[k] += ((k === goal ? 1 : 0) - weights[k]) * .1;
      const pesos = {}; for (const k of EXPRS) pesos[k] = Math.max(1e-3, weights[k]);
      alert += ((state === 'attention' ? 1 : 0) - alert) * .1;
      if (t > blinkAt + .16) blinkAt = t + 2.5 + Math.random() * 3.5;
      const d = t - blinkAt, blink = d < 0 ? 0 : Math.sin(Math.min(1, d / .16) * Math.PI);
      if (t > lookAt) { lookAt = t + 1.5 + Math.random() * 2.5; lookTo = state === 'waiting' ? [(Math.random() - .5) * .8, (Math.random() - .5) * .4] : state === 'working' ? [0, .35] : [0, 0]; }
      look = look.map((v, i) => v + (lookTo[i] - v) * .08);
      const hop = state === 'attention' ? -Math.abs(Math.sin(t * 5)) * 8 : state === 'working' ? -Math.abs(Math.sin(t * 3.2)) * 2.5 : Math.sin(t * 1.1) * 2;
      const o = { x: 100, y: 100 + hop, R: 46, t, expr: goal, pesos, mira: look, parpadeo: state === 'sleeping' ? 0 : blink,
        chispas: state === 'done' ? .8 : 0 };
      try { svg.innerHTML = C.draw(o, state, { alert }); } catch { svg.innerHTML = ''; }
    },
    destroy() { untrack(m); },
  };
  wrap.dataset.state = state;
  track(m);
  m.frame(performance.now() / 1000);
  return m;
}
