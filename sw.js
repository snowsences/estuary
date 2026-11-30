// Estuary-only caches. Each release has a complete, versioned offline shell.
const RELEASE=147, PREFIX='estuary-shell-', CACHE=PREFIX+RELEASE;
const SHELL=['./','styles.css?v=147','app.js?v=147','core/finance.js?v=147','core/initial-seed.js?v=147','core/history-window.js?v=147','core/ledger.js?v=147','core/storage.js?v=147','core/bootstrap.js?v=147','features/recovery.js?v=147','core/projection.js?v=147','features/financial-insights.js?v=147','core/projection-worker.js?v=147','firebase-init.js','manifest.webmanifest?v=estuary-11','app-icon.png?v=10','app-icon-maskable.png?v=10','app-icon.png?v=9','vendor/firebase/12.18.0/firebase-app.js','vendor/firebase/12.18.0/firebase-auth.js','vendor/firebase/12.18.0/firebase-firestore.js'];
const root=new URL('./',self.registration.scope);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 try{const page=await fetch(root.href,{cache:'no-store'});if(!page.ok||!(await page.clone().text()).includes('name="estuary-release" content="'+RELEASE+'"'))throw Error('Release shell does not match worker');await cache.put(root.href,page);await cache.addAll(SHELL.slice(1).map(p=>new Request(new URL(p,root),{cache:'reload'})));await self.skipWaiting();}
 catch(error){await caches.delete(CACHE);throw error;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Retain old versioned Estuary shells for existing clients. Never touch another app.
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return;
 if(url.searchParams.has('_estuary_release')){event.respondWith(fetch(req,{cache:'no-store'}));return;}
 if(req.mode==='navigate'){event.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(root.href))||fetch(req);})());return;}
 event.respondWith((async()=>{
  const c=await caches.open(CACHE),hit=await c.match(req);if(hit)return hit;
  // Old documents may still reference previous versioned assets.
  if(url.searchParams.has('v')){for(const name of (await caches.keys()).filter(k=>k.startsWith(PREFIX)&&k!==CACHE)){const old=await (await caches.open(name)).match(req);if(old)return old;}}
  return fetch(req);
 })());
});

self.addEventListener('message',event=>{if(event.data==='estuary-release')event.ports[0]?.postMessage(RELEASE);});
