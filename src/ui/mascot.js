// Mascots: soft glossy gel creatures drawn as SVG and animated by what their Claude session is doing.
//
//   working    bounces, wobbles faster, sparks orbit around it, eyes focused down on the work
//   waiting    breathes slowly, blinks, glances around
//   attention  jumps with a "!" bubble: Claude needs you (a permission, or a question)
//   done       happy eyes and sparkles for a moment after finishing a turn
//   sleeping   eyes closed, slow breathing, floating z's
//
// A mascot is a small spec: { kind: 'gel', shape, color, eyes, extra, seed }. Custom ones are
// { kind: 'svg', svg } (designed by Claude) or { kind: 'image', dataUrl } (your logo); those get the same
// states through motion only.
import { character, CHARACTERS } from './mascots/characters.js';
import { attractor, ATTRACTORS, CREW } from './mascots/attractor.js';
export { CHARACTERS, ATTRACTORS, CREW };
export const SHAPES = ['blob', 'cat', 'drop', 'ghost', 'star', 'bean'];
export const EYES = ['dots', 'big', 'happy', 'sleepy'];
export const EXTRAS = ['none', 'antenna', 'sprout', 'halo', 'horns', 'crown'];
export const PALETTE = ['#5AD8F2', '#F06BA8', '#F5A524', '#9B7CF0', '#46D39A', '#F25555', '#2F8CF0', '#FF8A3D', '#B8BFCC', '#E8E26A', '#3FC1C9', '#C86BF0'];

const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// ── colors ─────────────────────────────────────────────────────────────────────────────────────────
const rgb = (h) => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const hex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const luminance = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };

// deterministic pseudo-random from a seed (so a mascot always wobbles the same way)
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 1 | s) + 0x6D2B79F5 >>> 0) / 4294967296); }

export function randomGel(color, seed = Math.floor(Math.random() * 1e9)) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  return { kind: 'gel', shape: pick(SHAPES), color: color || pick(PALETTE), eyes: pick(['dots', 'dots', 'big', 'happy']), extra: pick(EXTRAS), seed };
}

// ── shared clock: one animation loop for every mascot, ~30 fps, paused when the window is hidden ──
const live = new Set();
let raf = 0, last = 0;
function tick(t) {
  raf = requestAnimationFrame(tick);
  if (t - last < 33 || document.hidden) return;
  last = t;
  for (const m of live) m.frame(t / 1000);
}
function track(m) { live.add(m); if (!raf) raf = requestAnimationFrame(tick); }
function untrack(m) { live.delete(m); if (!live.size && raf) { cancelAnimationFrame(raf); raf = 0; } }

let uid = 0;
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };

// smooth closed path through points (Catmull-Rom → cubic Bézier)
function smooth(pts) {
  const n = pts.length; let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d + 'Z';
}

const STATE = {   // wobble amplitude, wobble speed, bob height, bob speed, breathing
  working:   { amp: .055, spd: 2.6, bob: 3.2, bobF: 4.2, breathe: .02 },
  waiting:   { amp: .028, spd: 1.0, bob: 1.2, bobF: 1.1, breathe: .03 },
  attention: { amp: .06,  spd: 3.2, bob: 7,   bobF: 3.4, breathe: .02 },
  done:      { amp: .04,  spd: 1.8, bob: 4,   bobF: 2.4, breathe: .03 },
  sleeping:  { amp: .014, spd: .5,  bob: .6,  bobF: .45, breathe: .05 },
};

