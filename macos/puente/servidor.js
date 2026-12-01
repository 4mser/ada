// Puente de ADA.
// Une la app del Mac (ADA) con el celular: sirve la app web, verifica la huella (passkey),
// retransmite el estado y la pantalla de cada terminal, manda avisos push y guarda los archivos
// que las sesiones envían con `ada enviar`. Escucha solo en 127.0.0.1; Tailscale Funnel lo publica.
//
//   ADA (Mac) ──ws /ada (llave local)──▶ puente ◀──https + ws /vivo (cookie tras passkey)── celular
//   `ada enviar` / `ada avisar` ──http /local/* (llave local)──▶ puente
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import * as webpush from 'web-push';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const PUERTO = Number(process.env.ADA_PUERTO || 8770);          // público (Tailscale Funnel)
const PUERTO_LOCAL = Number(process.env.ADA_PUERTO_LOCAL || PUERTO + 1); // solo el Mac: /local/* y /ada
const BASE = process.env.ADA_BASE || path.join(os.homedir(), '.ada');
const DIR = path.join(BASE, 'remoto');
const BANDEJA = path.join(DIR, 'bandeja');
const PUBLICO = path.join(path.dirname(new URL(import.meta.url).pathname), 'publico');
const BUNDLE = path.join(path.dirname(PUBLICO), 'node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js');
fs.mkdirSync(BANDEJA, { recursive: true, mode: 0o700 });

// ── Almacén en archivos JSON (pocos datos, un solo usuario) ────────────────────────────────────
const leer = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8')); } catch { return d; } };
const guardar = (n, v) => {
  const p = path.join(DIR, n), tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, p);
};
const log = (...a) => console.log(new Date().toISOString(), ...a);

