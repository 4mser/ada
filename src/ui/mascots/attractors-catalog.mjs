/* ═══════════════════════════════════════════════════════════════════════════
   NÚCLEO — Sistemas dinámicos disipativos con atractor extraño.

   Todo lo que esta página afirma sobre un sistema se calcula aquí: la
   trayectoria, el espectro de Lyapunov y la dimensión de Kaplan-Yorke. El
   módulo es puro (no toca el DOM) para que `validar.mjs` pueda correr en Node
   exactamente las mismas funciones que corren en pantalla.

   Integrador único: Runge-Kutta clásico de cuarto orden, paso fijo. Para
   sistemas caóticos el paso fijo es preferible al adaptativo — ver la nota de
   Kepler en BN Lab Simulations: el paso variable rompe la comparabilidad entre
   corridas y ensucia la medición de exponentes.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── Integración ──────────────────────────────────────────────────────────── */

/** Un paso de RK4 sobre un campo f(estado, p) → derivada. */
export function rk4(f, s, p, dt) {
  const n = s.length;
  const k1 = f(s, p);
  const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = s[i] + dt / 2 * k1[i];
  const k2 = f(a, p);
  const b = new Float64Array(n); for (let i = 0; i < n; i++) b[i] = s[i] + dt / 2 * k2[i];
  const k3 = f(b, p);
  const c = new Float64Array(n); for (let i = 0; i < n; i++) c[i] = s[i] + dt * k3[i];
  const k4 = f(c, p);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = s[i] + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}

/**
 * Trayectoria de un sistema. Descarta el transitorio: lo que se dibuja es el
 * atractor, no el camino hasta él.
 */
export function trayectoria(sis, o = {}) {
  const dt = o.dt ?? sis.dt;
  const pasos = o.pasos ?? 12000;
  const descarte = o.descarte ?? Math.round(pasos * 0.15);
  let s = Float64Array.from(o.inicio ?? sis.inicio);
  const pts = new Float64Array(pasos * 3);
  for (let i = 0; i < descarte; i++) s = rk4(sis.f, s, sis.p, dt);
  for (let i = 0; i < pasos; i++) {
    s = rk4(sis.f, s, sis.p, dt);
    pts[i * 3] = s[0]; pts[i * 3 + 1] = s[1]; pts[i * 3 + 2] = s[2];
  }
  return pts;
}

/* ── Exponentes de Lyapunov ───────────────────────────────────────────────── */

/* Jacobiano por diferencias centradas: vale para cualquier campo del catálogo
   sin tener que escribir a mano 30 matrices, y el error O(h²) queda muy por
   debajo de la dispersión estadística del propio exponente. */
function jacobiano(f, s, p, h = 1e-6) {
  const n = s.length, J = [];
  for (let i = 0; i < n; i++) J.push(new Float64Array(n));
  const mas = new Float64Array(n), menos = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    mas.set(s); menos.set(s);
    mas[j] += h; menos[j] -= h;
    const fa = f(mas, p), fb = f(menos, p);
    for (let i = 0; i < n; i++) J[i][j] = (fa[i] - fb[i]) / (2 * h);
  }
  return J;
}

/**
 * Espectro de Lyapunov por el método de Benettin: se integra el sistema junto
 * a n vectores tangentes y se re-ortonormaliza (Gram-Schmidt) cada cierto
 * tiempo, acumulando el logaritmo de cuánto se estiró cada dirección.
 *
 * Benettin, Galgani, Giorgilli y Strelcyn (1980), Meccanica 15, 9-30.
 */
