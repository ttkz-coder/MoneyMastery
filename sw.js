const PREFIX = 'money-mastery-shell-', CACHE = PREFIX + 'v5';
self.addEventListener('install', event => {
  self.skipWaiting();
  // The icon sheet loads before this worker controls the page, so fetch it here. A failure must not block the install.
  event.waitUntil(caches.open(CACHE).then(cache => cache.add('./icons-3d.webp?v=1')).catch(() => {}));
});
self.addEventListener('activate', event => event.waitUntil(
  // Drop our own older shells (other apps share this origin) so offline never serves an outdated one.
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  const req=event.request, url=new URL(req.url);
  // Never cache financial API responses. Cache only this app's same-origin shell.
  if(req.method!=='GET'||url.origin!==self.location.origin||(!req.headers.get('accept')?.includes('text/html')&&!/\.(css|js|png|svg|ico|webp)$/i.test(url.pathname))) return;
  event.respondWith(fetch(req).then(response=>{
    if(response.ok) {
      const copy=response.clone(); // Clone now: once returned, the page has already started reading the body.
      event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));
    }
    return response;
  }).catch(async()=> (await caches.match(req)) || Response.error()));
});