// Llave local: la comparten ADA y el comando `ada`. Solo la puede leer tu usuario.
const LLAVE_LOCAL = (() => {
  const p = path.join(BASE, 'llave-local');
  if (!fs.existsSync(p)) fs.writeFileSync(p, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(p, 'utf8').trim();
})();

// Origen público (https://<mac>.ts.net). Lo fija `ada remoto` al configurar Tailscale Funnel.
const ORIGEN = (() => { try { return new URL(leer('config.json', {}).origen).origin; } catch { return `http://localhost:${PUERTO}`; } })();
const origen = () => ORIGEN;
const rpID = () => new URL(ORIGEN).hostname;

// Push: llaves VAPID propias, generadas una vez.
const vapid = leer('vapid.json', null) || (() => { const k = webpush.generateVAPIDKeys(); guardar('vapid.json', k); return k; })();
webpush.setVapidDetails('mailto:ada@localhost', vapid.publicKey, vapid.privateKey);

let dispositivos = leer('dispositivos.json', []);   // passkeys: {id, publicKey(b64url), counter, transports, nombre, creado}
let sesionesWeb = leer('sesiones-web.json', {});   // sha256(cookie) → {dispositivo, vence}
let suscripciones = leer('push.json', []);           // suscripciones Web Push
let bandeja = leer('bandeja.json', []);              // archivos enviados {id, nombre, tipo, bytes, mensaje, proyecto, fecha}
let actividad = leer('actividad.json', []);          // lo que pasó: {tipo: termino|archivo|aviso, texto, detalle, proyecto, sesion, archivo, fecha}
function anotar(item) {
  actividad.unshift({ ...item, fecha: Date.now() });
  actividad = actividad.slice(0, 150);
  guardar('actividad.json', actividad);
  aTelefonos({ t: 'actividad', item: actividad[0] });
}
const GRABADOS = path.join(BASE, 'grabados');
const vinculos = new Map();                         // token de un solo uso → vence
const desafios = new Map();                         // desafío WebAuthn → {tipo, vence}
function ponerDesafio(k, v) {
  for (const [x, d] of desafios) if (d.vence < Date.now()) desafios.delete(x);
  if (desafios.size > 200) desafios.delete(desafios.keys().next().value);
  desafios.set(k, v);
}

const b64u = (b) => Buffer.from(b).toString('base64url');
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
const igualSeguro = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ── Estado que llega desde ADA ─────────────────────────────────────────────────────────────────
let ada = null;               // socket de la app del Mac
let sesiones = [];            // última lista de sesiones
let proyectos = [];           // proyectos de ADA (para abrir sesiones nuevas)
let ajustesMac = { permisos: 'auto', modo: 'cuadricula' };
let vistazos = {};            // id → últimas líneas de cada sesión (tarjetas del celular)
const pantallas = new Map();  // id → última pantalla
const telefonos = new Set();  // sockets del celular {ws, viendo}

function aTelefonos(msg, filtro = () => true) {
  const s = JSON.stringify(msg);
  for (const t of telefonos) if (filtro(t) && t.ws.readyState === 1) t.ws.send(s);
}
function aAda(msg) { if (ada?.readyState === 1) ada.send(JSON.stringify(msg)); }
function actualizarVistas() {
  // ADA solo transmite la pantalla de las sesiones que alguien está mirando.
  const vistas = new Set([...telefonos].map((t) => t.viendo).filter(Boolean));
  const tam = {};
  for (const t of telefonos) if (t.viendo && t.tam) tam[t.viendo] = t.tam;
  aAda({ t: 'viendo', ids: [...vistas], tam, telefonos: telefonos.size });
}

// Avisos de «terminó»: la sesión pasa de trabajando a esperando tras más de 6 s.
const estadoPrevio = new Map();
function revisarTerminos(lista) {
  const ahora = Date.now();
  for (const s of lista) {
    const p = estadoPrevio.get(s.id);
    if (p && p.estado === 'trabajando' && s.estado === 'esperando' && ahora - p.desde > 6000) {
      push({ titulo: `${s.proyecto?.nombre ?? 'ADA'} · tu turno`, cuerpo: s.titulo, url: `/#s=${encodeURIComponent(s.id)}`, etiqueta: s.id,
        acciones: s.propia ? [{ action: 'abrir', title: 'Abrir sesión' }] : [] });
      anotar({ tipo: 'termino', texto: s.titulo, proyecto: s.proyecto || null, sesion: s.id });
    }
    if (!p || p.estado !== s.estado) estadoPrevio.set(s.id, { estado: s.estado, desde: ahora });
  }
}

async function push({ titulo, cuerpo, url = '/', etiqueta, acciones = [], imagen }) {
  const carga = JSON.stringify({ titulo, cuerpo, url, etiqueta, acciones, imagen });
  const vivas = [];
  await Promise.all(suscripciones.map(async (s) => {
    try { await webpush.sendNotification(s, carga, { TTL: 3600, urgency: 'high' }); vivas.push(s); }
    catch (e) { if (e.statusCode !== 404 && e.statusCode !== 410) vivas.push(s); else log('suscripción vencida, se borra'); }
  }));
  if (vivas.length !== suscripciones.length) { suscripciones = vivas; guardar('push.json', suscripciones); }
}

// ── Carpetas del Mac (para abrir una sesión en cualquier lado) ───────────────────────────────
const CASA = os.homedir();
const aCasa = (p) => p === CASA ? '~' : p.startsWith(CASA + '/') ? '~' + p.slice(CASA.length) : p;
function listarCarpetas(r, ocultas) {
  const abs = path.resolve(String(r).replace(/^~(?=$|\/)/, CASA));
  if (abs !== CASA && !abs.startsWith(CASA + '/')) return { error: 'Solo dentro de tu casa', ruta: '~', carpetas: [] };
  let items = [];
  try { items = fs.readdirSync(abs, { withFileTypes: true }); } catch { return { error: 'No se puede leer', ruta: aCasa(abs), carpetas: [] }; }
  const fuera = new Set(['node_modules', 'Library', '.Trash', '.build', 'build', 'dist', '.next', '.git', '__pycache__', '.venv', 'venv', 'Pictures', 'Music', 'Movies']);
  const carpetas = items.filter((d) => (d.isDirectory() || d.isSymbolicLink()) && (ocultas || !d.name.startsWith('.')) && !fuera.has(d.name))
    .map((d) => {
      const p = path.join(abs, d.name);
      let st; try { st = fs.statSync(p); } catch { return null; }
      if (!st.isDirectory()) return null;
      const tiene = (f) => { try { return fs.existsSync(path.join(p, f)); } catch { return false; } };
      return { nombre: d.name, ruta: aCasa(p), git: tiene('.git'), claude: tiene('CLAUDE.md'), node: tiene('package.json'), cambio: st.mtimeMs };
    }).filter(Boolean).sort((a, b) => (b.git - a.git) || (b.cambio - a.cambio)).slice(0, 300);
  return { ruta: aCasa(abs), padre: abs === CASA ? null : aCasa(path.dirname(abs)), carpetas };
}
// Carpetas donde ya usaste Claude, de la más reciente a la más vieja (se leen de ~/.claude/projects).
let cacheRecientes = { t: 0, lista: [] };
function recientes() {
  if (Date.now() - cacheRecientes.t < 60e3) return cacheRecientes.lista;
  const base = path.join(CASA, '.claude', 'projects');
  const vistos = new Map();
  let dirs = [];
  try { dirs = fs.readdirSync(base); } catch {}
  for (const d of dirs) {
    const dir = path.join(base, d);
    let archivos = [];
    try { archivos = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t); } catch { continue; }
    if (!archivos.length) continue;
    let cwd = null;
    try {
      const fd = fs.openSync(path.join(dir, archivos[0].f), 'r'); const buf = Buffer.alloc(65536);
      const n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
      cwd = buf.toString('utf8', 0, n).match(/"cwd":"((?:[^"\\]|\\.)*)"/)?.[1];
    } catch {}
    if (!cwd || (cwd !== CASA && !cwd.startsWith(CASA + '/')) || !fs.existsSync(cwd)) continue;
    const prev = vistos.get(cwd);
    if (!prev || prev.cambio < archivos[0].t) vistos.set(cwd, { nombre: path.basename(cwd) || '~', ruta: aCasa(cwd), cambio: archivos[0].t, conversaciones: archivos.length });
  }
  cacheRecientes = { t: Date.now(), lista: [...vistos.values()].sort((a, b) => b.cambio - a.cambio).slice(0, 40) };
  return cacheRecientes.lista;
}

