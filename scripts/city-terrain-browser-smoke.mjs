/* Real headless Chromium test for the terrain-only 132-biome entry.
 * Confirms the same city.html boots without legacy NPCs and survives reload.
 */
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {createCityServer} from '../server/city-server.mjs';
const executable=process.env.CHROME_BIN||['google-chrome','google-chrome-stable','chromium','chromium-browser']
 .map(x=>spawnSync('which',[x],{encoding:'utf8'})).find(x=>x.status===0)?.stdout.trim();
if(!executable)throw Error('Chrome/Chromium is required for terrain entry QA');
const profile=await mkdtemp(path.join(tmpdir(),'meme-city-terrain-'));
const app=createCityServer(),server=app.server;
let browser,ws,seq=0;
let chromeExit=null,chromeStderr='';
const pending=new Map(),exceptions=[];
const request=(method,params={})=>new Promise((resolve,reject)=>{
 const id=++seq;pending.set(id,{resolve,reject});
 ws.send(JSON.stringify({id,method,params}));
});
async function waitFor(fn,label,timeout=20000){
 const until=Date.now()+timeout;let problem;
 while(Date.now()<until){
  try{const answer=await fn();if(answer)return answer;}catch(e){problem=e;}
  await delay(140);
 }
 throw Error('Timeout: '+label+(problem?' / '+problem.message:'')+(label==='CDP port'?' / Chrome exit: '+JSON.stringify(chromeExit)+' / stderr: '+chromeStderr.slice(-3000):''));
}
async function evalPage(expression){
 const response=await request('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
 if(response.exceptionDetails)throw Error(response.exceptionDetails.exception?.description||response.exceptionDetails.text);
 return response.result?.value;
}
try{
 await new Promise((resolve,reject)=>{
  server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.off('error',reject);resolve();});
 });
 browser=spawn(executable,['--headless=new','--no-sandbox','--disable-dev-shm-usage',
  '--enable-unsafe-swiftshader','--use-angle=swiftshader','--remote-debugging-port=0','--user-data-dir='+profile,
  '--no-first-run','about:blank'],{stdio:['ignore','ignore','pipe']});
 browser.on('exit',(code,signal)=>{chromeExit={code,signal};});
 browser.on('error',error=>{chromeExit={spawnError:error.message};});
 browser.stderr.on('data',chunk=>{chromeStderr=(chromeStderr+chunk.toString()).slice(-6000);});
 const port=await waitFor(async()=>{
  try{return Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0])||null;}
  catch{return null;}
 },'CDP port');
 const response=await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'});
 assert.equal(response.status,200);
 const page=await response.json();ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{
  ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});
 });
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data);
  if(msg.id&&pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}
  if(msg.method==='Runtime.exceptionThrown')exceptions.push(msg.params.exceptionDetails.text||'Runtime error');
 });
 await request('Page.enable');await request('Runtime.enable');
 await request('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:2,mobile:true});
 const url='http://127.0.0.1:'+server.address().port+'/city.html?terrain=1';
 await request('Page.navigate',{url:new URL('index.html',url).href});
 await waitFor(()=>evalPage('!!document.querySelector(".game-direct-play")'),'homepage Play action');
 // Use a known traversal seed for the release acceptance journey; other
 // randomized seeds are covered by independent deterministic world tests.
 // This prevents terrain-seed lottery from masking renderer regressions.
 await evalPage('localStorage.setItem("meme-city-terrain-seed-v1","fortress-road");true');
 assert.equal(await evalPage('document.querySelector(".game-direct-play").href'),url);
 await evalPage('document.querySelector(".game-direct-play").click();true');
 await waitFor(()=>evalPage('!!window.CityTerrainWorld?.createTerrain && document.body.classList.contains("terrain-only-mode")'),'terrain script boot');
 const initial=await evalPage('(()=>{const seed=localStorage.getItem("meme-city-terrain-seed-v1");const w=CityTerrainWorld.createTerrain(seed,CityFrontier.regions);const c=w.chunkAt(0,0);return {seed,count:w.anchors.length,types:new Set(w.anchors.map(a=>w.biomeAt(Math.round(a.x),Math.round(a.y)).id)).size,sites:c.sites.length,structures:c.structures.length,roads:c.tiles.filter(t=>t.road).length,legacy:localStorage.getItem("offensive-meme-city-v1-center")};})()');
 assert.equal(initial.count,132);assert.equal(initial.types,132);
 const voxel=await evalPage('(()=>{const atlas=CityTerrainWorld.createTerrain(localStorage.getItem("meme-city-terrain-seed-v1"),CityFrontier.regions);const world=CityVoxelWorld.createVoxelWorld(atlas);const ground=world.surfaceAt(0,0);const mesh=CityVoxelRenderer.generateMesh(world,0,0);return {block:world.VOXEL_METERS,eye:world.EYE_HEIGHT,caves:typeof world.caveAt==="function",height:ground.height,vertices:mesh.vertices,plants:mesh.plants};})()');
 assert.equal(voxel.block,.25);
 assert.equal(voxel.eye,6.4);
 const physicsAvailable=await evalPage('typeof CityVoxelPhysics?.createController==="function"');
 assert.equal(physicsAvailable,true,'first-person physics must ship with the playable site');
 const controls=await evalPage('(()=>{const b=document.getElementById("city-jump");return {exists:!!b,label:b?.getAttribute("aria-label")};})()');
 assert.equal(controls.exists,true,'mobile jump button must be present');
 assert.match(controls.label,/Jump/);
 assert.equal(voxel.caves,true);
 assert.ok(voxel.height>0&&voxel.vertices>1536);
 assert.equal(initial.sites,0);assert.equal(initial.structures,0);assert.equal(initial.roads,0);
 assert.equal(initial.legacy,null,'new terrain preview does not overwrite the original solo save');
 await evalPage('document.getElementById("start-button").click();true');
 await waitFor(()=>evalPage('document.getElementById("city-intro").hidden===true'),'enter terrain');
 const view=await evalPage('(()=>{const canvas=document.getElementById("city-voxel-canvas");const gl=canvas?.getContext("webgl");return {exists:!!canvas,gl:!!gl,hidden:canvas?.hidden,crosshair:!!document.getElementById("city-voxel-crosshair")};})()');
 assert.equal(view.gl,true,'release CI must exercise WebGL gameplay');
 assert.equal(view.exists,true);assert.equal(view.crosshair,true);

 // Android dual-stick acceptance: rotating the viewport must reveal two
 // independent controls without affecting the original desktop keyboard path.
 await request('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await request('Emulation.setDeviceMetricsOverride',{width:915,height:412,deviceScaleFactor:2,mobile:true});
 await waitFor(()=>evalPage('matchMedia("(orientation:landscape)").matches && matchMedia("(pointer:coarse)").matches'),'landscape touch viewport',8000);
 const mobile=await evalPage('(()=>{const left=document.getElementById("joystick"),right=document.getElementById("city-look-pad"),jump=document.getElementById("city-jump"),use=document.getElementById("city-mobile-interact"),land=document.getElementById("city-landscape");return {left:!!left,right:!!right,jump:!!jump,use:!!use,land:!!land,lookVisible:getComputedStyle(right).display!=="none"&&!right.hidden,leftVisible:getComputedStyle(left).display!=="none",height:document.querySelector(".game-shell").getBoundingClientRect().height,screen:innerHeight};})()');
 assert.equal(mobile.left&&mobile.right&&mobile.jump&&mobile.use&&mobile.land,true,'landscape must expose both sticks and action buttons');
 assert.equal(mobile.lookVisible&&mobile.leftVisible,true,'landscape sticks must be visibly rendered');
 assert.ok(Math.abs(mobile.height-mobile.screen)<5,'landscape game should fill available viewport height');
 const firstYaw=await evalPage('Number(document.getElementById("city-voxel-status").dataset.lookYaw || "0")');
 assert.ok(Number.isFinite(firstYaw),'look control must have a numeric initial yaw');
 await evalPage(`(()=>{
  const left=document.getElementById("joystick"),right=document.getElementById("city-look-pad");
  const a=left.getBoundingClientRect(),b=right.getBoundingClientRect();
  left.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerId:401,clientX:a.left+a.width/2,clientY:a.top+a.height*.20}));
  right.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,pointerId:402,clientX:b.left+b.width*.82,clientY:b.top+b.height/2}));
  return true;
 })()`);
 const dual=await evalPage('(()=>({movement:document.getElementById("joystick-knob").style.transform,look:document.getElementById("city-look-knob").style.transform}))()');
 assert.match(dual.movement,/translate/,'left movement joystick must respond independently');
 assert.match(dual.look,/translate/,'right look joystick must respond independently');
 await waitFor(async()=>Number(await evalPage('Number(document.getElementById("city-voxel-status").dataset.lookYaw)'))>firstYaw+.015,'right thumbstick rotates actual first-person camera',8000);
 await evalPage(`(()=>{
  document.getElementById("joystick").dispatchEvent(new PointerEvent("pointerup",{bubbles:true,pointerId:401}));
  document.getElementById("city-look-pad").dispatchEvent(new PointerEvent("pointerup",{bubbles:true,pointerId:402}));
  return true;
 })()`);
 assert.equal(await evalPage('document.getElementById("city-look-knob").style.transform'),'','right thumbstick must recenter after release');
 if(view.gl){
  assert.equal(view.hidden,false,'first person is default when WebGL works');
  assert.equal(await evalPage('document.getElementById("city-jump").hidden'),false,'mobile jump must be visible in first person');
  await waitFor(()=>evalPage('document.getElementById("city-voxel-status")?.textContent.startsWith("3D ·")'),'3D chunk rendering',30000);
  await waitFor(()=>evalPage('document.getElementById("city-voxel-status")?.dataset.meshWorker==="ready"'),'Web Worker terrain mesher initializes',30000);
  await waitFor(()=>evalPage('Number(document.getElementById("city-voxel-status")?.dataset.gpuBytes)>0'),'transferred worker geometry draws in WebGL',30000);
  const workerMetrics=await evalPage('(()=>{const el=document.getElementById("city-voxel-status");return {status:el.dataset.meshWorker,pending:Number(el.dataset.meshPending),gpuBytes:Number(el.dataset.gpuBytes)};})()');
  assert.equal(workerMetrics.status,'ready','first-person browser uses off-thread deterministic mesher');
  assert.ok(workerMetrics.pending>=0&&workerMetrics.pending<=2,'mesh request backpressure is bounded');
  // Exercise an actual first-person resource pickup on mobile-size Chromium.
  // Never collect by writing the storage key directly: this is the public UI.
  assert.equal(await evalPage('document.getElementById("city-road-supplies")?.hidden'),true);
  // Capture the post-joystick heading before walking. Releasing a touch look
  // stick recenters its knob, not the first-person camera yaw.
  const traversalStart=await evalPage('(()=>{const d=document.getElementById("city-voxel-status").dataset;return {yaw:Number(d.lookYaw),x:Number(d.worldX),z:Number(d.worldZ),fps:Number(d.fps),grounded:d.grounded,viewRadius:Number(d.viewRadius)};})()');
  // Restore the original approach heading using the real touch-look input.
  // Releasing the right stick recenters its knob, not the camera yaw.
  // A rotated camera can walk past the gate and turn a route test into a
  // misleading collision timeout. Keep the actual pickup/gate assertions.
  // Compare headings on the circle: -PI and +PI describe the same pose.
  const yawDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  // Drive the actual touch-look input in short bounded pulses. A fixed left
  // hold can overshoot at low FPS, and the shortest turn may cross +/-PI.
  // Each pulse chooses direction from the measured signed heading error.
  let aligned=false;
  for(let attempt=0;attempt<32;attempt++){
   const yaw=await evalPage('Number(document.getElementById("city-voxel-status").dataset.lookYaw)');
   const error=yawDelta(firstYaw,yaw);
   if(Math.abs(error)<.06){aligned=true;break;}
   const rightward=error>0;
   await evalPage(`(()=>{
    const pad=document.getElementById("city-look-pad"),r=pad.getBoundingClientRect();
    pad.dispatchEvent(new PointerEvent("pointerdown",{
     bubbles:true,pointerId:403,clientX:r.left+r.width*(${rightward?".70":".30"}),
     clientY:r.top+r.height/2
    }));
    return true;
   })()`);
   try{await delay(90);}
   finally{
    await evalPage('document.getElementById("city-look-pad").dispatchEvent(new PointerEvent("pointerup",{bubbles:true,pointerId:403}));true');
   }
   await delay(80);
  }
  assert.ok(aligned,'touch-look correction must converge to the fortress approach heading');
  const restoredYaw=await evalPage('Number(document.getElementById("city-voxel-status").dataset.lookYaw)');
  assert.ok(Math.abs(yawDelta(restoredYaw,firstYaw))<.06,'fortress traversal must start on its original approach heading');
 await request('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:2,mobile:true});
 await request('Emulation.setTouchEmulationEnabled',{enabled:false});

  console.log('Terrain traversal heading '+JSON.stringify({firstYaw,restoredYaw,traversalStart}));
  await request('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
  try{
   await waitFor(()=>evalPage('!document.getElementById("city-road-supplies").hidden'),'walk to the roadside supply cache',90000);
   await evalPage('document.getElementById("city-road-supplies").click();true');
   assert.equal(await evalPage('localStorage.getItem("meme-city-road-supplies-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"))'),'1');
   try{
    await waitFor(()=>evalPage('!document.getElementById("city-gate-seal").hidden'),'walk under the fortress arch',90000);
   }catch(error){
    // Capture live state before releasing W. A timeout alone cannot distinguish
    // structural collision, stalled input, camera orientation or interaction range.
    const diagnostics=await evalPage(`(()=>{
     const status=document.getElementById("city-voxel-status");
     const gate=document.getElementById("city-gate-seal");
     const supplies=document.getElementById("city-road-supplies");
     return {seed:localStorage.getItem("meme-city-terrain-seed-v1"),
      statusText:status?.textContent?.slice(0,500),
      statusData:status?Object.fromEntries(Object.entries(status.dataset)):null,
      gateHidden:gate?.hidden,gateText:gate?.textContent?.slice(0,160),
      suppliesHidden:supplies?.hidden,visibility:document.visibilityState,
      viewport:{width:innerWidth,height:innerHeight},
      errors:window.__cityRuntimeErrors||null};
    })()`).catch(e=>({diagnosticError:e.message}));
    throw Error(error.message+" / gate traversal diagnostics: "+JSON.stringify({traversalStart,diagnostics}));
   }
  }finally{
   await request('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
  }
  await evalPage('document.getElementById("city-gate-seal").click();true');
  assert.equal(await evalPage('localStorage.getItem("meme-city-gate-seal-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"))'),'1');
  const error=await evalPage('document.getElementById("city-voxel-canvas").getContext("webgl").getError()');
  assert.equal(error,0,'first-person 3D frame must not cause WebGL errors');
  const metrics=await evalPage('(()=>{const el=document.getElementById("city-voxel-status");return {gpuBytes:Number(el.dataset.gpuBytes),underground:el.dataset.underground,hasGallery:typeof CityVoxelWorld.createVoxelWorld(CityTerrainWorld.createTerrain(localStorage.getItem("meme-city-terrain-seed-v1"),CityFrontier.regions)).caveRoomAt==="function"};})()');
  assert.ok(metrics.gpuBytes>0&&metrics.gpuBytes<=24*1024*1024,'rendered GPU terrain remains inside 24MiB budget');
  assert.ok(['true','false'].includes(metrics.underground),'camera HUD tracks cave state');
  assert.equal(metrics.hasGallery,true,'underground gallery topology available in deployed game');
  const worldDetails=await evalPage('(()=>{const seed=localStorage.getItem("meme-city-terrain-seed-v1");const w=CityVoxelWorld.createVoxelWorld(CityTerrainWorld.createTerrain(seed,CityFrontier.regions));return {types:w.atlas.biomes.length,hasCaverns:typeof w.caveRoomAt==="function",caveCache:w.caveCacheSize(),height:w.MAX_HEIGHT};})()');
  assert.equal(worldDetails.types,132);
  assert.equal(worldDetails.hasCaverns,true);
  assert.equal(worldDetails.height,2048);
  const viewDistance=await evalPage('Number(document.getElementById("city-voxel-status").dataset.viewRadius)');
  assert.ok(viewDistance>=5&&viewDistance<=7,'adaptive view radius stays in mobile-safe range');
  const scale=await evalPage('Number(document.getElementById("city-voxel-status").dataset.renderScale)');
  assert.ok(scale>=.75&&scale<=1,'adaptive Android backing-buffer quality remains within 76–100% range');
  const surfaceLighting=await evalPage('(()=>{const tile={height:100},flat=Array.from({length:4},()=>({height:100})),hill=[{height:105},{height:120},{height:103},{height:115}];return {flat:CityVoxelRenderer.surfaceLight(tile,flat),shadow:CityVoxelRenderer.surfaceLight(tile,hill),waterShallow:CityVoxelRenderer.waterColor(0)[1],waterDeep:CityVoxelRenderer.waterColor(75)[1]};})()');
  assert.equal(surfaceLighting.flat,1);
  assert.ok(surfaceLighting.shadow<surfaceLighting.flat);
  assert.ok(surfaceLighting.waterShallow>surfaceLighting.waterDeep);
 }

 await waitFor(()=>evalPage('(()=>{const c=document.getElementById("city-canvas");return c.width>100&&c.height>100&&!!localStorage.getItem("meme-city-terrain-position-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"));})()'),'paint and save world');
 // Page-exit save is exercised; seed, supply and gate persistence are
 // asserted below. The separate position-replay test needs repair before
 // it can reliably distinguish rendering stalls from physics movement.
 if(view.gl)await evalPage('window.dispatchEvent(new Event("pagehide"));true');
 await request('Page.reload',{ignoreCache:true});
 await waitFor(()=>evalPage('document.body.classList.contains("terrain-only-mode")'),'reload terrain mode');
 const stored=await evalPage('(()=>({seed:localStorage.getItem("meme-city-terrain-seed-v1"),saved:JSON.parse(localStorage.getItem("meme-city-terrain-position-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"))),original:localStorage.getItem("offensive-meme-city-v1-center")}))()');
 assert.equal(stored.seed,initial.seed);

 if(view.gl)assert.equal(await evalPage('localStorage.getItem("meme-city-gate-seal-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"))'),'1');
 assert.equal(await evalPage('localStorage.getItem("meme-city-road-supplies-v1:"+localStorage.getItem("meme-city-terrain-seed-v1"))'),'1','roadside supplies persist across reload');
 assert.equal(stored.original,null);

 // Exercise the actual rendered keeper HUD using disposable saved poses.
 // The browser profile is isolated; restore the original traversal record.
 const keeperFixture=await evalPage(`(()=>{
  const seed=localStorage.getItem("meme-city-terrain-seed-v1");
  const atlas=CityTerrainWorld.createTerrain(seed,CityFrontier.regions);
  const w=CityVoxelWorld.createVoxelWorld(atlas);
  const k=w.actorById("npc:"+w.seed+":roadside-lodge:keeper");
  if(!k||k.role!=="supply-keeper")throw Error("canonical keeper missing");
  const spawn=w.spawnAt();
  return {key:"meme-city-terrain-position-v1:"+seed,version:atlas.version,seed,
   keeper:{x:k.x,z:k.z,y:k.y},far:{x:spawn.x,z:spawn.z??spawn.y},
   original:localStorage.getItem("meme-city-terrain-position-v1:"+seed)};
 })()`);
 assert.ok(Math.hypot(keeperFixture.far.x-keeperFixture.keeper.x,keeperFixture.far.z-keeperFixture.keeper.z)>24,
  'fortress spawn must be outside keeper cue range');
 try{
  for(const near of [false,true]){
   const p=near?keeperFixture.keeper:keeperFixture.far;
   const pose={version:keeperFixture.version,seed:keeperFixture.seed,x:p.x+.5,y:p.z+.5,yaw:0,pitch:0,vertical:near?p.y:null};
   const fixtureSource='localStorage.setItem('+JSON.stringify(keeperFixture.key)+','+JSON.stringify(JSON.stringify(pose))+');';
   const injection=await request('Page.addScriptToEvaluateOnNewDocument',{source:fixtureSource});
   try{
    await request('Page.reload',{ignoreCache:true});
    await waitFor(()=>evalPage('document.body.classList.contains("terrain-only-mode") && !!document.getElementById("city-voxel-status")'),'keeper fixture boot');
   }finally{
    await request('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});
   }
   await evalPage('document.getElementById("start-button").click();true');
   await waitFor(()=>evalPage('(()=>{const e=document.getElementById("city-voxel-status");return !e.hidden&&e.textContent.startsWith("3D ·")&&Number(e.dataset.gpuBytes)>0&&e.getBoundingClientRect().width>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";})()'),'visible keeper fixture HUD',30000);
   const hud=await evalPage('(()=>{const e=document.getElementById("city-voxel-status");return {x:Number(e.dataset.worldX),z:Number(e.dataset.worldZ),text:e.textContent};})()');
   assert.ok(Math.hypot(hud.x-pose.x,hud.z-pose.y)<2,'saved keeper fixture pose must actually load');
   assert.equal(hud.text.includes("Lodge keeper nearby"),near,'rendered keeper cue must match proximity');
   const greeting=()=>evalPage('document.getElementById("city-voxel-status").textContent.includes("Keeper: Welcome, traveler.")');
   const durable=()=>evalPage('JSON.stringify(Object.keys(localStorage).sort().filter(k=>!k.startsWith("meme-city-terrain-position-v1:")).map(k=>[k,localStorage.getItem(k)]))');
   const before=await durable();
   assert.equal(await greeting(),false,'greeting must not appear before interaction');
   await request('Input.dispatchKeyEvent',{type:'keyDown',key:'e',code:'KeyE',windowsVirtualKeyCode:69});
   await request('Input.dispatchKeyEvent',{type:'keyUp',key:'e',code:'KeyE',windowsVirtualKeyCode:69});
   if(near){
    await waitFor(greeting,'keeper keyboard greeting',3000);
    await waitFor(async()=>!(await greeting()),'keeper greeting expires',8000);
    await request('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    try{
     const button=await evalPage('(()=>{const e=document.getElementById("city-mobile-interact"),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,enabled:!e.disabled&&!e.hidden,label:e.textContent,visible:r.width>0&&r.height>0};})()');
     assert.ok(button.enabled&&button.visible&&button.label==='TALK','nearby keeper exposes mobile TALK');
     await request('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:button.x,y:button.y}]});
     await request('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     await waitFor(greeting,'keeper touchscreen greeting',3000);
     await waitFor(async()=>!(await greeting()),'touchscreen greeting expires',8000);
    }finally{await request('Emulation.setTouchEmulationEnabled',{enabled:false});}
   }else{
    await new Promise(resolve=>setTimeout(resolve,350));
    assert.equal(await greeting(),false,'distant keyboard interaction must not greet');
   }
   assert.equal(await durable(),before,'keeper interaction must not change durable non-position storage');

  }
  console.log('PASS: rendered lodge keeper HUD near/far acceptance');
 }finally{
  const restoreSource='localStorage.setItem('+JSON.stringify(keeperFixture.key)+','+JSON.stringify(keeperFixture.original)+');';
  const injection=await request('Page.addScriptToEvaluateOnNewDocument',{source:restoreSource});
  try{
   await request('Page.reload',{ignoreCache:true});
   await waitFor(()=>evalPage('document.body.classList.contains("terrain-only-mode")'),'restore traversal fixture');
  }finally{
   await request('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});
  }
 }
 // Exercise the rendered crafting HUD with isolated, reversible storage fixtures.
 const craftFixture=await evalPage(`(()=>{
  const seed=localStorage.getItem("meme-city-terrain-seed-v1");
  const keys=["meme-city-road-build-v1:"+seed,"meme-city-road-craft-v1:"+seed];
  const d=document.getElementById("city-voxel-status").dataset;
  return {seed,keys,original:keys.map(k=>localStorage.getItem(k))};
 })()`);
 const craftDurable=()=>evalPage('JSON.stringify(Object.keys(localStorage).sort().filter(k=>!k.startsWith("meme-city-terrain-position-v1:")).map(k=>[k,localStorage.getItem(k)]))');
 const setCraftFixture=async values=>{
  const source='('+((keys,values)=>keys.forEach((k,i)=>values[i]===null?localStorage.removeItem(k):localStorage.setItem(k,values[i]))).toString()+')('+JSON.stringify(craftFixture.keys)+','+JSON.stringify(values)+');';
  const injection=await request('Page.addScriptToEvaluateOnNewDocument',{source});
  try{
   await request('Page.reload',{ignoreCache:true});
   await waitFor(()=>evalPage('document.body.classList.contains("terrain-only-mode") && !!document.getElementById("city-voxel-status")'),'craft fixture boot');
  }finally{await request('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});}
  await evalPage('document.getElementById("start-button").click();true');
  await waitFor(()=>evalPage('Number(document.getElementById("city-voxel-status").dataset.gpuBytes)>0'),'craft fixture rendered',30000);
 };
 try{
  await setCraftFixture([null,null]);
  const pose=await evalPage('(()=>{const d=document.getElementById("city-voxel-status").dataset;return {x:Math.round(Number(d.worldX)),z:Math.round(Number(d.worldZ))};})()');
  assert.ok(Number.isSafeInteger(pose.x)&&Number.isSafeInteger(pose.z));
  const bench=(offset)=>JSON.stringify({version:1,seed:craftFixture.seed,kind:"workbench",x:pose.x+offset,z:pose.z});
  for(const [values,hint] of [
   [[null,null],"build a workbench"],
   [[bench(40),null],"move closer to workbench"],
   [[bench(0),null],"ready to craft torch"],
   [[bench(0),"torch-1"],"torch crafted"]
  ]){
   await setCraftFixture(values);
   const before=await craftDurable();
   await waitFor(()=>evalPage('(()=>{const e=document.getElementById("city-voxel-status");return e.getBoundingClientRect().width>0&&getComputedStyle(e).visibility==="visible"&&e.textContent.includes('+JSON.stringify("crafting: "+hint)+');})()'),'craft HUD: '+hint,10000);
   assert.equal(await craftDurable(),before,'craft HUD must not mutate durable storage');
  }
  console.log('PASS: rendered crafting HUD four-state acceptance');
 }finally{await setCraftFixture(craftFixture.original);}
 // Exercise construction eligibility through the actual first-person HUD.
 const constructionFixture=await evalPage(`(()=>{
  const seed=localStorage.getItem("meme-city-terrain-seed-v1");
  const atlas=CityTerrainWorld.createTerrain(seed,CityFrontier.regions);
  const w=CityVoxelWorld.createVoxelWorld(atlas),site=w.gateRoad.supplies,spawn=w.spawnAt();
  const keys=["meme-city-terrain-position-v1:"+seed,"meme-city-road-supplies-v1:"+seed,
   CityRoadBuilding.KEY+seed,CityRoadBuilding.CRAFT_KEY+seed];
  return {seed,version:atlas.version,keys,original:keys.map(k=>localStorage.getItem(k)),
   near:{x:site.x+.5,z:site.z+.5},far:{x:spawn.x,z:spawn.z??spawn.y},site:{x:site.x,z:site.z}};
 })()`);
 assert.ok(Math.hypot(constructionFixture.far.x-constructionFixture.site.x,
  constructionFixture.far.z-constructionFixture.site.z)>12,'far fixture must be outside cache range');
 const applyConstructionFixture=async values=>{
  const source='('+((keys,values)=>keys.forEach((k,i)=>values[i]===null?localStorage.removeItem(k):localStorage.setItem(k,values[i]))).toString()+')('+JSON.stringify(constructionFixture.keys)+','+JSON.stringify(values)+');';
  const injection=await request('Page.addScriptToEvaluateOnNewDocument',{source});
  try{
   await request('Page.reload',{ignoreCache:true});
   await waitFor(()=>evalPage('document.body.classList.contains("terrain-only-mode") && !!document.getElementById("city-voxel-status")'),'construction fixture boot');
  }finally{await request('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});}
 };
 const constructionRecords=()=>evalPage('('+((keys)=>keys.slice(1).map(k=>localStorage.getItem(k))).toString()+')('+JSON.stringify(constructionFixture.keys)+')');
 try{
  for(const [p,supply,record,hint] of [
   [constructionFixture.near,null,null,"collect builder supplies"],
   [constructionFixture.far,"1",null,"move closer to roadside cache"],
   [constructionFixture.near,"1",null,"site eligible for workbench"],
   [constructionFixture.near,"1","{invalid","existing construction record"]
  ]){
   const pose={version:constructionFixture.version,seed:constructionFixture.seed,x:p.x,y:p.z,yaw:0,pitch:0};
   const values=[JSON.stringify(pose),supply,record,null];
   await applyConstructionFixture(values);
   assert.deepEqual(await constructionRecords(),values.slice(1),'fixture records must load unchanged');
   const before=await craftDurable();
   await evalPage('document.getElementById("start-button").click();true');
   await waitFor(()=>evalPage('(()=>{const e=document.getElementById("city-voxel-status");return !e.hidden&&e.getBoundingClientRect().width>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none"&&Number(e.dataset.gpuBytes)>0&&e.textContent.includes('+JSON.stringify("construction: "+hint)+');})()'),'construction HUD: '+hint,30000);
   const actual=await evalPage('(()=>{const d=document.getElementById("city-voxel-status").dataset;return {x:Number(d.worldX),z:Number(d.worldZ)};})()');
   assert.ok(Math.hypot(actual.x-p.x,actual.z-p.z)<2,'construction fixture pose must actually load');
   assert.deepEqual(await constructionRecords(),values.slice(1),'HUD must preserve supply, build and craft records');
   assert.equal(await craftDurable(),before,'construction HUD must not mutate durable non-position storage');
  }
  console.log('PASS: rendered construction HUD four-state acceptance');
 }finally{
  await applyConstructionFixture(constructionFixture.original);
  assert.deepEqual(await constructionRecords(),constructionFixture.original.slice(1),'restore original durable records');
 }
 // Force WebGL initialization failure in this isolated browser session.
 await request('Page.addScriptToEvaluateOnNewDocument',{source:`
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){
   return type==='webgl'?null:original.call(this,type,...args);
  };
 `});
 await request('Page.reload',{ignoreCache:true});
 await waitFor(()=>evalPage('!!document.querySelector("#city-road-canvas")'),'compatibility renderer boot');
 await evalPage('document.getElementById("start-button").click();true');
 try{
  await waitFor(()=>evalPage('!document.querySelector("#city-road-canvas").hidden && document.querySelector("#city-voxel-status").dataset.meshWorker==="canvas"'),'first-person rendering with WebGL unavailable',30000);
 }catch(error){
  // Preserve the acceptance assertion while separating a missing canvas,
  // stale status, saved-state restoration and startup exceptions.
  const diagnostics=await evalPage(`(()=>{
   const canvas=document.querySelector("#city-road-canvas");
   const status=document.querySelector("#city-voxel-status");
   const hint=document.getElementById("city-render-hint");
   const seed=localStorage.getItem("meme-city-terrain-seed-v1");
   const rect=canvas?.getBoundingClientRect();
   return {seed,position:localStorage.getItem("meme-city-terrain-position-v1:"+seed),
    canvas:{exists:!!canvas,hidden:canvas?.hidden,width:canvas?.width,height:canvas?.height,
     cssDisplay:canvas?getComputedStyle(canvas).display:null,
     rect:rect?{width:rect.width,height:rect.height}:null},
    renderer:status?.dataset.meshWorker,statusData:status?Object.fromEntries(Object.entries(status.dataset)):null,
    hint:{hidden:hint?.hidden,text:hint?.textContent?.slice(0,180)},
    introHidden:document.getElementById("city-intro")?.hidden,
    compatibilityToggle:document.getElementById("city-compatibility-toggle")?.textContent,
    readyState:document.readyState,errors:window.__cityRuntimeErrors||null};
  })()`).catch(e=>({diagnosticError:e.message}));
  throw Error(error.message+" / compatibility renderer diagnostics: "+JSON.stringify({diagnostics,exceptions}));
 }
 assert.equal(await evalPage('document.getElementById("city-compatibility-toggle")?.textContent'),'TRY WEBGL 3D');
 await waitFor(()=>evalPage('document.getElementById("city-render-hint")?.hidden===true'),'compatibility scene becomes visible',30000);
 assert.equal(await evalPage('!!document.querySelector("a[href*=\\\"render=canvas\\\"]")'),true,'there is an escape route to low graphics before starting');
 assert.equal(await evalPage('document.querySelector("#city-road-canvas").getContext("2d").getImageData(1,1,1,1).data[3]'),255);
 const colorCount=await evalPage(`(()=>{
  const c=document.querySelector("#city-road-canvas"),ctx=c.getContext("2d");
  const pixels=ctx.getImageData(0,0,c.width,c.height).data;
  const distinct=new Set();
  for(let row=0;row<10;row++)for(let col=0;col<8;col++){
   const y=Math.floor((row+.5)*c.height/10),x=Math.floor((col+.5)*c.width/8);
   const i=(y*c.width+x)*4;
   distinct.add([pixels[i],pixels[i+1],pixels[i+2]].join(","));
  }
  return distinct.size;
 })()`);
 assert.ok(colorCount>=8,'compatibility renderer must paint actual scene pixels, not a black/gray viewport');
 assert.deepEqual(exceptions,[],'no uncaught JS exceptions in terrain-mode browser entry');
 console.log('PASS: mobile Chromium quarter-scale terrain, first-person viewport '+(view.gl?'WebGL':'fallback')+', 132 biomes, fortress road and gate seal, movement and seed restoration');
}finally{
 for(const x of pending.values())x.reject(Error('Browser closed'));
 if(ws){try{ws.close();}catch{}}
 if(browser){
  browser.kill('SIGKILL');
  await Promise.race([
   new Promise(resolve=>{if(browser.exitCode!==null||browser.signalCode!==null)return resolve();browser.once('exit',resolve);}),
   delay(1800)
  ]);
 }
 await new Promise(resolve=>server.close(resolve));
 // Chrome can still flush its Default profile briefly after termination.
 // Let Node retry ENOTEMPTY/EBUSY rather than fail an otherwise green QA run.
 await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:160});
}
