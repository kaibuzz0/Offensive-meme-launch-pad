import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const ctx={};
for(const file of ['city-worldgen.js','city-terrain-world.js','city-voxel-world.js'])
 vm.runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),ctx,{filename:file});
const catalog=Array.from({length:132},(_,i)=>({
 id:'terrain-'+i,name:'Biome '+i,
 group:['evergreen','desert','tundra','wetland','volcanic','alpine','tropical','grassland','salt','crystal','fungal','ruins'][Math.floor(i/11)],
 material:'topsoil',hue:(i*19)%360,sat:30+(i%6)*6,light:40
}));
const world=seed=>ctx.CityVoxelWorld.createVoxelWorld(ctx.CityTerrainWorld.createTerrain(seed,catalog));

test('lodge supply keeper uses stable ID, shared chunk descriptor, and clear lodge floor',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed),floor=w.gateRoad.lodgeFloor;
  const keeper=w.actorById('npc:'+w.seed+':roadside-lodge:keeper');
  assert.ok(keeper,'every representative seed has the persistent supply keeper');
  assert.equal(keeper.kind,'npc');
  assert.equal(keeper.role,'supply-keeper');
  assert.ok(keeper.x>=floor.x&&keeper.x<floor.x+floor.w&&keeper.z>=floor.z&&keeper.z<floor.z+floor.d);
  assert.equal(keeper.y,Math.max(w.surfaceAt(keeper.x,keeper.z).height+1,floor.y+floor.h));
  assert.strictEqual(w.chunkAt(Math.floor(keeper.x/w.CHUNK_SIZE),Math.floor(keeper.z/w.CHUNK_SIZE))
   .npc.find(actor=>actor.id===keeper.id),keeper,'chunk streaming must reuse actor identity');
  assert.equal(w.gateRoad.obstructs(keeper.x+.5,keeper.y,keeper.z+.5,w.PLAYER_HEIGHT,.35),false);
  assert.strictEqual(world(seed).actorById(keeper.id)?.id,keeper.id);
 }
});

test('starter actors remain bounded and uniquely owned across repeated chunk streams',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed);
  const actors=['npc:'+w.seed+':roadside-lodge:keeper','wildlife:'+w.seed+':fortress-road:0']
   .map(id=>w.actorById(id)).filter(Boolean);
  assert.ok(actors.length<=2);
  assert.equal(new Set(actors.map(actor=>actor.id)).size,actors.length);
  assert.equal(w.actorById('retired-or-unknown:'+seed),null);
  for(const actor of actors){
   const cx=Math.floor(actor.x/w.CHUNK_SIZE),cz=Math.floor(actor.z/w.CHUNK_SIZE);
   const owner=w.chunkAt(cx,cz);
   assert.equal(owner.npc.filter(a=>a.id===actor.id).length,1);
   assert.strictEqual(w.chunkAt(cx,cz).npc.find(a=>a.id===actor.id),actor);
   for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
    assert.equal(w.chunkAt(cx+dx,cz+dz).npc.some(a=>a.id===actor.id),false,
     'adjacent chunks must not duplicate persistent actors');
   }
  }
 }
});

test('spatial activation uses the same immutable actors without loading chunks',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed);
  const actors=['npc:'+w.seed+':roadside-lodge:keeper','wildlife:'+w.seed+':fortress-road:0']
   .map(id=>w.actorById(id)).filter(Boolean);
  const initialCache=w.cacheSize(),initialCaves=w.caveCacheSize();
  assert.equal(w.actorsNear(NaN,0,10).length,0);
  assert.equal(w.actorsNear(0,Infinity,10).length,0);
  assert.equal(w.actorsNear(0,0,-1).length,0);
  for(const actor of actors){
   const near=w.actorsNear(actor.x,actor.z,0);
   assert.ok(near.some(candidate=>candidate===actor),
    'zero-radius query must return the canonical actor at its exact position');
   const outside=w.actorsNear(actor.x+2,actor.z,1);
   assert.ok(!outside.some(candidate=>candidate.id===actor.id),
    'spatial query must reject actors beyond its radius');
   assert.strictEqual(w.actorById(actor.id),actor);
  }
  assert.equal(w.cacheSize(),initialCache,
   'actor activation must not generate terrain chunks');
  assert.equal(w.caveCacheSize(),initialCaves,
   'actor activation must not populate cave caches');
 }
});

// Regression: active actor queries must not multiply streamed populations as
// the player repeatedly crosses a chunk boundary or changes view distance.
test('repeated actor proximity queries preserve canonical identities and cache budgets',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed);
  const actors=['npc:'+w.seed+':roadside-lodge:keeper','wildlife:'+w.seed+':fortress-road:0']
   .map(id=>w.actorById(id)).filter(Boolean);
  const terrainBefore=w.cacheSize(),cavesBefore=w.caveCacheSize();
  for(const actor of actors){
   const first=w.actorsNear(actor.x,actor.z,24);
   for(let i=0;i<12;i++){
    const again=w.actorsNear(actor.x,actor.z,24);
    assert.equal(again.length,first.length,'repeated activation must not append duplicate actors');
    assert.equal(new Set(again.map(item=>item.id)).size,again.length);
    assert.strictEqual(again.find(item=>item.id===actor.id),actor,
     'proximity query must retain the shared immutable actor descriptor');
   }
  }
  assert.equal(w.cacheSize(),terrainBefore,'actor proximity must not allocate terrain chunks');
  assert.equal(w.caveCacheSize(),cavesBefore,'actor proximity must not allocate caves');
 }
});