// ── HTTP ───────────────────────────────────────────────────────────────────────────────────────
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";

function responder(res, code, cuerpo, cab = {}) {
  const json = typeof cuerpo === 'object' && !Buffer.isBuffer(cuerpo);
  res.writeHead(code, { 'Content-Type': json ? 'application/json' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...cab });
  res.end(json ? JSON.stringify(cuerpo) : cuerpo);
}
function cuerpoDe(req, max = 1e6) {
  return new Promise((ok, mal) => {
    const partes = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { mal(new Error('muy grande')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', mal);
  });
}
const jsonDe = async (req) => JSON.parse((await cuerpoDe(req)).toString() || '{}');
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));

function sesionWeb(req) {
  const c = cookies(req).ada;
  if (!c) return null;
  const s = sesionesWeb[hash(c)];
  const ahora = Date.now();
  // 30 días como máximo y 12 h sin uso: pasado eso, se vuelve a pedir la huella.
  if (!s || s.vence < ahora || ahora - (s.ultimo || 0) > 12 * 3600e3 || !dispositivos.some((d) => d.id === s.dispositivo)) return null;
  if (ahora - s.ultimo > 60e3) { s.ultimo = ahora; guardarSesionesPronto(); }
  return s;
}
let guardadoPendiente = null;
const guardarSesionesPronto = () => { clearTimeout(guardadoPendiente); guardadoPendiente = setTimeout(() => guardar('sesiones-web.json', sesionesWeb), 5000); };
function abrirSesionWeb(res, dispositivo) {
  const c = crypto.randomBytes(32).toString('base64url');
  const dias = 30;
  sesionesWeb[hash(c)] = { dispositivo, vence: Date.now() + dias * 864e5, ultimo: Date.now() };
  for (const [k, v] of Object.entries(sesionesWeb)) if (v.vence < Date.now()) delete sesionesWeb[k];
  guardar('sesiones-web.json', sesionesWeb);
  const seguro = origen().startsWith('https') ? ' Secure;' : '';
  res.setHeader('Set-Cookie', `ada=${c}; HttpOnly;${seguro} SameSite=Strict; Path=/; Max-Age=${dias * 86400}`);
}
// Cabeceras de texto: el comando ada las manda codificadas; si llegan en UTF-8 crudo (Node las lee como latin1), se reparan.
const cabecera = (req, k) => {
  const v = String(req.headers[k] || '');
  if (/[^\x00-\x7f]/.test(v)) return Buffer.from(v, 'latin1').toString('utf8');   // llegó en UTF-8 crudo
  try { return decodeURIComponent(v); } catch { return v; }                         // lo normal: codificado por `ada`
};
const local = (req) => igualSeguro((req.headers.authorization || '').replace(/^Bearer /, ''), LLAVE_LOCAL);
// Contra robo de sesión desde otra página: toda llamada que cambia algo debe venir de nuestro origen.
const mismoOrigen = (req) => !req.headers.origin || req.headers.origin === origen();

