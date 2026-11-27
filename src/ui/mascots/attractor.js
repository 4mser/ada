// Strange attractors as mascots: the chaotic system is integrated live (classic RK4, the catalog's own step) and
// drawn as a glowing trail that rotates slowly. What Claude is doing changes the motion:
//   working: faster and brighter · waiting: calm · attention: the trail turns gold and pulses ·
//   done: a burst of speed · sleeping: slow and dim
// The catalog (23 systems with their equations, parameters and sources) comes from B&N Lab's attractor
// research page; see ./attractors-catalog.mjs.
import { SISTEMAS, PORCLAVE, rk4 } from './attractors-catalog.mjs';

export const ATTRACTORS = SISTEMAS.map((s) => ({ key: s.clave, name: s.nombre, author: s.autor, year: s.anio, eq: s.ecu, note: s.nota }));

// Whose attractor is whose in the B&N crew (from their business cards). Shown as a tag in the gallery.
export const CREW = {
  thomas: ['Benjamín Campos'], chenlee: ['Nicolás Moreno', 'Ambar Martínez'], sprottlinzf: ['Nicolás Richardson'],
  nosehoover: ['Javier Patiño'], halvorsen: ['Daniella Mora'], rossler: ['Luis González'], aizawa: ['José Miguel Pulgar'],
  burkeshaw: ['Nicolás Campos'], dadras: ['Vicente Campos'],
};

const SPEED = { working: 2.4, waiting: 1, attention: 1.4, done: 3.2, sleeping: .35 };
const frames = new Map();   // key → normalization (center, scale), computed once per system

