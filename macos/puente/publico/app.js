// ADA en el celular · «Mando».
// Cada sesión es una unidad con el color de su proyecto, su mascota, su estado y su pantalla viva.
// Terminal ajustada al ancho del celular, respuestas rápidas, reordenar arrastrando, abrir en cualquier carpeta.
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const W = () => window.SimpleWebAuthnBrowser;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#9aa0ad');
const guardado = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const E = {
  proyectos: [], ajustes: { permisos: 'auto', modo: 'cuadricula' }, sesiones: [], vistazos: {}, bandeja: [], actividad: [],
  ada: false, ws: null, viendo: null, pantallas: new Map(), hist: new Map(), pagina: 'mando', yo: {}, reintento: 800,
  vistos: new Set(guardado('ada-vistos', [])), actividadVista: guardado('ada-actividad-vista', 0),
  
  vista: guardado('ada-vista2', 'tarjetas'), letra: guardado('ada-letra', 12), exacto: guardado('ada-exacto', false),
};

// ── utilidades ─────────────────────────────────────────────────────────────────────────────
async function api(ruta, cuerpo) {
  const r = await fetch(ruta, cuerpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || `Error ${r.status}`); e.status = r.status; throw e; }
  return d;
}
let tTostada;
function tostada(t) { const el = $('#tostada'); el.textContent = t; el.classList.add('ver'); clearTimeout(tTostada); tTostada = setTimeout(() => el.classList.remove('ver'), 2600); }
const vibrar = (ms = 8) => navigator.vibrate?.(ms);
function hace(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 45) return 'recién'; if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`; return `hace ${Math.round(s / 86400)} d`;
}
const peso = (b) => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`;
const ext = (n) => (n.match(/\.([a-z0-9]{1,5})$/i)?.[1] || 'archivo').toLowerCase();
const tipoArchivo = (n) => /^(png|jpe?g|gif|webp)$/.test(ext(n)) ? 'imagen' : /^(mp4|mov|webm)$/.test(ext(n)) ? 'video' : /^(mp3|m4a|wav|ogg|aac)$/.test(ext(n)) ? 'audio' : ext(n) === 'pdf' ? 'pdf'
  : /^(txt|md|json|csv|log|py|js|ts|swift|html|css)$/.test(ext(n)) ? 'texto' : 'otro';

function mascota(p, estado) {
  if (!p?.emblema) return '/icono-192.png';
  const e = p.emblema, logo = e.startsWith('logo:') ? e.slice(5) : '';
  const q = new URLSearchParams({ tipo: logo ? 'logo' : e, color: (p.color || '').replace('#', ''), clip: estado === 'trabajando' || estado === 'durmiendo' ? estado : 'esperando' });
  if (logo) q.set('logo', logo);
  return `/api/mascota?${q}`;
}
function mascotaViva(p, estado) {
  if (!p?.emblema) return '';
  const e = p.emblema, logo = e.startsWith('logo:') ? e.slice(5).replace(/[^a-z0-9_.-]/gi, '').replace(/\./g, '_') : '';
  const clave = `${logo ? 'logo' : e}-${(p.color || '').replace('#', '').toUpperCase()}${logo ? `-${logo}` : ''}`;
  const clip = estado === 'trabajando' || estado === 'durmiendo' ? estado : 'esperando';
  return `/mascotas/${clave}-${clip}.webp`;
}
// Si un clip no existe (los logos solo tienen «esperando»), se prueba el de espera y luego la portada.
document.addEventListener('error', (ev) => {
  const im = ev.target; if (!(im instanceof HTMLImageElement) || !im.dataset.respaldo) return;
  const r = im.dataset.respaldo.split('|'); im.dataset.respaldo = r.slice(1).join('|'); im.src = r[0];
}, true);
function imgMascota(p, estado, clase = 'em') {
  const fija = mascota(p, estado), viva = mascotaViva(p, estado);
  if (!viva) return `<img class="${clase}" src="${esc(fija)}" alt="" decoding="async">`;
  const espera = viva.replace(/-(trabajando|durmiendo)\.webp$/, '-esperando.webp');
  return `<img class="${clase}" src="${esc(viva)}" data-respaldo="${esc([espera !== viva ? espera : '', fija].filter(Boolean).join('|'))}" alt="" decoding="async">`;
}
const ESTADO = { trabajando: 'Trabajando', esperando: 'Tu turno', durmiendo: 'Durmiendo', terminal: 'Terminal' };
function detalle(s) {
  const t = hace(s.desde);
  if (s.estado === 'trabajando') return `Trabajando · ${t.replace('hace ', '')}`;
  if (s.estado === 'esperando') return `Espera tu respuesta · ${t}`;
  if (s.estado === 'durmiendo') return `Sin actividad · ${t}`;
  return `${s.propia ? 'Ventana de ADA' : 'Terminal.app'} · ${t}`;
}
const proyectoDe = (id) => E.proyectos.find((p) => p.id === id);
// Proyecto de una carpeta: el de ruta más larga que la contiene (la casa no cuenta).
function proyectoDeCarpeta(ruta) {
  let mejor = null;
  for (const p of E.proyectos) {
    const c = (p.carpeta || '').replace(/\/$/, '');
    if (!c || c === '~') continue;
    if ((ruta === c || ruta.startsWith(c + '/')) && (!mejor || c.length > mejor.carpeta.length)) mejor = p;
  }
  return mejor;
}
const ICO = {
  agarre: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4" class="lleno"/><circle cx="15" cy="6" r="1.4" class="lleno"/><circle cx="9" cy="12" r="1.4" class="lleno"/><circle cx="15" cy="12" r="1.4" class="lleno"/><circle cx="9" cy="18" r="1.4" class="lleno"/><circle cx="15" cy="18" r="1.4" class="lleno"/></svg>',
  movil: '<svg class="movil" viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/></svg>',
  carpeta: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  reloj: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  flecha: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  aqui: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  terminal: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15h4.5"/></svg>',
  mac: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg>',
  mover: '<svg viewBox="0 0 24 24"><path d="M4 7h11m0 0-3-3m3 3-3 3M20 17H9m0 0 3-3m-3 3 3 3"/></svg>',
  cerrar: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  tarjetas: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/>',
  mosaico: '<rect x="3.5" y="4" width="7" height="7" rx="2"/><rect x="13.5" y="4" width="7" height="7" rx="2"/><rect x="3.5" y="14" width="7" height="6" rx="2"/><rect x="13.5" y="14" width="7" height="6" rx="2"/>',
  proyectos: '<path d="M4 6h4M4 12h4M4 18h4"/><rect x="10.5" y="4" width="10" height="4" rx="1.5"/><rect x="10.5" y="10" width="10" height="4" rx="1.5"/><rect x="10.5" y="16" width="10" height="4" rx="1.5"/>',
};

// ── núcleo de la entrada: el atractor de Lorenz en los colores de ADA ─────────────────────
function atractor() {
  const c = $('#atractor'), g = c.getContext('2d');
  let x = .1, y = 0, z = 0; const pts = [];
  const paso = () => { const dt = .006, dx = 10 * (y - x), dy = x * (28 - z) - y, dz = x * y - 8 / 3 * z; x += dx * dt; y += dy * dt; z += dz * dt; };
  for (let i = 0; i < 3000; i++) paso();
  const col = ['111,239,210', '143,216,245', '169,188,247', '203,170,242', '242,165,206'];
  let t = 0;
  (function cuadro() {
    if (!$('#entrada').hidden) {
      for (let i = 0; i < 3; i++) { paso(); pts.push([x, z]); if (pts.length > 1000) pts.shift(); }
      t += 1 / 60; const cg = Math.cos(t * .22);
      g.clearRect(0, 0, 560, 560); g.lineWidth = 2.4; g.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        const k = i / pts.length; g.strokeStyle = `rgba(${col[Math.min(4, Math.floor(k * 5))]},${k * .92})`;
        g.beginPath(); g.moveTo(280 + pts[i - 1][0] * 9.6 * cg, 510 - pts[i - 1][1] * 8.6); g.lineTo(280 + pts[i][0] * 9.6 * cg, 510 - pts[i][1] * 8.6); g.stroke();
      }
    }
    requestAnimationFrame(cuadro);
  })();
}

// ── entrada ────────────────────────────────────────────────────────────────────────────────
const tokenVinculo = location.pathname === '/vincular' ? location.hash.slice(1) : '';
function mostrarEntrada() {
  $('#app').hidden = true; $('#entrada').hidden = false;
  if (tokenVinculo) {
    $('#entrada-texto').textContent = 'Vincula este celular con tu Mac. Lo confirmas con tu huella y luego aceptas en el Mac.';
    $('#nombre-caja').hidden = false; $('#entrar').textContent = 'Vincular con huella';
  }
}
$('#entrar').onclick = async () => {
  const b = $('#entrar'); b.disabled = true; $('#entrada-error').textContent = ''; vibrar();
  try {
    if (!W()?.browserSupportsWebAuthn()) throw new Error('Este navegador no soporta passkeys. Usa Chrome.');
    if (tokenVinculo) {
      const op = await api('/api/vincular/opciones', { token: tokenVinculo });
      const respuesta = await W().startRegistration({ optionsJSON: op });
      $('#entrada-error').textContent = 'Acepta en tu Mac…';
      await api('/api/vincular/verificar', { respuesta, nombre: $('#nombre').value });
      history.replaceState(null, '', '/');
    } else {
      const op = await api('/api/entrar/opciones', {});
      const respuesta = await W().startAuthentication({ optionsJSON: op });
      await api('/api/entrar/verificar', { respuesta });
    }
    $('#entrada-error').textContent = '';
    await entrar();
  } catch (e) {
    $('#entrada-error').textContent = e.name === 'NotAllowedError' ? 'Cancelado.' : e.message;
  } finally { b.disabled = false; }
};

