import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../city-road-building.js',import.meta.url),'utf8');
function api(){
 const sandbox={};vm.runInNewContext(source,sandbox);
 return sandbox.CityRoadBuilding;
}
function storage(){
 const m=new Map();
 return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
}
const site={x:10,z:20},player={x:10,z:20};
test('cannot place before collecting supplies or outside the cache radius',()=>{
 const b=api().create('seed',storage());
 assert.equal(b.place(false,player,site),false);
 assert.equal(b.place(true,{x:100,z:100},site),false);
 assert.equal(b.placed,null);
});
test('placing a workbench saves once and reloads by seed',()=>{
 const store=storage(),a=api();
 const b=a.create('seed-a',store);
 assert.equal(b.place(true,player,site),true);
 assert.equal(b.placed.kind,'workbench');
 assert.equal(b.placed.x,15);assert.equal(b.placed.z,24);
 assert.equal(b.place(true,player,site),false);
 assert.equal(a.create('seed-a',store).placed.kind,'workbench');
 assert.equal(a.create('seed-b',store).placed,null);
});
test('corrupt and mismatched saves cannot unlock a workbench',()=>{
 const store=storage(),a=api();
 store.setItem(a.KEY+'seed',JSON.stringify({version:1,seed:'other',kind:'workbench',x:15,z:24}));
 assert.equal(a.create('seed',store).placed,null);
 store.setItem(a.KEY+'seed','{invalid');
 assert.equal(a.create('seed',store).placed,null);
});
test('storage failure does not claim a placed workbench',()=>{
 const b=api().create('seed',{getItem:()=>null,setItem:()=>{throw Error('quota');}});
 assert.equal(b.place(true,player,site),false);
 assert.equal(b.placed,null);
});

test('crafting requires placed workbench and saves exactly once per seed',()=>{
 const store=storage(),a=api(),b=a.create('craft-seed',store);
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(b.place(true,player,site),true);
 assert.equal(b.craftTorch({x:99,z:99},site),false);
 assert.equal(b.craftTorch(player,site),true);
 assert.equal(b.crafted,true);
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(a.create('craft-seed',store).crafted,true);
 assert.equal(a.create('other-seed',store).crafted,false);
});
test('craft save failures and unplaced forged torch do not unlock crafting',()=>{
 const a=api(),store=storage();
 store.setItem(a.CRAFT_KEY+'seed','torch-1');
 assert.equal(a.create('seed',store).crafted,false);
 const failed={getItem:k=>store.getItem(k),setItem:(k,v)=>{
  if(k.startsWith(a.CRAFT_KEY))throw Error('quota');
  store.setItem(k,v);
 }};
 const b=a.create('seed',failed);
 assert.equal(b.place(true,player,site),true);
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(b.crafted,false);
});

test('crafting uses saved bench location rather than nearby supply cache',()=>{
 const a=api(),store=storage(),b=a.create('bench-proximity',store);
 assert.equal(b.place(true,player,site),true);
 // Near supply cache but 14 blocks from the actual placed workbench.
 assert.equal(b.craftTorch({x:1,z:20},site),false);
 // Outside cache radius but within the bench interaction radius.
 assert.equal(b.craftTorch({x:24,z:24},site),true);
 assert.equal(a.create('bench-proximity',store).crafted,true);
});

test('two open tabs cannot duplicate a torch or overwrite a stale crafting record',()=>{
 const a=api(),store=storage();
 const first=a.create('same-seed',store);
 assert.equal(first.place(true,player,site),true);
 const second=a.create('same-seed',store);
 assert.equal(first.craftTorch(player,site),true);
 assert.equal(second.craftTorch(player,site),false);
 assert.equal(store.getItem(a.CRAFT_KEY+'same-seed'),'torch-1');
 assert.equal(a.create('same-seed',store).crafted,true);
 const third=a.create('other-seed',store);
 assert.equal(third.place(true,player,site),true);
 store.setItem(a.CRAFT_KEY+'other-seed','unsupported-future-version');
 assert.equal(third.craftTorch(player,site),false);
 assert.equal(store.getItem(a.CRAFT_KEY+'other-seed'),'unsupported-future-version');
});

