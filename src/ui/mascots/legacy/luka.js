/* LUKA's mascot (by Nicolás Moreno): a financial assistant with a hamster silhouette (round ears, cheeks that puff up
   when saving), its own material and gestures. Returns an SVG string drawn every frame. */
let _midL = 0;
const mezclaL = (a, b, k) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
/* curva cerradaL suave por puntos (Catmull-Rom → Bézier) */
function cerradaL(P){ let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`; const n = P.length;
  for (let i = 0; i < n; i++){ const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; }
  return d + 'Z'; }
/* contornoL orgánico: tres lóbulos suaves (como la lámina) que respiran y giran lento */
function contornoL(cx, cy, R, t, f, amp = 1){ const P = [];
  for (let i = 0; i < 40; i++){ const a = i / 40 * Math.PI * 2;
    const r = R * (1 + amp * (.13 * Math.sin(3 * a + t * .55 + f) + .07 * Math.sin(2 * a - t * .8 + f * 2) + .045 * Math.sin(5 * a + t * 1.3 + f) + .03 * Math.sin(7 * a - t * 1.7)));
    P.push([cx + Math.cos(a) * r * 1.08, cy + Math.sin(a) * r * .94]); }
  return cerradaL(P); }

/* siluetas de la lámina: cuerpo compacto y lóbulos que se abren como gelatina */
/* LUKA: silueta de hámster. Orejitas REDONDAS arriba (anchas y cortas, nada de punta de gato) y dos MEJILLAS a los costados,
   un poco bajo la línea de los ojos; cuerpo algo más bajo y ancho. «ahorra»: las mejillas se inflan (guarda para después). */
const FORMAS_L = {
  normal:      { base: .74, lob: [[-62, .2, .2], [-118, .2, .2], [18, .2, .34], [162, .2, .34], [90, .06, .6]] },
  feliz:       { base: .74, lob: [[-60, .22, .2], [-120, .22, .2], [16, .23, .32], [164, .23, .32], [90, .08, .6]] },
  dinero:      { base: .75, lob: [[-58, .24, .2], [-122, .24, .2], [16, .24, .32], [164, .24, .32], [90, .08, .6]] },
  ahorra:      { base: .74, lob: [[-64, .19, .2], [-116, .19, .2], [22, .42, .36], [158, .42, .36], [90, .05, .6]] },
  pensativa:   { base: .75, lob: [[-66, .19, .2], [-112, .23, .2], [20, .18, .34], [160, .2, .34], [90, .06, .6]] },
  sorprendida: { base: .72, lob: [[-58, .27, .19], [-122, .27, .19], [14, .17, .3], [166, .17, .3], [90, .05, .6]] },
  dormida:     { base: .7,  lob: [[-72, .14, .24], [-108, .14, .24], [10, .26, .4], [170, .26, .4], [90, .04, .6]] },
  enojada:     { base: .72, lob: [[-62, .2, .2], [-118, .2, .2], [18, .2, .34], [162, .2, .34], [90, .06, .6]] },
  triste:      { base: .72, lob: [[-80, .14, .22], [-100, .14, .22], [30, .18, .34], [150, .18, .34], [90, .06, .6]] },
};
/* mezclaL de formas: pesos {expr: w}; más un estirón según la velocidad (cola hacia atrás) */
function formaMezclaL(pesos, t, vel = [0, 0]){
  const L = [0, 1, 2, 3, 4].map(i => { let a = 0, ax = 0, ay = 0, len = 0, sg = 0, W = 0;
    for (const [k, w] of Object.entries(pesos)){ if (!w) continue; const [ang, l, s] = FORMAS_L[k].lob[i]; ax += Math.cos(ang * Math.PI / 180) * w; ay += Math.sin(ang * Math.PI / 180) * w; len += l * w; sg += s * w; W += w; }
    a = Math.atan2(ay, ax); return [a + Math.sin(t * .6 + i * 1.9) * .08, len / W * (1 + .08 * Math.sin(t * .9 + i * 1.7)), sg / W]; });
  let base = 0, W = 0; for (const [k, w] of Object.entries(pesos)){ base += FORMAS_L[k].base * w; W += w; }
  const v = Math.hypot(vel[0], vel[1]); if (v > 1) L.push([Math.atan2(-vel[1], -vel[0]), Math.min(.3, v / 1500), .42]);
  return { base: base / W, L };
}
function siluetaL(cx, cy, R, F){ const P = [];
  for (let i = 0; i < 72; i++){ const a = i / 72 * Math.PI * 2; let r = F.base;
    for (const [la, ll, ls] of F.L){ let d = Math.atan2(Math.sin(a - la), Math.cos(a - la)); r += ll * Math.exp(-d * d / (2 * ls * ls)); }
    const yy = Math.sin(a) * r * R; P.push([cx + Math.cos(a) * r * R, cy + (yy > 0 ? yy * .86 : yy)]); }
  return cerradaL(P); }

/* o: {x, y, R, t, expr: 'normal'|'feliz'|'pensativa'|'sorprendida'|'enojada'|'dormida', rojo: 0..1, mira: [dx, dy], parpadeo: 0..1, op}
   Un solo material: magenta que se oscurece hacia el centro (nada de núcleo negro con borde). El borde apenas respira. */
function mascotaLuka(o){
  const { x, y, R, t, sinOjos = false, expr = 'normal', rojo = 0, triste = 0, mira = [0, 0], parpadeo = 0, op = 1, estira = 0, chispas = 0, pesos = { [expr]: 1 }, vel = [0, 0], habla = 0 } = o; if (R < 1) return '';
  const id = 'ml' + (_midL++);
  const tz = (a, r, b) => mezclaL(mezclaL(a, r, rojo), b, triste);
  const borde = tz('#8DFFC4', '#FF4A3A', '#6FA8FF'), medio = tz('#22C27C', '#C8102A', '#3B6FE0'), hondo = tz('#0A6B42', '#6A0712', '#1E2F7A'), centro = tz('#03301D', '#2A0406', '#0C1230');
  const ojo = tz('#C6FFE0', '#FF6A5A', '#A8CCFF'), halo = tz('#2EDC86', '#E0142E', '#3B7BFF'), claro = tz('#D6FFE9', '#FFB0A0', '#BFD8FF'), lila = tz('#9CFFD0', '#FF6A3A', '#7FB0FF');
  const vv = Math.min(.3, Math.hypot(vel[0], vel[1]) / 1500);
  const dy = Math.sin(t * 1.6) * R * .03;
  let h = `<defs>
    <radialGradient id="${id}h"><stop offset="0" stop-color="${halo}" stop-opacity=".5"/><stop offset="1" stop-color="${halo}" stop-opacity="0"/></radialGradient>
    <filter id="${id}b" filterUnits="userSpaceOnUse" x="${x - R * 3}" y="${y - R * 3}" width="${R * 6}" height="${R * 6}"><feGaussianBlur stdDeviation="${R * .06}"/></filter>
    <filter id="${id}e" filterUnits="userSpaceOnUse" x="${x - R * 2}" y="${y - R * 2}" width="${R * 4}" height="${R * 4}"><feGaussianBlur stdDeviation="${R * .07}"/></filter>
  </defs><g opacity="${op}" transform="translate(${x} ${y + R}) scale(${1 + estira * .1} ${1 - estira * .1}) translate(${-x} ${-y - R})">`;
  if (!o.sinHalo) h += `<ellipse cx="${x}" cy="${y + dy}" rx="${R * 2.2}" ry="${R * 2.05}" fill="url(#${id}h)"/>`;   // sinHalo: sobre fondos claros de color
  h += `<ellipse cx="${x}" cy="${y + R * .98}" rx="${R * .7}" ry="${R * .11}" fill="${o.sombra || halo}" opacity=".3" filter="url(#${id}b)"/>`;
  // el orbe: contornoL casi redondo que respira suave
  const nx = x + mira[0] * R * .06, ny = y + dy + R * .08 + mira[1] * R * .05;
  const PG = Object.assign({}, pesos); const sumP = Object.values(PG).reduce((a, b) => a + b, 0); 
  const FF = formaMezclaL(PG, t, vel);
  FF.L = FF.L.map(([a, l, sg], i) => [a + .06 * Math.sin(t * .43 + i * 2.3), l * (1 + .08 * Math.sin(t * .71 + i * 1.7)), sg]);
  if (habla > .01){ for (let j = 0; j < 3; j++) FF.L.push([t * (.9 + j * .35) + j * 2.1, habla * .05, .22]); FF.L.push([Math.PI / 2 + .15 * Math.sin(t * .8), habla * .1, .42]); }
  const G = siluetaL(x, y + dy, R, FF);
  h += `<radialGradient id="${id}v" cx="${nx}" cy="${ny}" r="${R * (1.12 + vv * 1.6)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${centro}"/><stop offset=".42" stop-color="${hondo}"/><stop offset=".72" stop-color="${medio}"/><stop offset=".95" stop-color="${borde}"/><stop offset="1" stop-color="${borde}"/></radialGradient>`;
  h += `<path d="${G}" fill="url(#${id}v)"/>`;
  h += `<clipPath id="${id}c"><path d="${G}"/></clipPath><g clip-path="url(#${id}c)">
    <ellipse cx="${x + R * .55}" cy="${y + dy + R * .55}" rx="${R * .55}" ry="${R * .42}" fill="${lila}" opacity=".22" filter="url(#${id}b)"/>
    <path d="${G}" fill="none" stroke="${claro}" stroke-width="${R * .16}" opacity=".35" filter="url(#${id}b)"/></g>`;
  // brillo que gira lento por el borde (como el orbe anterior) y reflejo arriba
  const a = t * .9, bx = x + Math.cos(a) * R * .62, by = y + dy + Math.sin(a) * R * .55;
  h += `<ellipse cx="${bx}" cy="${by}" rx="${R * .28}" ry="${R * .12}" transform="rotate(${a * 57.3 + 90} ${bx} ${by})" fill="#fff" opacity=".18" filter="url(#${id}b)"/>`;
  h += `<ellipse cx="${x - R * .34}" cy="${y + dy - R * .52}" rx="${R * .36}" ry="${R * .15}" transform="rotate(-28 ${x - R * .34} ${y + dy - R * .52})" fill="#fff" opacity=".32" filter="url(#${id}b)"/>`;
  h += `<ellipse cx="${x - R * .4}" cy="${y + dy - R * .56}" rx="${R * .14}" ry="${R * .045}" transform="rotate(-30 ${x - R * .4} ${y + dy - R * .56})" fill="#fff" opacity=".8"/>`;
  h += `<path d="${G}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="${R * .02}"/>`;
  // ojos
  const ex = x + mira[0] * R * .1, ey = y + dy - R * .08 + mira[1] * R * .07, sep = R * .17, w = R * .105, hgt = R * .3 * (1 - parpadeo * .9);
  const ojoPill = (cx, alto) => `<rect x="${cx - w / 2}" y="${ey - alto / 2}" width="${w}" height="${alto}" rx="${w / 2}"/>`;
  const genOjos = (LADOS) => { let ojos = '';
  if (expr === 'feliz') ojos = LADOS.map(s => `<path d="M${ex + s * sep - w * 1.1} ${ey + R * .03} Q${ex + s * sep} ${ey - R * .12} ${ex + s * sep + w * 1.1} ${ey + R * .03}" fill="none" stroke="currentColor" stroke-width="${w * .8}" stroke-linecap="round"/>`).join('');
  else if (expr === 'dormida') ojos = LADOS.map(s => `<path d="M${ex + s * sep - w} ${ey} Q${ex + s * sep} ${ey + R * .07} ${ex + s * sep + w} ${ey}" fill="none" stroke="currentColor" stroke-width="${w * .6}" stroke-linecap="round"/>`).join('');
  else if (expr === 'enojada'){ // píldoras con el borde de arriba inclinado hacia el centro
    ojos = LADOS.map(s => { const cx = ex + s * sep, top = ey - hgt / 2, bot = ey + hgt / 2, inc = hgt * .38;
      const yIn = top + inc * 1.4, yOut = top;   // más bajo hacia el centro
      const xi = cx - s * w / 2, xo = cx + s * w / 2;
      return `<path d="M${xo} ${yOut + w * .3} L${xo} ${bot - w / 2} Q${xo} ${bot} ${cx} ${bot} Q${xi} ${bot} ${xi} ${bot - w / 2} L${xi} ${yIn} Z" stroke-linejoin="round"/>`; }).join('');
  }
  else if (expr === 'triste'){
    ojos = LADOS.map(s => { const cx = ex + s * sep, top = ey - hgt / 2 + hgt * .1, bot = ey + hgt / 2, inc = hgt * .38;
      const yIn = top, yOut = top + inc * 1.3, xi = cx - s * w / 2, xo = cx + s * w / 2;
      return `<path d="M${xi} ${yIn + w * .3} L${xi} ${bot - w / 2} Q${xi} ${bot} ${cx} ${bot} Q${xo} ${bot} ${xo} ${bot - w / 2} L${xo} ${yOut} Z" stroke-linejoin="round"/>`; }).join('');
  }
  else if (expr === 'dinero'){ // los ojos se vuelven signos de $
    ojos = LADOS.map(s => { const cx = ex + s * sep * 1.12, hh = R * .22, ww = R * .11, sw = R * .055;
      const S = `M${cx + ww} ${ey - hh * .55} C${cx + ww * .6} ${ey - hh * .95} ${cx - ww * 1.2} ${ey - hh * .85} ${cx - ww} ${ey - hh * .25} C${cx - ww * .8} ${ey + hh * .1} ${cx + ww * .9} ${ey - hh * .05} ${cx + ww} ${ey + hh * .3} C${cx + ww * 1.1} ${ey + hh * .85} ${cx - ww * .6} ${ey + hh * .95} ${cx - ww} ${ey + hh * .55}`;
      return `<path d="${S}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/><path d="M${cx} ${ey - hh * 1.15} L${cx} ${ey + hh * 1.15}" stroke="currentColor" stroke-width="${sw * .8}" stroke-linecap="round"/>`; }).join('');
  }
  else if (expr === 'ahorra') ojos = LADOS.map(s => `<path d="M${ex + s * sep - w * 1.1} ${ey + R * .03} Q${ex + s * sep} ${ey - R * .12} ${ex + s * sep + w * 1.1} ${ey + R * .03}" fill="none" stroke="currentColor" stroke-width="${w * .8}" stroke-linecap="round"/>`).join('');
  else if (expr === 'sorprendida') ojos = LADOS.map(s => ojoPill(ex + s * sep, hgt * 1.15)).join('');
  else if (expr === 'pensativa') ojos = LADOS.map(s => ojoPill(ex + s * sep, s < 0 ? hgt * .85 : hgt)).join('');
  else ojos = LADOS.map(s => ojoPill(ex + s * sep, hgt)).join('');
  return ojos; };
  // giro 3D [yaw, pitch] (como NOVA en la app): cada ojo vive a ±0,36 rad del frente de la esfera; al darse vuelta se angosta y desaparece
  const GIRO = o.giro, yaw = GIRO ? GIRO[0] : 0, pitch = GIRO ? GIRO[1] : 0, cpz = Math.cos(pitch), dyp = -Math.sin(pitch) * R * .42;
  const ojos = !GIRO ? genOjos([-1, 1]) : [-1, 1].map(s => { const a = yaw + s * .36, c = Math.cos(a) * cpz; if (c <= .08) return '';
    const x0 = ex + s * sep * (expr === 'dinero' ? 1.12 : 1), x1 = ex + Math.sin(a) * R * .47;
    return `<g transform="translate(${x1} ${ey + dyp}) scale(${c} ${Math.max(.15, cpz)}) translate(${-x0} ${-ey})">${genOjos([s])}</g>`; }).join('');
  // pestañitas: dos trazos finos sobre el borde exterior de cada ojo
  const pest = (s0) => { const cx = ex + s0 * sep, top = expr === 'feliz' ? ey - R * .045 : expr === 'dormida' ? ey + R * .02 : ey - hgt / 2 + w * .45;
    return [0, 1].map(k => { const bx = cx + s0 * w * .5, by = top + k * R * .04, ang = (38 - k * 26) * Math.PI / 180, L = R * (.06 - k * .01);
      const ex2 = s0 * Math.cos(ang) * L, ey2 = -Math.sin(ang) * L;
      return `<path d="M${bx} ${by} q${ex2 * .55} ${ey2 * .1} ${ex2} ${ey2}" fill="none" stroke="currentColor" stroke-width="${R * .016}" stroke-linecap="round"/>`; }).join(''); };
  // rubor dorado en las mejillas: su detalle propio (más fuerte cuando ahorra o ve plata)
  const rub = expr === 'ahorra' || expr === 'dinero' ? .6 : .38;
  [-1, 1].forEach(s0 => { const ar = yaw + s0 * .95, cr = Math.cos(ar) * cpz; if (GIRO && cr <= .05) return; h += `<ellipse cx="${GIRO ? ex + Math.sin(ar) * R * .47 : ex + s0 * R * .42}" cy="${ey + R * .2 + dyp}" rx="${R * .12}" ry="${R * .06}" fill="#FFB8A8" opacity="${rub}" filter="url(#${id}e)"/>`; });
  // su sello: una luca dorada con «$» que gira sobre la cabeza (o.moneda === false la quita)
  const mk = o.monedaEsc ?? 1;   // monedaEsc: escala de la luca (para el «pop»); monedaGiro: ángulo del giro si se quiere fijar
  if (o.moneda !== false && mk > .01){ const sp = expr === 'sorprendida', x0 = x, r = R * (sp ? .17 : .2) * mk, cy = y + dy - R * (sp ? 1.05 : 1.25) + Math.sin(t * 2) * R * .04;   // si gastaste, la luca se le escapa hacia un lado
    { const x = x0 + (sp ? R * 1.05 : 0),
      a = o.monedaGiro ?? t * 2.6, c = Math.cos(a), s0 = Math.sin(a), rx = Math.max(r * .06, r * Math.abs(c)), canto = R * .045 * mk * s0, cara = c >= 0;
    h += `<defs><linearGradient id="${id}o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${cara ? '#FFF1B8' : '#FFE49A'}"/><stop offset=".5" stop-color="#F7C443"/><stop offset="1" stop-color="#B9790B"/></linearGradient>
      <radialGradient id="${id}mg"><stop offset="0" stop-color="#FFD166" stop-opacity=".5"/><stop offset="1" stop-color="#FFD166" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="${x}" cy="${cy}" rx="${r * 2.4}" ry="${r * 2}" fill="url(#${id}mg)"/>
      <ellipse cx="${x + canto}" cy="${cy}" rx="${rx}" ry="${r}" fill="#9A6305"/>
      <rect x="${Math.min(x, x + canto)}" y="${cy - r}" width="${Math.abs(canto)}" height="${r * 2}" fill="#B9790B"/>
      <ellipse cx="${x}" cy="${cy}" rx="${rx}" ry="${r}" fill="url(#${id}o)" stroke="#FFF3C2" stroke-width="${R * .012}"/>
      <ellipse cx="${x}" cy="${cy}" rx="${rx * .78}" ry="${r * .78}" fill="none" stroke="#C98A12" stroke-width="${R * .01}" opacity=".7"/>
      ${Math.abs(c) > .18 ? `<text transform="translate(${x} ${cy + r * .38}) scale(${Math.abs(c)} 1)" text-anchor="middle" font-family="SG" font-weight="700" font-size="${r * 1.1}" fill="#8A5604">$</text>` : ''}
      <path d="M${x - rx * .55} ${cy - r * .55} Q${x - rx * .2} ${cy - r * .85} ${x + rx * .15} ${cy - r * .8}" fill="none" stroke="#fff" stroke-width="${R * .014}" stroke-linecap="round" opacity="${.35 + .5 * Math.abs(c)}"/>`;
      if (sp) h += `<path d="M${x - r * 1.5} ${cy + r * .2} l${-R * .16} ${R * .06} M${x - r * 1.4} ${cy + r * .75} l${-R * .12} ${R * .1}" stroke="#FFE08A" stroke-width="${R * .02}" stroke-linecap="round" opacity=".7"/>`; } }
  const linea = expr === 'feliz' || expr === 'dormida';
  const oc = expr === 'dinero' ? '#FFE08A' : ojo, oc2 = expr === 'dinero' ? '#FFF6D6' : '#fff';
  if (!sinOjos) h += `<g color="${oc}" fill="${oc}" filter="url(#${id}e)" opacity=".95">${ojos}</g><g color="${oc2}" fill="${oc2}">${ojos}</g>`;
  if (expr === 'dinero') for (let j = 0; j < 4; j++){ const a = -Math.PI / 2 + (j - 1.5) * .5, rr = R * 1.3, sx = x + Math.cos(a) * rr, sy = y + Math.sin(a) * rr * .9, z = R * .07;
    h += `<path d="M${sx} ${sy - z} Q${sx} ${sy} ${sx + z} ${sy} Q${sx} ${sy} ${sx} ${sy + z} Q${sx} ${sy} ${sx - z} ${sy} Q${sx} ${sy} ${sx} ${sy - z}Z" fill="#FFE08A" opacity=".9"/>`; }
  if (expr === 'sorprendida') [-1, 0, 1].forEach(s => { const a = -Math.PI / 2 + s * .45, r0 = R * 1.25, r1 = R * 1.45;
    h += `<line x1="${x + Math.cos(a) * r0}" y1="${y + Math.sin(a) * r0}" x2="${x + Math.cos(a) * r1}" y2="${y + Math.sin(a) * r1}" stroke="${borde}" stroke-width="${R * .05}" stroke-linecap="round"/>`; });
  if (expr === 'triste'){ // una lágrima que cae lenta
    const u = (t * .7) % 1, lx = ex + sep + w * .9, ly = ey + R * .12 + u * R * .45;
    h += `<path d="M${lx} ${ly - R * .07} Q${lx + R * .045} ${ly} ${lx} ${ly + R * .035} Q${lx - R * .045} ${ly} ${lx} ${ly - R * .07}Z" fill="#CFE3FF" opacity="${.9 * Math.sin(u * Math.PI)}"/>`; }
  if (expr === 'enojada'){ // vapor de enojo
    for (let j = 0; j < 3; j++){ const u = ((t * .8) + j / 3) % 1; h += `<circle cx="${x + R * (.9 + j * .08)}" cy="${y - R * (.8 + u * .7)}" r="${R * (.06 + u * .05)}" fill="${medio}" opacity="${.6 * (1 - u)}"/>`; } }
  if (chispas > 0) for (let j = 0; j < 4; j++){ const a = j * 1.57 + t * .6, rr = R * (1.35 + .1 * Math.sin(t * 2 + j)), sx = x + Math.cos(a) * rr, sy = y + Math.sin(a) * rr * .85, z = R * .12 * chispas * (.7 + .3 * Math.sin(t * 5 + j * 2));
    h += `<path d="M${sx} ${sy - z} Q${sx} ${sy} ${sx + z} ${sy} Q${sx} ${sy} ${sx} ${sy + z} Q${sx} ${sy} ${sx - z} ${sy} Q${sx} ${sy} ${sx} ${sy - z}Z" fill="#FFE7B3" opacity="${chispas}"/>`; }
  return h + '</g>';
}