test('wildlife ecology and actor descriptors stay deterministic across regeneration',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const a=world(seed),b=world(seed);
  for(const kind of ['keeper','wildlife']){
   const id=kind==='keeper'?'npc:'+a.seed+':roadside-lodge:keeper':'wildlife:'+a.seed+':fortress-road:0',first=a.actorById(id),second=b.actorById(id);
   assert.equal(Boolean(first),Boolean(second),'seeded actor presence must be repeatable');
   assert.ok(first,'canonical actor must exist in every representative world');
   assert.deepEqual(JSON.parse(JSON.stringify(first)),JSON.parse(JSON.stringify(second)),
    'regeneration must preserve actor position, identity and appearance metadata');
   assert.ok(Object.isFrozen(first),'shared actor descriptors must not be mutable simulation state');
   assert.ok(Number.isFinite(first.x)&&Number.isFinite(first.y)&&Number.isFinite(first.z));
   if(kind==='wildlife'){
    assert.equal(first.kind,'wildlife');
    assert.ok(['fox'].includes(first.species),
     'roadside wildlife must use the canonical species');
    assert.equal(first.behavior,'idle');
   }else{
    assert.equal(first.faction,'roadside-neutral');
    assert.equal(first.rig,'shared-humanoid');
   }
  }
 }
});

test('actor activation rejects extreme coordinate overflow without changing world caches',()=>{
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed),terrainBefore=w.cacheSize(),cavesBefore=w.caveCacheSize();
  for(const [x,z,r] of [[1e308,1e308,1],[1e308,-1e308,1e308],[-1e308,1e308,1]]){
   assert.equal(w.actorsNear(x,z,r).length,0,
    'overflowing squared distances must not activate faraway actors');
  }
  for(const actor of w.actorsNear(0,0,1e308)){
   assert.ok(Number.isFinite(actor.x)&&Number.isFinite(actor.z));
  }
  assert.equal(w.cacheSize(),terrainBefore);
  assert.equal(w.caveCacheSize(),cavesBefore);
 }
});

test('lodge keeper HUD cue respects seeded proximity and underground boundaries',()=>{
 const source=readFileSync(new URL('../city-terrain-mode.js',import.meta.url),'utf8');
 const hud={};
 vm.runInNewContext(source,hud,{filename:'city-terrain-mode.js'});
 const cue=hud.cityLodgeKeeperCue;
 assert.equal(typeof cue,'function');
 assert.ok(source.includes('cityLodgeKeeperCue(voxel,player.x,player.y,cameraY,subterranean)'), 'canonical status must invoke cue');
 const label=' · Lodge keeper nearby';
 for(const seed of ['fortress-road','fortress-highlands','fortress-snow','fortress-water']){
  const w=world(seed),k=w.actorById('npc:'+w.seed+':roadside-lodge:keeper');
  assert.ok(k);
  const y=k.y+w.EYE_HEIGHT, terrain=w.cacheSize(), caves=w.caveCacheSize();
  assert.equal(cue(w,k.x,k.z,y,false),label);
  assert.equal(cue(w,k.x+24,k.z,y,false),label);
  assert.equal(cue(w,k.x+24.01,k.z,y,false),'');
  assert.equal(cue(w,k.x+18,k.z+18,y,false),'');
  assert.equal(cue(w,k.x,k.z,y+8,false),label);
  assert.equal(cue(w,k.x,k.z,y+8.01,false),'');
  assert.equal(cue(w,k.x,k.z,y-8.01,false),'');
  assert.equal(cue(w,k.x,k.z,y,true),'');
  assert.equal(cue(w,NaN,k.z,y,false),'');
  assert.equal(cue({seed:w.seed,EYE_HEIGHT:w.EYE_HEIGHT,actorById:()=>null},k.x,k.z,y,false),'');
  assert.equal(cue(null,k.x,k.z,y,false),'');
  assert.equal(w.cacheSize(),terrain);
  assert.equal(w.caveCacheSize(),caves);
 }
});

test('keeper greeting dispatch preserves road action priority and is transient',()=>{
 const source=readFileSync(new URL('../city-terrain-mode.js',import.meta.url),'utf8');
 const handler=source.match(/ function interactRoad\(\)\{[\s\S]*?\n \}/)?.[0];
 assert.ok(handler,'canonical interaction handler must exist');
 const calls=[];
 const state={running:true,paused:false,firstPerson:true,atlas:false,sealClaimed:false,suppliesClaimed:false,keeperGreetingUntil:0,gate:true,supplies:true,talk:true,performance:{now:()=>100},claimSeal:()=>calls.push('seal'),claimSupplies:()=>calls.push('supplies')};
 state.atGate=()=>state.gate;state.atSupplies=()=>state.supplies;state.canTalkKeeper=()=>state.talk;
 vm.createContext(state);
 vm.runInContext(handler,state);
 state.interactRoad();
 assert.deepEqual(calls,['seal']);
 assert.equal(state.keeperGreetingUntil,0);
 state.sealClaimed=true;state.interactRoad();
 assert.deepEqual(calls,['seal','supplies']);
 assert.equal(state.keeperGreetingUntil,0);
 state.suppliesClaimed=true;state.interactRoad();
 assert.equal(state.keeperGreetingUntil,4100);
 assert.deepEqual(calls,['seal','supplies']);
 for(const [key,value] of [['running',false],['paused',true],['firstPerson',false],['atlas',true],['talk',false]]){
  const previous=state[key];state[key]=value;state.keeperGreetingUntil=0;
  state.interactRoad();assert.equal(state.keeperGreetingUntil,0,key);
  state[key]=previous;
 }
 assert.ok(source.includes("mobileInteract.addEventListener('click',interactRoad)"));
 assert.ok(source.includes("if(e.key.toLowerCase()==='e')interactRoad()"));
 assert.ok(source.includes('if(!canTalk)keeperGreetingUntil=0'));
 assert.ok(source.includes('canTalk&&performance.now()<keeperGreetingUntil'));
});