test('stale tabs cannot overwrite a workbench and future saves are preserved',()=>{
 const a=api(),store=storage();
 const first=a.create('shared',store),stale=a.create('shared',store);
 assert.equal(first.place(true,player,site),true);
 const original=store.getItem(a.KEY+'shared');
 assert.equal(stale.place(true,player,{x:20,z:30}),false);
 assert.equal(store.getItem(a.KEY+'shared'),original);
 const future=a.create('future',store);
 store.setItem(a.KEY+'future',JSON.stringify({version:2,seed:'future',kind:'workbench',x:2,z:3}));
 assert.equal(future.place(true,player,site),false);
 assert.equal(JSON.parse(store.getItem(a.KEY+'future')).version,2);
});

test('crafting rejects removed or replaced workbench records after controller load',()=>{
 const a=api(),store=storage(),b=a.create('replaced',store);
 assert.equal(b.place(true,player,site),true);
 store.setItem(a.KEY+'replaced',JSON.stringify({version:2,seed:'replaced',kind:'workbench',x:15,z:24}));
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(store.getItem(a.CRAFT_KEY+'replaced'),null);
 store.setItem(a.KEY+'replaced',JSON.stringify({version:1,seed:'replaced',kind:'workbench',x:16,z:24}));
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(store.getItem(a.CRAFT_KEY+'replaced'),null);
});

test('open tabs observe completed builds and crafting without reload',()=>{
 const a=api(),store=storage(),first=a.create('live-tabs',store),second=a.create('live-tabs',store);
 assert.equal(second.placed,null);
 assert.equal(first.place(true,player,site),true);
 assert.equal(second.placed.kind,'workbench');
 assert.equal(second.canPlace(true,player,site),false);
 assert.equal(first.craftTorch(player,site),true);
 assert.equal(second.crafted,true);
 assert.equal(second.craftTorch(player,site),false);
});
test('removed or future-version records are not displayed by stale tabs',()=>{
 const a=api(),store=storage(),first=a.create('live-invalid',store);
 assert.equal(first.place(true,player,site),true);
 assert.equal(first.craftTorch(player,site),true);
 store.setItem(a.KEY+'live-invalid',JSON.stringify({version:2,seed:'live-invalid',kind:'workbench',x:15,z:24}));
 assert.equal(first.placed,null);
 assert.equal(first.crafted,false);
 assert.equal(first.craftTorch(player,site),false);
});

test('malformed or out-of-range road sites never persist invalid workbench coordinates',()=>{
 const a=api(),store=storage(),b=a.create('bad-road-site',store);
 for(const invalid of [null,{}, {x:NaN,z:20},{x:Infinity,z:20},
  {x:10.5,z:20},{x:999999,z:20},{x:10,z:-999999}]){
  assert.equal(b.canPlace(true,player,invalid),false);
  assert.equal(b.place(true,player,invalid),false);
  assert.equal(store.getItem(a.KEY+'bad-road-site'),null);
 }
 assert.equal(b.canPlace(true,player,site),true);
 assert.equal(b.place(true,player,site),true);
 assert.equal(a.create('bad-road-site',store).placed.kind,'workbench');
});

test('crafting rejects a workbench blocked between refresh and persisted validation',()=>{
 const a=api(),store=storage(),seed='blocked-during-craft',key=a.KEY+seed;
 let armed=false,benchReads=0;
 const racingStorage={
  getItem(k){
   if(armed&&k===key&&++benchReads===2){
    store.setItem(key,JSON.stringify({...JSON.parse(store.getItem(key)),craftBlocked:true}));
   }
   return store.getItem(k);
  },
  setItem(k,v){store.setItem(k,v);}
 };
 const b=a.create(seed,racingStorage);
 assert.equal(b.place(true,player,site),true);
 armed=true;
 assert.equal(b.craftTorch(player,site),false);
 assert.equal(benchReads,2);
 assert.equal(JSON.parse(store.getItem(key)).craftBlocked,true);
 assert.equal(store.getItem(a.CRAFT_KEY+seed),null);
 assert.equal(b.crafted,false);
});