function frameOf(sis) {
  if (frames.has(sis.clave)) return frames.get(sis.clave);
  let s = Float64Array.from(sis.inicio);
  for (let i = 0; i < 1500; i++) s = rk4(sis.f, s, sis.p, sis.dt);     // leave the transient behind
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 6000; i++) { s = rk4(sis.f, s, sis.p, sis.dt); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s[k]); hi[k] = Math.max(hi[k], s[k]); } }
  const c = lo.map((v, k) => (v + hi[k]) / 2), span = Math.max(...hi.map((v, k) => v - lo[k])) || 1;
  // the tallest axis goes up, so every attractor stands like the familiar pictures of it
  const ranges = hi.map((v, k) => v - lo[k]);
  const up = sis.clave === 'lorenz' || sis.clave === 'chen' || sis.clave === 'lu' ? 2 : ranges.indexOf(Math.max(...ranges));
  const f = { c, scale: 2.05 / span, up, start: s };
  frames.set(sis.clave, f);
  return f;
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function attractor(spec, size, track, untrack) {
  const sis = PORCLAVE[spec.key] || PORCLAVE.lorenz;
  const F = frameOf(sis);
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.round(size * dpr); cv.style.width = cv.style.height = `${size}px`; cv.className = 'mascot-attractor';
  const wrap = document.createElement('div'); wrap.className = 'mascot-char'; wrap.style.width = wrap.style.height = `${size}px`;
  const badge = document.createElement('span'); badge.className = 'mascot-badge';
  wrap.append(cv, badge);
  const g = cv.getContext('2d');
  const color = rgb(spec.color || '#5AD8F2'), gold = [255, 214, 107];
  // the trail covers a stretch of the system's own time, so fast and slow systems both show their shape
  const trailLen = Math.round(Math.min(size > 80 ? 3200 : 1400, (size > 80 ? 24 : 16) / sis.dt));
  let s = Float64Array.from(F.start), pts = [], state = 'waiting', since = 0, speed = 1, alert = 0, last = 0;
  const t0 = performance.now() / 1000;
  const a = [0, 1, 2].filter((k) => k !== F.up);   // the two horizontal axes

  const m = {
    el: wrap,
    get state() { return state; },
    setState(st) { if (st === state) return; state = st; since = performance.now() / 1000 - t0; badge.textContent = st === 'attention' ? '!' : st === 'sleeping' ? 'z' : ''; wrap.dataset.state = st; },
    frame(now) {
      const t = now - t0, dt = Math.min(.1, last ? now - last : .033); last = now;
      if (state === 'done' && t - since > 3) m.setState('waiting');
      speed += ((SPEED[state] || 1) - speed) * .08;
      alert += ((state === 'attention' ? 1 : 0) - alert) * .08;
      const steps = Math.max(1, Math.round(speed * dt * 1.4 / sis.dt));   // ~1.4 units of the system's time per second
      for (let i = 0; i < steps; i++) {
        s = rk4(sis.f, s, sis.p, sis.dt);
        if (!Number.isFinite(s[0])) s = Float64Array.from(F.start);
        pts.push([(s[a[0]] - F.c[a[0]]) * F.scale, (s[a[1]] - F.c[a[1]]) * F.scale, (s[F.up] - F.c[F.up]) * F.scale]);
      }
      if (pts.length > trailLen) pts = pts.slice(pts.length - trailLen);
      const W = cv.width, R = W * .5, ang = t * (state === 'sleeping' ? .08 : .22), c = Math.cos(ang), sn = Math.sin(ang);
      const proj = ([x, y, z]) => { const rx = x * c - y * sn, ry = x * sn + y * c; return [W / 2 + rx * R * .9, W / 2 - z * R * .9 + ry * R * .12, ry]; };
      g.clearRect(0, 0, W, W);
      const col = color.map((v, i) => Math.round(v + (gold[i] - v) * alert * (.6 + .4 * Math.sin(t * 6))));
      const dim = state === 'sleeping' ? .45 : 1, bright = state === 'working' || state === 'done' ? 1.15 : 1;
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.lineWidth = Math.max(1, W / (size > 80 ? 170 : size > 50 ? 95 : 55)) * (state === 'working' ? 1.25 : 1);
      // the trail fades in from its tail: drawn as 16 batches of one opacity each (cheap enough for a whole gallery)
      const P = pts.map(proj), B = 16, n = P.length;
      for (let b = 0; b < B; b++) {
        const i0 = Math.floor(b * n / B), i1 = Math.min(n - 1, Math.floor((b + 1) * n / B));
        if (i1 <= i0) continue;
        const u = (b + 1) / B;
        g.strokeStyle = `rgba(${col.join(',')},${Math.min(1, (.12 + .88 * u ** 1.6) * dim * bright)})`;
        g.beginPath(); g.moveTo(P[i0][0], P[i0][1]);
        for (let i = i0 + 1; i <= i1; i++) g.lineTo(P[i][0], P[i][1]);
        g.stroke();
      }
      const prev = P[n - 1];
      if (prev) {   // the head: a bright point with a halo
        const hr = W / 34 * (state === 'working' ? 1.3 : 1);
        const grd = g.createRadialGradient(prev[0], prev[1], 0, prev[0], prev[1], hr * 4);
        grd.addColorStop(0, `rgba(${col.join(',')},${.55 * dim})`); grd.addColorStop(1, `rgba(${col.join(',')},0)`);
        g.fillStyle = grd; g.beginPath(); g.arc(prev[0], prev[1], hr * 4, 0, 7); g.fill();
        g.fillStyle = `rgba(255,255,255,${.95 * dim})`; g.beginPath(); g.arc(prev[0], prev[1], hr, 0, 7); g.fill();
      }
    },
    destroy() { untrack(m); },
  };
  wrap.dataset.state = state;
  // pre-roll so the trail is already drawn when it appears
  for (let i = 0; i < trailLen; i++) { s = rk4(sis.f, s, sis.p, sis.dt); pts.push([(s[a[0]] - F.c[a[0]]) * F.scale, (s[a[1]] - F.c[a[1]]) * F.scale, (s[F.up] - F.c[F.up]) * F.scale]); }
  track(m);
  m.frame(performance.now() / 1000);
  return m;
}
