import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicle,stepVehicle,saveVehicle,loadVehicle,VEHICLE_PRESETS,advanceVehicleFrame,createTerrainVehicleClearance} from '../city-sandbox-vehicles.js';
const clearWorld = { canOccupy: () => true };
test('car and truck presets initialize independently',()=>{
 for(const type of Object.keys(VEHICLE_PRESETS)){const v=createVehicle(type);assert.equal(v.type,type);assert.equal(v.fuel,VEHICLE_PRESETS[type].fuelCapacity);assert.deepEqual(v.position,{x:0,y:0,z:0});}
});
test('fixed-step drive is deterministic and steering changes trajectory',()=>{
 const drive=()=>{let v=createVehicle();for(let i=0;i<120;i++)v=stepVehicle(v,{throttle:1,steering:.2},1/60,clearWorld);return v;};
 assert.deepEqual(drive(),drive());assert.ok(drive().position.x>0);assert.ok(drive().position.z>0);
});
test('braking stops without unintended reverse',()=>{
 let v=createVehicle();for(let i=0;i<60;i++)v=stepVehicle(v,{throttle:1},1/60,clearWorld);
 const speed=v.speed;for(let i=0;i<120;i++)v=stepVehicle(v,{brake:1},1/60,clearWorld);
 assert.ok(v.speed<speed);assert.equal(v.speed,0);
});
test('blocked terrain rejects penetration',()=>{
 let v=createVehicle();for(let i=0;i<60;i++)v=stepVehicle(v,{throttle:1},1/60,{canOccupy:p=>p.z<=1});
 assert.ok(v.position.z<=1);assert.equal(v.speed,0);
});
test('versioned saves round-trip and reject invalid records',()=>{
 let v=stepVehicle(createVehicle('truck',{x:2,y:1,z:3}),{throttle:1},1/60,clearWorld);v.driverId='player-1';
 assert.deepEqual(loadVehicle(saveVehicle(v)),v);
 assert.throws(()=>loadVehicle({...v,version:999}),/Unsupported/);
 assert.throws(()=>loadVehicle({...v,position:{...v.position,x:Infinity}}),/finite/);
});
test('invalid timestep and controls rejected',()=>{
 assert.throws(()=>stepVehicle(createVehicle(),{},0,clearWorld),/dt/);
 assert.throws(()=>stepVehicle(createVehicle(),{},.2,clearWorld),/dt/);
 assert.throws(()=>stepVehicle(createVehicle(),{throttle:NaN},1/60,clearWorld),/finite/);
});

test('vehicle movement fails closed without a canonical collision query',()=>{
 const v=createVehicle();
 assert.throws(()=>stepVehicle(v,{throttle:1},1/60),/canonical world collision adapter/);
 assert.throws(()=>stepVehicle(v,{throttle:1},1/60,{canOccupy:true}),/canOccupy must be a function/);
 assert.deepEqual(v,createVehicle());
});
test('blocked steering cannot rotate vehicle through an obstacle',()=>{
 let v=createVehicle();
 v=stepVehicle(v,{throttle:1,steering:1},1/60,{canOccupy:()=>false});
 assert.deepEqual(v.position,{x:0,y:0,z:0});
 assert.equal(v.heading,0);
 assert.equal(v.speed,0);
});

test('vehicle sweep cannot tunnel through a quarter-meter obstacle at speed',()=>{
 let v=createVehicle();
 v.speed=32;
 const wall={canOccupy:p=>p.z<0.12||p.z>0.38};
 const next=stepVehicle(v,{throttle:1},0.1,wall);
 assert.deepEqual(next.position,v.position);
 assert.equal(next.heading,v.heading);
 assert.equal(next.speed,0);
});
test('vehicle sweep uses bounded local probes and preserves clear-road travel',()=>{
 let v=createVehicle();
 v.speed=32;
 const samples=[];
 const next=stepVehicle(v,{},0.1,{canOccupy:p=>{samples.push(p);return true;}});
 assert.ok(samples.length>1 && samples.length<=16);
 assert.ok(samples.every(p=>p.z>=v.position.z&&p.z<=next.position.z));
 assert.ok(next.position.z>v.position.z);
});