async function entrar() {
  E.yo = await api('/api/yo');
  $('#entrada').hidden = true; $('#app').hidden = false;
  conectar();
  pintarAjustes();
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('archivo')) { ir('archivos'); E.abrirArchivo = h.get('archivo'); }
  else if (h.get('s')) E.abrirAlLlegar = h.get('s');
  history.replaceState({ pagina: E.pagina }, '', '/');
}

async function iniciar() {
  atractor();
  if ('serviceWorker' in navigator) {
    // Versión nueva publicada: se recarga sola una vez (si no, quedaría la vieja hasta la próxima apertura).
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !E.recargando) { E.recargando = true; location.reload(); } });
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  try { await entrar(); } catch { mostrarEntrada(); }
}

// ── conexión en vivo (se recupera sola) ────────────────────────────────────────────────────
function conectar() {
  if (E.ws && E.ws.readyState <= 1) return;
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/vivo`);
  E.ws = ws;
  ws.onopen = () => { E.reintento = 800; if (E.viendo) pedirVer(); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    switch (m.t) {
      case 'hola':
        E.ada = m.ada; E.sesiones = m.sesiones || []; E.proyectos = m.proyectos || []; E.ajustes = m.ajustes || E.ajustes;
        E.vistazos = m.vistazos || {}; E.bandeja = m.bandeja || []; E.actividad = m.actividad || []; todo(); break;
      case 'proyectos': E.proyectos = m.lista || []; if (m.ajustes) E.ajustes = m.ajustes; pintarMando(); pintarAjustes(); break;
      case 'abierta':
        if (m.pedido && m.pedido === E.pedido) {
          E.pedido = null;
          if (m.error) { tostada(m.error); actualizarBotonNueva(); break; }
          cerrarHojas(false); E.reusarEntrada = true; E.abrirAlLlegar = m.id; llegar();
        }
        break;
      case 'ada': E.ada = m.conectada; pintarEstado(); break;
      case 'sesiones':
        E.sesiones = m.lista || []; E.ada = true; pintarMando(); pintarEstado();
        if (E.viendo) { if (!E.sesiones.some((s) => s.id === E.viendo)) { tostada('La sesión se cerró'); cerrarSesion(); } else pintarCabeceraTerminal(); }
        llegar(); break;
      case 'vistazos': E.vistazos = m.mapa || {}; pintarVistazos(); break;
      case 'bandeja': E.bandeja = m.lista; pintarArchivos(); pintarGlobos(); break;
      case 'actividad': E.actividad.unshift(m.item); E.actividad = E.actividad.slice(0, 150); pintarActividad(); break;
      case 'pantalla': E.pantallas.set(m.id, m); if (m.id === E.viendo) pintarPantalla(m); break;
      case 'historia': recibirHistoria(m); break;
    }
  };
  ws.onclose = async () => {
    E.ada = false; pintarEstado();
    const r = await fetch('/api/yo').catch(() => null);
    if (r && r.status === 401) return mostrarEntrada();          // venció la sesión: pedir huella
    setTimeout(conectar, E.reintento); E.reintento = Math.min(10000, E.reintento * 1.7);
  };
}
const enviar = (m) => { if (E.ws?.readyState === 1) { E.ws.send(JSON.stringify(m)); return true; } tostada('Sin conexión con el Mac'); return false; };
document.addEventListener('visibilitychange', () => { if (!document.hidden) conectar(); });
window.addEventListener('online', conectar);

function todo() { pintarEstado(); pintarMando(); pintarArchivos(); pintarActividad(); pintarAjustes(); llegar(); }
function llegar() {
  if (E.abrirAlLlegar && E.sesiones.some((s) => s.id === E.abrirAlLlegar)) { const id = E.abrirAlLlegar; E.abrirAlLlegar = null; abrirSesion(id); }
  if (E.abrirArchivo && E.bandeja.some((a) => a.id === E.abrirArchivo)) { abrirArchivo(E.abrirArchivo); E.abrirArchivo = null; }
}

// ── navegación ─────────────────────────────────────────────────────────────────────────────
function ir(p, empujar = true) {
  if (E.pagina === p) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  E.pagina = p;
  for (const s of $$('.pagina')) s.hidden = s.dataset.pagina !== p;
  for (const b of $$('#tabs button')) b.classList.toggle('activa', b.dataset.ir === p);
  window.scrollTo(0, 0);
  if (p === 'actividad') { E.actividadVista = Date.now(); guardar('ada-actividad-vista', E.actividadVista); }
  pintarGlobos();
  if (empujar) history.pushState({ pagina: p }, '', '/');
}
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; vibrar(6); if (b.dataset.accion === 'nueva') return abrirLanzador(); ir(b.dataset.ir); };
window.onpopstate = () => {
  if (!$('#cajon').hidden || !$('#acciones').hidden) return cerrarHojas(false);
  if (!$('#visor').hidden) return cerrarVisor(false);
  if (E.viendo) return cerrarSesion(false);
  if (E.pagina !== 'mando') ir('mando', false);
};

// ── estado general ─────────────────────────────────────────────────────────────────────────
function pintarEstado() {
  $('#pulso').classList.toggle('vivo', E.ada);
  $('#estado-mac span').textContent = E.ada ? 'Mac en línea' : 'Reconectando…';
  if (E.adaPintada !== E.ada) { E.adaPintada = E.ada; pintarAjustes(); }
}
// La luz del cielo toma el color de lo que está trabajando (o esperándote).
function pintarLuz() {
  const s = E.sesiones.find((x) => x.estado === 'trabajando') || E.sesiones.find((x) => x.estado === 'esperando');
  document.documentElement.style.setProperty('--luz', cssColor(s?.proyecto?.color || '#2a6df0'));
  pintarGlobos();
}

// ── Sesiones ───────────────────────────────────────────────────────────────────────────────
// Primero lo que te espera, luego lo que trabaja, al final lo demás.
const PRIORIDAD = { esperando: 0, trabajando: 1, durmiendo: 2, terminal: 3 };
function ordenadas() {
  return [...E.sesiones].sort((a, b) => (PRIORIDAD[a.estado] ?? 4) - (PRIORIDAD[b.estado] ?? 4) || (a.numero || 99) - (b.numero || 99));
}
const GENERICO = /^(claude( code)?|-?zsh|bash|node|terminal|✳.*claude code)$/i;
function tituloDe(s) {
  const t = String(s.titulo || '').replace(/^[✳✻✶✢·*\s]+/, '').trim();
  return t && !GENERICO.test(t) ? t : `Sesión ${s.numero || ''}`.trim();
}
// Ruido de la terminal que nunca debe verse en la lista.
const RUIDO = [/auto mode|accept edits|bypass permissions|plan mode|shift\+tab|\? for shortcuts|esc to interrupt|ctrl\+[a-z] to/i,
  /^[❯>›]/, /claude code v\d|welcome to claude|cwd:/i, /[▐▛▜▌▝▘█▀▄]/, /^(cogitated|brewed|churned|cooked|worked|baked|sautéed|crunched|thought) for/i,
  /^[\s─━│┃╭╮╰╯═-]+$/, /tokens?\b.*\)|\(\d+s ·|· done \d/i, /^[1-9][.)]\s/];
const GIRO = /^[✳✻✶✢✽·*]\s*/;
const limpiar = (l) => String(l).replace(/^[\s│┃|]+|[\s│┃|]+$/g, '').trim();
const esRuido = (l) => { const t = limpiar(l).replace(GIRO, ''); return !t || RUIDO.some((r) => r.test(t)); };
const HERRAMIENTA = { Bash: 'Ejecutando', Read: 'Leyendo', Edit: 'Editando', Update: 'Editando', Write: 'Escribiendo', Search: 'Buscando', Grep: 'Buscando', Glob: 'Buscando', Fetch: 'Leyendo', WebFetch: 'Leyendo', WebSearch: 'Buscando', Task: 'Delegando', Agent: 'Delegando' };
// Agrupa las líneas en párrafos: cada «⏺» empieza uno y las líneas con sangría lo continúan.
function parrafos(lineas) {
  const out = []; let cur = null;
  for (const raw of lineas) {
    const l = String(raw);
    if (/^\s*⎿/.test(l) || GIRO.test(limpiar(l)) || esRuido(l)) { cur = null; continue; }
    let t = limpiar(l);
    if (/^[⏺●]/.test(t) || !cur) {
      t = t.replace(/^[⏺●]\s*/, '');
      const h = t.match(/^(\w+)\((.*)\)\s*$/);
      if (h && HERRAMIENTA[h[1]]) t = `${HERRAMIENTA[h[1]]} ${h[2]}`;
      cur = [t]; out.push(cur);
    } else cur.push(t);
  }
  return out.map((p) => p.join(' ').replace(/\s+/g, ' ').trim()).filter((p) => p.length > 2);
}
// Una frase en español de qué pasa en la sesión, sacada de sus últimas líneas.
function resumen(s, ops) {
  const lineas = (E.vistazos[s.id] || []).map(String);
  if (ops.length) {
    const i = lineas.findIndex((l) => /^(?:[❯›>]\s*)?1[.)]\s/.test(limpiar(l)));
    const ps = parrafos(i < 0 ? lineas : lineas.slice(0, i));
    const texto = ps.join(' ');
    const q = texto.match(/[^.!?]*\?/g);
    return q ? q[q.length - 1].trim() : (ps[ps.length - 1] || 'Te pide que elijas una opción');
  }
  const ps = parrafos(lineas);
  if (s.estado === 'trabajando') {
    if (ps.length) return ps[ps.length - 1];
    const g = lineas.map(limpiar).reverse().find((l) => GIRO.test(l));
    return g ? g.replace(GIRO, '').replace(/\s*\(.*$/, '') : null;
  }
  return ps[ps.length - 1] || null;
}
function lineaEstado(s) {
  const t = hace(s.desde).replace('hace ', '');
  return { esperando: `Tu turno · ${t}`, trabajando: `Trabajando · ${t}`, durmiendo: `En pausa · ${t}`, terminal: `Terminal.app · ${t}` }[s.estado] || t;
}
function htmlUnidad(s) {
  const c = cssColor(s.proyecto?.color), propia = s.propia;
  const ops = s.estado === 'esperando' && propia ? opcionesDe(E.vistazos[s.id] || []) : [];
  const t = lineaEstado(s).split(' · ')[1] || '';
  if (E.vista === 'lista') {
    return `<div class="unidad mini ${esc(s.estado)}" data-id="${esc(s.id)}" role="button" tabindex="0">
      <img class="em" src="${esc(mascota(s.proyecto, s.estado))}" alt="" decoding="async">
      <span class="u-datos"><span class="u-proy">${esc(s.proyecto?.nombre || 'Sin proyecto')}</span><b class="u-titulo">${esc(tituloDe(s))}</b></span>
      <span class="u-estado"><i class="punto ${esc(s.estado)}"></i>${esc(t)}</span></div>`;
  }
  const r = resumen(s, ops);
  const texto = r || { esperando: 'Terminó y espera tu siguiente pedido.', trabajando: 'Trabajando…', durmiendo: 'Sin actividad. Tócala para retomarla.', terminal: 'Vive en Terminal.app: desde aquí solo ves su estado.' }[s.estado] || '';
  const ETIQUETA = { esperando: 'Tu turno', trabajando: 'Trabajando', durmiendo: 'En pausa', terminal: 'Terminal' };
  const botones = ops.length ? htmlOpciones(ops.slice(0, 3))
    : propia && s.estado !== 'trabajando' ? `<div class="u-botones"><button data-escribir>Escribir</button><button data-abrir>Abrir</button></div>` : '';
  return `<div class="unidad tarjeta ${esc(s.estado)}" data-id="${esc(s.id)}" style="--c:${c}" role="button" tabindex="0">
    <i class="aura" aria-hidden="true"></i>
    <div class="t-arriba">
      <span class="t-vivo">${imgMascota(s.proyecto, s.estado, 'viva')}</span>
      <span class="t-chip ${esc(s.estado)}"><i class="punto ${esc(s.estado)}"></i>${esc(ETIQUETA[s.estado] || '')}<small>${esc(t)}</small></span>
    </div>
    <span class="u-proy">${esc(s.proyecto?.nombre || 'Sin proyecto')}</span>
    <b class="t-titulo">${esc(tituloDe(s))}</b>
    <p class="u-resumen ${s.estado === 'trabajando' ? 'vivo' : ''}">${esc(texto)}</p>
    ${botones}
    ${s.estado === 'trabajando' ? '<i class="t-progreso" aria-hidden="true"></i>' : ''}</div>`;
}
const minuto = () => Math.floor(Date.now() / 60000);

// Opciones que Claude está preguntando («1. Yes / 2. … / 3. No»), leídas de la pantalla.
function traducir(t) {
  const x = t.replace(/\s*\((esc|shift\+tab|tab)\)\s*$/i, '').trim();
  if (/^yes$/i.test(x)) return 'Sí';
  if (/^yes,? (and )?(don.t ask again|allow all|always)/i.test(x)) return 'Sí, y no volver a preguntar';
  if (/^yes/i.test(x)) return 'Sí · ' + x.replace(/^yes,?\s*/i, '');
  if (/^no,? and tell claude/i.test(x)) return 'No, decirle otra cosa';
  if (/^no$/i.test(x)) return 'No';
  return x;
}
function opcionesDe(lineas) {
  const ops = [];
  for (const l of lineas.slice(-14)) {
    const m = String(l).replace(/^[\s│|]+/, '').match(/^(?:[❯›>]\s*)?([1-9])[.)]\s+(.{1,90}?)\s*[│|]?\s*$/);
    if (m) { if (ops.length && Number(m[1]) !== ops[ops.length - 1].n + 1) ops.length = 0; ops.push({ n: Number(m[1]), texto: traducir(m[2]) }); }
  }
  return ops.length >= 2 && ops[0].n === 1 ? ops.slice(0, 6) : [];
}
function htmlOpciones(ops, clase = '') {
  return `<div class="opciones-claude ${clase}">${ops.map((o, i) => `<button data-k="${o.n}" class="${i === 0 ? 'si' : ''}"><i>${o.n}</i><span>${esc(o.texto)}</span></button>`).join('')}</div>`;
}

// Reconciliar: solo se rehace lo que cambió.
function reconciliar(caja, items) {
  const previos = new Map($$(':scope > [data-clave]', caja).map((n) => [n.dataset.clave, n]));
  const nodos = items.map((it) => {
    let n = previos.get(it.clave);
    if (n && n.dataset.firma === it.firma) { previos.delete(it.clave); return n; }
    const t = document.createElement('template'); t.innerHTML = it.html.trim();
    const nuevo = t.content.firstElementChild; nuevo.dataset.clave = it.clave; nuevo.dataset.firma = it.firma;
    if (!n) nuevo.style.animation = `entra .6s var(--suave) ${E.mandoPintado ? 0 : Math.min(items.indexOf(it), 8) * 50}ms backwards`;
    if (n) { n.replaceWith(nuevo); previos.delete(it.clave); }
    return nuevo;
  });
  for (const n of previos.values()) n.remove();
  nodos.forEach((n, i) => { if (caja.children[i] !== n) caja.insertBefore(n, caja.children[i] || null); });
  for (const n of $$(':scope > :not([data-clave])', caja)) n.remove();
}

function pintarMando() {
  pintarLuz();
  const caja = $('#unidades'), lista = ordenadas(), items = [];
  caja.className = `unidades vista-${E.vista}`;
  for (const b of $$('#vistas button')) b.classList.toggle('activo', b.dataset.vista === E.vista);
  const firma = (s) => [E.vista, s.estado, s.titulo, s.proyecto?.id, s.numero, s.propia, minuto(), (E.vistazos[s.id] || []).join('\n')].join('|');
  if (!lista.length) {
    items.push({ clave: 'vacio', firma: String(E.ada), html: `<p class="vacio">${E.ada ? 'No hay sesiones abiertas.<br>Toca <b>+</b> para lanzar una.' : 'Esperando a tu Mac…'}</p>` });
  } else if (E.vista === 'proyectos') {
    const grupos = new Map();
    for (const s of lista) { const k = s.proyecto?.id || '—'; if (!grupos.has(k)) grupos.set(k, { p: s.proyecto, l: [] }); grupos.get(k).l.push(s); }
    for (const [k, { p, l }] of grupos) {
      items.push({ clave: `g:${k}`, firma: `${p?.nombre}|${l.length}`, html: `<h2 class="seccion">${esc(p?.nombre || 'Sin proyecto')}<small>${l.length}</small>${p ? `<button data-nueva="${esc(p.id)}" aria-label="Nueva sesión en ${esc(p.nombre)}">+</button>` : ''}</h2>` });
      for (const s of l) items.push({ clave: `s:${s.id}`, firma: firma(s), html: htmlUnidad(s) });
    }
  } else {
    let seccion = null;
    for (const s of lista) {
      const sec = s.estado === 'esperando' ? 'Te esperan' : s.estado === 'trabajando' ? 'Trabajando' : 'En pausa';
      if (sec !== seccion) { seccion = sec; const n = lista.filter((x) => (x.estado === 'esperando' ? 'Te esperan' : x.estado === 'trabajando' ? 'Trabajando' : 'En pausa') === sec).length;
        items.push({ clave: `t:${sec}`, firma: String(n), html: `<h2 class="seccion">${sec}<small>${n}</small></h2>` }); }
      items.push({ clave: `s:${s.id}`, firma: firma(s), html: htmlUnidad(s) });
    }
  }
  reconciliar(caja, items);
  E.mandoPintado = true;
}
function pintarVistazos() { pintarMando(); }
// La página se desplaza dentro de <body> (no de la ventana): se escucha en captura y se mira el que se movió.
document.addEventListener('scroll', (e) => {
  const y = Math.max(scrollY, document.body.scrollTop, document.documentElement.scrollTop);
  const h = $('.hud'), b = y > 6; if (h && h.classList.contains('bajo') !== b) h.classList.toggle('bajo', b);
}, { passive: true, capture: true });
$('#vistas').onclick = (e) => {
  const b = e.target.closest('[data-vista]'); if (!b || b.dataset.vista === E.vista) return;
  vibrar(6); E.vista = b.dataset.vista; guardar('ada-vista2', E.vista);
  $('#unidades').textContent = ''; E.mandoPintado = false; pintarMando();
};
setInterval(() => { if (!document.hidden && E.pagina === 'mando' && !E.viendo) pintarMando(); }, 30000);  // refresca los «hace X min»

// Toques y toque largo sobre las sesiones
let presion = null, suprimirClick = false;
$('#unidades').addEventListener('click', (e) => {
  if (suprimirClick) { suprimirClick = false; e.preventDefault(); return; }
  const n = e.target.closest('[data-nueva]'); if (n) { vibrar(6); return abrirLanzador(n.dataset.nueva); }
  const u = e.target.closest('.unidad'); if (!u) return;
  const k = e.target.closest('[data-k]');
  if (k) {
    vibrar(12);
    if (enviar({ t: 'tecla', id: u.dataset.id, k: k.dataset.k })) tostada(`«${$('span', k)?.textContent || k.textContent.trim()}» enviado`);
    return;
  }
  vibrar(6); abrirSesion(u.dataset.id);
  if (e.target.closest('[data-escribir]')) setTimeout(() => $('#texto')?.focus(), 350);
});
$('#unidades').addEventListener('contextmenu', (e) => { if (e.target.closest('.unidad')) e.preventDefault(); });
$('#unidades').addEventListener('pointerdown', (e) => {
  const u = e.target.closest('.unidad'); if (!u || e.target.closest('button')) return;
  presion = { x: e.clientX, y: e.clientY, t: setTimeout(() => { presion = null; suprimirClick = true; vibrar(18); abrirAcciones(u.dataset.id); }, 480) };
});
const soltarPresion = () => { if (presion) { clearTimeout(presion.t); presion = null; } };
$('#unidades').addEventListener('pointermove', (e) => { if (presion && Math.hypot(e.clientX - presion.x, e.clientY - presion.y) > 10) soltarPresion(); });
$('#unidades').addEventListener('pointerup', soltarPresion);
$('#unidades').addEventListener('pointercancel', soltarPresion);

// ── Lanzador: proyecto, carpeta reciente o cualquier carpeta del Mac ──────────────────────
const COLORES = ['#2F8CF0', '#5AD8F2', '#34D399', '#A3E635', '#F5A524', '#F25555', '#F06BA8', '#9B7CF0', '#B8BFCC'];
const L = { pestana: 'proyectos', proyecto: null, carpeta: null, nuevo: false, color: COLORES[2], ruta: '~', recientes: null };
function abrirLanzador(preferido) {
  if (!E.ada) return tostada('Tu Mac no responde todavía');
  Object.assign(L, { proyecto: preferido || null, carpeta: null, nuevo: false, color: COLORES[Math.floor(Math.random() * COLORES.length)] });
  $('#pedido').value = '';
  mostrarPestana(preferido ? 'proyectos' : L.pestana);
  abrirHoja('#cajon');
}
function mostrarPestana(p) {
  L.pestana = p;
  for (const b of $$('#l-pestanas button')) b.classList.toggle('activo', b.dataset.l === p);
  if (p === 'proyectos') pintarLProyectos();
  else if (p === 'recientes') pintarRecientes();
  else explorar(L.ruta);
  pintarDestino();
}
$('#l-pestanas').onclick = (e) => { const b = e.target.closest('[data-l]'); if (b) { vibrar(5); mostrarPestana(b.dataset.l); } };
function pintarLProyectos() {
  $('#l-cuerpo').innerHTML = `<div class="l-proyectos">${E.proyectos.map((p) => `<button class="opcion-p ${p.id === L.proyecto && !L.carpeta ? 'elegido' : ''}" data-p="${esc(p.id)}" style="--c:${cssColor(p.color)}">
    <img src="${esc(mascota(p, 'esperando'))}" alt=""><span>${esc(p.nombre)}</span></button>`).join('')}</div>`;
}
function filaCarpeta(c, { entrar = false, aqui = false } = {}) {
  const p = proyectoDeCarpeta(c.ruta), col = cssColor(p?.color || '#8fd8f5');
  const marcas = [c.git && 'git', c.claude && 'CLAUDE', c.conversaciones && `${c.conversaciones}`].filter(Boolean);
  return `<button class="carpeta ${L.carpeta === c.ruta ? 'elegido' : ''}" data-carpeta="${esc(c.ruta)}" style="--c:${col}">
    <span class="ico">${aqui ? ICO.aqui : c.conversaciones ? ICO.reloj : ICO.carpeta}</span>
    <div><b>${esc(aqui ? 'Abrir aquí' : c.nombre)}</b><small>${esc(p ? `${p.nombre} · ${c.ruta}` : c.ruta)}${c.cambio && !aqui ? ` · ${hace(c.cambio)}` : ''}</small></div>
    ${marcas.length && !aqui ? `<span class="marcas">${marcas.map((m) => `<i>${esc(m)}</i>`).join('')}</span>` : ''}
    ${entrar ? `<span class="entrar" data-entrar="${esc(c.ruta)}">${ICO.flecha}</span>` : ''}</button>`;
}
async function pintarRecientes() {
  const caja = $('#l-cuerpo');
  if (!L.recientes) caja.innerHTML = '<p class="vacio">Buscando dónde has trabajado…</p>';
  try { L.recientes = (await api('/api/recientes')).lista; } catch { caja.innerHTML = '<p class="vacio">No pude leer las carpetas recientes</p>'; return; }
  if (L.pestana !== 'recientes') return;
  caja.innerHTML = L.recientes.length ? L.recientes.map((c) => filaCarpeta(c)).join('') : '<p class="vacio">Todavía no hay carpetas recientes.</p>';
}
async function explorar(ruta) {
  const caja = $('#l-cuerpo');
  let d; try { d = await api(`/api/carpetas?ruta=${encodeURIComponent(ruta)}`); } catch { caja.innerHTML = '<p class="vacio">No pude leer esa carpeta</p>'; return; }
  if (L.pestana !== 'explorar') return;
  L.ruta = d.ruta;
  const partes = d.ruta === '~' ? ['~'] : d.ruta.split('/');
  const migas = partes.map((p, i) => `<button data-entrar="${esc(partes.slice(0, i + 1).join('/'))}">${esc(p === '~' ? 'Casa' : p)}</button>`).join('<span>›</span>');
  caja.innerHTML = `<div class="migas">${migas}</div>${filaCarpeta({ ruta: d.ruta, nombre: d.ruta }, { aqui: true })}
    ${d.carpetas.map((c) => filaCarpeta(c, { entrar: true })).join('') || '<p class="vacio">Sin subcarpetas</p>'}`;
  $('.migas', caja).scrollLeft = 1e4;
}
$('#l-cuerpo').onclick = (e) => {
  const en = e.target.closest('[data-entrar]');
  if (en) { vibrar(5); return explorar(en.dataset.entrar); }
  const p = e.target.closest('[data-p]');
  if (p) { vibrar(6); L.proyecto = p.dataset.p; L.carpeta = null; L.nuevo = false; pintarLProyectos(); pintarDestino(); return; }
  const c = e.target.closest('[data-carpeta]');
  if (c) {
    vibrar(6); L.carpeta = c.dataset.carpeta; L.proyecto = proyectoDeCarpeta(L.carpeta)?.id || null; L.nuevo = false;
    for (const x of $$('.carpeta', $('#l-cuerpo'))) x.classList.toggle('elegido', x === c);
    pintarDestino();
  }
};
function pintarDestino() {
  const d = $('#destino'), p = proyectoDe(L.proyecto);
  if (!L.carpeta && !p) { d.hidden = true; $('#nuevo-p').hidden = true; actualizarBotonNueva(); return; }
  d.hidden = false;
  const base = L.carpeta?.split('/').pop() || '';
  if (L.nuevo) {
    d.style.setProperty('--c', L.color);
    d.innerHTML = `<div><b>Proyecto nuevo · ${esc($('#np-nombre').value || base)}</b><small>${esc(L.carpeta)}</small></div><button data-acc="sin-nuevo">Cancelar</button>`;
  } else if (p) {
    d.style.setProperty('--c', cssColor(p.color));
    d.innerHTML = `<img src="${esc(mascota(p, 'esperando'))}" alt=""><div><b>${esc(p.nombre)}</b><small>${esc(L.carpeta || p.carpeta)}</small></div>`;
  } else {
    d.style.setProperty('--c', '#8fd8f5');
    d.innerHTML = `<div><b>${esc(base)}</b><small>Sin proyecto: se abre con el color de Personal</small></div><button data-acc="nuevo">Hacerlo proyecto</button>`;
  }
  $('#nuevo-p').hidden = !L.nuevo;
  if (L.nuevo) {
    if (!$('#np-nombre').value) $('#np-nombre').value = base.charAt(0).toUpperCase() + base.slice(1);
    $('#np-colores').innerHTML = COLORES.map((c) => `<button data-color="${c}" style="--c:${c}" class="${c === L.color ? 'elegido' : ''}" aria-label="Color ${c}"></button>`).join('');
  }
  actualizarBotonNueva();
}
$('#destino').onclick = (e) => {
  const b = e.target.closest('[data-acc]'); if (!b) return; vibrar(6);
  L.nuevo = b.dataset.acc === 'nuevo'; if (L.nuevo) $('#np-nombre').value = ''; pintarDestino();
};
$('#np-colores').onclick = (e) => { const b = e.target.closest('[data-color]'); if (b) { vibrar(5); L.color = b.dataset.color; pintarDestino(); } };
$('#np-nombre').oninput = () => { const b = $('#destino b'); if (b) b.textContent = `Proyecto nuevo · ${$('#np-nombre').value}`; actualizarBotonNueva(); };
function actualizarBotonNueva() {
  const b = $('#abrir-nueva'), p = proyectoDe(L.proyecto);
  const listo = L.nuevo ? !!$('#np-nombre').value.trim() && !!L.carpeta : !!(p || L.carpeta);
  b.disabled = !listo || !!E.pedido;
  b.textContent = E.pedido ? 'Abriendo en tu Mac…' : !listo ? 'Elige dónde' : L.nuevo ? `Crear y abrir ${$('#np-nombre').value.trim()}` : `Abrir en ${p?.nombre || L.carpeta.split('/').pop()}`;
}
$('#abrir-nueva').onclick = () => {
  if ($('#abrir-nueva').disabled) return;
  const pedido = Math.random().toString(36).slice(2);
  const m = { t: 'nueva', pedido, texto: $('#pedido').value.trim() };
  if (L.carpeta) m.carpeta = L.carpeta;
  if (L.nuevo) m.nuevoProyecto = { nombre: $('#np-nombre').value.trim(), color: L.color };
  else if (L.proyecto) m.proyecto = L.proyecto;
  if (!enviar(m)) return;
  E.pedido = pedido; vibrar(15); actualizarBotonNueva();
  setTimeout(() => { if (E.pedido === pedido) { E.pedido = null; actualizarBotonNueva(); tostada('Tu Mac no respondió; revisa que ADA esté abierta'); } }, 15000);
};


// ── Hojas inferiores ───────────────────────────────────────────────────────────────────────
function abrirHoja(sel) {
  E.reusarEntrada = false;
  for (const h of ['#cajon', '#acciones']) $(h).hidden = h !== sel;
  $('#velo').hidden = false;
  history.pushState({ hoja: sel }, '', '/');
}
function cerrarHojas(atras = false) {
  if ($('#cajon').hidden && $('#acciones').hidden) return;
  $('#velo').hidden = true; $('#cajon').hidden = true; $('#acciones').hidden = true;
  if (atras) history.back();
}
$('#velo').onclick = () => cerrarHojas(true);

function abrirAcciones(id) {
  const s = E.sesiones.find((x) => x.id === id); if (!s) return;
  const c = cssColor(s.proyecto?.color);
  const h = $('#acciones');
  h.innerHTML = `<i class="asa"></i>
    <div class="cab-acc" style="--c:${c}"><img src="${esc(mascota(s.proyecto, s.estado))}" alt=""><div><span>${esc((s.proyecto?.nombre || 'Sin proyecto').toUpperCase())}</span><b>${esc(s.titulo)}</b></div></div>
    <button class="accion" data-a="abrir">${ICO.terminal}Abrir terminal</button>
    ${s.propia ? `<button class="accion" data-a="enfocar">${ICO.mac}Traer al frente en el Mac</button>
    <button class="accion" data-a="mover">${ICO.mover}Mover a otro proyecto</button>
    <div class="l-proyectos" id="acc-proy" hidden>${E.proyectos.map((p) => `<button class="opcion-p ${p.id === s.proyecto?.id ? 'elegido' : ''}" data-mover="${esc(p.id)}" style="--c:${cssColor(p.color)}"><img src="${esc(mascota(p, 'esperando'))}" alt=""><span>${esc(p.nombre)}</span></button>`).join('')}</div>
    <button class="accion peligro" data-a="cerrar">${ICO.cerrar}<span>Cerrar sesión</span></button>`
    : '<p class="vacio" style="padding:14px 8px">Esta sesión vive en Terminal.app. En el Mac, usa «Continuar en una ventana de ADA» para controlarla desde acá.</p>'}`;
  h.dataset.id = id;
  abrirHoja('#acciones');
}
$('#acciones').onclick = (e) => {
  const id = $('#acciones').dataset.id, s = E.sesiones.find((x) => x.id === id); if (!s) return cerrarHojas(true);
  const mv = e.target.closest('[data-mover]');
  if (mv) { vibrar(10); enviar({ t: 'mover', id, proyecto: mv.dataset.mover }); tostada(`${s.titulo} → ${proyectoDe(mv.dataset.mover)?.nombre}`); return cerrarHojas(true); }
  const b = e.target.closest('[data-a]'); if (!b) return; vibrar(8);
  switch (b.dataset.a) {
    case 'abrir': if (E.viendo) { cerrarHojas(true); if (E.viendo !== id) setTimeout(() => cambiarA(id), 150); break; } cerrarHojas(false); E.reusarEntrada = true; abrirSesion(id); break;
    case 'enfocar': enviar({ t: 'enfocar', id }); tostada('Al frente en tu Mac'); cerrarHojas(true); break;
    case 'mover': $('#acc-proy').hidden = !$('#acc-proy').hidden; break;
    case 'cerrar':
      if (!b.classList.contains('confirmar')) { b.classList.add('confirmar'); $('span', b).textContent = 'Toca de nuevo para cerrarla'; vibrar(20); setTimeout(() => { b.classList.remove('confirmar'); const sp = $('span', b); if (sp) sp.textContent = 'Cerrar sesión'; }, 3500); }
      else { enviar({ t: 'cerrar', id }); tostada('Sesión cerrada'); cerrarHojas(true); if (E.viendo === id) cerrarSesion(); }
      break;
  }
};

// ── Terminal en vivo ───────────────────────────────────────────────────────────────────────
// Ancho de un carácter de la letra monoespaciada, por píxel de tamaño.
const RAZON = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `100px ${getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace'}`; return c.measureText('MMMMMMMMMM').width / 1000 || .6; })();
function medida() {
  const caja = $('#t-caja');
  const ancho = caja.clientWidth - 16;
  const alto = E.altoTerminal || caja.clientHeight - 14;
  return { cols: Math.max(30, Math.floor(ancho / (E.letra * RAZON))), rows: Math.max(12, Math.floor(alto / (E.letra * 1.3))), ancho };
}
function pedirVer() {
  const m = { t: 'ver', id: E.viendo };
  enviar(m);
}
function abrirSesion(id) {
  const nueva = E.viendo !== id;
  if (!E.viendo) { if (E.reusarEntrada) history.replaceState({ sesion: id }, '', '/'); else history.pushState({ sesion: id }, '', '/'); }
  E.reusarEntrada = false;
  E.viendo = id;
  $('#terminal').hidden = false; document.body.style.overflow = 'hidden';
  $('#paleta').hidden = true;
  if (nueva) { pintarHistoria(id); E.altoTerminal = 0; }
  pintarCabeceraTerminal();
  requestAnimationFrame(() => {
    if (!E.altoTerminal) E.altoTerminal = $('#t-caja').clientHeight - 14;
    pedirVer();
    const p = E.pantallas.get(id);
    if (p) pintarPantalla(p, true); else { $('#t-pantalla').innerHTML = '<span style="color:var(--tinta-3)">Conectando con la pantalla…</span>'; $('#t-caja').scrollTop = 1e7; }
  });
}
function cerrarSesion(atras = true) {
  if (!E.viendo) return;
  E.viendo = null; enviar({ t: 'ver', id: null });
  $('#terminal').hidden = true; document.body.style.overflow = '';
  if (atras) history.back();
  pintarMando();
}
$('#volver').onclick = () => cerrarSesion();
$('#t-mas').onclick = () => { vibrar(6); if (E.viendo) abrirAcciones(E.viendo); };

function pintarCabeceraTerminal() {
  const s = E.sesiones.find((x) => x.id === E.viendo); if (!s) return;
  const c = cssColor(s.proyecto?.color);
  $('#terminal').style.setProperty('--c', c);
  const src = mascota(s.proyecto, s.estado); if ($('#t-mascota').getAttribute('src') !== src) $('#t-mascota').src = src;
  $('#t-proyecto').textContent = s.proyecto?.nombre || 'Sin proyecto';
  $('#t-titulo').textContent = tituloDe(s);
  const st = $('#t-estado'); st.className = 'u-estado'; st.innerHTML = `<i class="punto ${esc(s.estado)}"></i>${esc(ESTADO[s.estado] || s.estado)}`;
  $('#t-solo').hidden = !!s.propia; $('#t-controles').hidden = !s.propia;

}
$('#t-tira').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b && b.dataset.id !== E.viendo) { vibrar(6); cambiarA(b.dataset.id); } };
function cambiarA(id) {
  const t = $('.t-titulos'); t.style.opacity = '0';
  setTimeout(() => { abrirSesion(id); t.style.opacity = ''; }, 120);
}
// Deslizar a los lados cambia de sesión.
(() => {
  let ini = null;
  const zona = $('#terminal');
  zona.addEventListener('touchstart', (e) => {
    if (e.target.closest('.t-controles, .teclas')) return;
    const caja = $('#t-caja'), desborda = caja.scrollWidth > caja.clientWidth + 4;
    if (desborda && e.target.closest('#t-caja')) return;   // con letra legible, el gesto es para desplazar
    ini = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  zona.addEventListener('touchend', (e) => {
    if (!ini) return;
    const dx = e.changedTouches[0].clientX - ini.x, dy = e.changedTouches[0].clientY - ini.y, dt = Date.now() - ini.t; ini = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || dt > 700) return;
    const l = ordenadas(), i = l.findIndex((s) => s.id === E.viendo); if (i < 0 || l.length < 2) return;
    const sig = l[(i + (dx < 0 ? 1 : -1) + l.length) % l.length];
    vibrar(10); cambiarA(sig.id);
  }, { passive: true });
})();

const ANSI = ['#1C1E26', '#F0717A', '#7FD99A', '#F2C46D', '#7AA7FF', '#C49BFF', '#6FD6E8', '#D8DBE4', '#5C6170', '#FF8F97', '#9BEBB2', '#FFD68A', '#9BBDFF', '#D7B6FF', '#9BEBFA', '#FFFFFF'];
function color(c) {
  if (c == null) return null; if (typeof c === 'string') return /^#[0-9a-f]{6}$/i.test(c) ? c : null;
  if (c < 16) return ANSI[c];
  if (c < 232) { const n = c - 16, v = [0, 95, 135, 175, 215, 255]; return `rgb(${v[Math.floor(n / 36)]},${v[Math.floor(n / 6) % 6]},${v[n % 6]})`; }
  const g = 8 + (c - 232) * 10; return `rgb(${g},${g},${g})`;
}
function estiloTramo(fg, bg, st) {
  let f = color(fg), b = color(bg);
  if (st & 8) [f, b] = [b || '#eceef4', f || '#06070b'];
  let css = '';
  if (f) css += `color:${f};`; if (b) css += `background:${b};`;
  if (st & 1) css += 'font-weight:700;'; if (st & 32) css += 'opacity:.6;'; if (st & 64) css += 'font-style:italic;'; if (st & 2) css += 'text-decoration:underline;';
  return css;
}
function filaHTML(fila, cursor = -1) {
  let html = '', x = 0;
  for (const [texto, fg, bg, st] of fila) {
    const css = estiloTramo(fg, bg, st);
    if (cursor >= x && cursor < x + texto.length) {
      const i = cursor - x;
      html += `<span style="${css}">${esc(texto.slice(0, i))}</span><span class="cursor">${esc(texto[i] || ' ')}</span><span style="${css}">${esc(texto.slice(i + 1))}</span>`;
    } else html += css ? `<span style="${css}">${esc(texto)}</span>` : esc(texto);
    x += texto.length;
  }
  if (cursor >= x) html += ' '.repeat(cursor - x) + '<span class="cursor"> </span>';
  return html;
}
function htmlFilas(filas) { return filas.map((f) => filaVista(f)).join(''); }
function pintarHistoria(id) { $('#t-historia').innerHTML = htmlFilas(E.hist.get(id) || []); }
function recibirHistoria(m) {
  let h = m.reiniciar ? [] : (E.hist.get(m.id) || []);
  h = h.concat(m.filas); if (h.length > 2000) h = h.slice(-2000);
  E.hist.set(m.id, h);
  if (m.id !== E.viendo) return;
  const caja = $('#t-caja'), abajo = caja.scrollTop + caja.clientHeight >= caja.scrollHeight - 60;
  if (m.reiniciar) pintarHistoria(m.id);
  else if (m.filas.length) $('#t-historia').insertAdjacentHTML('beforeend', htmlFilas(m.filas));
  if (abajo) caja.scrollTop = caja.scrollHeight;
}
// Dos modos. Lectura (por defecto): el texto se reacomoda al ancho del celular, sin los bordes de caja
// ni el relleno de espacios de Claude Code. Exacto: la pantalla tal cual la ve el Mac, achicada al ancho.
// En ninguno se toca el tamaño de la terminal del Mac.
function tamLetra(cols) {
  if (!E.exacto) return E.letra;
  const { ancho } = medida();
  return Math.min(E.letra, ancho / (cols * RAZON));
}
const MARCO = /^[\s╭╮╰╯─━│┃┌┐└┘├┤┬┴┼═║╔╗╚╝▔▁]*$/;
// Una fila en modo lectura: sin espacios al final; las líneas de puro marco son una raya fina
// y las filas dentro de una caja (│ … │) pierden los bordes y quedan marcadas a la izquierda.
function filaLectura(fila, cursor = -1) {
  const plano = fila.map((t) => String(t[0])).join('');
  const conCursor = cursor >= 0;
  if (MARCO.test(plano) && /[─━═╭╮╰╯]/.test(plano)) {
    if (!/[─━═]{3}/.test(plano)) return plano.trim() ? '<span class="l-vacia"></span>' : '<span class="l-vacia"></span>';
    const t = fila.find((x) => /[─━═]/.test(String(x[0])));
    const c = color(t?.[1]) || 'rgb(255 255 255 / .16)';
    return `<span class="l-raya" style="--r:${c}"></span>`;
  }
  let tramos = fila.map((t) => [String(t[0]), t[1], t[2], t[3]]);
  let caja = null;
  const izq = plano.match(/^\s*[│┃║]\s?/), der = plano.replace(/\s+$/, '').match(/\s?[│┃║]$/);
  if (izq && der && plano.trim().length > 2) {
    caja = color(tramos.find((x) => /[│┃║]/.test(x[0]))?.[1]) || 'rgb(255 255 255 / .2)';
    // quitar el borde izquierdo
    let quitar = izq[0].length; cursor -= quitar;
    while (quitar > 0 && tramos.length) { const t = tramos[0]; if (t[0].length <= quitar) { quitar -= t[0].length; tramos.shift(); } else { t[0] = t[0].slice(quitar); quitar = 0; } }
    // quitar el borde derecho (lo último que no es espacio)
    for (let i = tramos.length - 1; i >= 0; i--) {
      const k = tramos[i][0].search(/[│┃║]\s*$/);
      if (k >= 0) { tramos[i][0] = tramos[i][0].slice(0, k); break; }
      if (tramos[i][0].trim()) break;
    }
  }
  // sin espacios al final (salvo donde está el cursor)
  let largo = tramos.reduce((n, t) => n + t[0].length, 0);
  const lleno = tramos.map((t) => t[0]).join('').replace(/\s+$/, '').length;
  let corte = Math.max(lleno, conCursor ? cursor + 1 : 0);
  const res = [];
  for (const t of tramos) { if (corte <= 0) break; const parte = t[0].slice(0, corte); corte -= parte.length; if (parte) res.push([parte, t[1], t[2], t[3]]); }
  const html = filaHTML(res, conCursor ? cursor : -1);
  return `<span class="l-fila${caja ? ' l-caja' : ''}"${caja ? ` style="--b:${caja}"` : ''}>${html || ' '}</span>`;
}
function filaVista(fila, cursor = -1) { return E.exacto ? filaHTML(fila, cursor) + '\n' : filaLectura(fila, cursor); }

let pintando = null;
function pintarPantalla(m, forzarAbajo = false) {
  if (pintando) return void (pintando = m);       // a lo más un repintado por cuadro
  pintando = m;
  requestAnimationFrame(() => {
    const d = pintando; pintando = null;
    const caja = $('#t-caja');
    const fs = `${tamLetra(d.cols).toFixed(2)}px`;
    if (caja.style.fontSize !== fs) { caja.style.fontSize = fs; $('#t-pantalla').style.fontSize = fs; $('#t-historia').style.fontSize = fs; }
    caja.classList.toggle('exacto', !!E.exacto);
    const abajo = forzarAbajo || caja.scrollTop + caja.clientHeight >= caja.scrollHeight - 60;
    // Sin las filas vacías del final (Claude Code deja aire abajo); el cursor sí cuenta.
    let ultima = d.filas.length - 1;
    while (ultima > d.cy && !d.filas[ultima].some((t) => String(t[0]).trim() || t[2] != null)) ultima--;
    let html = '';
    for (let y = 0; y <= ultima; y++) html += filaVista(d.filas[y], y === d.cy ? d.cx : -1);
    $('#t-pantalla').innerHTML = html;
    const ops = E.sesiones.find((x) => x.id === d.id)?.estado === 'esperando' ? opcionesDe(d.filas.map((f) => f.map((t) => t[0]).join(''))) : [];
    const firma = ops.map((o) => o.texto).join('/');
    if (firma !== E.firmaOps) { E.firmaOps = firma; $('#t-opciones').innerHTML = ops.length ? htmlOpciones(ops, 'grande') : ''; $('#t-opciones').hidden = !ops.length; }
    if (abajo) caja.scrollTop = caja.scrollHeight;
    $('#t-abajo').hidden = abajo;
  });
}
$('#t-caja').addEventListener('scroll', () => { const c = $('#t-caja'); $('#t-abajo').hidden = c.scrollTop + c.clientHeight >= c.scrollHeight - 60; }, { passive: true });
$('#t-abajo').onclick = () => { const c = $('#t-caja'); c.scrollTo({ top: c.scrollHeight, behavior: 'smooth' }); };
function cambiarModoTerminal(exacto) {
  E.exacto = exacto; guardar('ada-exacto', exacto);
  if (E.viendo) { pintarHistoria(E.viendo); const p = E.pantallas.get(E.viendo); if (p) pintarPantalla(p, true); }
  const b = $('#t-modo'); if (b) b.classList.toggle('on', exacto);
  tostada(exacto ? 'Vista exacta: como en el Mac' : 'Vista de lectura: el texto se acomoda al celular');
}
$('#t-caja').ondblclick = () => {
  cambiarModoTerminal(!E.exacto);
};
let anchoPrevio = innerWidth;
addEventListener('resize', () => {
  if (!E.viendo || Math.abs(innerWidth - anchoPrevio) < 20) return;   // el teclado cambia el alto, no el ancho
  anchoPrevio = innerWidth; E.altoTerminal = 0;
  requestAnimationFrame(() => { E.altoTerminal = $('#t-caja').clientHeight - 14; pedirVer(); });
});

$('#redactor').onsubmit = (e) => {
  e.preventDefault();
  const t = $('#texto').value; if (!t.trim()) return;
  if (enviar({ t: 'escribir', id: E.viendo, texto: t, enter: true })) {
    vibrar(12); $('#texto').value = ''; ajustarTexto(); $('#paleta').hidden = true;
    const c = $('#t-caja'); c.scrollTop = c.scrollHeight;
  }
};
function ajustarTexto() { const t = $('#texto'); t.style.height = ''; t.style.height = `${Math.min(150, t.scrollHeight)}px`; }
$('#texto').oninput = () => { ajustarTexto(); if ($('#texto').value === '/') mostrarPaleta(true); };
$('#texto').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('#redactor').requestSubmit(); } };
$('#t-opciones').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { vibrar(14); enviar({ t: 'tecla', id: E.viendo, k: b.dataset.k }); } };
$('#teclas').onclick = (e) => { const b = e.target.closest('button'); if (b) { vibrar(6); enviar({ t: 'tecla', id: E.viendo, k: b.dataset.k }); } };
const COMANDOS = [['ada decir', 'NOVA en voz alta'], ['/compact', 'resumir'], ['/clear', 'limpiar'], ['/model', 'modelo'], ['/context', 'contexto'], ['/cost', 'gasto'],
  ['/resume', 'retomar'], ['/review', 'revisar'], ['/memory', 'memoria'], ['/permissions', 'permisos'], ['/init', 'CLAUDE.md'], ['/agents', 'agentes'], ['/mcp', 'MCP']];