test('placement eligibility fails closed for malformed and future build records',()=>{
 const a=api(),seed='blocked-placement',key=a.KEY+seed;
 for(const raw of ['{invalid',JSON.stringify({version:2,seed,kind:'workbench',x:15,z:24})]){
  const store=storage();store.setItem(key,raw);
  let writes=0;
  const b=a.create(seed,{getItem:k=>store.getItem(k),setItem:(k,v)=>{writes++;store.setItem(k,v);}});
  assert.equal(b.canPlace(true,player,site),false);
  assert.equal(b.place(true,player,site),false);
  assert.equal(writes,0);
  assert.equal(store.getItem(key),raw);
 }
});
test('unreadable build storage blocks placement until absence is confirmed',()=>{
 const a=api(),seed='unreadable-placement',key=a.KEY+seed,store=storage();
 let blocked=true,writes=0;
 const b=a.create(seed,{
  getItem(k){if(blocked&&k===key)throw Error('read denied');return store.getItem(k);},
  setItem(k,v){writes++;store.setItem(k,v);}
 });
 assert.equal(b.canPlace(true,player,site),false);
 assert.equal(b.place(true,player,site),false);
 assert.equal(writes,0);
 blocked=false;
 assert.equal(store.getItem(key),null);
 assert.equal(b.canPlace(true,player,site),true);
 assert.equal(b.place(true,player,site),true);
 assert.equal(writes,1);
});

test('craft-only read failures preserve bench visibility and recover without duplicate rewards',()=>{
 const a=api(),store=storage();
 for(const alreadyCrafted of [false,true]){
  const seed='craft-read-recovery-'+alreadyCrafted,key=a.KEY+seed,craft=a.CRAFT_KEY+seed;
  let blocked=false,writes=0;
  const b=a.create(seed,{
   getItem(k){if(blocked&&k===craft)throw Error('read denied');return store.getItem(k);},
   setItem(k,v){writes++;store.setItem(k,v);}
  });
  assert.equal(b.place(true,player,site),true);
  if(alreadyCrafted)assert.equal(b.craftTorch(player,site),true);
  const original=store.getItem(key),before=writes;
  blocked=true;
  assert.equal(b.placed.kind,'workbench');
  assert.equal(b.crafted,false);
  assert.equal(b.craftTorch(player,site),false);
  assert.equal(writes,before);
  assert.equal(store.getItem(key),original);
  blocked=false;
  assert.equal(b.crafted,alreadyCrafted);
  assert.equal(b.craftTorch(player,site),!alreadyCrafted);
  assert.equal(b.crafted,true);
  assert.equal(b.craftTorch(player,site),false);
  assert.equal(writes,before+(alreadyCrafted?0:1));
  assert.equal(store.getItem(craft),'torch-1');
  assert.equal(store.getItem(key),original);
 }
});

test('craft availability is frozen, read-only and agrees with crafting at the bench boundary',()=>{
 const a=api(),store=storage(),seed='availability',craft=a.CRAFT_KEY+seed;
 let writes=0,blocked=false;
 const b=a.create(seed,{
  getItem(k){if(blocked&&k===craft)throw Error('read denied');return store.getItem(k);},
  setItem(k,v){writes++;store.setItem(k,v);}
 });
 function check(position,reason){
  const before=writes,status=b.craftAvailability(position);
  assert.equal(status.reason,reason);
  assert.equal(status.available,reason==='ready');
  assert.equal(Object.isFrozen(status),true);
  assert.equal(writes,before);
 }
 check(player,'no-bench');
 assert.equal(b.place(true,player,site),true);
 const original=store.getItem(a.KEY+seed);
 for(const p of [null,{}, {x:NaN,z:24},{x:15,z:Infinity}])check(p,'invalid-position');
 check({x:25,z:24},'out-of-range');
 assert.equal(b.craftTorch({x:25,z:24},site),false);
 check({x:24.999,z:24},'ready');
 blocked=true;
 check(player,'storage-unavailable');
 assert.equal(b.craftTorch(player,site),false);
 blocked=false;
 for(const raw of ['','future-marker','{invalid']){
  store.setItem(craft,raw);
  check(player,'occupied-record');
  assert.equal(b.craftTorch(player,site),false);
  assert.equal(store.getItem(craft),raw);
 }
 const clean=storage();
 clean.setItem(a.KEY+seed,original);
 const c=a.create(seed,clean);
 assert.equal(c.craftAvailability(player).reason,'ready');
 assert.equal(c.craftTorch(player,site),true);
 assert.equal(c.craftAvailability(player).reason,'already-crafted');
 assert.equal(c.craftTorch(player,site),false);
 store.setItem(craft,'torch-1');
 check(player,'already-crafted');
 blocked=true;
 check(player,'storage-unavailable');
 blocked=false;
 check(player,'already-crafted');
 assert.equal(writes,1);
 assert.equal(store.getItem(a.KEY+seed),original);
});