test('steering sweep exposes interpolated chassis heading and position to collision adapter',()=>{
 const v=createVehicle();v.speed=32;
 const seen=[];
 const next=stepVehicle(v,{steering:1},0.1,{canOccupy:(point,chassis)=>{
   seen.push({point,heading:chassis.heading,position:chassis.position});
   return true;
 }});
 assert.ok(seen.length>1);
 assert.equal(seen[0].heading,v.heading,'starting footprint must be checked first');
 assert.ok(seen.slice(1).some(s=>s.heading>v.heading&&s.heading<next.heading));
 assert.equal(seen.at(-1).heading,next.heading);
 assert.deepEqual(seen.at(-1).position,next.position);
 assert.ok(seen.every(s=>s.point===s.position));
});
test('steering sweep rejects an intermediate oriented chassis obstruction',()=>{
 const v=createVehicle();v.speed=32;
 const next=stepVehicle(v,{steering:1},0.1,{canOccupy:(_point,chassis)=>chassis.heading<0.1});
 assert.deepEqual(next.position,v.position);
 assert.equal(next.heading,v.heading);
 assert.equal(next.speed,0);
});
test('vehicle collision adapter must explicitly accept each probe',()=>{
 const v=createVehicle();v.speed=4;
 const next=stepVehicle(v,{},1/60,{canOccupy:()=>({clear:true})});
 assert.deepEqual(next.position,v.position);
 assert.equal(next.speed,0);
});

test('tight steering samples the swept chassis arc, not only center travel',()=>{
 const v=createVehicle('truck');v.speed=24;
 const headings=[];
 const next=stepVehicle(v,{steering:1},0.1,{canOccupy:(_p,chassis)=>{
   headings.push(chassis.heading);return true;
 }});
 const translation=Math.hypot(next.position.x-v.position.x,next.position.z-v.position.z);
 assert.ok(headings.length>Math.ceil(translation/0.25));
 assert.equal(headings.at(-1),next.heading);
});

test('steering chassis arc detects obstruction between center-only probes',()=>{
 const v=createVehicle('truck');v.speed=24;
 const next=stepVehicle(v,{steering:1},0.1,{canOccupy:(_p,chassis)=>
   !(chassis.heading>0.015&&chassis.heading<0.025)
 });
 assert.deepEqual(next.position,v.position);
 assert.equal(next.heading,v.heading);
 assert.equal(next.speed,0);
});


test('seeded terrain samples reuse columns only within each clearance call',()=>{
 let calls=0;
 const world={surfaceAt:()=>{calls++;return {height:0};}};
 const clearance=createTerrainVehicleClearance(world,()=>false);
 const vehicle=createVehicle('car',{x:0,y:1,z:0});
 assert.equal(clearance(vehicle.position,vehicle),true);
 const first=calls;
 assert.ok(first>0&&first<100);
 assert.equal(clearance(vehicle.position,vehicle),true);
 assert.equal(calls,first*2);
});
test('clearance rejects structures and missing terrain',()=>{
 const vehicle=createVehicle('car',{x:0,y:1,z:0});
 assert.equal(createTerrainVehicleClearance({surfaceAt:()=>({height:0})},()=>true)(vehicle.position,vehicle),false);
 assert.equal(createTerrainVehicleClearance({surfaceAt:()=>null},()=>false)(vehicle.position,vehicle),false);
});