function mostrarPaleta(si) {
  const p = $('#paleta'); p.hidden = !si;
  if (si) p.innerHTML = COMANDOS.map(([c, d]) => `<button data-c="${c}">${c}<small>${d}</small></button>`).join('');
}
// El botón / deja listo «ada decir» (suena en el Mac y en el celular); la paleta queda abierta para los demás comandos.
$('#barra-cmd').onclick = () => {
  vibrar(5);
  if ($('#texto').value.trim()) { mostrarPaleta($('#paleta').hidden); return; }
  $('#texto').value = 'ada decir '; ajustarTexto(); mostrarPaleta(true); $('#texto').focus();
};
$('#paleta').onclick = (e) => {
  const b = e.target.closest('[data-c]'); if (!b) return; vibrar(8);
  $('#texto').value = b.dataset.c + ' '; ajustarTexto(); $('#paleta').hidden = true; $('#texto').focus();
};

// ── Archivos ───────────────────────────────────────────────────────────────────────────────
function pintarArchivos() {
  const caja = $('#rejilla');
  if (!E.bandeja.length) {
    caja.innerHTML = '<p class="vacio" style="grid-column:1/-1">Todavía no hay archivos.<br>Pídele a cualquier sesión «mándame esto al celu» y llega acá al instante.</p>';
  } else {
    caja.innerHTML = E.bandeja.map((a, i) => {
      const t = tipoArchivo(a.nombre), nuevo = !E.vistos.has(a.id);
      return `<button class="archivo" data-a="${esc(a.id)}" style="animation-delay:${Math.min(i, 8) * 35}ms">
        <div class="mini">${t === 'imagen' ? `<img src="/archivo/${esc(a.id)}" alt="" loading="lazy" decoding="async">` : `<span class="ext ${t}">${esc(ext(a.nombre).toUpperCase())}</span>`}
          ${nuevo ? '<span class="nuevo">NUEVO</span>' : ''}</div>
        <div class="pie"><b>${esc(a.nombre)}</b><small>${esc([peso(a.bytes), hace(a.fecha)].join(' · '))}</small></div></button>`;
    }).join('');
  }
  pintarGlobos();
}
$('#rejilla').onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) { vibrar(6); abrirArchivo(b.dataset.a); } };

