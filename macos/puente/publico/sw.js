// Service worker de ADA: abre al instante (la app queda guardada), archivos y mascotas en caché,
// y avisos push con botones (Ver, Descargar, Abrir sesión).
const VERSION = 'ada-v12';
const CASCARA = ['/', '/estilo.css', '/app.js', '/webauthn.js', '/manifest.webmanifest', '/icono-192.png', '/icono-512.png', '/fuentes/space-grotesk.woff2', '/fuentes/plex-mono-400.woff2', '/fuentes/plex-mono-500.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CASCARA)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== 'ada-archivos') await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Archivos y mascotas: no cambian, se guardan la primera vez (abren al instante después).
  if (u.pathname.startsWith('/archivo/') && !u.search || u.pathname === '/api/mascota' || u.pathname.startsWith('/mascotas/')) {
    e.respondWith((async () => {
      const c = await caches.open('ada-archivos');
      const h = await c.match(e.request);
      if (h) return h;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    })());
    return;
  }
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/archivo/')) return;
  // La app: primero lo guardado (instantáneo) y se actualiza por detrás.
  const clave = u.pathname === '/vincular' ? '/' : u.pathname;
  if (CASCARA.includes(clave)) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const h = await c.match(clave);
      const red = fetch(e.request).then((r) => { if (r.ok) c.put(clave, r.clone()); return r; }).catch(() => h);
      return h || red;
    })());
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { titulo: 'ADA', cuerpo: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'ADA', {
    body: d.cuerpo || '', tag: d.etiqueta, renotify: !!d.etiqueta, icon: '/icono-192.png', badge: '/icono-192.png',
    image: d.imagen, actions: (d.acciones || []).slice(0, 2), data: { url: d.url || '/' }, vibrate: [40, 30, 40],
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  let url = e.notification.data?.url || '/';
  const id = new URLSearchParams(url.split('#')[1] || '').get('archivo');
  if (e.action === 'descargar' && id) url = `/archivo/${id}?descargar`;
  const destino = new URL(url, self.location.origin).href;
  e.waitUntil((async () => {
    if (e.action === 'descargar') return self.clients.openWindow(destino);
    const vs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of vs) { await c.navigate(destino).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(destino);
  })());
});