// Pocos intentos de entrada por minuto.
const intentos = []; const limitar = () => { const t = Date.now(); while (intentos.length && t - intentos[0] > 60000) intentos.shift(); intentos.push(t); return intentos.length > 20; };

const urlDe = (req) => { try { return new URL(req.url, 'http://x'); } catch { return null; } };
// Solo se atiende con el nombre público o localhost (contra rebinding de DNS).
const hostValido = (req) => { const h = String(req.headers.host || '').replace(/:\d+$/, ''); return h === rpID() || h === 'localhost' || h === '127.0.0.1'; };

// Puerto interno (no lo publica Funnel): comando `ada` y app del Mac.
const servidorLocal = http.createServer(async (req, res) => {
  const url = urlDe(req); if (!url) return responder(res, 400, 'no');
  const ruta = url.pathname;
  try {
    if (ruta.startsWith('/local/')) {
      if (!local(req)) return responder(res, 401, 'no');
      if (ruta === '/local/enviar' && req.method === 'POST') {
        const nombre = path.basename(cabecera(req, 'x-nombre') || 'archivo').slice(0, 180) || 'archivo';
        const datos = await cuerpoDe(req, 500e6);
        const id = crypto.randomBytes(8).toString('hex');
        fs.mkdirSync(path.join(BANDEJA, id), { mode: 0o700 });
        fs.writeFileSync(path.join(BANDEJA, id, nombre), datos, { mode: 0o600 });
        const item = { id, nombre, bytes: datos.length, mensaje: cabecera(req, 'x-mensaje'),
          proyecto: req.headers['x-proyecto'] || '', fecha: Date.now() };
        bandeja.unshift(item); guardar('bandeja.json', bandeja);
        aTelefonos({ t: 'bandeja', lista: bandeja });
        const esImagen = /\.(png|jpe?g|gif|webp)$/i.test(nombre);
        await push({ titulo: `📎 ${nombre}`, cuerpo: item.mensaje || 'Toca para verlo', url: `/#archivo=${id}`, etiqueta: id,
          imagen: esImagen ? `/archivo/${id}` : undefined,
          acciones: [{ action: 'ver', title: 'Ver' }, { action: 'descargar', title: 'Descargar' }] });
        anotar({ tipo: 'archivo', texto: nombre, detalle: item.mensaje, proyecto: item.proyecto ? { nombre: item.proyecto } : null, archivo: id });
        log('archivo', nombre, datos.length);
        return responder(res, 200, `enviado al celular: ${nombre}`);
      }
      if (ruta === '/local/avisar' && req.method === 'POST') {
        const mensaje = cabecera(req, 'x-mensaje');
        const proyecto = req.headers['x-proyecto'] || '';
        await push({ titulo: proyecto ? `ADA · ${proyecto}` : 'ADA', cuerpo: mensaje || '…' });
        anotar({ tipo: 'aviso', texto: mensaje, proyecto: proyecto ? { nombre: proyecto } : null });
        return responder(res, 200, 'aviso enviado');
      }
      if (ruta === '/local/estado') return responder(res, 200, { origen: origen(), ada: !!ada, dispositivos: dispositivos.length, telefonos: telefonos.size, push: suscripciones.length });
    }
    return responder(res, 404, 'no');
  } catch (e) {
    log('error local', ruta, e.message);
    if (!res.headersSent) responder(res, 500, 'error interno');
  }
});