async function abrirArchivo(id) {
  const a = E.bandeja.find((x) => x.id === id); if (!a) return;
  E.vistos.add(id); guardar('ada-vistos', [...E.vistos].slice(-300)); pintarArchivos(); pintarGlobos();
  const url = `/archivo/${encodeURIComponent(id)}`, t = tipoArchivo(a.nombre), cuerpo = $('#v-cuerpo');
  $('#v-nombre').textContent = a.nombre;
  $('#v-detalle').textContent = [a.mensaje, peso(a.bytes), hace(a.fecha)].filter(Boolean).join(' · ');
  $('#v-descargar').href = `${url}?descargar`; $('#v-descargar').setAttribute('download', a.nombre);
  $('#v-abrir').href = url;
  if (t === 'imagen') cuerpo.innerHTML = `<img src="${url}" alt="">`;
  else if (t === 'video') cuerpo.innerHTML = `<video src="${url}" controls playsinline preload="metadata"></video>`;
  else if (t === 'audio') { cuerpo.innerHTML = `<div class="tarjeta-audio">${a.mensaje ? `<p>«${esc(a.mensaje)}»</p>` : ''}<audio src="${url}" controls autoplay preload="auto"></audio></div>`; }
  else if (t === 'texto') { cuerpo.innerHTML = '<pre>Cargando…</pre>'; fetch(url).then((r) => r.text()).then((x) => { $('pre', cuerpo).textContent = x.slice(0, 200000); }); }
  else cuerpo.innerHTML = `<div class="tarjeta-doc"><span class="ext">${esc(ext(a.nombre).toUpperCase())}</span><span>${t === 'pdf' ? 'Toca «Abrir» para verlo con el lector de Chrome' : 'Descárgalo para abrirlo'}</span></div>`;
  $('#v-compartir').hidden = !navigator.canShare;
  $('#visor').hidden = false; document.body.style.overflow = 'hidden';
  history.pushState({ archivo: id }, '', '/');
  E.archivoAbierto = a;
}
function cerrarVisor(atras = true) { $('#visor').hidden = true; $('#v-cuerpo').innerHTML = ''; if (!E.viendo) document.body.style.overflow = ''; if (atras) history.back(); }
$('#v-cerrar').onclick = () => cerrarVisor();
$('#v-compartir').onclick = async () => {
  const a = E.archivoAbierto; if (!a) return;
  try {
    const blob = await (await fetch(`/archivo/${encodeURIComponent(a.id)}`)).blob();
    const f = new File([blob], a.nombre, { type: blob.type });
    if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: a.nombre });
    else tostada('Este archivo no se puede compartir directo; descárgalo');
  } catch (e) { if (e.name !== 'AbortError') tostada('No se pudo compartir'); }
};