test('seeded gate clearance fails closed on unknown results or missing gate query',()=>{
 const vehicle=createVehicle('car',{x:0,y:1,z:0});
 const surfaceAt=()=>({height:0});
 for(const gateRoad of [{obstructs:()=>undefined},{obstructs:()=>null},{obstructs:()=>1},{}]){
   const clearance=createTerrainVehicleClearance({surfaceAt,gateRoad},()=>false);
   assert.equal(clearance(vehicle.position,vehicle),false);
 }
 const clear=createTerrainVehicleClearance({surfaceAt,gateRoad:{obstructs:()=>false}},()=>false);
 assert.equal(clear(vehicle.position,vehicle),true);
});

test('brake is dissipative near zero even with simultaneous throttle',()=>{
 const v=createVehicle();
 v.speed=0.03;
 const next=stepVehicle(v,{throttle:1,brake:1},1/60,clearWorld);
 assert.equal(next.speed,0);
 assert.ok(next.position.z>=v.position.z);
 const backwards=createVehicle();
 backwards.speed=-0.03;
 const stopped=stepVehicle(backwards,{throttle:-1,brake:1},1/60,clearWorld);
 assert.equal(stopped.speed,0);
 assert.ok(stopped.position.z<=backwards.position.z);
});
test('braking from rest never creates reverse motion',()=>{
 const v=createVehicle();
 const next=stepVehicle(v,{brake:1},1/60,clearWorld);
 assert.equal(next.speed,0);
 assert.deepEqual(next.position,v.position);
});

test('throwing occupancy predicate stops vehicle without crashing fixed-step physics',()=>{
 const v=createVehicle('car',{x:0,y:0,z:0});
 v.speed=3;
 const next=stepVehicle(v,{throttle:1,steering:1},1/60,{canOccupy:()=>{throw Error('chunk index rebuilding');}});
 assert.deepEqual(next.position,v.position);
 assert.equal(next.heading,v.heading);
 assert.equal(next.speed,0);
});

test('fast vehicle cannot tunnel through a quarter-meter wall between endpoints',()=>{
 let v=createVehicle('car');
 v.speed=32;
 const checked=[];
 const wall=0.3;
 v=stepVehicle(v,{throttle:0},0.1,{canOccupy:p=>{checked.push(p.z);return p.z<wall;}});
 assert.ok(checked.length>1,'collision must sample intermediate positions');
 assert.ok(v.position.z<wall,'vehicle must stop before the wall');
 assert.equal(v.speed,0);
});
test('vehicle collision remains identical across visual-detail settings',()=>{
 const run=visualDetail=>{
  let v=createVehicle('car');
  v.speed=20;
  for(let i=0;i<5;i++)v=stepVehicle(v,{throttle:1},1/60,{
   visualDetail,canOccupy:p=>p.z<0.75
  });
  return v;
 };
 assert.deepEqual(run('low'),run('high'));
});

test('swept vehicle collision uses proposed heading and rejects blocked rotation',()=>{
 const v=createVehicle('car');
 v.speed=12;
 const before={...v.position};
 const result=stepVehicle(v,{steering:1},1/60,{
  canOccupy:(position,body)=>{
   assert.ok(Number.isFinite(body.heading));
   return body.heading===0; // Initial pose is clear; proposed heading is blocked.
  }
 });
 assert.deepEqual(result.position,before);
 assert.equal(result.heading,v.heading,'blocked first sweep must preserve original orientation');
 assert.equal(result.speed,0);
});
test('invalid vehicle collision callback fails closed',()=>{
 assert.throws(()=>stepVehicle(createVehicle(),{throttle:1},1/60,{canOccupy:true}),/canOccupy must be a function/);
});

test('vehicle occupancy adapter must return an explicit boolean',()=>{
 const vehicle=createVehicle('car');
 vehicle.speed=12;
 for(const invalid of [undefined,null,0,1,'yes']){
  const stopped=stepVehicle(vehicle,{},1/60,{canOccupy:()=>invalid});
  assert.deepEqual(stopped.position,vehicle.position);
  assert.equal(stopped.heading,vehicle.heading);
  assert.equal(stopped.speed,0);
  assert.deepEqual(vehicle.position,{x:0,y:0,z:0},'invalid query must not mutate caller state');
 }
 assert.equal(stepVehicle(vehicle,{},1/60,{canOccupy:()=>false}).speed,0);
});