test('craft availability rejects blocked, malformed, future and replaced workbenches',()=>{
 const a=api(),seed='availability-invalid',key=a.KEY+seed,store=storage();
 const record={version:1,seed,kind:'workbench',x:15,z:24};
 let writes=0;
 const wrapped={getItem:k=>store.getItem(k),setItem:(k,v)=>{writes++;store.setItem(k,v);}};
 for(const raw of ['{invalid',JSON.stringify({...record,version:2}),JSON.stringify({...record,seed:'other'})]){
  store.setItem(key,raw);
  const b=a.create(seed,wrapped);
  assert.equal(b.craftAvailability(player).reason,'no-bench');
  assert.equal(b.craftTorch(player,site),false);
  assert.equal(store.getItem(key),raw);
 }
 store.setItem(key,JSON.stringify({...record,craftBlocked:true}));
 const blocked=a.create(seed,wrapped);
 assert.equal(blocked.craftAvailability(player).reason,'craft-blocked');
 assert.equal(blocked.craftTorch(player,site),false);
 store.setItem(key,JSON.stringify(record));
 const stale=a.create(seed,wrapped);
 assert.equal(stale.craftAvailability(player).reason,'ready');
 store.setItem(key,JSON.stringify({...record,x:16}));
 assert.equal(stale.craftAvailability(player).reason,'bench-invalidated');
 store.setItem(key,JSON.stringify(record));
 assert.equal(stale.craftAvailability(player).reason,'bench-invalidated');
 assert.equal(stale.craftTorch(player,site),false);
 assert.equal(writes,0);
});

test('placement fails closed on unreadable craft storage and recovers without overwriting orphan markers',()=>{
 const a=api();
 for(const marker of [null,'torch-1','future-marker']){
  const seed='placement-craft-read-'+String(marker),store=storage();
  const key=a.KEY+seed,craft=a.CRAFT_KEY+seed;
  if(marker!==null)store.setItem(craft,marker);
  let blocked=true;
  const writes=[];
  const b=a.create(seed,{
   getItem(k){if(blocked&&k===craft)throw Error('read denied');return store.getItem(k);},
   setItem(k,v){writes.push(k);store.setItem(k,v);}
  });
  assert.equal(b.canPlace(true,player,site),false);
  assert.equal(b.place(true,player,site),false);
  assert.equal(b.placed,null);
  assert.deepEqual(writes,[]);
  assert.equal(store.getItem(key),null);
  assert.equal(store.getItem(craft),marker);
  blocked=false;
  assert.equal(b.canPlace(true,player,site),true);
  assert.deepEqual(writes,[]);
  assert.equal(b.place(true,player,site),true);
  assert.deepEqual(writes,[key]);
  assert.equal(store.getItem(craft),marker);
  const reloaded=a.create(seed,store);
  assert.equal(reloaded.placed.kind,'workbench');
  assert.equal(reloaded.crafted,false);
  assert.equal(reloaded.craftAvailability(player).reason,marker===null?'ready':'craft-blocked');
  if(marker!==null){
   assert.equal(b.craftTorch(player,site),false);
   assert.equal(store.getItem(craft),marker);
   assert.deepEqual(writes,[key]);
  }
 }
});

test('deleted workbench cannot be recreated by a stale controller',()=>{
 const a=api();
 for(const marker of [null,'torch-1','future-marker']){
  const seed='deleted-bench-'+String(marker),key=a.KEY+seed,craft=a.CRAFT_KEY+seed;
  const records=new Map(),writes=[];
  const store={getItem:k=>records.get(k)??null,setItem:(k,v)=>{writes.push(k);records.set(k,v);}};
  const stale=a.create(seed,store);
  assert.equal(stale.place(true,player,site),true);
  if(marker==='torch-1')assert.equal(stale.craftTorch(player,site),true);
  else if(marker!==null)records.set(craft,marker);
  records.delete(key);
  writes.length=0;
  assert.equal(stale.canPlace(true,player,site),false);
  assert.equal(stale.place(true,player,site),false);
  assert.equal(stale.craftTorch(player,site),false);
  assert.equal(store.getItem(key),null);
  assert.equal(store.getItem(craft),marker);
  assert.deepEqual(writes,[]);
  const fresh=a.create(seed,store);
  assert.equal(fresh.canPlace(true,player,site),true);
  assert.equal(fresh.place(true,player,site),true);
  assert.deepEqual(writes,[key]);
  assert.equal(store.getItem(craft),marker);
  assert.equal(fresh.craftAvailability(player).reason,marker===null?'ready':'craft-blocked');
  assert.equal(stale.craftTorch(player,site),false);
  assert.equal(fresh.craftTorch(player,site),marker===null);
  assert.equal(fresh.craftTorch(player,site),false);
  assert.deepEqual(writes,marker===null?[key,craft]:[key]);
 }
});