// ── gel mascot ─────────────────────────────────────────────────────────────────────────────────────
function gel(spec, size) {
  const id = `m${++uid}`, color = spec.color || '#5AD8F2', r = rng(spec.seed || 7);
  const phases = [0, 1, 2, 3, 4].map(() => r() * TAU), speeds = [0, 1, 2, 3, 4].map(() => .7 + r() * .6);
  const darkEyes = luminance(color) > .52;
  const eyeColor = darkEyes ? '#11141c' : '#f7fcff';

  const svg = el('svg', { viewBox: '0 0 128 128', width: size, height: size, class: 'mascot-svg', 'aria-hidden': 'true' });
  const defs = el('defs', {}, svg);
  const grad = (tag, gid, attrs, stops) => { const g = el(tag, { id: gid, ...attrs }, defs); for (const [o, c, a = 1] of stops) el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, g); };
  grad('radialGradient', `${id}b`, { cx: '38%', cy: '30%', r: '80%' }, [[0, mix(color, '#ffffff', .55)], [.42, color], [1, mix(color, '#000000', .5)]]);
  grad('radialGradient', `${id}c`, { cx: '50%', cy: '72%', r: '55%' }, [[0, mix(color, '#000000', .65), .55], [1, mix(color, '#000000', .65), 0]]);
  grad('radialGradient', `${id}h`, { cx: '50%', cy: '50%', r: '50%' }, [[0, color, .5], [.55, color, .14], [1, color, 0]]);
  grad('radialGradient', `${id}s`, { cx: '50%', cy: '50%', r: '50%' }, [[0, '#ffffff', .85], [1, '#ffffff', 0]]);

  const halo = el('circle', { cx: 64, cy: 66, r: 62, fill: `url(#${id}h)` }, svg);
  const shadow = el('ellipse', { cx: 64, cy: 112, rx: 26, ry: 4, fill: '#000', opacity: .28 }, svg);
  const fx = el('g', {}, svg);            // particles behind the body
  const body = el('g', {}, svg);
  const extraBack = el('g', {}, body);
  const fill = el('path', { fill: `url(#${id}b)` }, body);
  const core = el('path', { fill: `url(#${id}c)` }, body);
  const rim = el('path', { fill: 'none', stroke: mix(color, '#ffffff', .45), 'stroke-opacity': .35, 'stroke-width': 1.2 }, body);
  const shine = el('ellipse', { rx: 11, ry: 6, fill: `url(#${id}s)`, opacity: .75 }, body);
  const shine2 = el('circle', { r: 2.2, fill: '#fff', opacity: .8 }, body);
  const eyes = el('g', {}, body);
  const mouth = el('path', { fill: 'none', stroke: eyeColor, 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: .9 }, body);
  const extraFront = el('g', {}, body);
  const over = el('g', {}, svg);          // z's, "!" and sparkles

  // accessories (drawn once, moved every frame)
  const gold = '#FFD66B', leaf = mix('#59D67A', color, .15), light = mix(color, '#ffffff', .6);
  let antennaLine, antennaBall;
  switch (spec.extra) {
    case 'antenna':
      antennaLine = el('path', { fill: 'none', stroke: mix(color, '#ffffff', .2), 'stroke-width': 2, 'stroke-linecap': 'round' }, extraBack);
      antennaBall = el('circle', { r: 3.6, fill: light }, extraFront); break;
    case 'sprout': {
      const g = el('g', {}, extraFront);
      el('path', { d: 'M0,0 C0,-5 0,-8 0,-10', stroke: leaf, 'stroke-width': 2, fill: 'none', 'stroke-linecap': 'round' }, g);
      el('path', { d: 'M0,-9 C-9,-16 -14,-8 -12,-5 C-8,-4 -3,-6 0,-9Z', fill: leaf }, g);
      el('path', { d: 'M0,-9 C8,-17 14,-10 12,-6 C8,-5 3,-6 0,-9Z', fill: mix(leaf, '#ffffff', .2) }, g);
      antennaBall = g; break;
    }
    case 'halo': antennaBall = el('ellipse', { rx: 15, ry: 4.2, fill: 'none', stroke: gold, 'stroke-width': 2.6, opacity: .95 }, extraFront); break;
    case 'horns': {
      const g = el('g', {}, extraBack);
      el('path', { d: 'M-14,2 C-16,-6 -18,-11 -22,-14 C-14,-12 -9,-6 -7,1Z', fill: mix(color, '#ffffff', .35) }, g);
      el('path', { d: 'M14,2 C16,-6 18,-11 22,-14 C14,-12 9,-6 7,1Z', fill: mix(color, '#ffffff', .35) }, g);
      antennaBall = g; break;
    }
    case 'crown': antennaBall = el('path', { d: 'M-11,0 L-12,-10 L-6,-5 L0,-13 L6,-5 L12,-10 L11,0Z', fill: gold, stroke: mix(gold, '#000', .25), 'stroke-width': .8 }, extraFront); break;
  }

  // eyes
  const eyeEls = [-1, 1].map(() => {
    const g = el('g', {}, eyes);
    return { g, ball: el('ellipse', { fill: eyeColor }, g), glint: el('circle', { r: 1.3, fill: darkEyes ? '#ffffff' : '#ffffff', opacity: darkEyes ? .9 : 0 }, g), arc: el('path', { fill: 'none', stroke: eyeColor, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, g) };
  });

  // effects
  const sparks = [0, 1, 2].map(() => el('circle', { r: 2, fill: light, opacity: 0 }, fx));
  const zs = [0, 1, 2].map(() => { const t = el('text', { 'font-size': 11, 'font-weight': 700, fill: light, opacity: 0, 'font-family': 'system-ui, sans-serif' }, over); t.textContent = 'z'; return t; });
  const bang = el('g', { opacity: 0 }, over);
  el('circle', { r: 9, fill: '#FFD66B' }, bang);
  const bt = el('text', { 'text-anchor': 'middle', y: 4.5, 'font-size': 13, 'font-weight': 800, fill: '#20150a', 'font-family': 'system-ui, sans-serif' }, bang); bt.textContent = '!';
  const stars = [0, 1, 2, 3].map(() => el('path', { d: 'M0,-5 L1.2,-1.2 L5,0 L1.2,1.2 L0,5 L-1.2,1.2 L-5,0 L-1.2,-1.2Z', fill: '#fff', opacity: 0 }, over));

  let state = 'waiting', since = 0, blinkAt = 2 + r() * 3, look = [0, 0], lookTo = [0, 0], lookAt = 0;
  const P = { ...STATE.waiting };

  function radius(th, t) {
    const S = STATE[state] || STATE.waiting;
    let k = 1;
    for (let i = 2; i <= 4; i++) k += (P.amp / (i - 1)) * Math.cos(i * th + phases[i] + t * S.spd * speeds[i]);
    const s = Math.sin(th), c = Math.cos(th);
    const ang = Math.atan2(s, c);                     // -π..π, top = -π/2
    const dTop = Math.atan2(Math.sin(ang + Math.PI / 2), Math.cos(ang + Math.PI / 2));   // 0 at the top
    switch (spec.shape) {
      case 'cat': k += .3 * Math.exp(-(((dTop - .62) / .2) ** 2)) + .3 * Math.exp(-(((dTop + .62) / .2) ** 2)); if (s > 0) k *= 1 - .1 * s ** 3; break;
      case 'drop': k *= 1 + .42 * Math.exp(-((dTop / .42) ** 2)); if (s > 0) k *= 1 - .05 * s; break;
      case 'ghost': if (s > 0) k *= 1 + .07 * Math.sin(5 * th + t * 3) * s + .1 * s; break;
      case 'star': k *= 1 + .16 * Math.cos(5 * dTop); break;
      case 'bean': break;
      default: if (s > 0) k *= 1 - .13 * s ** 3;
    }
    return k;
  }

  function frame(t) {
    const S = STATE[state] || STATE.waiting, still = reduced.matches;
    for (const key of Object.keys(S)) P[key] += (S[key] - P[key]) * .12;   // smooth transitions between states
    const age = t - since;
    if (state === 'done' && age > 3) setState('waiting');
    const bob = still ? 0 : -Math.abs(Math.sin(t * P.bobF)) * P.bob * (state === 'attention' || state === 'working' ? 1 : 0) - Math.sin(t * P.bobF) * P.bob * (state === 'attention' || state === 'working' ? 0 : .5);
    const breathe = 1 + Math.sin(t * 1.6) * P.breathe * (still ? 0 : 1);
    const sx = (spec.shape === 'bean' ? 1.24 : 1.06) * (2 - breathe), sy = (spec.shape === 'bean' ? .82 : .94) * breathe;
    const cx = 64, cy = 70 + bob, R = 34;
    const N = 44, pts = [];
    let top = 999;
    for (let i = 0; i < N; i++) {
      const th = i / N * TAU, k = radius(th, still ? 0 : t);
      const x = cx + Math.cos(th) * R * k * sx, y = cy + Math.sin(th) * R * k * sy;
      pts.push([x, y]); if (Math.abs(x - cx) < 6 && y < top) top = y;
    }
    const d = smooth(pts);
    fill.setAttribute('d', d); core.setAttribute('d', d); rim.setAttribute('d', d);
    shine.setAttribute('cx', cx - 13 * sx); shine.setAttribute('cy', cy - 16 * sy); shine.setAttribute('transform', `rotate(-28 ${cx - 13 * sx} ${cy - 16 * sy})`);
    shine2.setAttribute('cx', cx + 15 * sx); shine2.setAttribute('cy', cy - 12 * sy);
    shadow.setAttribute('rx', 27 * sx - bob * .6); shadow.setAttribute('opacity', .26 + bob * .015);
    halo.setAttribute('opacity', state === 'attention' ? .75 + .25 * Math.sin(t * 6) : state === 'working' ? .8 : state === 'sleeping' ? .35 : .6);

    // eyes: look around while waiting, focus while working, closed while sleeping, happy when done
    if (t > lookAt) { lookAt = t + 1.2 + r() * 2.5; lookTo = state === 'working' ? [(r() - .5) * 2, 1.6] : state === 'waiting' ? [(r() - .5) * 5, (r() - .5) * 2.5] : [0, 0]; }
    look = look.map((v, i) => v + (lookTo[i] - v) * .15);
    if (t > blinkAt) blinkAt = t + 2.5 + r() * 3.5;
    const blinking = blinkAt - t > 3.35 && !still;
    const mode = state === 'sleeping' ? 'closed' : state === 'done' ? 'happy' : spec.eyes === 'happy' && state !== 'attention' ? 'happy' : spec.eyes === 'sleepy' && state !== 'attention' ? 'sleepy' : blinking ? 'closed' : 'open';
    const big = spec.eyes === 'big' || state === 'attention';
    eyeEls.forEach((e, j) => {
      const s = j ? 1 : -1, ex = cx + s * 11 * sx + look[0], ey = cy - 3 * sy + look[1];
      e.ball.setAttribute('cx', ex); e.ball.setAttribute('cy', ey);
      e.ball.setAttribute('rx', big ? 5 : 3.6); e.ball.setAttribute('ry', big ? 6 : 4.6);
      e.glint.setAttribute('cx', ex + 1.4); e.glint.setAttribute('cy', ey - 1.8);
      const open = mode === 'open';
      e.ball.setAttribute('opacity', open ? 1 : 0); e.glint.setAttribute('opacity', open && darkEyes ? .9 : 0);
      e.arc.setAttribute('opacity', open ? 0 : 1);
      if (mode === 'happy') e.arc.setAttribute('d', `M${ex - 4},${ey + 1.5} Q${ex},${ey - 4.5} ${ex + 4},${ey + 1.5}`);
      else if (mode === 'sleepy') e.arc.setAttribute('d', `M${ex - 4},${ey} Q${ex},${ey + 1.2} ${ex + 4},${ey} M${ex - 3.4},${ey - 2.6} L${ex + 3.4},${ey - 1.6}`);
      else e.arc.setAttribute('d', `M${ex - 4},${ey} Q${ex},${ey + 3} ${ex + 4},${ey}`);
    });
    mouth.setAttribute('d', state === 'attention' ? `M${cx - 2.2},${cy + 8} a2.2,2.6 0 1,0 4.4,0 a2.2,2.6 0 1,0 -4.4,0` : state === 'done' ? `M${cx - 4},${cy + 7} Q${cx},${cy + 11} ${cx + 4},${cy + 7}` : '');

    // accessories ride on top of the body
    const sway = still ? 0 : Math.sin(t * (state === 'working' ? 5 : 1.6)) * (state === 'working' ? 4 : 2);
    if (spec.extra === 'antenna' && antennaLine) {
      const bx = cx + sway, by = top - 15;
      antennaLine.setAttribute('d', `M${cx},${top + 4} Q${cx + sway * .3},${top - 8} ${bx},${by}`);
      antennaBall.setAttribute('cx', bx); antennaBall.setAttribute('cy', by);
      antennaBall.setAttribute('opacity', state === 'working' ? .7 + .3 * Math.sin(t * 9) : 1);
    } else if (antennaBall) {
      const lift = spec.extra === 'halo' ? -9 + Math.sin(t * 2) * 1.5 : spec.extra === 'horns' ? 6 : 2;
      antennaBall.setAttribute('transform', `translate(${cx + (spec.extra === 'sprout' ? sway * .3 : 0)},${top + lift})${spec.extra === 'sprout' ? ` rotate(${sway * 2})` : ''}`);
    }

    // effects
    sparks.forEach((p, i) => {
      const on = state === 'working' && !still, a = t * 2.2 + i * TAU / 3;
      p.setAttribute('cx', cx + Math.cos(a) * 46); p.setAttribute('cy', cy + Math.sin(a) * 18 - 4);
      p.setAttribute('opacity', on ? (.55 + .45 * Math.sin(a * 2)) * (Math.sin(a) > -.2 ? 1 : .35) : 0);
    });
    zs.forEach((z, i) => {
      const u = ((t * .35 + i / 3) % 1);
      z.setAttribute('x', cx + 22 + u * 14 + i * 2); z.setAttribute('y', cy - 20 - u * 26);
      z.setAttribute('opacity', state === 'sleeping' ? Math.sin(u * Math.PI) * .9 : 0);
      z.setAttribute('font-size', 8 + u * 7);
    });
    bang.setAttribute('opacity', state === 'attention' ? 1 : 0);
    bang.setAttribute('transform', `translate(${cx + 30},${top + 2 - Math.abs(Math.sin(t * 5)) * 4})`);
    stars.forEach((s, i) => {
      const u = Math.min(1, age / 1.4), a = i * TAU / 4 + .4, rr = 30 + u * 22;
      s.setAttribute('transform', `translate(${cx + Math.cos(a) * rr},${cy - 4 + Math.sin(a) * rr * .8}) scale(${.6 + Math.sin(u * Math.PI)})`);
      s.setAttribute('opacity', state === 'done' ? Math.sin(u * Math.PI) : 0);
    });
  }

  function setState(s) { if (s === state || !STATE[s]) return; state = s; since = performance.now() / 1000; lookAt = 0; }
  const m = { el: svg, frame, setState, get state() { return state; }, destroy: () => untrack(m) };
  frame(0); track(m);
  return m;
}

