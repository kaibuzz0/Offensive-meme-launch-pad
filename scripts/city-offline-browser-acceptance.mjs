// Real Chromium acceptance in a disposable profile. No production saves,
// wallet credentials, or remote API are used. Mobile viewport is emulation,
// not physical Android evidence.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createCityServer} from '../server/city-server.mjs';
const bin=process.env.CHROME_BIN||['google-chrome','google-chrome-stable','chromium','chromium-browser']
 .map(name=>spawnSync('which',[name],{encoding:'utf8'})).find(r=>r.status===0)?.stdout.trim();
if(!bin)throw Error('Chrome/Chromium required');
const profile=await mkdtemp(path.join(tmpdir(),'meme-city-offline-'));
const {server}=createCityServer();
let chrome,ws;
const pending=new Map();let serial=0;
function send(method,params={}){
 return new Promise((resolve,reject)=>{
  const id=++serial;
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},20000);
  pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
  ws.send(JSON.stringify({id,method,params}));
 });
}
async function capturePng(filename){
 const {data}=await send('Page.captureScreenshot',{format:'png',fromSurface:true});
 const png=Buffer.from(data,'base64');
 assert.ok(png.length>=33,'PNG header present');
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.toString('ascii',12,16),'IHDR');
 assert.ok(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0,'nonzero PNG dimensions');
 const dir=path.resolve('artifacts/city-offline-browser');
 await mkdir(dir,{recursive:true});
 await writeFile(path.join(dir,filename),png);
 return data;
}
async function evaluate(expression){
 const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
 if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
 return result.result.value;
}
// Decode the actual compositor PNG in Chromium, not the renderer's internal buffer.
async function cyanPixels(data){
 return evaluate(`(async()=>{
  const bytes=Uint8Array.from(atob(${JSON.stringify(data)}),c=>c.charCodeAt(0));
  const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();
  const x=Math.floor(c.width*.2),y=Math.floor(c.height*.15);
  const w=Math.floor(c.width*.6),h=Math.floor(c.height*.7);
  const pixels=ctx.getImageData(x,y,w,h).data;
  let count=0;
  for(let i=0;i<pixels.length;i+=4){
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
   if(pixels[i+3]>240&&g>85&&b>100&&g-r>40&&b-r>50&&Math.abs(g-b)<85)count++;
  }
  return count;
 })()`);
}
async function assertCyanCapture(filename){
 const data=await capturePng(filename);
 const count=await cyanPixels(data);
 // Negative control: same PNG decoder and classifier, neutral gray image.
 const neutral=await evaluate(`(()=>{const c=document.createElement('canvas');
 c.width=891;c.height=411;const ctx=c.getContext('2d');ctx.fillStyle='#888';
 ctx.fillRect(0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1]})()`);
 assert.equal(await cyanPixels(neutral),0,'neutral negative control');
 assert.ok(count>=32,filename+' must contain visible cyan pixels; found '+count);
 console.log(JSON.stringify({filename,cyanPixels:count,negativeControl:0}));
 return data;
}
async function until(fn,label,ms=30000){
 let last;const deadline=Date.now()+ms;
 while(Date.now()<deadline){
  try{const v=await fn();if(v)return v;}catch(e){last=e;}
  await delay(150);
 }
 throw Error('Timed out: '+label+(last?' ('+last.message+')':''));
}
async function navigate(url){
 const result=await send('Page.navigate',{url});
 if(result.errorText)throw Error(result.errorText);
 await until(()=>evaluate('location.href==='+JSON.stringify(url)+'&&document.readyState==="complete"'),'navigation '+url);
}
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const base='http://127.0.0.1:'+server.address().port+'/';
 chrome=spawn(bin,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','about:blank'],{stdio:'ignore'});
 const port=await until(async()=>Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]),'CDP port');
 const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);});
 await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
 // Keep the disposable offline fixture on CacheStorage, not Chromium's HTTP cache.
 await send('Network.setCacheDisabled',{cacheDisabled:true});
 await send('Emulation.setDeviceMetricsOverride',{width:891,height:411,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'});
 await navigate(base+'index.html');
 await until(()=>evaluate('!!navigator.serviceWorker.controller'),'installed controlling service worker',60000);
 const cache=await evaluate("(async()=>{const names=await caches.keys();const name=names.find(n=>n.startsWith('offensive-shell-solo-'));return name?{name,urls:(await (await caches.open(name)).keys()).map(r=>r.url)}:null})()");
 assert.ok(cache?.urls.some(url=>url.endsWith('/city.html')));
 assert.ok(cache.urls.every(url=>!/wallet|tokens\.js|api\//.test(url)));
 const play=await evaluate("document.querySelector('a[href=\"city.html?terrain=1\"]')?.href");
 assert.equal(play,base+'city.html?terrain=1');
 // Online setup uses a deterministic, isolated save fixture near the real crate.
 await navigate(play);
 await until(()=>evaluate('!!window.CityVoxelWorld&&!!document.querySelector("#city-voxel-status")'),'online game bootstrap');
 const fixture=await evaluate(`(()=>{
  const seed='offline-browser-acceptance';
  const atlas=CityTerrainWorld.createTerrain(seed,CityFrontier.regions);
  const voxel=CityVoxelWorld.createVoxelWorld(atlas);
  const crate=voxel.gateRoad.supplies;
  const physics=CityVoxelPhysics.createController(voxel,{x:crate.x,z:crate.z});
  const pose=physics.snapshot();
  const flags=voxel.gateRoad.parts.filter(p=>p.x===crate.x+1.6&&p.z===crate.z+1.1&&p.y===crate.y+7&&p.w===4&&p.h===2.8&&p.d===.22&&p.color?.join(',')==='0.2,0.85,0.95');
  if(flags.length!==1)throw Error('unique cyan supply flag required');
  const flag=flags[0],dx=flag.x+flag.w/2-pose.x,dz=flag.z+flag.d/2-pose.z,dy=flag.y+flag.h/2-(pose.y+voxel.EYE_HEIGHT);
  const aimYaw=Math.atan2(dx,dz),aimPitch=Math.atan2(dy,Math.hypot(dx,dz));
  if(!Number.isFinite(aimYaw)||!Number.isFinite(aimPitch)||Math.hypot(dx,dz)<=1||Math.abs(aimPitch)>1)throw Error('invalid supply camera aim');
  localStorage.setItem('meme-city-terrain-seed-v1',seed);
  localStorage.setItem('meme-city-terrain-position-v1:'+seed,JSON.stringify({version:atlas.version,seed,x:pose.x,y:pose.z,vertical:pose.y,yaw:0,pitch:0}));
  return {seed,x:pose.x,z:pose.z,feetY:pose.y,aimYaw,aimPitch};
 })()`);
 // Stop the disposable origin as well: page CDP offline emulation may not
 // apply to the service worker's own network-first fetches.
 await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await navigate(base+'index.html');
 const offlinePlay=await evaluate("document.querySelector('a[href=\"city.html?terrain=1\"]')?.href");
 assert.equal(offlinePlay,play,'offline notice must provide the actual Solo entry');
 await evaluate("document.querySelector('a[href=\"city.html?terrain=1\"]').click();true");
 await until(()=>evaluate('location.href==='+JSON.stringify(play)+'&&!!document.querySelector("#city-voxel-status")'),'offline Solo bootstrap',60000);
 assert.equal(await evaluate('typeof window.OffensiveWallet'),'undefined','wallet runtime must not execute offline');
 await evaluate("document.querySelector('#start-button').click();true");
 await until(()=>evaluate("document.querySelector('#city-voxel-status')?.dataset.playerMode==='first-person'"),'offline first person');
 await until(()=>evaluate("document.querySelector('#city-voxel-status')?.dataset.physicsUnavailable==='false'"),'working shared physics');
 const state=()=>evaluate("(()=>{const d=document.querySelector('#city-voxel-status').dataset;return {x:Number(d.worldX),z:Number(d.worldZ),renderer:d.renderer,lookYaw:Number(d.lookYaw),lookPitch:Number(d.lookPitch),elevation:Number(d.elevation)}})()");
 const before=await state();
 assert.ok(Math.hypot(before.x-fixture.x,before.z-fixture.z)<.1,'restored fixture pose');
 // Use the actual game interaction, not an inventory write by the harness.
 await evaluate("document.querySelector('#city-road-supplies').click();true");
 const key='meme-city-road-supplies-v1:'+fixture.seed;
 await until(()=>evaluate('localStorage.getItem('+JSON.stringify(key)+')==="1"'),'durable offline pickup');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'d',code:'KeyD',windowsVirtualKeyCode:68});
 // Allow bounded simulation startup jitter while requiring actual movement.
 try {
  await until(async()=>{const pose=await state();return Math.hypot(pose.x-before.x,pose.z-before.z)>.1},'offline movement must actually advance',2000);
 } finally {
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'d',code:'KeyD',windowsVirtualKeyCode:68});
 }
 const moved=await state();
 assert.ok(Math.hypot(moved.x-before.x,moved.z-before.z)>.1,'offline movement must actually advance');
 await navigate(play);
 await until(()=>evaluate('!!document.querySelector("#city-voxel-status")'),'offline reload');
 await evaluate("document.querySelector('#start-button').click();true");
 await until(()=>evaluate("document.querySelector('#city-voxel-status')?.dataset.physicsUnavailable==='false'"),'restored physics');
 const restored=await state();
 assert.ok(Math.hypot(restored.x-moved.x,restored.z-moved.z)<.1,'position must survive offline reload');
 assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),'1','pickup must survive offline reload');
 assert.match(await evaluate("document.querySelector('#save-state').textContent"),/builder supplies 8\/8/);
 // Both browser backends must preserve the actual loaded world and inventory.
 // SwiftShader enables WebGL in headless CI; this is not hardware GPU proof.
 const rendererReady=renderer=>until(()=>evaluate(`(()=>{const s=document.querySelector('#city-voxel-status');return s?.dataset.renderer===${JSON.stringify(renderer)}&&s.dataset.physicsUnavailable==='false'&&/chunks/.test(s.textContent)&&Number(s.textContent.match(/(\\d+)\\/\\d+ chunks/)?.[1])>0})()`),'visible '+renderer+' terrain',60000);
 await rendererReady('canvas');
 await capturePng('canvas-baseline.png');
 await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
 await rendererReady('webgl');
 const accelerated=await state();
 assert.ok(Math.hypot(accelerated.x-restored.x,accelerated.z-restored.z)<.1,'switching to WebGL preserves pose');
 assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),'1','switching renderer preserves inventory');
 // Repeat the same actual pickup interaction independently in WebGL.
 // Only reset the disposable test seed from the offline notice, never a live save.
 await navigate(base+'index.html');
 const pickupPos='meme-city-terrain-position-v1:'+fixture.seed;
 await evaluate(`(()=>{
  const saved=JSON.parse(localStorage.getItem(${JSON.stringify(pickupPos)}));
  saved.x=${fixture.x};saved.y=${fixture.z};saved.yaw=${fixture.aimYaw};saved.pitch=${fixture.aimPitch};saved.vertical=${fixture.feetY};
  localStorage.setItem(${JSON.stringify(pickupPos)},JSON.stringify(saved));
  localStorage.removeItem(${JSON.stringify(key)});
  return true;
 })()`);
 await navigate(play);
 await until(()=>evaluate('!!document.querySelector("#city-voxel-status")'),'WebGL pickup intro');
 await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
 await evaluate("document.querySelector('#start-button').click();true");
 await rendererReady('webgl');
 assert.ok(Math.hypot((await state()).x-fixture.x,(await state()).z-fixture.z)<.1,'identical pickup pose');
 async function assertAim(){
  const p=await state();
  assert.ok(Math.hypot(p.x-fixture.x,p.z-fixture.z)<.1&&Math.abs(p.elevation-fixture.feetY)<.1,'matching camera position');
  assert.ok(Math.abs(Math.atan2(Math.sin(p.lookYaw-fixture.aimYaw),Math.cos(p.lookYaw-fixture.aimYaw)))<.03&&Math.abs(p.lookPitch-fixture.aimPitch)<.03,'matching camera direction');
  assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),null,'capture before pickup');
 }
 await assertAim();
 // Capture the disposable pre-pickup pose in both backends before interaction.
 const webglCyan=await assertCyanCapture('webgl-pre-pickup.png');
 await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
 await rendererReady('canvas');
 assert.ok(Math.hypot((await state()).x-fixture.x,(await state()).z-fixture.z)<.1,'Canvas pre-pickup pose');
 assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),null,'capture before pickup');
 await assertAim();
 const canvasCyan=await assertCyanCapture('canvas-pre-pickup.png');
 await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
 await rendererReady('webgl');
 assert.ok(Math.hypot((await state()).x-fixture.x,(await state()).z-fixture.z)<.1,'WebGL pickup pose after capture');
 await evaluate("document.querySelector('#city-road-supplies').click();true");
 await until(()=>evaluate('localStorage.getItem('+JSON.stringify(key)+')==="1"'),'WebGL durable pickup');
 assert.match(await evaluate("document.querySelector('#save-state').textContent"),/builder supplies 8\/8/);
 const webglPickupPersisted=true;
 // Change only the flag material in the disposable offline cache, then
 // reload the same seed and pose. Restore the exact original response.
 await navigate(base+'index.html');
 const flagUrl=base+'city-voxel-world.js';
 const originalWorld=await evaluate(`(async()=>{
  const c=await caches.open(${JSON.stringify(cache.name)});
  const r=await c.match(${JSON.stringify(flagUrl)});
  if(!r)throw Error('cached voxel source missing');
  return {body:await r.text(),headers:[...r.headers]};
 })()`);
 const cyanFlag='w:4,h:2.8,d:.22,color:[.20,.85,.95],solid:false';
 assert.equal(originalWorld.body.split(cyanFlag).length,2,'unique flag material anchor');
 async function cacheWorld(body){
  await evaluate(`(async()=>{
   const c=await caches.open(${JSON.stringify(cache.name)});
   const headers=new Headers(${JSON.stringify(originalWorld.headers)});
   headers.delete('content-length');headers.delete('content-encoding');
   await c.put(${JSON.stringify(flagUrl)},new Response(${JSON.stringify(body)},{headers}));
   return true;
  })()`);
 }
 async function differential(cyan,amber,renderer){
  const changed=await evaluate(`(async()=>{
   async function decode(data){
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();
    return {w:c.width,h:c.height,p:ctx.getImageData(0,0,c.width,c.height).data};
   }
   const a=await decode(${JSON.stringify(cyan)}),b=await decode(${JSON.stringify(amber)});
   if(a.w!==b.w||a.h!==b.h)throw Error('capture dimensions differ');
   let count=0;
   for(let y=Math.floor(a.h*.25);y<Math.floor(a.h*.75);y++)
    for(let x=Math.floor(a.w*.25);x<Math.floor(a.w*.75);x++){
     const i=(y*a.w+x)*4;
     if(a.p[i+1]-a.p[i]>40&&a.p[i+2]-a.p[i]>50&&
        b.p[i]-b.p[i+2]>30&&a.p[i+2]-b.p[i+2]>30)count++;
    }
   return count;
  })()`);
  assert.ok(changed>=32,renderer+' flag-specific amber-to-cyan pixels: '+changed);
  console.log(JSON.stringify({renderer,flagDifferentialPixels:changed}));
 }
 try{
  await cacheWorld(originalWorld.body.replace(cyanFlag,'w:4,h:2.8,d:.22,color:amber,solid:false'));
  await evaluate(`(()=>{
   const saved=JSON.parse(localStorage.getItem(${JSON.stringify(pickupPos)}));
   Object.assign(saved,{x:${fixture.x},y:${fixture.z},vertical:${fixture.feetY},yaw:${fixture.aimYaw},pitch:${fixture.aimPitch}});
   localStorage.setItem(${JSON.stringify(pickupPos)},JSON.stringify(saved));
   localStorage.removeItem(${JSON.stringify(key)});return true;
  })()`);
  await navigate(play);
  await until(()=>evaluate('!!document.querySelector("#city-voxel-status")'),'amber control bootstrap');
  await evaluate("document.querySelector('#start-button').click();true");
  await rendererReady('canvas');
  const loadedFlag=await evaluate(`(()=>{
   const atlas=CityTerrainWorld.createTerrain(${JSON.stringify(fixture.seed)},CityFrontier.regions);
   const world=CityVoxelWorld.createVoxelWorld(atlas),crate=world.gateRoad.supplies;
   const flags=world.gateRoad.parts.filter(p=>p.x===crate.x+1.6&&p.z===crate.z+1.1&&p.y===crate.y+7&&p.w===4&&p.h===2.8&&p.d===.22);
   return flags.map(p=>p.color);
  })()`);
  assert.equal(loadedFlag.length,1,'unique loaded control flag');
  assert.ok(loadedFlag[0][0]>loadedFlag[0][2]&&loadedFlag[0][0]>loadedFlag[0][1],'loaded control flag must be amber: '+JSON.stringify(loadedFlag));
  await assertAim();
  const canvasAmber=await capturePng('canvas-amber-control.png');
  await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
  await rendererReady('webgl');
  await assertAim();
  const webglAmber=await capturePng('webgl-amber-control.png');
  await differential(canvasCyan,canvasAmber,'canvas');
  await differential(webglCyan,webglAmber,'webgl');
 }finally{
  await navigate(base+'index.html');
  await cacheWorld(originalWorld.body);
  await evaluate('localStorage.setItem('+JSON.stringify(key)+',"1");true');
 }

 // Separate matched lodge experiments; preserve the supply flag assertions.
 async function lodgePoseAt(distance){
  await navigate(play);
  await until(()=>evaluate('typeof CityTerrainWorld!=="undefined"&&typeof CityVoxelWorld!=="undefined"&&typeof CityVoxelPhysics!=="undefined"&&typeof CityFrontier!=="undefined"'),'lodge fixture runtime');
  return evaluate(`(()=>{
  const atlas=CityTerrainWorld.createTerrain(${JSON.stringify(fixture.seed)},CityFrontier.regions);
  const world=CityVoxelWorld.createVoxelWorld(atlas),f=world.gateRoad.lodgeFloor;
  const x=f.x-${distance},z=f.z+4.5;
  const p=CityVoxelPhysics.createController(world,{x,z}).snapshot();
  if(world.gateRoad.obstructs(x,p.y,z,world.PLAYER_HEIGHT,.27))throw Error('lodge approach obstructed');
  const yaw=Math.PI/2,pitch=Math.atan2(f.y+10-(p.y+world.EYE_HEIGHT),${distance}+.5);
  if(!Number.isFinite(pitch)||Math.abs(pitch)>1)throw Error('invalid lodge approach pitch');
  return {x,z,y:p.y,yaw,pitch,version:atlas.version};
  })()`);
 }
 const amberLintel='lodge(0,3,9,1,2,3,amber);',brownLintel='lodge(0,3,9,1,2,3,lodgeWall);';
 assert.equal(originalWorld.body.split(amberLintel).length,2,'unique lodge lintel material anchor');
 async function lodgePair(label,body,expected,lodgePose){
  const lodgeSaved=JSON.stringify({version:lodgePose.version,seed:fixture.seed,x:lodgePose.x,y:lodgePose.z,vertical:lodgePose.y,yaw:lodgePose.yaw,pitch:lodgePose.pitch});
  await navigate(base+'index.html');
  await cacheWorld(body);
  await evaluate('localStorage.setItem('+JSON.stringify(pickupPos)+','+JSON.stringify(lodgeSaved)+');true');
  await navigate(play);
  await until(()=>evaluate('typeof CityVoxelWorld!=="undefined"&&!!document.querySelector("#city-voxel-status")'),'lodge '+label+' bootstrap');
  await evaluate("document.querySelector('#start-button').click();true");
  await rendererReady('canvas');
  const color=await evaluate(`(()=>{
   const w=CityVoxelWorld.createVoxelWorld(CityTerrainWorld.createTerrain(${JSON.stringify(fixture.seed)},CityFrontier.regions));
   const f=w.gateRoad.lodgeFloor;
   return w.gateRoad.parts.filter(p=>p.x===f.x&&p.z===f.z+3&&p.y===f.y+9&&p.w===1&&p.h===2&&p.d===3&&p.solid).map(p=>p.color);
  })()`);
  assert.deepEqual(color,[expected],'loaded lodge '+label+' material');
  async function checkPose(){
   const p=await state();
   assert.ok(Math.hypot(p.x-lodgePose.x,p.z-lodgePose.z)<.1&&Math.abs(p.elevation-lodgePose.y)<.1,'matching lodge camera position');
   assert.ok(Math.abs(Math.atan2(Math.sin(p.lookYaw-lodgePose.yaw),Math.cos(p.lookYaw-lodgePose.yaw)))<.03&&Math.abs(p.lookPitch-lodgePose.pitch)<.03,'matching lodge camera direction');
   assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),'1','lodge captures preserve pickup');
  }
  await checkPose();
  const canvas=await capturePng('canvas-lodge-'+label+'.png');
  await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
  await rendererReady('webgl');
  await checkPose();
  const webgl=await capturePng('webgl-lodge-'+label+'.png');
  return {canvas,webgl};
 }
 async function lintelDifferential(amber,brown,renderer){
  const receipt=await evaluate(`(async()=>{
   async function decode(data){
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);img.close();
    return {w:c.width,h:c.height,p:ctx.getImageData(0,0,c.width,c.height).data};
   }
   const a=await decode(${JSON.stringify(amber)}),b=await decode(${JSON.stringify(brown)});
   if(a.w!==b.w||a.h!==b.h)throw Error('lodge capture dimensions differ');
   const left=Math.floor(a.w*.25),right=Math.floor(a.w*.75),top=Math.floor(a.h*.25),bottom=Math.floor(a.h*.75);
   let count=0,minX=right,minY=bottom,maxX=-1,maxY=-1;
   for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    const i=(y*a.w+x)*4;
    if(a.p[i+3]>240&&b.p[i+3]>240&&a.p[i]-b.p[i]>20&&a.p[i+1]-b.p[i+1]>15&&a.p[i]-a.p[i+2]>30){
     count++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
    }
   }
   return {count,bounds:[minX,minY,maxX,maxY],region:[left,top,right,bottom]};
  })()`);
  console.log(JSON.stringify({renderer,lodgeDifferential:receipt}));
  return receipt;
 }
 // Keep the released close fixture and add a separate 5 m approach (20 voxels).
 // Both renderers must be measured before judging the cue at each distance.
 for(const distance of [10,20]){
  const suffix=distance===10?'':'-20vox';
  const lodgePose=await lodgePoseAt(distance);
  console.log(JSON.stringify({lodgeApproachVoxels:distance,pose:lodgePose}));
  try{
   const amber=await lodgePair('amber'+suffix,originalWorld.body,[1,.73,.27],lodgePose);
   const brown=await lodgePair('brown-control'+suffix,originalWorld.body.replace(amberLintel,brownLintel),[.48,.31,.19],lodgePose);
   const canvas=await lintelDifferential(amber.canvas,brown.canvas,'canvas'+suffix);
   const webgl=await lintelDifferential(amber.webgl,brown.webgl,'webgl'+suffix);
   assert.ok(canvas.count>=32,'canvas'+suffix+' lodge-specific amber differential: '+JSON.stringify(canvas));
   assert.ok(webgl.count>=32,'webgl'+suffix+' lodge-specific amber differential: '+JSON.stringify(webgl));
  }finally{
   await navigate(base+'index.html');
   await cacheWorld(originalWorld.body);
   await evaluate('localStorage.setItem('+JSON.stringify(key)+',"1");true');
  }
 }

 // Find a reproducible approach to a real solid gate part using the exact
 // world/controller used by the page. Reject fixtures stopped by steep terrain.
 // The cache restoration above leaves us on the offline notice, not the game.
 await navigate(play);
 await until(()=>evaluate('typeof CityTerrainWorld!=="undefined"&&typeof CityFrontier!=="undefined"&&typeof CityVoxelWorld!=="undefined"&&typeof CityVoxelPhysics!=="undefined"'),'collision fixture runtime');
 const wall=await evaluate(`(()=>{
  const atlas=CityTerrainWorld.createTerrain(${JSON.stringify(fixture.seed)},CityFrontier.regions);
  const world=CityVoxelWorld.createVoxelWorld(atlas);
  for(const p of world.gateRoad.parts){
   if(!p.solid||p.h<world.PLAYER_HEIGHT||p.d<2)continue;
   const x=p.x-1.5,z=p.z+p.d/2;
   let ctrl;try{ctrl=CityVoxelPhysics.createController(world,{x,z});}catch{continue;}
   const initial=ctrl.snapshot();
   if(world.gateRoad.obstructs(x,initial.y,z,world.PLAYER_HEIGHT,.27))continue;
   for(let i=0;i<60;i++)ctrl.tick({right:1,yaw:0},1/60);
   const end=ctrl.snapshot();
   if(end.x-x>.25&&end.x-x<1.5&&world.gateRoad.obstructs(end.x+.25,end.y,z,world.PLAYER_HEIGHT,.27)){
    return {x,z,y:initial.y,stopX:end.x,seed:${JSON.stringify(fixture.seed)},version:atlas.version};
   }
  }
  return null;
 })()`);
 assert.ok(wall,'a real solid gate collision approach must exist');
 const posKey='meme-city-terrain-position-v1:'+wall.seed;
 async function collide(renderer){
  // Write only in the offline notice, after the previous game saves on pagehide.
  await navigate(base+'index.html');
  await evaluate('localStorage.setItem('+JSON.stringify(posKey)+','+JSON.stringify(JSON.stringify({version:wall.version,seed:wall.seed,x:wall.x,y:wall.z,vertical:wall.y,yaw:0,pitch:0}))+');true');
  await navigate(play);
  await until(()=>evaluate('!!document.querySelector("#city-voxel-status")'),'collision route');
  if(renderer==='webgl')await evaluate("document.querySelector('#city-compatibility-toggle').click();true");
  await evaluate("document.querySelector('#start-button').click();true");
  await rendererReady(renderer);
  const start=await state();
  assert.ok(Math.hypot(start.x-wall.x,start.z-wall.z)<.1,'same starting collision pose');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'d',code:'KeyD',windowsVirtualKeyCode:68});
  try{
   await until(async()=>{const current=await state();return Math.abs(current.x-wall.stopX)<.03;},renderer+' reaches collision boundary',20000);
   await delay(600);
   const blocked=await state();
   assert.ok(Math.abs(blocked.x-wall.stopX)<.03&&Math.abs(blocked.z-wall.z)<.03,renderer+' must not cross wall');
   return blocked;
  }finally{await send('Input.dispatchKeyEvent',{type:'keyUp',key:'d',code:'KeyD',windowsVirtualKeyCode:68});}
 }
 const canvasCollision=await collide('canvas'),webglCollision=await collide('webgl');
 assert.ok(Math.hypot(canvasCollision.x-webglCollision.x,canvasCollision.z-webglCollision.z)<.03,'identical gate collision across renderers');
 assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(key)+')'),'1');
 console.log(JSON.stringify({passed:true,scope:'mobile-emulated Chromium, Canvas and SwiftShader WebGL Solo',cacheEntries:cache.urls.length,before,moved,restored,pickupPersisted:true,walletRuntime:false,physicalAndroid:false,acceleratedParity:true,webglPickupPersisted,accelerated,wall,canvasCollision,webglCollision},null,2));
}finally{
 ws?.close();chrome?.kill();
 await new Promise(resolve=>server.close(resolve));
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