test('vehicle rejects a steering footprint overlapping a wall at its origin',()=>{
 const vehicle=createVehicle('car');
 vehicle.speed=10;
 let samples=0;
 const result=stepVehicle(vehicle,{steering:1},1/60,{
  canOccupy:(position,body)=>{
   samples++;
   // The origin is clear at the original heading, but not at the proposed one.
   return !(position.x===0&&position.z===0&&body.heading!==0);
  }
 });
 assert.equal(samples,2,'initial and proposed poses are checked; translation must not run');
 assert.deepEqual(result.position,vehicle.position);
 assert.equal(result.heading,vehicle.heading);
 assert.equal(result.speed,0);
 assert.equal(vehicle.speed,10,'input state must remain unchanged');
});

test('falsy non-function vehicle occupancy adapters cannot disable collision',()=>{
 const vehicle=createVehicle('car');
 for(const invalid of [null,false,0,'']){
  assert.throws(()=>stepVehicle(vehicle,{throttle:1},1/60,{canOccupy:invalid}),/canOccupy must be a function/);
  assert.deepEqual(vehicle.position,{x:0,y:0,z:0});
 }
});

test('steering checks intermediate orientations before translating',()=>{
 const vehicle=createVehicle('car');
 vehicle.speed=32;
 const headings=[];
 const result=stepVehicle(vehicle,{steering:1},0.1,{
  canOccupy:(position,body)=>{
   if(position.x===0&&position.z===0){
    headings.push(body.heading);
    // Both endpoints are permitted; a narrow obstruction lies mid-rotation.
    return !(body.heading>0.15&&body.heading<0.35);
   }
   return true;
  }
 });
 assert.ok(headings.length>2,'intermediate steering footprints must be queried');
 assert.deepEqual(result.position,vehicle.position);
 assert.equal(result.heading,vehicle.heading);
 assert.equal(result.speed,0);
 assert.equal(vehicle.speed,32,'caller state remains unchanged');
});


test('embedded initial vehicle footprint cannot steer or translate out through solid geometry',()=>{
 const vehicle=createVehicle('truck',{x:4,y:0,z:6});
 vehicle.speed=15;
 const queried=[];
 const result=stepVehicle(vehicle,{throttle:1,steering:1},1/60,{
  requireCollision:true,
  canOccupy:(position,body)=>{
   queried.push({position:{...position},heading:body.heading});
   return body.heading!==vehicle.heading; // Only the original embedded pose is blocked.
  }
 });
 assert.equal(queried.length,1,'must reject before attempting a different heading');
 assert.deepEqual(result.position,vehicle.position);
 assert.equal(result.heading,vehicle.heading);
 assert.equal(result.speed,0);
 assert.equal(vehicle.speed,15,'caller state is not mutated');
});


test('bounded vehicle frame catch-up matches explicit fixed steps',()=>{
 const start=createVehicle('car');
 const env={requireCollision:true,canOccupy:()=>true};
 const result=advanceVehicleFrame(start,{throttle:1},0.5,env,{remainder:0},{step:1/60,maxSteps:4});
 let manual=start;
 for(let i=0;i<4;i++) manual=stepVehicle(manual,{throttle:1},1/60,env);
 assert.deepEqual(result.vehicle,manual);
 assert.equal(result.steps,4);
 assert.ok(result.droppedSeconds>0.43);
 assert.ok(result.clock.remainder>=0&&result.clock.remainder<1/60);
 assert.deepEqual(start.position,{x:0,y:0,z:0});
});