// ── Actividad ──────────────────────────────────────────────────────────────────────────────
const ICONO = {
  termino: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  archivo: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/></svg>',
  aviso: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5h4"/></svg>',
};
function pintarActividad() {
  const caja = $('#linea');
  if (!E.actividad.length) { caja.innerHTML = '<p class="vacio">Acá verás cuando una sesión termine, te llegue un archivo o te manden un aviso.</p>'; pintarGlobos(); return; }
  let dia = '', html = '';
  for (const ev of E.actividad) {
    const d = new Date(ev.fecha), k = d.toDateString();
    if (k !== dia) { dia = k; const hoy = new Date().toDateString(), ayer = new Date(Date.now() - 864e5).toDateString();
      html += `<li class="dia">${k === hoy ? 'Hoy' : k === ayer ? 'Ayer' : d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}</li>`; }
    const texto = ev.tipo === 'termino' ? `${ev.proyecto?.nombre ? `${ev.proyecto.nombre} · ` : ''}tu turno` : ev.tipo === 'archivo' ? 'Archivo recibido' : 'Aviso';
    html += `<li><button class="evento" data-tipo="${esc(ev.tipo)}" data-ref="${esc(ev.sesion || ev.archivo || '')}" style="--c:${cssColor(ev.proyecto?.color || (ev.tipo === 'archivo' ? '#f2a5ce' : '#8fd8f5'))}">
      <span class="punto">${ICONO[ev.tipo] || ICONO.aviso}</span>
      <div><b>${esc(ev.texto || texto)}</b><small>${esc(texto)} · ${d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}${ev.detalle ? ` · ${esc(ev.detalle)}` : ''}</small></div></button></li>`;
  }
  caja.innerHTML = html;
  pintarGlobos();
}
$('#linea').onclick = (e) => {
  const b = e.target.closest('.evento'); if (!b || !b.dataset.ref) return; vibrar(6);
  if (b.dataset.tipo === 'archivo') abrirArchivo(b.dataset.ref);
  else if (E.sesiones.some((s) => s.id === b.dataset.ref)) abrirSesion(b.dataset.ref);
  else tostada('Esa sesión ya se cerró');
};
function pintarGlobos() {
  $('#globo-archivos').hidden = !E.bandeja.some((a) => !E.vistos.has(a.id));
  $('#globo-actividad').hidden = E.pagina === 'actividad' || !E.actividad.some((a) => a.fecha > E.actividadVista);
  $('#globo-mando').hidden = E.pagina === 'mando' || !E.sesiones.some((s) => s.estado === 'esperando');
}