// Puerto público (Tailscale Funnel): app del celular.
const servidor = http.createServer(async (req, res) => {
  const url = urlDe(req); if (!url || !hostValido(req)) return responder(res, 400, 'no');
  const ruta = url.pathname;
  try {

    // ── Vinculación con QR (token de un solo uso que pidió ADA) ──
    if (ruta === '/api/vincular/opciones' && req.method === 'POST') {
      if (!mismoOrigen(req)) return responder(res, 403, 'no');
      if (limitar()) return responder(res, 429, 'espera');
      const { token } = await jsonDe(req);
      const vence = vinculos.get(token);
      if (!vence || vence < Date.now()) return responder(res, 403, { error: 'El código venció. Pide uno nuevo en ADA (Vincular celular).' });
      const op = await generateRegistrationOptions({
        rpName: 'ADA', rpID: rpID(), userName: 'nico', userDisplayName: 'Nico',
        userID: new TextEncoder().encode('ada-nico'), attestationType: 'none',
        excludeCredentials: dispositivos.map((d) => ({ id: d.id, transports: d.transports })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      });
      vinculos.delete(token);   // un solo uso: el desafío ya lleva el permiso
      ponerDesafio(op.challenge, { tipo: 'registro', vence: Date.now() + 3 * 60e3 });
      return responder(res, 200, op);
    }
    if (ruta === '/api/vincular/verificar' && req.method === 'POST') {
      if (!mismoOrigen(req)) return responder(res, 403, 'no');
      const { respuesta, nombre } = await jsonDe(req);
      const desafio = JSON.parse(Buffer.from(respuesta.response.clientDataJSON, 'base64url').toString()).challenge;
      const d = desafios.get(desafio);
      desafios.delete(desafio);
      if (!d || d.tipo !== 'registro' || d.vence < Date.now()) return responder(res, 403, { error: 'Vinculación vencida' });
      const v = await verifyRegistrationResponse({ response: respuesta, expectedChallenge: desafio, expectedOrigin: origen(), expectedRPID: rpID(), requireUserVerification: true });
      if (!v.verified) return responder(res, 403, { error: 'No se pudo verificar' });
      const nom = String(nombre || 'Celular').slice(0, 40);
      // Última llave: confirmarlo en el Mac. Quien solo vio el QR no puede apretar «Vincular» allá.
      if (!(await confirmarEnMac(nom))) return responder(res, 403, { error: 'No se confirmó en el Mac.' });
      const c = v.registrationInfo.credential;
      dispositivos.push({ id: c.id, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports, nombre: nom, creado: Date.now() });
      guardar('dispositivos.json', dispositivos);
      abrirSesionWeb(res, c.id);
      aAda({ t: 'vinculado', nombre: nom });
      log('dispositivo vinculado', nom);
      return responder(res, 200, { ok: true });
    }

    // ── Entrar con la huella ──
    if (ruta === '/api/entrar/opciones' && req.method === 'POST') {
      if (!mismoOrigen(req)) return responder(res, 403, 'no');
      if (!dispositivos.length) return responder(res, 403, { error: 'Primero vincula el celular desde ADA en el Mac.' });
      const op = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required',
        allowCredentials: dispositivos.map((d) => ({ id: d.id, transports: d.transports })) });
      ponerDesafio(op.challenge, { tipo: 'entrada', vence: Date.now() + 3 * 60e3 });
      return responder(res, 200, op);
    }
    if (ruta === '/api/entrar/verificar' && req.method === 'POST') {
      if (!mismoOrigen(req)) return responder(res, 403, 'no');
      const { respuesta } = await jsonDe(req);
      const desafio = JSON.parse(Buffer.from(respuesta.response.clientDataJSON, 'base64url').toString()).challenge;
      const d = desafios.get(desafio);
      desafios.delete(desafio);
      const disp = dispositivos.find((x) => x.id === respuesta.id);
      if (!d || d.tipo !== 'entrada' || d.vence < Date.now() || !disp) return responder(res, 403, { error: 'Entrada vencida' });
      const v = await verifyAuthenticationResponse({ response: respuesta, expectedChallenge: desafio, expectedOrigin: origen(), expectedRPID: rpID(),
        credential: { id: disp.id, publicKey: Buffer.from(disp.publicKey, 'base64url'), counter: disp.counter, transports: disp.transports },
        requireUserVerification: true });
      if (!v.verified) return responder(res, 403, { error: 'Huella no verificada' });
      disp.counter = v.authenticationInfo.newCounter; guardar('dispositivos.json', dispositivos);
      abrirSesionWeb(res, disp.id);
      return responder(res, 200, { ok: true });
    }

    // ── Con sesión iniciada ──
    if (ruta.startsWith('/api/') || ruta.startsWith('/archivo/')) {
      const s = sesionWeb(req);
      if (!s) return responder(res, 401, { error: 'sin sesión' });
      if (req.method !== 'GET' && !mismoOrigen(req)) return responder(res, 403, 'no');
      if (ruta === '/api/mascota') {
        // Portada de la mascota grabada por ADA: tipo + color (+ logo) → carpeta en ~/.ada/grabados.
        const tipo = String(url.searchParams.get('tipo') || '').replace(/[^a-z]/g, '');
        const color = String(url.searchParams.get('color') || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
        const logo = String(url.searchParams.get('logo') || '').replace(/[^a-z0-9_.-]/gi, '').replace(/\./g, '_');
        const clip = ['esperando', 'trabajando', 'durmiendo'].includes(url.searchParams.get('clip')) ? url.searchParams.get('clip') : 'esperando';
        const pref = `${tipo}-${color}${logo ? `-${logo}` : ''}-`;
        let dirs = [];
        try { dirs = fs.readdirSync(GRABADOS).filter((d) => d.startsWith(pref) && d.slice(pref.length).indexOf('-') < 0); } catch {}
        for (const d of dirs.sort().reverse()) {
          for (const c of [clip, 'esperando']) {
            const f = path.join(GRABADOS, d, `portada-${c}.png`);
            if (fs.existsSync(f)) {
              res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
              return fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
            }
          }
        }
        return responder(res, 404, 'no');
      }
      if (ruta === '/api/carpetas') return responder(res, 200, listarCarpetas(url.searchParams.get('ruta') || '~', url.searchParams.has('ocultas')));
      if (ruta === '/api/recientes') return responder(res, 200, { lista: recientes() });
      if (ruta === '/api/yo') return responder(res, 200, { ok: true, vapid: vapid.publicKey, ada: !!ada, origen: origen(),
        dispositivo: dispositivos.find((d) => d.id === s.dispositivo)?.nombre || '', avisos: suscripciones.length });
      if (ruta === '/api/push' && req.method === 'POST') {
        const sub = await jsonDe(req);
        if (!sub?.endpoint) return responder(res, 400, 'no');
        suscripciones = suscripciones.filter((x) => x.endpoint !== sub.endpoint).concat([sub]);
        guardar('push.json', suscripciones);
        return responder(res, 200, { ok: true });
      }
      if (ruta === '/api/probar' && req.method === 'POST') {
        if (!suscripciones.length) return responder(res, 409, { error: 'sin avisos' });
        await push({ titulo: 'ADA', cuerpo: 'Los avisos funcionan. Así te llegará todo lo de tu Mac.' });
        return responder(res, 200, { ok: true });
      }
      if (ruta === '/api/salir' && req.method === 'POST') {
        delete sesionesWeb[hash(cookies(req).ada)]; guardar('sesiones-web.json', sesionesWeb);
        return responder(res, 200, { ok: true }, { 'Set-Cookie': 'ada=; Max-Age=0; Path=/' });
      }
      if (ruta.startsWith('/archivo/')) {
        const id = ruta.split('/')[2], item = bandeja.find((b) => b.id === id);
        if (!item) return responder(res, 404, 'no');
        const p = path.join(BANDEJA, id, item.nombre);
        const ext = path.extname(item.nombre).toLowerCase();
        const tipo = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
          '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' }[ext] || 'application/octet-stream';
        const descargar = url.searchParams.has('descargar');
        res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': fs.statSync(p).size, 'Cache-Control': 'private, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
          'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(item.nombre)}` });
        return fs.createReadStream(p).on('error', () => res.destroy()).pipe(res);
      }
      return responder(res, 404, 'no');
    }

    // ── App web (archivos estáticos) ──
    if (req.method !== 'GET') return responder(res, 405, 'no');
    const f = ruta === '/' || ruta === '/vincular' ? '/index.html' : ruta;
    const p = f === '/webauthn.js' ? BUNDLE : path.normalize(path.join(PUBLICO, f));
    if (p !== BUNDLE && !p.startsWith(PUBLICO + path.sep)) return responder(res, 403, 'no');
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) return responder(res, 404, 'no');
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream', 'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': f === '/sw.js' ? 'no-cache' : 'no-cache',
      ...(f === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) });
    fs.createReadStream(p).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    log('error', ruta, e.message);
    if (!res.headersSent) responder(res, 500, { error: 'error interno' });
  }
});

