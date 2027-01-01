/* First-person Fortress Road building slice. Seed-scoped local save; no wallet or legacy save writes. */
'use strict';
(function(root){
 const VERSION=1;
 const KEY='meme-city-road-build-v1:';
 const CRAFT_KEY='meme-city-road-craft-v1:';
 function validSite(site){
  return !!site&&Number.isSafeInteger(site.x)&&Number.isSafeInteger(site.z)&&
   Math.abs(site.x)<=999990&&Math.abs(site.z)<=999990;
 }
 // Shared candidate coordinates; preview is not a geometry/collision guarantee.
 function placementPosition(site){
  return Object.freeze({x:site.x+5,z:site.z+4});
 }
 function create(seed,storage){
  if(typeof seed!=='string'||!seed||seed.length>128)throw new TypeError('invalid seed');
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function')throw new TypeError('storage required');
  const key=KEY+seed;
  let saved=null;
  try{
   const raw=JSON.parse(storage.getItem(key));
   if(raw&&raw.version===VERSION&&raw.seed===seed&&raw.kind==='workbench'&&
      Number.isSafeInteger(raw.x)&&Number.isSafeInteger(raw.z)&&
      Math.abs(raw.x)<1000000&&Math.abs(raw.z)<1000000)saved=Object.freeze({...raw});
  }catch{}
  let crafted=false;
  let craftRecord;
  let craftReadable=false;
  // A loaded controller must not silently retarget a replaced workbench.
  let observedBench=saved?`${saved.x},${saved.z}`:null;
  let benchInvalidated=false;
  function refresh(){
   // Read through shared localStorage so another open tab's completed build
   // becomes visible without reloading. Reject malformed/future saves.
   try{
    const raw=storage.getItem(key);
    const record=raw===null?null:JSON.parse(raw);
    saved=record&&record.version===VERSION&&record.seed===seed&&
     record.kind==='workbench'&&Number.isSafeInteger(record.x)&&
     Number.isSafeInteger(record.z)&&Math.abs(record.x)<1000000&&
     Math.abs(record.z)<1000000?Object.freeze({...record}):null;
    if(observedBench!==null&&(!saved||`${saved.x},${saved.z}`!==observedBench))benchInvalidated=true;
    if(saved&&observedBench===null)observedBench=`${saved.x},${saved.z}`;
   }catch{if(observedBench!==null)benchInvalidated=true;saved=null;}
   // A craft-only read failure must not invalidate an otherwise valid bench.
   crafted=false;
   craftReadable=false;craftRecord=undefined;
   if(saved&&!benchInvalidated&&saved.craftBlocked!==true){
    try{craftRecord=storage.getItem(CRAFT_KEY+seed);craftReadable=true;crafted=craftRecord==='torch-1';}catch{}
   }
  }
  refresh();
  return Object.freeze({
   get crafted(){refresh();return crafted;},
   craftAvailability(position){
    refresh();
    const status=reason=>Object.freeze({available:reason==='ready',reason});
    if(benchInvalidated)return status('bench-invalidated');
    if(!saved)return status('no-bench');
    if(saved.craftBlocked===true)return status('craft-blocked');
    if(crafted)return status('already-crafted');
    if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.z))return status('invalid-position');
    if(Math.hypot(position.x-saved.x,position.z-saved.z)>=10)return status('out-of-range');
    if(!craftReadable)return status('storage-unavailable');
    if(craftRecord!==null)return status('occupied-record');
    return status('ready');
   },
   craftTorch(position,site){
    // Crafting happens at the actual saved workbench, not the supply cache.
    // This matters when the cache and workbench are several voxels apart.
    refresh();
    if(!saved||benchInvalidated||saved.craftBlocked===true||crafted||!position||!Number.isFinite(position.x)||!Number.isFinite(position.z)||
       Math.hypot(position.x-saved.x,position.z-saved.z)>=10)return false;
    try{
     // A second open tab may have crafted since this controller was created.
     // Never silently replace an existing or malformed crafting record.
     const persisted=JSON.parse(storage.getItem(key));
     // Never craft against a deleted, replaced or future-version workbench.
     if(!persisted||persisted.version!==VERSION||persisted.seed!==seed||
        persisted.kind!=='workbench'||persisted.craftBlocked===true||persisted.x!==saved.x||persisted.z!==saved.z)return false;
     const current=storage.getItem(CRAFT_KEY+seed);
     if(current!==null)return false;
     storage.setItem(CRAFT_KEY+seed,'torch-1');
     if(storage.getItem(CRAFT_KEY+seed)!=='torch-1')return false;
    }catch{return false;}
    crafted=true;return true;
   },
   get placed(){refresh();return saved;},
   placementAvailability(suppliesClaimed,position,site){
    refresh();
    const status=reason=>Object.freeze({available:reason==='ready',reason});
    if(benchInvalidated)return status('bench-invalidated');
    // Only a confirmed absent record permits placement.
    try{if(storage.getItem(key)!==null)return status('occupied-record');}catch{return status('storage-unavailable');}
    if(saved)return status('occupied-record');
    if(!suppliesClaimed)return status('supplies-required');
    if(!validSite(site))return status('invalid-site');
    if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.z))return status('invalid-position');
    if(Math.hypot(position.x-site.x,position.z-site.z)>=10)return status('out-of-range');
    // Readability is required, but an orphan marker must remain preserved.
    try{storage.getItem(CRAFT_KEY+seed);}catch{return status('storage-unavailable');}
    return status('ready');
   },
   placementPreview(suppliesClaimed,position,site){
    const status=this.placementAvailability(suppliesClaimed,position,site);
    return Object.freeze({...status,position:status.available?placementPosition(site):null});
   },
   canPlace(suppliesClaimed,position,site){
    return this.placementAvailability(suppliesClaimed,position,site).available;
   },
   place(suppliesClaimed,position,site){
    if(!this.canPlace(suppliesClaimed,position,site))return false;
    let next;
    try{
     // A pre-existing craft marker without a bench is not a valid reward.
     // Preserve it for inspection but bind the new bench to a blocked craft state.
     const orphan=storage.getItem(CRAFT_KEY+seed)!==null;
     next=Object.freeze({version:VERSION,seed,kind:'workbench',
      ...placementPosition(site),...(orphan?{craftBlocked:true}:{})});
     // A second tab may have placed a bench since this controller loaded.
     // Preserve existing, corrupt, or future-version records rather than overwriting.
     if(storage.getItem(key)!==null)return false;
     storage.setItem(key,JSON.stringify(next));
     if(storage.getItem(key)!==JSON.stringify(next))return false;
    }catch{return false;}
    saved=next;observedBench=`${next.x},${next.z}`;benchInvalidated=false;return true;
   }
  });
 }
 root.CityRoadBuilding=Object.freeze({create,VERSION,KEY,CRAFT_KEY});
})(typeof window==='undefined'?globalThis:window);