// ── Ajustes ────────────────────────────────────────────────────────────────────────────────
const PERMISOS = [
  ['auto', 'Automático', 'Claude trabaja solo y frena únicamente lo riesgoso. Recomendado para usarlo lejos del Mac.'],
  ['bypassPermissions', 'Sin preguntar nada', 'Nunca pide permiso. Máxima velocidad, sin red de seguridad.'],
  ['acceptEdits', 'Aceptar ediciones', 'Edita archivos sin preguntar; los comandos sí los consulta.'],
  ['manual', 'Preguntar siempre', 'El modo clásico: pide permiso para casi todo.'],
];
const MODOS_MAC = [['cuadricula', 'Cuadrícula', ICO.mosaico], ['columnas', 'Columnas', '<rect x="3.5" y="4" width="4.5" height="16" rx="1.5"/><rect x="9.75" y="4" width="4.5" height="16" rx="1.5"/><rect x="16" y="4" width="4.5" height="16" rx="1.5"/>'],
  ['foco', 'Foco', '<rect x="3.5" y="4" width="11" height="16" rx="2"/><rect x="16" y="4" width="4.5" height="7" rx="1.5"/><rect x="16" y="13" width="4.5" height="7" rx="1.5"/>'], ['proyectos', 'Proyectos', ICO.proyectos]];