// ── WebSockets ─────────────────────────────────────────────────────────────────────────────────
const wss = new WebSocketServer({ noServer: true, maxPayload: 4e6 });
socket_errores: {
  servidor.on('upgrade', (req, socket, cabeza) => {
    socket.on('error', () => {});
    try {
      const url = urlDe(req);
      if (url?.pathname === '/vivo' && hostValido(req) && sesionWeb(req) && mismoOrigen(req)) return wss.handleUpgrade(req, socket, cabeza, (ws) => conectarTelefono(ws));
    } catch (e) { log('upgrade', e.message); }
    socket.destroy();
  });
  servidorLocal.on('upgrade', (req, socket, cabeza) => {
    socket.on('error', () => {});
    try {
      if (urlDe(req)?.pathname === '/ada' && local(req)) return wss.handleUpgrade(req, socket, cabeza, (ws) => conectarAda(ws));
    } catch (e) { log('upgrade local', e.message); }
    socket.destroy();
  });
}

const confirmaciones = new Map();
function confirmarEnMac(nombre) {
  return new Promise((ok) => {
    if (!ada) return ok(false);
    const id = crypto.randomBytes(8).toString('hex');
    const t = setTimeout(() => { confirmaciones.delete(id); ok(false); }, 90e3);
    confirmaciones.set(id, (si) => { clearTimeout(t); confirmaciones.delete(id); ok(si === true); });
    aAda({ t: 'confirmarVinculo', id, nombre });
  });
}