test('placement availability reports frozen read-only reasons and agrees with canPlace',()=>{
 const a=api(),seed='placement-status',key=a.KEY+seed,craft=a.CRAFT_KEY+seed;
 const records=new Map();let denied=null,writes=0;
 const b=a.create(seed,{
  getItem(k){if(k===denied)throw Error('read denied');return records.get(k)??null;},
  setItem(k,v){writes++;records.set(k,v);}
 });
 function check(s,p,siteArg,reason){
  const before=writes,status=b.placementAvailability(s,p,siteArg);
  assert.equal(status.reason,reason);
  assert.equal(status.available,reason==='ready');
  assert.equal(Object.isFrozen(status),true);
  assert.equal(b.canPlace(s,p,siteArg),status.available);
  assert.equal(writes,before);
 }
 check(false,player,site,'supplies-required');
 check(true,player,null,'invalid-site');
 check(true,{x:NaN,z:20},site,'invalid-position');
 check(true,{x:20,z:20},site,'out-of-range');
 check(true,{x:19.999,z:20},site,'ready');
 for(const k of [key,craft]){
  denied=k;check(true,player,site,'storage-unavailable');
  assert.equal(b.place(true,player,site),false);
 }
 denied=null;
 for(const raw of ['{invalid','{"version":2}']){
  records.set(key,raw);check(true,player,site,'occupied-record');
  assert.equal(b.place(true,player,site),false);
  assert.equal(records.get(key),raw);
 }
 records.delete(key);records.set(craft,'future-marker');
 check(true,player,site,'ready');
 assert.equal(writes,0);
 assert.equal(b.place(true,player,site),true);
 assert.equal(records.get(craft),'future-marker');
 check(true,player,site,'occupied-record');
 records.delete(key);
 check(true,player,site,'bench-invalidated');
 assert.equal(b.place(true,player,site),false);
 assert.equal(records.get(craft),'future-marker');
 assert.equal(writes,1);
});

test('placement preview coordinates match persisted workbench without query writes',()=>{
 const a=api(),seed='placement-preview',key=a.KEY+seed,craft=a.CRAFT_KEY+seed;
 const records=new Map([[craft,'future-marker']]);let writes=0,denied=null;
 const b=a.create(seed,{
  getItem(k){if(k===denied)throw Error('read denied');return records.get(k)??null;},
  setItem(k,v){writes++;records.set(k,v);}
 });
 function check(s,p,siteArg,reason){
  const before=writes,preview=b.placementPreview(s,p,siteArg);
  const status=b.placementAvailability(s,p,siteArg);
  assert.equal(preview.reason,reason);
  assert.equal(preview.available,status.available);
  assert.equal(preview.reason,status.reason);
  assert.equal(Object.isFrozen(preview),true);
  if(reason==='ready'){
   assert.equal(Object.isFrozen(preview.position),true);
   assert.equal(preview.position.x,siteArg.x+5);
   assert.equal(preview.position.z,siteArg.z+4);
  }else assert.equal(preview.position,null);
  assert.equal(writes,before);
  return preview;
 }
 check(false,player,site,'supplies-required');
 check(true,player,null,'invalid-site');
 check(true,{x:NaN,z:20},site,'invalid-position');
 check(true,{x:20,z:20},site,'out-of-range');
 for(const k of [key,craft]){
  denied=k;check(true,player,site,'storage-unavailable');
 }
 denied=null;
 records.set(key,'{invalid');check(true,player,site,'occupied-record');
 records.delete(key);
 const negativeSite={x:-40,z:-80};
 check(true,negativeSite,negativeSite,'ready');
 const preview=check(true,player,site,'ready');
 assert.equal(writes,0);
 assert.equal(b.place(true,player,site),true);
 const saved=JSON.parse(records.get(key));
 assert.equal(saved.x,preview.position.x);
 assert.equal(saved.z,preview.position.z);
 assert.equal(saved.craftBlocked,true);
 assert.equal(records.get(craft),'future-marker');
 check(true,player,site,'occupied-record');
 records.delete(key);check(true,player,site,'bench-invalidated');
 assert.equal(b.place(true,player,site),false);
 assert.equal(writes,1);
});
