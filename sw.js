'use strict';
const CACHE='offensive-shell-solo-v1';
const OWN_PREFIX='offensive-shell-';
const scope=new URL(self.registration.scope);
const SHELL=['offline.html','assets/icons/app-192.png','assets/icons/app-512.png','assets/icons/apple-touch-180.png'];
const SOLO_SCRIPTS=['city-core.js','city-biomes.js','city-frontier.js','city-worldgen.js',
  'city-terrain-world.js','city-voxel-world.js','city-voxel-renderer.js',
  'city-voxel-physics.js','city-terrain-mode.js','city-voxel-mesh-worker.js'];
const SOLO_FILES=['city.html','city.css',...SOLO_SCRIPTS];
const urls=[...SHELL,...SOLO_FILES].map(path=>new URL(path,scope).href);
const offlineURL=new URL('offline.html',scope).href;
const cityURL=new URL('city.html',scope).href;

async function offlineSolo(){
  const document=await caches.match(cityURL,{cacheName:CACHE});
  if(!document)return caches.match(offlineURL,{cacheName:CACHE});
  // Only the first-person dependencies may execute in an offline document.
  const scripts=SOLO_SCRIPTS.map(path=>new URL(path,scope).href).join(' ');
  const headers=new Headers(document.headers);
  headers.set('Content-Security-Policy',
    "default-src 'self'; script-src "+scripts+"; connect-src 'none'; worker-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'none'");
  return new Response(document.body,{headers});
}

self.addEventListener('install',event=>{
  // addAll commits atomically. No runtime responses or user data enter this cache.
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls)));
});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(OWN_PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})());});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||
     request.headers?.has('authorization'))return;
  const path=url.pathname.slice(scope.pathname.length);
  if(request.mode==='navigate'){
    const solo=path==='city.html'&&url.searchParams.get('terrain')==='1'&&
      [...url.searchParams.keys()].every(key=>['terrain','seed','render'].includes(key));
    event.respondWith(fetch(request).catch(()=>solo?offlineSolo():caches.match(offlineURL,{cacheName:CACHE})));
    return;
  }
  // Only explicit static files, with at most a release version query, may use Solo cache.
  if(path==='city.html'||!urls.includes(new URL(url.pathname,scope.origin).href)||
     [...url.searchParams.keys()].some(key=>key!=='v'))return;
  event.respondWith(fetch(request).catch(()=>caches.match(new URL(path,scope).href,{cacheName:CACHE})));
});