function conectarAda(ws) {
  if (ada) ada.close();
  ada = ws;
  log('ADA conectada');
  aTelefonos({ t: 'ada', conectada: true });
  actualizarVistas();
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'proyectos') {
      proyectos = m.lista || [];
      ajustesMac = { permisos: m.permisos || 'auto', modo: m.modo || 'cuadricula' };
      aTelefonos({ t: 'proyectos', lista: proyectos, ajustes: ajustesMac });
    } else if (m.t === 'abierta') {
      aTelefonos({ t: 'abierta', id: m.id, pedido: m.pedido, error: m.error });
    } else if (m.t === 'vistazos') {
      vistazos = m.mapa || {};
      aTelefonos({ t: 'vistazos', mapa: vistazos });
    } else if (m.t === 'historia') {
      aTelefonos(m, (t) => t.viendo === m.id);
    } else if (m.t === 'sesiones') {
      sesiones = m.lista || [];
      revisarTerminos(sesiones);
      aTelefonos({ t: 'sesiones', lista: sesiones });
    } else if (m.t === 'pantalla') {
      pantallas.set(m.id, m);
      aTelefonos(m, (t) => t.viendo === m.id);
    } else if (m.t === 'pedirVinculo') {
      const token = crypto.randomBytes(24).toString('base64url');
      vinculos.clear();   // solo vale el último código pedido
      vinculos.set(token, Date.now() + 2 * 60e3);
      aAda({ t: 'vinculo', url: `${origen()}/vincular#${token}`, publico: origen().startsWith('https') });
    } else if (m.t === 'confirmado') {
      confirmaciones.get(m.id)?.(m.ok);
    } else if (m.t === 'desvincular') {
      dispositivos = []; sesionesWeb = {}; suscripciones = [];
      guardar('dispositivos.json', dispositivos); guardar('sesiones-web.json', sesionesWeb); guardar('push.json', suscripciones);
      for (const t of telefonos) t.ws.close();
      log('todos los dispositivos desvinculados');
    }
  });
  ws.on('error', (e) => log('ws ada', e.message));
  ws.on('close', () => { if (ada === ws) { ada = null; aTelefonos({ t: 'ada', conectada: false }); log('ADA desconectada'); } });
}