async function pintarAjustes() {
  const avisos = 'Notification' in window && Notification.permission === 'granted' && !!(await navigator.serviceWorker?.ready.then((r) => r.pushManager.getSubscription()).catch(() => null));
  const host = (E.yo.origen || location.origin).replace(/^https?:\/\//, '');
  $('#ajustes').innerHTML = `
    <div class="grupo"><h3>Permisos de Claude</h3>
      <div class="opciones" id="a-permisos">${PERMISOS.map(([k, t, d]) => `<button class="opcion ${E.ajustes.permisos === k ? 'activa' : ''}" data-permiso="${k}"><i></i><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
      <p class="nota">Vale para las sesiones que abras desde ahora. En una sesión ya abierta, ⇧Tab cambia el modo.</p></div>
    <div class="grupo"><h3>Ventanas del Mac</h3>
      <div class="modos-mac" id="a-modos">${MODOS_MAC.map(([k, t, svg]) => `<button data-modo="${k}" class="${E.ajustes.modo === k ? 'activo' : ''}"><svg viewBox="0 0 24 24">${svg}</svg>${t}</button>`).join('')}</div></div>
    <div class="grupo"><h3>Terminal</h3>
      <button class="fila" id="a-exacto"><span>Vista exacta de la terminal<br><small style="max-width:none;text-align:left;display:block;white-space:normal">Muestra la pantalla tal cual la ve el Mac, achicada. Apagado, el texto se acomoda al celular. También con doble toque. El Mac nunca cambia.</small></span><i class="interruptor ${E.exacto ? 'on' : ''}"></i></button>
      <div class="fila"><span>Letra</span><input type="range" id="a-letra" min="10" max="16" step=".5" value="${E.letra}"><small id="a-letra-v">${E.letra}px</small></div></div>
    <div class="grupo"><h3>Avisos</h3>
      <button class="fila" id="a-avisos"><span>Avisos en este celular</span><i class="interruptor ${avisos ? 'on' : ''}"></i></button>
      <button class="fila" id="a-probar"><span>Probar un aviso</span><small>›</small></button></div>
    <div class="grupo"><h3>Conexión</h3>
      <div class="fila"><span>Tu Mac</span><small>${E.ada ? 'En línea' : 'Sin respuesta'}</small></div>
      <div class="fila"><span>Enlace</span><small>${esc(host)}</small></div>
      <div class="fila"><span>Este dispositivo</span><small>${esc(E.yo.dispositivo || '—')}</small></div></div>
    <div class="grupo"><h3>Mando</h3>
      <button class="fila peligro" id="a-salir"><span>Cerrar sesión en este celular</span></button></div>
    <p class="vacio" style="padding:20px">ADA · tu Mac, en tu mano.<br>Para desvincular todos los celulares, usa el menú de ADA en el Mac.</p>`;
  $('#a-permisos').onclick = (e) => {
    const b = e.target.closest('[data-permiso]'); if (!b) return; vibrar(10);
    if (enviar({ t: 'permisos', modo: b.dataset.permiso })) { E.ajustes.permisos = b.dataset.permiso; for (const x of $$('[data-permiso]')) x.classList.toggle('activa', x === b); tostada('Listo: así se abren las próximas sesiones'); }
  };
  $('#a-modos').onclick = (e) => {
    const b = e.target.closest('[data-modo]'); if (!b) return; vibrar(10);
    if (enviar({ t: 'ordenar', modo: b.dataset.modo })) { E.ajustes.modo = b.dataset.modo; for (const x of $$('[data-modo]')) x.classList.toggle('activo', x === b); tostada('Ventanas ordenadas en el Mac'); }
  };
  $('#a-exacto').onclick = () => { vibrar(8); cambiarModoTerminal(!E.exacto); $('#a-exacto .interruptor').classList.toggle('on', E.exacto); };
  $('#a-letra').oninput = (e) => { E.letra = Number(e.target.value); guardar('ada-letra', E.letra); $('#a-letra-v').textContent = `${E.letra}px`; };
  $('#a-avisos').onclick = activarAvisos;
  $('#a-probar').onclick = async () => { vibrar(); const r = await fetch('/api/probar', { method: 'POST' }); tostada(r.ok ? 'Aviso enviado' : 'Activa los avisos primero'); };
  $('#a-salir').onclick = async () => { await api('/api/salir', {}); location.reload(); };
}
async function activarAvisos() {
  try {
    const p = await Notification.requestPermission();
    if (p !== 'granted') return tostada('Permite las notificaciones en los ajustes de Chrome');
    const reg = await navigator.serviceWorker.ready;
    const clave = Uint8Array.from(atob(E.yo.vapid.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
    await api('/api/push', sub.toJSON());
    vibrar(15); tostada('Avisos activados'); pintarAjustes();
  } catch (e) { tostada(`No se pudieron activar: ${e.message}`); }
}

// Mascota que ADA aún no graba: se reemplaza por la inicial del proyecto con su color.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.src.includes('/api/mascota') || img.dataset.caida) return;
  img.dataset.caida = '1';
  const caja = img.closest('[style*="--c"]') || img.parentElement;
  const nombre = caja?.querySelector('.u-proy, b, span:not(.mascota)')?.textContent?.replace(/^\d+/, '') || '?';
  const c = getComputedStyle(caja).getPropertyValue('--c').trim() || '#9aa0ad';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-opacity=".55" stroke-width="2"/><text x="32" y="41" text-anchor="middle" font-family="system-ui" font-size="24" font-weight="700" fill="${c}">${nombre.trim()[0]?.toUpperCase().replace(/[<&"]/g, '') || '?'}</text></svg>`;
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}, true);

iniciar();
