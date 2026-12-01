/* Ayudante del grabador de Cabina (solo se carga al grabar, nunca en vivo).
   Construye bucles perfectos con las mismas funciones de dibujo de emblema.html:
   - Mascotas: cada cuadro es función pura del tiempo. Se busca una duración N en que el dibujo del final
     tiene la misma estructura que el del inicio, y en los últimos K cuadros cada número del SVG (contorno,
     orbes, brillos) se transforma hacia el cuadro previo al inicio: el bucle empalma sin corte ni fantasma.
   - Lorenz: una órbita cerrada del atractor (mismo integrador), recorrida por el trazo sin fin.
   - Sorpresa: termina exactamente donde empieza el bucle feliz. */
(() => {
  const EX = ['normal', 'feliz', 'pensativa', 'sorprendida', 'dormida'];
  const FPS = 30;

  /* Ids estables entre cuadros: se quita la parte que cambia por cuadro (contador o huella), se conserva el tipo. */
  function idsFijos(s) {
    const canon = (x) => { const m = x.match(/^(.*)_[0-9a-z]+_(.*)$/); return m ? m[1] + '__' + m[2] : x.replace(/\d+/g, ''); };
    return s.replace(/(\bid="|url\(#|href="#)([^")]+)/g, (t, pre, x) => pre + canon(x));
  }

  function pesosFijos(meta) { const p = {}; for (const k of EX) p[k] = k === meta ? 1 : 1e-3; return p; }

  /* Lo mismo que cuadro() de emblema.html, como función pura del tiempo. */
  function svg(t, meta, parp, extra = {}) {
    const flota = Math.sin(t * 1.1) * 3;
    const o = { x: 100, y: 100 + flota * .7, R: 46, t, expr: extra.expr || meta, pesos: extra.pesos || pesosFijos(meta),
                mira: [0, 0], parpadeo: parp, chispas: extra.chispas || 0 };
    let s = '';
    if (E.tipo === 'nova') s = mascotaOrbes({ ...o, orbes: E.estado === 'trabajando' ? 6 : 4, apertura: E.estado === 'trabajando' ? 1.08 : 1 });
    else if (E.tipo === 'ambar') s = mascotaAmbar(o);
    return idsFijos(s);
  }

  /* Cada etiqueta del SVG se separa en texto y números (los colores #rrggbb quedan como texto;
     los ángulos de rotate() se guardan módulo 360 porque crecen sin fin). */
  const RX = /#[0-9a-fA-F]{3,8}\b|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;
  function etiqueta(tag) {
    const lit = [''], num = [], crudo = [], ang = [];
    let ult = 0, m;
    RX.lastIndex = 0;
    while ((m = RX.exec(tag))) {
      lit[lit.length - 1] += tag.slice(ult, m.index);
      if (m[0][0] === '#') lit[lit.length - 1] += m[0];
      else {
        const esAng = /rotate\($/.test(lit[lit.length - 1]);
        num.push(esAng ? ((+m[0] % 360) + 360) % 360 : +m[0]); crudo.push(m[0]); ang.push(esAng); lit.push('');
      }
      ult = m.index + m[0].length;
    }
    lit[lit.length - 1] += tag.slice(ult);
    return { lit, num, crudo, ang, firma: lit.join('N'), cierra: tag.startsWith('</'), sola: tag.endsWith('/>') };
  }
  const partir = (s) => (s.match(/<[^>]*>|[^<]+/g) || []).map(etiqueta);

  /* Alineación (subsecuencia común más larga) de las etiquetas por su firma. */
  function alinear(A, B) {
    const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i][j] = A[i].firma === B[j].firma ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const pasos = []; let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i].firma === B[j].firma) { pasos.push([i++, j++]); }
      else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) pasos.push([i++, -1]);
      else pasos.push([-1, j++]);
    }
    return pasos;
  }
  const dAng = (a, b) => ((b - a + 540) % 360) - 180;
  function distancia(A, B) {
    let d = 0;
    for (const [i, j] of alinear(A, B)) {
      if (i < 0 || j < 0) { d += 400; continue; }
      const a = A[i], b = B[j];
      for (let k = 0; k < a.num.length; k++) { const x = a.ang[k] ? dAng(a.num[k], b.num[k]) / 4 : a.num[k] - b.num[k]; d += x * x; }
    }
    return d;
  }
  const texto = (e, nums) => { let s = e.lit[0]; for (let k = 0; k < nums.length; k++) s += nums[k] + e.lit[k + 1]; return s; };
  /* Etiqueta que solo existe en un lado: se desvanece (opacity × f). */
  function atenuar(e, f) {
    const s = texto(e, e.crudo);
    if (e.cierra || f >= .999) return s;
    if (/\sopacity="/.test(s)) return s.replace(/(\sopacity=")([^"]*)(")/, (t, a, v, c) => a + (+(parseFloat(v) * f).toFixed(4)) + c);
    return s.replace(/(\/?>)$/, ` opacity="${+f.toFixed(4)}"$1`);
  }
  function mezclar(A, B, w) {
    let s = '';
    for (const [i, j] of alinear(A, B)) {
      if (j < 0) { s += atenuar(A[i], 1 - w); continue; }
      if (i < 0) { s += atenuar(B[j], w); continue; }
      const a = A[i], b = B[j];
      s += texto(a, a.num.map((x, k) => {
        if (x === b.num[k]) return a.crudo[k];
        const y = a.ang[k] ? x + dAng(x, b.num[k]) * w : x + (b.num[k] - x) * w;
        return String(+y.toFixed(4));
      }));
    }
    return s;
  }
  const suave = (x) => x * x * (3 - 2 * x);

  /* Parpadeo fijo dentro del bucle (fuera de la zona de empalme), con la misma curva que el original. */
  function parpadeo(i, inicios) {
    for (const b of inicios) { const d = (i - b) / FPS; if (d >= 0 && d < .16) return Math.sin((d / .16) * Math.PI); }
    return 0;
  }

  let plan = null;

  /* Prepara el bucle de una expresión: devuelve cuántos cuadros tiene. */
  window.__planBucle = (meta, t0, nMin, nMax, K) => {
    const antes = []; for (let j = 0; j < K; j++) antes.push(partir(svg(t0 + (j - K) / FPS, meta, 0)));
    const muestras = [0, Math.floor(K / 2), K - 1];
    let N = 0, mejor = Infinity;
    for (let n = nMin; n <= nMax; n++) {
      let d = 0;
      for (const j of muestras) d += distancia(partir(svg(t0 + (n - K + j) / FPS, meta, 0)), antes[j]);
      if (d < mejor) { mejor = d; N = n; }
    }
    const inicios = N > 240 ? [Math.round(N * .28), Math.round(N * .62)] : [Math.round(N * .4)];
    plan = { meta, t0, N, K, antes, inicios };
    return N;
  };

  window.__cuadroBucle = (i) => {
    const { meta, t0, N, K, antes, inicios } = plan;
    let s = svg(t0 + i / FPS, meta, parpadeo(i, inicios));
    if (i >= N - K) { const j = i - (N - K); s = mezclar(partir(s), antes[j], suave((j + 1) / (K + 1))); }
    v.innerHTML = s;
    return true;
  };

  /* Sorpresa: de pensativa a sorprendida (chispas) y a feliz, terminando justo antes del cuadro 0 del bucle feliz. */
  window.__planSorpresa = (t0Feliz, L) => { plan = { t0: t0Feliz - L / FPS, L, pesos: pesosFijos('pensativa') }; return L; };
  window.__cuadroSorpresa = (k) => {
    const meta = k / FPS < 2.2 ? 'sorprendida' : 'feliz';
    for (const x of EX) plan.pesos[x] += ((x === meta ? 1 : 0) - plan.pesos[x]) * .08;
    const p = {}; for (const x of EX) p[x] = Math.max(1e-3, plan.pesos[x]);
    v.innerHTML = svg(plan.t0 + k / FPS, meta, 0, { expr: meta, pesos: p, chispas: k / FPS < 2.5 ? .8 : 0 });
    return true;
  };

  /* Lorenz: órbita cerrada. P puntos (múltiplo de 21: se recorre a 3 por cuadro esperando y a 7 trabajando). */
  window.__planLorenz = (pMin, pMax) => {
    const s = 10, r = 28, b = 8 / 3, dt = .006;
    let x = .1, y = 0, z = 0;
    const paso = () => { const dx = s * (y - x), dy = x * (r - z) - y, dz = x * y - b * z; x += dx * dt; y += dy * dt; z += dz * dt; };
    for (let i = 0; i < 3000; i++) paso();           // ya sobre el atractor
    const P3 = [];
    for (let i = 0; i <= pMax + 1; i++) { P3.push([x, y, z]); paso(); }
    const d3 = (a, c) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
    let P = 0, mejor = Infinity;
    for (let p = Math.ceil(pMin / 21) * 21; p <= pMax; p += 21) {
      const d = d3(P3[p], P3[0]) + 3 * d3([P3[p + 1][0] - P3[p][0], P3[p + 1][1] - P3[p][1], P3[p + 1][2] - P3[p][2]],
                                          [P3[1][0] - P3[0][0], P3[1][1] - P3[0][1], P3[1][2] - P3[0][2]]);
      if (d < mejor) { mejor = d; P = p; }
    }
    // Se reparte el pequeño desajuste a lo largo de la órbita para que cierre exacta.
    const D = [P3[P][0] - P3[0][0], P3[P][2] - P3[0][2]];
    const pts = []; for (let i = 0; i < P; i++) pts.push([P3[i][0] - D[0] * i / P, P3[i][2] - D[1] * i / P]);
    plan = { pts, P };
    return P;
  };

  /* Un cuadro: cabeza en h, estela de 900 puntos, giro que da vueltas enteras en el bucle (≈ 0,25 rad/s como en vivo). */
  window.__cuadroLorenz = (i, rapidez, N) => {
    const { pts, P } = plan;
    const g = cv.getContext('2d');
    const vueltas = Math.max(1, Math.round(.25 * (N / FPS) / (2 * Math.PI)));
    const c = Math.cos(2 * Math.PI * vueltas * i / N);
    const h = (i * rapidez) % P, n = 900;
    const tr = []; for (let k = n - 1; k >= 0; k--) tr.push(pts[((h - k) % P + P) % P]);
    g.clearRect(0, 0, 400, 400);
    g.lineWidth = 2.2; g.lineCap = 'round';
    const rgb = 'rgba(' + hex(E.color) + ',';
    for (let k = 1; k < n; k++) {
      const [x0, z0] = tr[k - 1], [x1, z1] = tr[k];
      g.strokeStyle = rgb + ((k / n) * .9) + ')';
      g.beginPath();
      g.moveTo(200 + x0 * 7 * c, 360 - z0 * 6.2);
      g.lineTo(200 + x1 * 7 * c, 360 - z1 * 6.2);
      g.stroke();
    }
    const [hx, hz] = tr[n - 1];
    g.fillStyle = '#fff'; g.shadowColor = E.color; g.shadowBlur = 14;
    g.beginPath(); g.arc(200 + hx * 7 * c, 360 - hz * 6.2, 4, 0, 7); g.fill();
    g.shadowBlur = 0;
    return true;
  };
})();
true;
