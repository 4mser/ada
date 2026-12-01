// El hada de ADA: un solo trazo de pluma que escribe «ada» y, sin levantarse, sube y dibuja una
// mariposa con la silueta de Lorenz (dos alas amplias con un anillo interior). Dibujada, aletea:
// las alas giran arriba y abajo sobre el cuerpo, con las puntas atrasadas. La palabra queda quieta.
// El grosor es el de una pluma caligráfica: depende de la dirección del trazo.
// Uso: const h = hada(canvas, { alto: 200, palabra: true }); h.modo('trabajando' | 'quieta'); h.parar();
(function () {
  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

  // El trazo completo (caja en px, y hacia abajo). Etiquetas: 'b' cuerpo, 'd' ala derecha, 'i' ala izquierda,
  // 'c' conexión, 'p' palabra. Mariposa a la izquierda; la línea sigue y escribe «ada» a la derecha.
  const T = [170, 236];   // talle: raíz de las alas y cruce en X
  // Ala: un óvalo alto inclinado hacia afuera que termina en espiral (dos vueltas hacia adentro).
  function ala(s) {
    // Óvalo inclinado hacia afuera; el trazo sale del talle, sube por el borde interior, rodea por
    // afuera y da una segunda vuelta más chica hacia adentro (como los anillos de Lorenz), y vuelve al talle.
    const cx = T[0] + s * 74, cy = T[1] - 78, a = 60, b = 84, incl = s * .5;
    const punto = (th, r) => {
      const ex = a * r * Math.cos(th), ey = b * r * Math.sin(th);
      return [cx + ex * Math.cos(incl) - ey * Math.sin(incl), cy + ex * Math.sin(incl) + ey * Math.cos(incl)];
    };
    // ángulo del óvalo más cercano al talle: ahí nace y muere el ala
    let ini = 0, mejor = 1e9;
    for (let k = 0; k < 360; k++) { const th = k / 360 * Math.PI * 2, [x, y] = punto(th, 1), d = Math.hypot(x - T[0], y - T[1]); if (d < mejor) { mejor = d; ini = th; } }
    const pts = [], n = 300, vueltas = 2;
    for (let i = 0; i <= n; i++) {
      const u = i / n, th = ini - s * u * vueltas * Math.PI * 2;      // derecha: sube por adentro (antihorario en pantalla)
      const r = 1 - .42 * suave(Math.max(0, (u - .35) / .65));        // primera vuelta grande, la segunda se cierra
      pts.push(punto(th, r));
    }
    return pts.map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  }
  // La palabra: «ada» manuscrita, trasladada a la derecha de la mariposa.
  const mover = (d, dx, dy) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${(+x + dx).toFixed(1)} ${(+y + dy).toFixed(1)}`);
  const PALABRA = mover('C 206 426, 160 432, 151 470 C 142 510, 176 530, 201 515 C 221 503, 232 472, 235 441 ' +
    'C 234 480, 231 514, 246 522 C 266 528, 302 472, 337 447 ' +
    'C 311 430, 269 440, 263 478 C 257 512, 291 530, 316 513 C 338 498, 351 472, 353 446 ' +
    'C 354 402, 355 362, 357 330 C 358 362, 354 470, 354 504 C 353 520, 363 525, 376 518 ' +
    'C 396 505, 421 466, 451 447 C 426 430, 384 440, 378 478 C 372 512, 406 530, 431 515 ' +
    'C 451 503, 460 472, 462 441 C 461 480, 459 515, 475 522 C 490 527, 505 520, 516 510', 176, -232);
  const PARTES = [
    ['b', `M ${T[0] - 2} 318 C ${T[0] - 1} 290, ${T[0]} 262, ${T[0]} ${T[1]}`],
    ['d', ala(1)],
    ['c', `L ${T[0]} ${T[1]}`],
    ['i', ala(-1)],
    ['c', `L ${T[0]} ${T[1]} C ${T[0] + 2} 270, ${T[0] + 4} 300, 196 316 C 250 330, 300 236, 352 200 C 378 184, 400 194, 408 214`],
    ['p', PALABRA],
  ];

  // Muestreo con el motor de SVG del navegador: puntos a distancia pareja a lo largo del trazo.
  let PUNTOS = null, LARGO = null, TOTAL = 0;
  function preparar() {
    if (PUNTOS) return;
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), camino = document.createElementNS(ns, 'path');
    svg.appendChild(camino); svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; document.body.appendChild(svg);
    let d = '', cortes = [];
    for (const [et, tramo] of PARTES) { d += (d ? ' ' : '') + tramo; camino.setAttribute('d', d); cortes.push([camino.getTotalLength(), et]); }
    TOTAL = camino.getTotalLength();
    PUNTOS = []; LARGO = [];
    const N = 1400;
    for (let i = 0; i <= N; i++) {
      const l = TOTAL * i / N, q = camino.getPointAtLength(l);
      PUNTOS.push([q.x, q.y, cortes.find(([fin]) => l <= fin + .01)[1]]); LARGO.push(l);
    }
    svg.remove();
  }

  window.hada = function (canvas, { alto = 200, palabra = true, grosor = null } = {}) {
    preparar();
    // Encuadre: con palabra, todo; sin palabra (ícono), solo la mariposa.
    const sel = palabra ? PUNTOS : PUNTOS.filter((p) => 'dib'.includes(p[2]));
    let x0 = Math.min(...sel.map((p) => p[0])), x1 = Math.max(...sel.map((p) => p[0]));
    let y0 = Math.min(...sel.map((p) => p[1])), y1 = Math.max(...sel.map((p) => p[1]));
    const m = 26; x0 -= m; x1 += m; y0 -= m + 60; y1 += m;
    const dpr = Math.min(3, devicePixelRatio || 1);
    const ancho = alto * (x1 - x0) / (y1 - y0);
    canvas.width = Math.round(ancho * dpr); canvas.height = Math.round(alto * dpr);
    canvas.style.width = `${ancho}px`; canvas.style.height = `${alto}px`;
    const g = canvas.getContext('2d');
    const E = canvas.height / (y1 - y0);
    const X = (x) => (x - x0) * E, Y = (y) => (y - y0) * E;
    const pluma = (grosor ?? Math.max(1.1, alto / 78)) * dpr;
    const chico = alto < 64;
    let modo = 'quieta', energia = 0, t = 0, fase = 0, dibujo = chico ? 1 : 0, vivo = true, ult = performance.now();

    function cuadro(ahora) {
      if (!vivo) return;
      const dt = Math.min(64, ahora - ult) / 1000; ult = ahora;
      const quieto = reducido.matches;
      if (!quieto) t += dt; else dibujo = 1;
      energia += ((modo === 'trabajando' ? 1 : 0) - energia) * Math.min(1, dt * 1.1);
      // La pluma escribe en ~4,5 s, más lenta al empezar y al terminar.
      if (dibujo < 1) dibujo = Math.min(1, dibujo + dt / 4.6);
      const avance = suave(dibujo) * TOTAL;

      // Aleteo: entra suave cuando la mariposa terminó. Cada ala gira sobre el talle (abre y cierra una V),
      // con la punta atrasada y un leve escorzo al subir. Continuo y lento, sin pausas.
      const listo = suave((dibujo - .55) / .25);
      const frec = .7 + energia * .45;
      if (!quieto) fase += dt * frec * TAU * listo;
      const amp = quieto ? 0 : (.20 + energia * .07) * listo;
      const mover = ([x, y, et]) => {
        if (et !== 'd' && et !== 'i') return [x, y];
        const s = et === 'd' ? 1 : -1, dx = x - T[0], dy = y - T[1];
        const d = Math.min(1, Math.hypot(dx, dy) / 160);
        const f = Math.sin(fase - d * 1.1);                         // la punta llega después que la base
        const a = -s * amp * (f + .35) * Math.min(1, d * 4);
        const c = Math.cos(a), sn = Math.sin(a);
        const esc = 1 - .16 * Math.max(0, f) * d * listo;            // al subir se ve algo de canto
        return [T[0] + (dx * c - dy * sn) * esc, T[1] + (dx * sn + dy * c)];
      };

      g.clearRect(0, 0, canvas.width, canvas.height);
      g.lineCap = 'round';
      const N = PUNTOS.length;
      const P = PUNTOS.map(mover);
      const NIB = -.75;   // ángulo de la pluma
      let ultimo = 0;
      const trazar = (estilo, factor) => {
        g.strokeStyle = estilo;
        for (let i = 1; i < N; i++) {
          if (!palabra && !'dib'.includes(PUNTOS[i][2])) continue;
          if (LARGO[i] > avance) break;
          const [ax, ay] = P[i - 1], [bx, by] = P[i];
          const th = Math.atan2(by - ay, bx - ax);
          const contraste = .26 + .74 * Math.abs(Math.sin(th - NIB));
          // las puntas del trazo completo se afinan como tinta
          const u = LARGO[i] / TOTAL, puntas = Math.min(1, u / .02, (1 - u) / .03);
          g.lineWidth = Math.max(.7 * dpr, pluma * contraste * (.35 + .65 * puntas) * factor);
          g.beginPath(); g.moveTo(X(ax), Y(ay)); g.lineTo(X(bx), Y(by)); g.stroke();
          ultimo = i;
        }
      };
      if (!chico) { g.save(); g.filter = `blur(${pluma * 1.4}px)`; trazar('rgba(255,255,255,.12)', 1.6); g.restore(); }
      trazar('#fff', 1);
      // Brillo en la punta de la pluma mientras escribe.
      if (dibujo < 1 && ultimo > 0 && !chico) {
        const [hx, hy] = P[ultimo], r = pluma * 3.5;
        const luz = g.createRadialGradient(X(hx), Y(hy), 0, X(hx), Y(hy), r);
        luz.addColorStop(0, 'rgba(255,255,255,.9)'); luz.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = luz; g.beginPath(); g.arc(X(hx), Y(hy), r, 0, TAU); g.fill();
      }
      requestAnimationFrame(cuadro);
    }
    requestAnimationFrame(cuadro);
    return {
      modo(m) { modo = m === 'trabajando' ? 'trabajando' : 'quieta'; },
      parar() { vivo = false; },
    };
  };
})();
