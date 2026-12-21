import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const root={};
vm.runInNewContext(readFileSync(new URL('../city-voxel-physics.js',import.meta.url),'utf8'),root);
const world={SEA_LEVEL:0,PLAYER_HEIGHT:7.2,surfaceAt:()=>({height:10,water:false})};

test('non-finite or nonnumeric movement axes cannot propel the canonical player',()=>{
 const player=root.CityVoxelPhysics.createController(world,{x:0,z:0});
 const start=player.snapshot();
 for(const input of [
  {right:Infinity,forward:-Infinity},
  {right:NaN,forward:'1'},
  {right:'-1',forward:undefined},
  {right:{valueOf:()=>Infinity},forward:null}
 ]){
  const after=player.tick(input,.05);
  assert.equal(after.x,start.x);
  assert.equal(after.z,start.z);
  assert.ok(Number.isFinite(after.y));
 }
});

test('finite analog movement remains supported and bounded',()=>{
 const player=root.CityVoxelPhysics.createController(world,{x:0,z:0});
 const moved=player.tick({right:.5,forward:0,yaw:0},.05);
 assert.ok(moved.x>.3&&moved.x<.4,'half-speed axis should move 0.375 voxel units');
 assert.equal(moved.z,0);
});

test('teleport rejects low cave roof across capsule footprint without mutating state',()=>{
 const caveWorld={
  SEA_LEVEL:0,PLAYER_HEIGHT:7.2,
  surfaceAt:()=>({height:10,water:false}),
  caveRoomAt:(x,z)=>x===1&&z===0?{floor:4,ceiling:9,exposed:false}:null
 };
 const player=root.CityVoxelPhysics.createController(caveWorld,{x:0,z:0});
 const before=player.snapshot();
 assert.equal(player.teleport(1.5,.5,5),false);
 assert.deepEqual(player.snapshot(),before);
 assert.equal(player.teleport(3.5,.5),true);
});

test('callback-only gate obstruction blocks vertical jump ascent',()=>{
 const control=root.CityVoxelPhysics.createController(world,{x:0,z:0});
 const threshold=control.snapshot().y+0.3;
 const gateWorld={...world,gateRoad:{obstructs:(_x,y)=>y>=threshold}};
 const player=root.CityVoxelPhysics.createController(gateWorld,{x:0,z:0});
 assert.ok(player.snapshot().y<threshold,'initial capsule is clear');
 assert.ok(control.tick({jump:true},.05).y>=threshold,'unobstructed jump crosses threshold');
 for(let i=0;i<20;i++){
  const pose=player.tick({jump:i===0},.05);
  assert.ok(pose.y<threshold,'jump must not enter callback-only obstruction');
 }
});

test('callback-only gate supports descent and releases the player when removed',()=>{
 const control=root.CityVoxelPhysics.createController(world,{x:0,z:0});
 const floor=control.snapshot().y;
 const threshold=floor+0.3;
 let enabled=false;
 const player=root.CityVoxelPhysics.createController({...world,gateRoad:{
  obstructs:(_x,y)=>enabled&&y<threshold
 }},{x:0,z:0});
 const dt=1/60;
 let pose;
 for(let i=0;i<120;i++){
  const expected=control.tick({jump:i===0},dt);
  pose=player.tick({jump:i===0},dt);
  assert.equal(pose.y,expected.y);
  if(pose.y>threshold+.1){enabled=true;break;}
 }
 assert.ok(enabled,'unobstructed ascent reaches above support');
 for(let i=0;i<240;i++){
  pose=player.tick({},dt);
  control.tick({},dt);
  assert.ok(pose.y>=threshold,'descending capsule must not penetrate support');
  if(pose.grounded)break;
 }
 assert.ok(pose.grounded,'descent lands on callback support');
 assert.ok(pose.y<=threshold+.05+1e-9,'landing remains within sweep tolerance');
 const landedY=pose.y;
 for(let i=0;i<30;i++){
  pose=player.tick({},dt);
  assert.equal(pose.grounded,true);
  assert.equal(pose.y,landedY);
  control.tick({},dt);
 }
 assert.equal(control.snapshot().y,floor,'unobstructed control returns to terrain');
 enabled=false;
 for(let i=0;i<120;i++)pose=player.tick({},dt);
 assert.equal(pose.y,floor,'removing support resumes gravity to terrain');
 assert.equal(pose.grounded,true);
});

test('grounded step-up cannot cross a covered cave roof at the capsule edge',()=>{
 const slope={
  ...world,
  surfaceAt:x=>({height:x>=1?12:10,water:false}),
  caveRoomAt:(x,z)=>x===1&&z===0?{floor:10,ceiling:12,exposed:false}:null
 };
 const start={x:.5,z:.9};
 const blocked=root.CityVoxelPhysics.createController(slope,start);
 const open=root.CityVoxelPhysics.createController({...slope,caveRoomAt:()=>null},start);
 for(let i=0;i<4;i++){
  blocked.tick({right:1},1/60);
  open.tick({right:1},1/60);
 }
 assert.ok(open.snapshot().x>=1,'unobstructed slope remains traversable');
 assert.equal(open.snapshot().y,13);
 assert.ok(blocked.snapshot().x<.73,'covered roof blocks the capsule before entry');
 assert.equal(blocked.snapshot().y,11);
});

test('teleport rejects unavailable edit collision without changing pose or partial step',()=>{
 for(const invalid of [()=>{throw new Error('edit query unavailable');},()=>null]){
  const edited={...world,editObstructs:()=>false};
  const player=root.CityVoxelPhysics.createController(edited,{x:0,z:0});
  const control=root.CityVoxelPhysics.createController(world,{x:0,z:0});
  const input={right:1};
  player.tick(input,1/120);
  control.tick(input,1/120);
  const before=player.snapshot();
  edited.editObstructs=invalid;
  assert.equal(player.teleport(8,8),false);
  assert.deepEqual(player.snapshot(),before);
  edited.editObstructs=()=>false;
  assert.deepEqual(player.tick(input,1/120),control.tick(input,1/120));
  assert.ok(player.snapshot().x>before.x,'partial step must survive rejection');
  assert.equal(player.teleport(8,8),true);
  assert.equal(player.snapshot().x,8);
  assert.equal(player.snapshot().z,8);
 }
});

test('teleport rejects unavailable roof support and final cave footprint atomically',()=>{
 for(const failure of ['roof','cave']){
  let enabled=false, caveQueries=0;
  const fixture={...world,
   gateRoad:{obstructs:()=>false,queryParts:()=>{
    if(enabled&&failure==='roof')throw new Error('roof unavailable');
    return [];
   }},
   caveRoomAt:()=>{
    if(enabled&&failure==='cave'&&++caveQueries>5)throw new Error('final footprint unavailable');
    return null;
   }
  };
  const player=root.CityVoxelPhysics.createController(fixture,{x:0,z:0});
  const control=root.CityVoxelPhysics.createController(world,{x:0,z:0});
  const input={right:1};
  player.tick(input,1/120);
  control.tick(input,1/120);
  const before=player.snapshot();
  enabled=true;
  assert.equal(player.teleport(8,8,11),false,failure);
  assert.deepEqual(player.snapshot(),before);
  enabled=false;
  assert.deepEqual(player.tick(input,1/120),control.tick(input,1/120));
  assert.ok(player.snapshot().x>before.x,'partial step must survive rejection');
  assert.equal(player.teleport(8,8,11),true);
  assert.equal(player.snapshot().x,8);
  assert.equal(player.snapshot().z,8);
 }
});