export function espectroLyapunov(sis, o = {}) {
  const dt = o.dt ?? Math.min(sis.dt, 0.004);
  const pasos = o.pasos ?? 200000;
  const transitorio = o.transitorio ?? 20000;
  const cada = o.cada ?? 8;
  const inicio = o.inicio ?? sis.inicio;
  const n = inicio.length;

  /* Sistema aumentado: el estado y los n vectores tangentes viajan juntos en
     un mismo vector, integrados por el MISMO RK4. Integrar la parte tangente
     con Euler mientras el estado va en RK4 sesga los exponentes: en el de
     Lorenz daba λ₁ = 1,08 contra 0,9056, y λ₂ no bajaba a cero. */
  const ampliado = (S, p) => {
    const punto = S.subarray(0, n);
    const J = jacobiano(sis.f, punto, p);
    const D = new Float64Array(S.length);
    const d0 = sis.f(punto, p);
    for (let i = 0; i < n; i++) D[i] = d0[i];
    for (let k = 0; k < n; k++) {
      const off = n + k * n;
      for (let i = 0; i < n; i++) {
        let acc = 0;
        for (let j = 0; j < n; j++) acc += J[i][j] * S[off + j];
        D[off + i] = acc;
      }
    }
    return D;
  };

  let s = Float64Array.from(inicio);
  for (let i = 0; i < transitorio; i++) s = rk4(sis.f, s, sis.p, dt);

  let S = new Float64Array(n + n * n);
  S.set(s, 0);
  for (let k = 0; k < n; k++) S[n + k * n + k] = 1;   // base tangente ortonormal

  const suma = new Float64Array(n);
  let tiempo = 0;

  for (let paso = 0; paso < pasos; paso++) {
    S = rk4(ampliado, S, sis.p, dt);
    tiempo += dt;
    if (!Number.isFinite(S[0])) return { exponentes: null, tiempo };

    if ((paso + 1) % cada === 0) {
      /* Gram-Schmidt modificado sobre los n vectores tangentes. */
      for (let k = 0; k < n; k++) {
        const ok = n + k * n;
        for (let j = 0; j < k; j++) {
          const oj = n + j * n;
          let dot = 0; for (let i = 0; i < n; i++) dot += S[ok + i] * S[oj + i];
          for (let i = 0; i < n; i++) S[ok + i] -= dot * S[oj + i];
        }
        let norma = 0; for (let i = 0; i < n; i++) norma += S[ok + i] * S[ok + i];
        norma = Math.sqrt(norma);
        if (!(norma > 0) || !Number.isFinite(norma)) return { exponentes: null, tiempo };
        for (let i = 0; i < n; i++) S[ok + i] /= norma;
        suma[k] += Math.log(norma);
      }
    }
  }
  const exponentes = Array.from(suma, v => v / tiempo);
  return { exponentes, tiempo };
}

/**
 * Dimensión de Kaplan-Yorke: cuántas direcciones hacen falta para que la suma
 * de exponentes deje de ser positiva, más la fracción que alcanza a cubrir la
 * siguiente. Kaplan y Yorke (1979).
 */
export function dimensionKY(exp) {
  const e = [...exp].sort((a, b) => b - a);
  let suma = 0, j = 0;
  while (j < e.length && suma + e[j] >= 0) { suma += e[j]; j++; }
  if (j === 0) return 0;
  if (j >= e.length) return e.length;
  return j + suma / Math.abs(e[j]);
}

/** Divergencia del campo: la tasa a la que se contrae el volumen. */
export function divergencia(sis, s) {
  const p = sis.p, n = s.length, h = 1e-6;
  let div = 0;
  const mas = new Float64Array(n), menos = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    mas.set(s); menos.set(s);
    mas[i] += h; menos[i] -= h;
    div += (sis.f(mas, p)[i] - sis.f(menos, p)[i]) / (2 * h);
  }
  return div;
}

/* ── El catálogo ──────────────────────────────────────────────────────────── */

/* Cada sistema declara:
     clave, nombre, autor, anio  — identidad y crédito
     ecu                          — las tres ecuaciones, como se escriben
     p, inicio, dt                — parámetros, semilla e integración
     f(s,p)                       — el campo vectorial
     familia                      — para agrupar la vitrina
     nota                         — por qué está en el catálogo
     ref                          — la fuente primaria
     lyap                         — λ₁ publicado, cuando existe uno de referencia
   Los valores de `lyap` son los que la validación tiene que reproducir; donde
   no hay una cifra publicada confiable el campo va nulo y sólo se publica lo
   medido, con el método declarado. */