function conectarTelefono(ws) {
  const t = { ws, viendo: null };
  telefonos.add(t);
  ws.send(JSON.stringify({ t: 'hola', ada: !!ada, sesiones, proyectos, ajustes: ajustesMac, vistazos, bandeja, actividad: actividad.slice(0, 60), origen: origen() }));
  actualizarVistas();
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ver') {
      t.viendo = typeof m.id === 'string' ? m.id : null;
      t.tam = Number.isInteger(m.cols) && Number.isInteger(m.rows) ? [m.cols, m.rows] : null;
      actualizarVistas();
      const p = pantallas.get(t.viendo); if (p) ws.send(JSON.stringify(p));
    } else if (['escribir', 'tecla', 'nueva', 'enfocar', 'cerrar', 'mover', 'ordenar', 'permisos'].includes(m.t)) {
      aAda(m);   // ADA valida el id y solo actúa sobre sus propias ventanas
    }
  });
  ws.on('error', (e) => log('ws celular', e.message));
  ws.on('close', () => { telefonos.delete(t); actualizarVistas(); });
  // Mantener viva la conexión a través de proxies.
  const latido = setInterval(() => ws.readyState === 1 ? ws.ping() : clearInterval(latido), 25000);
}

process.on('unhandledRejection', (e) => log('rechazo sin manejar', e?.message || e));
process.on('uncaughtException', (e) => log('excepción sin manejar', e?.message || e));
servidor.listen(PUERTO, '127.0.0.1', () => log(`puente de ADA: celular en 127.0.0.1:${PUERTO} (público: ${origen()}) · Mac en 127.0.0.1:${PUERTO_LOCAL}`));
servidorLocal.listen(PUERTO_LOCAL, '127.0.0.1');