test('frame remainder accumulates small frames without changing visual-detail physics',()=>{
 const run=visualDetail=>{
  let state={vehicle:createVehicle(),clock:{remainder:0}};
  for(let i=0;i<12;i++) state=advanceVehicleFrame(state.vehicle,{throttle:1},1/120,
   {requireCollision:true,visualDetail,canOccupy:()=>true},state.clock);
  return state;
 };
 assert.deepEqual(run('low'),run('high'));
 assert.equal(run('low').steps,1);
});

test('invalid frame scheduler settings fail before simulation',()=>{
 const vehicle=createVehicle();
 for(const seconds of [-1,NaN,Infinity]) assert.throws(()=>advanceVehicleFrame(vehicle,{},seconds),/frameSeconds/);
 assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{}, {remainder:-1}),/remainder/);
 assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{}, {},{maxSteps:0}),/maxSteps/);
 assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{}, {},{step:0}),/step/);
});

// Collision wiring must fail closed even if the render frame has not accumulated a tick.
test('zero-step vehicle frames validate mandatory canonical collision wiring',()=>{
 const vehicle=createVehicle();
 assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{requireCollision:true}),/canonical world collision adapter/);
 assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{requireCollision:'true'}),/requireCollision must be a boolean/);
 const result=advanceVehicleFrame(vehicle,{},0,{requireCollision:true,canOccupy:()=>true});
 assert.equal(result.steps,0);
 assert.deepEqual(result.vehicle,vehicle);
});


test('fixed-step frame reports actual collision queries without changing world decisions',()=>{
  const vehicle=createVehicle();
  let observed=0;
  const result=advanceVehicleFrame(vehicle,{throttle:1},1/60,{requireCollision:true,canOccupy:()=>{observed++;return true;}});
  assert.equal(result.steps,1);
  assert.equal(result.collisionQueries,observed);
  assert.ok(result.collisionQueries>=2);
  const idle=advanceVehicleFrame(vehicle,{},0,{requireCollision:true,canOccupy:()=>true});
  assert.equal(idle.collisionQueries,0);
});

test('zero-step frames reject malformed optional collision adapters',()=>{
 const vehicle=createVehicle();
 for(const canOccupy of [null,false,0,'']){
  assert.throws(()=>advanceVehicleFrame(vehicle,{},0,{canOccupy}),/canOccupy must be a function/);
 }
});

test('vehicle support sweeps follow incremental slopes and reject cliff snaps',()=>{
 const environment={
  requireCollision:true,maxGroundStep:0.3,
  groundHeightAt:position=>position.z*0.2,
  canOccupy:(position,body)=>Number.isFinite(position.y)&&body.type==='car'
 };
 let v=createVehicle('car');
 v.speed=12;
 const uphill=stepVehicle(v,{throttle:0},0.1,environment);
 assert.ok(uphill.position.z>0,'uphill movement is reachable');
 assert.ok(uphill.position.y>0,'support height follows canonical terrain');
 assert.ok(Math.abs(uphill.position.y-uphill.position.z*0.2)<1e-9);
 const cliff=stepVehicle(v,{throttle:0},0.1,{
  ...environment,groundHeightAt:position=>position.z>0.25?10:0
 });
 assert.ok(cliff.position.z<=0.25,'cliff must stop at last safe sweep');
 assert.equal(cliff.speed,0);
 assert.deepEqual(v.position,{x:0,y:0,z:0},'source state remains immutable');
});
test('vehicle frame reports support-query counts and bounds suspended-tab catch-up',()=>{
 let support=0,occupancy=0;
 const environment={
  requireCollision:true,
  groundHeightAt:()=>{support++;return 0;},
  canOccupy:()=>{occupancy++;return true;}
 };
 const result=advanceVehicleFrame(createVehicle(),{throttle:1},30,environment,{remainder:0},{maxSteps:4});
 assert.equal(result.steps,4);
 assert.equal(result.groundSupportQueries,support);
 assert.equal(result.collisionQueries,occupancy);
 assert.ok(support>0&&occupancy>=support);
 assert.ok(result.droppedSeconds>29);
});