export const SISTEMAS = [
  {
    clave: 'lorenz', nombre: 'Lorenz', autor: 'Edward N. Lorenz', anio: 1963,
    familia: 'atmosfera',
    ecu: ['ẋ = σ (y − x)', 'ẏ = x (ρ − z) − y', 'ż = x y − β z'],
    p: { s: 10, r: 28, b: 8 / 3 }, inicio: [1, 1, 1], dt: 0.006,
    f: (u, p) => Float64Array.of(p.s * (u[1] - u[0]), u[0] * (p.r - u[2]) - u[1], u[0] * u[1] - p.b * u[2]),
    lyap: 0.9056, kydim: 2.062,
    nota: 'Convección de Rayleigh-Bénard truncada a tres modos. El primer atractor extraño que se estudió como tal.',
    ref: 'Lorenz, J. Atmos. Sci. 20, 130 (1963)'
  },
  {
    clave: 'rossler', nombre: 'Rössler', autor: 'Otto E. Rössler', anio: 1976,
    familia: 'minimo',
    ecu: ['ẋ = −y − z', 'ẏ = x + a y', 'ż = b + z (x − c)'],
    p: { a: 0.2, b: 0.2, c: 5.7 }, inicio: [-9, 0, 0], dt: 0.02,
    f: (u, p) => Float64Array.of(-u[1] - u[2], u[0] + p.a * u[1], p.b + u[2] * (u[0] - p.c)),
    lyap: 0.0714, kydim: 2.0132,
    nota: 'Diseñado a mano para ser el sistema caótico más simple posible: una sola no linealidad, el producto z·x.',
    ref: 'Rössler, Phys. Lett. A 57, 397 (1976)'
  },
  {
    clave: 'chen', nombre: 'Chen', autor: 'Guanrong Chen y Tetsushi Ueta', anio: 1999,
    familia: 'generalizada',
    ecu: ['ẋ = a (y − x)', 'ẏ = (c − a) x − x z + c y', 'ż = x y − b z'],
    p: { a: 35, b: 3, c: 28 }, inicio: [-0.1, 0.5, -0.6], dt: 0.002,
    f: (u, p) => Float64Array.of(p.a * (u[1] - u[0]), (p.c - p.a) * u[0] - u[0] * u[2] + p.c * u[1], u[0] * u[1] - p.b * u[2]),
    lyap: null, kydim: null,
    nota: 'Dual del de Lorenz en el sentido de Vaněček-Čelikovský: no es topológicamente equivalente, aunque se le parezca.',
    ref: 'Chen y Ueta, Int. J. Bifurcation Chaos 9, 1465 (1999)'
  },
  {
    clave: 'lu', nombre: 'Lü', autor: 'Jinhu Lü y Guanrong Chen', anio: 2002,
    familia: 'generalizada',
    ecu: ['ẋ = a (y − x)', 'ẏ = −x z + c y', 'ż = x y − b z'],
    p: { a: 36, b: 3, c: 20 }, inicio: [0.1, 0.3, -0.6], dt: 0.002,
    f: (u, p) => Float64Array.of(p.a * (u[1] - u[0]), -u[0] * u[2] + p.c * u[1], u[0] * u[1] - p.b * u[2]),
    lyap: null, kydim: null,
    nota: 'El puente entre Lorenz y Chen: variando un parámetro se recorre la familia entera.',
    ref: 'Lü y Chen, Int. J. Bifurcation Chaos 12, 659 (2002)'
  },
  {
    clave: 'chua', nombre: 'Chua (doble rizo)', autor: 'Leon O. Chua', anio: 1983,
    familia: 'circuito',
    ecu: ['ẋ = α (y − x − g(x))', 'ẏ = x − y + z', 'ż = −β y', 'g(x) = m₁x + ½(m₀−m₁)(|x+1| − |x−1|)'],
    p: { a: 15.6, b: 28, m0: -1.143, m1: -0.714 }, inicio: [0.7, 0, 0], dt: 0.004,
    f: (u, p) => {
      const g = p.m1 * u[0] + 0.5 * (p.m0 - p.m1) * (Math.abs(u[0] + 1) - Math.abs(u[0] - 1));
      return Float64Array.of(p.a * (u[1] - u[0] - g), u[0] - u[1] + u[2], -p.b * u[1]);
    },
    lyap: null, kydim: null,
    nota: 'El único de la lista que existe como objeto físico: un circuito con un resistor no lineal. El caos se mide con osciloscopio.',
    ref: 'Matsumoto, IEEE Trans. Circuits Syst. 31, 1055 (1984)'
  },
  {
    clave: 'thomas', nombre: 'Thomas', autor: 'René Thomas', anio: 1999,
    familia: 'simetrico',
    ecu: ['ẋ = sen y − b x', 'ẏ = sen z − b y', 'ż = sen x − b z'],
    p: { b: 0.208186 }, inicio: [0.1, 0, 0], dt: 0.02,
    f: (u, p) => Float64Array.of(Math.sin(u[1]) - p.b * u[0], Math.sin(u[2]) - p.b * u[1], Math.sin(u[0]) - p.b * u[2]),
    lyap: null, kydim: null,
    nota: 'Cíclicamente simétrico en las tres variables. Con b pequeño la trayectoria camina como un paseo aleatorio determinista.',
    ref: 'Thomas, Int. J. Bifurcation Chaos 9, 1889 (1999)'
  },
  {
    clave: 'halvorsen', nombre: 'Halvorsen', autor: 'Arne Dehli Halvorsen', anio: 1990,
    familia: 'simetrico',
    ecu: ['ẋ = −a x − 4y − 4z − y²', 'ẏ = −a y − 4z − 4x − z²', 'ż = −a z − 4x − 4y − x²'],
    p: { a: 1.4 }, inicio: [-1.48, -1.51, 2.04], dt: 0.005,
    f: (u, p) => Float64Array.of(
      -p.a * u[0] - 4 * u[1] - 4 * u[2] - u[1] * u[1],
      -p.a * u[1] - 4 * u[2] - 4 * u[0] - u[2] * u[2],
      -p.a * u[2] - 4 * u[0] - 4 * u[1] - u[0] * u[0]),
    lyap: null, kydim: null,
    nota: 'Simetría cíclica con no linealidad cuadrática: tres lóbulos que se enroscan uno en otro. Con el valor que suele citarse, a = 1,89, nuestra integración cae en un ciclo límite (λ₂ = −0,36, sin exponente nulo); el catálogo usa a = 1,4, donde el caos es inequívoco.',
    ref: 'Sprott, Chaos and Time-Series Analysis (2003), §4'
  },
  {
    clave: 'aizawa', nombre: 'Aizawa', autor: 'Yoji Aizawa', anio: 1982,
    familia: 'toroidal',
    ecu: ['ẋ = (z − b) x − d y', 'ẏ = d x + (z − b) y', 'ż = c + a z − z³/3 − (x²+y²)(1+e z) + f z x³'],
    p: { a: 0.95, b: 0.7, c: 0.6, d: 3.5, e: 0.25, f: 0.1 }, inicio: [0.1, 0, 0], dt: 0.01,
    f: (u, p) => {
      const r2 = u[0] * u[0] + u[1] * u[1];
      return Float64Array.of(
        (u[2] - p.b) * u[0] - p.d * u[1],
        p.d * u[0] + (u[2] - p.b) * u[1],
        p.c + p.a * u[2] - u[2] * u[2] * u[2] / 3 - r2 * (1 + p.e * u[2]) + p.f * u[2] * u[0] * u[0] * u[0]);
    },
    lyap: null, kydim: null,
    nota: 'Un toro que se rompe: la trayectoria envuelve un eje y se derrama por los polos.',
    ref: 'Aizawa y Uezu, Prog. Theor. Phys. 68, 1543 (1982)'
  },
  {
    clave: 'dadras', nombre: 'Dadras', autor: 'Sara Dadras y Hamid Reza Momeni', anio: 2009,
    familia: 'multirizo',
    ecu: ['ẋ = y − a x + b y z', 'ẏ = c y − x z + z', 'ż = d x y − e z'],
    p: { a: 3, b: 2.7, c: 1.7, d: 2, e: 9 }, inicio: [1.1, 2.1, -2], dt: 0.006,
    f: (u, p) => Float64Array.of(
      u[1] - p.a * u[0] + p.b * u[1] * u[2],
      p.c * u[1] - u[0] * u[2] + u[2],
      p.d * u[0] * u[1] - p.e * u[2]),
    lyap: null, kydim: null,
    nota: 'Tres alas: la órbita salta entre lóbulos sin periodo, y el salto es lo que se usa como fuente de aleatoriedad.',
    ref: 'Dadras y Momeni, Phys. Lett. A 373, 3637 (2009)'
  },
  {
    clave: 'chenlee', nombre: 'Chen-Lee', autor: 'Hsien-Keng Chen y Ching-I Lee', anio: 2004,
    familia: 'giroscopio',
    ecu: ['ẋ = a x − y z', 'ẏ = b y + x z', 'ż = c z + x y / 3'],
    p: { a: 5, b: -10, c: -0.38 }, inicio: [1, 1, 1], dt: 0.004,
    f: (u, p) => Float64Array.of(
      p.a * u[0] - u[1] * u[2],
      p.b * u[1] + u[0] * u[2],
      p.c * u[2] + u[0] * u[1] / 3),
    lyap: null, kydim: null,
    nota: 'Sale de las ecuaciones de Euler de un cuerpo rígido con fricción y torque: un giroscopio que nunca repite su tumbo.',
    ref: 'Chen y Lee, Chaos Solitons Fractals 21, 957 (2004)'
  },
  {
    clave: 'burkeshaw', nombre: 'Burke-Shaw', autor: 'Bill Burke y Robert Shaw', anio: 1981,
    familia: 'simetrico',
    ecu: ['ẋ = −s (x + y)', 'ẏ = −y − s x z', 'ż = s x y + v'],
    p: { s: 10, v: 4.272 }, inicio: [0.6, 0, 0], dt: 0.004,
    f: (u, p) => Float64Array.of(
      -p.s * (u[0] + u[1]),
      -u[1] - p.s * u[0] * u[2],
      p.s * u[0] * u[1] + p.v),
    lyap: null, kydim: null,
    nota: 'Variante del de Lorenz con simetría de rotación: dos espirales enlazadas como los hilos de una cuerda.',
    ref: 'Shaw, Z. Naturforsch. A 36, 80 (1981)'
  },
  {
    clave: 'sprottb', nombre: 'Sprott B', autor: 'Julien C. Sprott', anio: 1994,
    familia: 'minimo',
    ecu: ['ẋ = y z', 'ẏ = x − y', 'ż = 1 − x y'],
    p: {}, inicio: [0.1, 0, 0], dt: 0.01,
    f: (u) => Float64Array.of(u[1] * u[2], u[0] - u[1], 1 - u[0] * u[1]),
    lyap: null, kydim: null,
    nota: 'De la búsqueda sistemática de Sprott: barrió los sistemas cuadráticos más simples y encontró diecinueve con caos.',
    ref: 'Sprott, Phys. Rev. E 50, R647 (1994)'
  },
  {
    clave: 'sprottlinzf', nombre: 'Sprott-Linz F', autor: 'Sprott y Linz', anio: 2000,
    familia: 'minimo',
    ecu: ['ẋ = y + z', 'ẏ = −x + a y', 'ż = x² − z'],
    p: { a: 0.5 }, inicio: [0.1, 0, 0], dt: 0.01,
    f: (u, p) => Float64Array.of(u[1] + u[2], -u[0] + p.a * u[1], u[0] * u[0] - u[2]),
    lyap: null, kydim: null,
    nota: 'Cinco términos y una sola no linealidad: de los sistemas caóticos algebraicamente más pobres que se conocen.',
    ref: 'Sprott y Linz, Int. J. Chaos Theory Appl. 5, 3 (2000)'
  },
  {
    clave: 'rikitake', nombre: 'Rikitake', autor: 'Tsuneji Rikitake', anio: 1958,
    familia: 'geofisica',
    ecu: ['ẋ = −μ x + z y', 'ẏ = −μ y + x (z − a)', 'ż = 1 − x y'],
    p: { mu: 1, a: 5 }, inicio: [0.1, 0, 0], dt: 0.006,
    f: (u, p) => Float64Array.of(
      -p.mu * u[0] + u[2] * u[1],
      -p.mu * u[1] + u[0] * (u[2] - p.a),
      1 - u[0] * u[1]),
    lyap: null, kydim: null,
    nota: 'Dos dinamos acopladas como modelo del campo magnético terrestre: las inversiones de polaridad aparecen solas.',
    ref: 'Rikitake, Proc. Camb. Phil. Soc. 54, 89 (1958)'
  },
  {
    clave: 'lorenz84', nombre: 'Lorenz-84', autor: 'Edward N. Lorenz', anio: 1984,
    familia: 'atmosfera',
    ecu: ['ẋ = −y² − z² − a x + a F', 'ẏ = x y − b x z − y + G', 'ż = b x y + x z − z'],
    p: { a: 0.25, b: 4, F: 8, G: 1 }, inicio: [0.1, 0, 0], dt: 0.01,
    f: (u, p) => Float64Array.of(
      -u[1] * u[1] - u[2] * u[2] - p.a * u[0] + p.a * p.F,
      u[0] * u[1] - p.b * u[0] * u[2] - u[1] + p.G,
      p.b * u[0] * u[1] + u[0] * u[2] - u[2]),
    lyap: null, kydim: null,
    nota: 'Circulación general de la atmósfera a escala de hemisferio: el chorro polar y las ondas que lo deforman.',
    ref: 'Lorenz, Tellus A 36, 98 (1984)'
  },
  {
    clave: 'rabinovich', nombre: 'Rabinovich-Fabrikant', autor: 'Mikhail Rabinovich y Anatoly Fabrikant', anio: 1979,
    familia: 'ondas',
    ecu: ['ẋ = y (z − 1 + x²) + γ x', 'ẏ = x (3z + 1 − x²) + γ y', 'ż = −2z (α + x y)'],
    p: { a: 1.1, g: 0.87 }, inicio: [-1, 0, 0.5], dt: 0.003,
    f: (u, p) => Float64Array.of(
      u[1] * (u[2] - 1 + u[0] * u[0]) + p.g * u[0],
      u[0] * (3 * u[2] + 1 - u[0] * u[0]) + p.g * u[1],
      -2 * u[2] * (p.a + u[0] * u[1])),
    lyap: null, kydim: null,
    nota: 'Modulación de ondas en un medio no lineal. Numéricamente el más duro del catálogo: exige paso corto o se va al infinito.',
    ref: 'Rabinovich y Fabrikant, Sov. Phys. JETP 50, 311 (1979)'
  },
  {
    clave: 'shimizu', nombre: 'Shimizu-Morioka', autor: 'Tsutomu Shimizu y Nobuo Morioka', anio: 1980,
    familia: 'atmosfera',
    ecu: ['ẋ = y', 'ẏ = x (1 − z) − a y', 'ż = x² − b z'],
    p: { a: 0.75, b: 0.45 }, inicio: [0.1, 0, 0], dt: 0.006,
    f: (u, p) => Float64Array.of(u[1], u[0] * (1 - u[2]) - p.a * u[1], u[0] * u[0] - p.b * u[2]),
    lyap: null, kydim: null,
    nota: 'Forma normal del de Lorenz cerca de su bifurcación: el mismo objeto visto con lupa.',
    ref: 'Shimizu y Morioka, Phys. Lett. A 76, 201 (1980)'
  },
  {
    clave: 'newtonleipnik', nombre: 'Newton-Leipnik', autor: 'Richard Leipnik y T. Newton', anio: 1981,
    familia: 'giroscopio',
    ecu: ['ẋ = −a x + y + 10 y z', 'ẏ = −x − 0,4 y + 5 x z', 'ż = b z − 5 x y'],
    p: { a: 0.4, b: 0.175 }, inicio: [0.349, 0, -0.16], dt: 0.006,
    f: (u, p) => Float64Array.of(
      -p.a * u[0] + u[1] + 10 * u[1] * u[2],
      -u[0] - 0.4 * u[1] + 5 * u[0] * u[2],
      p.b * u[2] - 5 * u[0] * u[1]),
    lyap: null, kydim: null,
    nota: 'Ecuaciones de un cuerpo rígido con realimentación lineal. Tiene dos atractores coexistiendo: dónde termina depende de dónde empieza.',
    ref: 'Leipnik y Newton, Phys. Lett. A 86, 63 (1981)'
  },
  {
    clave: 'bouali', nombre: 'Bouali', autor: 'Safieddine Bouali', anio: 2012,
    familia: 'economia',
    ecu: ['ẋ = x (4 − y) + α z', 'ẏ = −y (1 − x²)', 'ż = −x (1,5 − β z) − 0,05 z'],
    p: { a: 0.3, b: 1 }, inicio: [1, 0.1, 0.1], dt: 0.01,
    f: (u, p) => Float64Array.of(
      u[0] * (4 - u[1]) + p.a * u[2],
      -u[1] * (1 - u[0] * u[0]),
      -u[0] * (1.5 - p.b * u[2]) - 0.05 * u[2]),
    lyap: null, kydim: null,
    nota: 'Nació como modelo de mercado con inversión y especulación; la dinámica es interesante aunque la lectura económica sea discutible.',
    ref: 'Bouali, arXiv:1206.0367 (2012)'
  },
  {
    clave: 'arneodo', nombre: 'Arnéodo', autor: 'Alain Arnéodo, Pierre Coullet y Charles Tresser', anio: 1981,
    familia: 'minimo',
    ecu: ['ẋ = y', 'ẏ = z', 'ż = −a x − b y − z + c x³'],
    p: { a: -5.5, b: 3.5, c: -1 }, inicio: [0.1, 0, 0], dt: 0.01,
    f: (u, p) => Float64Array.of(u[1], u[2], -p.a * u[0] - p.b * u[1] - u[2] + p.c * u[0] * u[0] * u[0]),
    lyap: null, kydim: null,
    nota: 'Un oscilador de tercer orden: la forma más limpia de ver la cascada de duplicación de periodo en tiempo continuo.',
    ref: 'Arnéodo, Coullet y Tresser, Commun. Math. Phys. 79, 573 (1981)'
  },
  {
    clave: 'sakarya', nombre: 'Sakarya', autor: 'Yılmaz Uyaroğlu y colaboradores', anio: 2010,
    familia: 'multirizo',
    ecu: ['ẋ = −x + y + y z', 'ẏ = −x − y + a x z', 'ż = z − b x y'],
    p: { a: 0.4, b: 0.3 }, inicio: [1, -1, 1], dt: 0.006,
    f: (u, p) => Float64Array.of(
      -u[0] + u[1] + u[1] * u[2],
      -u[0] - u[1] + p.a * u[0] * u[2],
      u[2] - p.b * u[0] * u[1]),
    lyap: null, kydim: null,
    nota: 'Estructura de mariposa con dos alas desiguales; se usa como banco de pruebas de esquemas de sincronización.',
    ref: 'Uyaroğlu y Pehlivan, Comput. Electr. Eng. 36, 1093 (2010)'
  },
  {
    clave: 'qi', nombre: 'Qi (cuatro alas)', autor: 'Guoyuan Qi y colaboradores', anio: 2005,
    familia: 'multirizo',
    ecu: ['ẋ = a (y − x) + y z', 'ẏ = c x + d y − x z', 'ż = −b z + x y'],
    p: { a: 14, b: 43, c: -1, d: 16 }, inicio: [1, 1, 1], dt: 0.002,
    f: (u, p) => Float64Array.of(
      p.a * (u[1] - u[0]) + u[1] * u[2],
      p.c * u[0] + p.d * u[1] - u[0] * u[2],
      -p.b * u[2] + u[0] * u[1]),
    lyap: null, kydim: null,
    nota: 'Cuatro alas en un solo sistema tridimensional: la órbita recorre cuatro lóbulos en vez de dos, con el mayor exponente del catálogo.',
    ref: 'Qi, Chen, Du, Chen y Chen, Physica A 352, 295 (2005)'
  },
  {
    clave: 'nosehoover', nombre: 'Nosé-Hoover', autor: 'Shūichi Nosé y William G. Hoover', anio: 1985,
    familia: 'conservativo',
    ecu: ['ẋ = y', 'ẏ = −x + y z', 'ż = a − y²'],
    p: { a: 1 }, inicio: [0, 5, 0], dt: 0.01,
    f: (u, p) => Float64Array.of(u[1], -u[0] + u[1] * u[2], p.a - u[1] * u[1]),
    lyap: null, kydim: null,
    nota: 'El contraejemplo del catálogo: conserva el volumen, así que su caos NO es un atractor sino un mar donde flotan islas regulares.',
    ref: 'Hoover, Phys. Rev. E 51, 759 (1995)'
  }
];

