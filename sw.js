'use strict';
const CACHE='offensive-shell-solo-v2';
const OWN_PREFIX='offensive-shell-';
const scope=new URL(self.registration.scope);
const SHELL=['offline.html','assets/icons/app-192.png','assets/icons/app-512.png','assets/icons/apple-touch-180.png'];
const SOLO_SCRIPTS=['city-core.js','city-biomes.js','city-frontier.js','city-worldgen.js',
  'city-terrain-world.js','city-voxel-world.js','city-voxel-renderer.js',
  'city-voxel-physics.js','city-road-building.js','city-terrain-mode.js','city-voxel-mesh-worker.js'];
const SOLO_FILES=['city.html','city.css',...SOLO_SCRIPTS];
const urls=[...SHELL,...SOLO_FILES].map(path=>new URL(path,scope).href);
// Fixed release snapshot, no unbounded runtime cache or personalized responses.
const GAME_MAX_ENTRIES=80;
const GAME_MAX_BYTES=12*1024*1024;
const GAME_MAX_RESPONSE_BYTES=4*1024*1024;
function localGameAsset(url){
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return false;
  const path=url.pathname.slice(scope.pathname.length);
  if(path==='city.html')return url.searchParams.get('terrain')==='1'&&
    [...url.searchParams.keys()].every(key=>['terrain','seed','render'].includes(key));
  return SOLO_FILES.includes(path)&&[...url.searchParams.keys()].every(key=>key==='v');
}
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
  event.waitUntil((async()=>{
    if(urls.length>GAME_MAX_ENTRIES)throw Error('Offline release exceeds entry budget');
    const cache=await caches.open(CACHE);
    await cache.addAll(urls);
    // Validate the entire fixed snapshot. CacheStorage stores only release
    // assets; a failed budget check cannot activate an incomplete release.
    let total=0;
    for(const url of urls){
      const response=await cache.match(url);
      if(!response||!response.ok)throw Error('Missing offline release asset');
      const body=await response.arrayBuffer();
      if(body.byteLength>GAME_MAX_RESPONSE_BYTES)throw Error('Offline asset exceeds byte budget');
      total+=body.byteLength;
      if(total>GAME_MAX_BYTES)throw Error('Offline release exceeds byte budget');
    }
  })());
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
    // Never substitute an HTML notice for a navigated API or wallet endpoint.
    if(path!==''&&!/^(?:index|city|beta|creators|city-roadmap|offline)\.html$/.test(path))return;
    const solo=path==='city.html'&&localGameAsset(url);
    event.respondWith(fetch(request).catch(()=>solo?offlineSolo():caches.match(offlineURL,{cacheName:CACHE})));
    return;
  }
  // Only explicit static files, with at most a release version query, may use Solo cache.
  if(path==='city.html'||(!localGameAsset(url)&&!SHELL.includes(path))||
     [...url.searchParams.keys()].some(key=>key!=='v'))return;
  event.respondWith(fetch(request).catch(async()=>{
    const cached=await caches.match(new URL(path,scope).href,{cacheName:CACHE});
    return cached||new Response('Offline asset unavailable',{status:503});
  }));
});