// ── custom mascots (Claude's SVG or your logo): same states, expressed with motion ────────────────
function picture(spec, size) {
  const wrap = document.createElement('div');
  wrap.className = 'mascot-pic';
  wrap.style.width = wrap.style.height = `${size}px`;
  wrap.style.setProperty('--glow', spec.color || '#5AD8F2');
  const img = document.createElement('img');
  img.alt = ''; img.draggable = false;
  img.src = spec.kind === 'svg' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg(spec.svg))}` : spec.dataUrl;
  wrap.appendChild(img);
  const badge = document.createElement('span'); badge.className = 'mascot-badge'; wrap.appendChild(badge);
  let state = 'waiting', timer = 0;
  const setState = (s) => {
    state = s; wrap.dataset.state = s; badge.textContent = s === 'attention' ? '!' : s === 'sleeping' ? 'z' : '';
    clearTimeout(timer); if (s === 'done') timer = setTimeout(() => setState('waiting'), 3000);
  };
  setState('waiting');
  return { el: wrap, setState, get state() { return state; }, destroy() { clearTimeout(timer); } };
}

// Second line of defense for Claude's SVG (the first is in the main process): parse it and keep only
// drawing elements. It is shown through <img>, where scripts never run anyway.
const SAFE = new Set(['svg', 'g', 'defs', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'lineargradient', 'radialgradient', 'stop', 'filter', 'fegaussianblur', 'feoffset', 'femerge', 'femergenode', 'feblend', 'fecolormatrix', 'title']);
export function cleanSvg(src) {
  const doc = new DOMParser().parseFromString(String(src), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"/>';
  const walk = (n) => {
    for (const c of [...n.children]) {
      if (!SAFE.has(c.nodeName.toLowerCase())) { c.remove(); continue; }
      for (const a of [...c.attributes]) {
        const name = a.name.toLowerCase(), v = a.value.trim().toLowerCase();
        if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !v.startsWith('#')) || v.includes('javascript:') || /url\(\s*['"]?(?!#)/.test(v)) c.removeAttribute(a.name);
      }
      walk(c);
    }
  };
  walk(root);
  return new XMLSerializer().serializeToString(root);
}

export function mascot(spec, size = 64) {
  if (!spec) spec = randomGel();
  if (spec.kind === 'gel') return gel(spec, size);
  if (spec.kind === 'character') return character(spec, size, track, untrack);
  if (spec.kind === 'attractor') return attractor(spec, size, track, untrack);
  return picture(spec, size);
}