/** Acceso por clave. */
export const PORCLAVE = Object.fromEntries(SISTEMAS.map(s => [s.clave, s]));

/* ── Mapas discretos ──────────────────────────────────────────────────────── */

/* No son flujos: iteran. Van aparte porque su atractor se dibuja punto a punto
   y no tiene sentido integrarlos. */
export const MAPAS = {
  /** Hénon (1976): el atractor extraño más estudiado de los mapas del plano. */
  henon(n, a = 1.4, b = 0.3, x = 0, y = 0) {
    const pts = new Float64Array(n * 2);
    for (let i = 0; i < 200; i++) { const t = 1 - a * x * x + y; y = b * x; x = t; }
    for (let i = 0; i < n; i++) {
      const t = 1 - a * x * x + y; y = b * x; x = t;
      pts[i * 2] = x; pts[i * 2 + 1] = y;
    }
    return pts;
  },
  /** Ikeda (1979): dinámica de un láser en cavidad de anillo. */
  ikeda(n, u = 0.918, x = 0.1, y = 0.1) {
    const pts = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      const t = 0.4 - 6 / (1 + x * x + y * y);
      const nx = 1 + u * (x * Math.cos(t) - y * Math.sin(t));
      const ny = u * (x * Math.sin(t) + y * Math.cos(t));
      x = nx; y = ny;
      pts[i * 2] = x; pts[i * 2 + 1] = y;
    }
    return pts;
  }
};

/** Diagrama de bifurcación del mapa logístico: la ruta al caos, iterada. */
export function bifurcacionLogistica(rMin, rMax, cols, porR = 120, descarte = 400) {
  const salida = [];
  for (let c = 0; c < cols; c++) {
    const r = rMin + (rMax - rMin) * (c / (cols - 1));
    let x = 0.5;
    for (let i = 0; i < descarte; i++) x = r * x * (1 - x);
    const ys = new Float64Array(porR);
    for (let i = 0; i < porR; i++) { x = r * x * (1 - x); ys[i] = x; }
    salida.push({ r, ys });
  }
  return salida;
}

/* Expuesto para la validación en el navegador y para las simulaciones de la
   página, que son script clásico y no pueden importar. */
if (typeof globalThis !== 'undefined') globalThis.__ATRACTORES = { SISTEMAS, PORCLAVE, rk4, trayectoria, espectroLyapunov, dimensionKY, divergencia, MAPAS, bifurcacionLogistica };
