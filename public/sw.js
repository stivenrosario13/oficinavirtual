self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{let data={};try{data=event.data?event.data.json():{};}catch{data={body:event.data?event.data.text():'Tienes una actualización.'};}event.waitUntil(self.registration.showNotification(data.title||'Grupo Tejeda',{body:data.body||'Tienes una actualización.',icon:data.icon||'/loto-real-logo-transparent.png',tag:data.tag||`grupo-tejeda-${Date.now()}`,renotify:data.renotify===true,requireInteraction:data.requireInteraction!==false,vibrate:Array.isArray(data.vibrate)?data.vibrate:[180,80,180],timestamp:Date.now(),data:{url:data.url||'/'}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const target=new URL(event.notification.data?.url||'/',self.location.origin).href;event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(windows=>{const existing=windows.find(client=>new URL(client.url).origin===self.location.origin);if(existing){existing.navigate(target);return existing.focus();}return clients.openWindow(target);}));});
importScripts('/field-audit-sync.js', '/ticket-resolution-sync.js');

const fieldAuditScope = new URL('./', self.location.href).pathname;
const fieldAuditCache = fieldAuditScope === '/tickets-sin-conexion/' ? 'oficina-tickets-sin-conexion-v1' :
  fieldAuditScope === '/' ? 'oficina-field-audit-shell-v1' : 'oficina-auditoria-sin-conexion-v1';
function offlineAsset(url) {
  return url.origin === self.location.origin && (
    /^\/(?:(?:auditoria|tickets)-sin-conexion\/)?assets\/[\w./-]+\.(?:m?js|css|woff2?|png|svg)$/.test(url.pathname) ||
    url.pathname === fieldAuditScope + 'field-audit-storage.js' ||
    ['/field-audit-storage.js', '/release-guard.js', '/loto-real-logo-transparent.png'].includes(url.pathname)
  );
}

self.addEventListener('message', event => {
  if (event.data?.type !== 'PREPARE_FIELD_AUDIT' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(fieldAuditCache);
    const urls = [...new Set(event.data.urls.map(url => new URL(url, self.location.origin)).filter(offlineAsset).map(url => url.href))];
    const results = await Promise.allSettled([fieldAuditScope, ...urls].map(async url => {
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok && !await cache.match(url)) throw new Error('No se pudo preparar un archivo.');
      if (response.ok) await cache.put(url, response);
    }));
    event.ports[0]?.postMessage({ ready: results.every(result => result.status === 'fulfilled') });
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const shell = request.mode === 'navigate' && url.pathname === fieldAuditScope;
  const ticketShell = request.mode === 'navigate' && fieldAuditScope === '/' && url.pathname === '/tickets-sin-conexion/';
  if (!shell && !ticketShell && !offlineAsset(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(fieldAuditCache);
    const key = shell || ticketShell ? fieldAuditScope : request;
    try {
      const response = await fetch(request);
      if (response.status >= 500) return await cache.match(key) || response;
      if (response.ok) event.waitUntil(cache.put(key, response.clone()).catch(() => undefined));
      return response;
    } catch { return await cache.match(key) || Response.error(); }
  })());
});
