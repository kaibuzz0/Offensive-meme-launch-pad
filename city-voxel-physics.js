/* Meme City quarter-voxel first-person movement.
 * One player is 7.2 x 0.25m tall. Simple heightfield step collision, gravity
 * and jumping: NOT full solid voxel/cave-interior collision or swim physics.
 * Pure deterministic controller, independent of WebGL and the legacy save.
 */
'use strict';
(function(root){
 const GRAVITY=42,JUMP_SPEED=18,MAX_STEP=2.2,RADIUS=.27,SPEED=15;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 // Reuse the same capsule-footprint offsets for floor, cave and roof queries.
 // Avoid rebuilding offset arrays during every swept movement segment.
 const FOOTPRINT=Object.freeze([[0,0],[RADIUS,RADIUS],[-RADIUS,RADIUS],[RADIUS,-RADIUS],[-RADIUS,-RADIUS]].map(pair=>Object.freeze(pair)));
 function createController(world,start){
  if(typeof world?.surfaceAt!=='function'||!Number.isFinite(start?.x)||!Number.isFinite(start?.z))
   throw Error('Voxel world and finite player coordinates required');
  if(!Number.isFinite(world.PLAYER_HEIGHT)||world.PLAYER_HEIGHT<=0)
   throw Error('Finite positive player collision height required');
  // Per-tick physics query counts, independent of visual detail.
  let lastWork=Object.freeze({surfaceQueries:0,caveQueries:0,structuralQueries:0,obstructionQueries:0,structureCandidates:0,editQueries:0,waterQueries:0,sweepSegments:0,requestedSeconds:0,simulatedSeconds:0,discardedSeconds:0,failed:false});
  let work=null;
  function floorAt(x,z,referenceY=Infinity){
   if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>999900||Math.abs(z)>999900)return null;
   let top=-Infinity;
   for(const [ox,oz] of FOOTPRINT){
    const bx=Math.floor(x+ox),bz=Math.floor(z+oz);
    if(work)work.surfaceQueries++;
    const col=world.surfaceAt(bx,bz);
    if(!col||!Number.isFinite(col.height))return null;
    let height=col.height+1;
    // Caves share world coordinates with the terrain. The roof stays solid
    // until the player reaches an open mouth or is already below the roof.
    if(work&&typeof world.caveRoomAt==='function')work.caveQueries++;
    const gallery=world.caveRoomAt?.(bx,bz);
    // Reject corrupt cave columns even when approaching from the surface.
    // Vehicle occupancy already enforces this invariant regardless of depth;
    // player traversal, spawn and teleport must agree on the same geometry.
    if(gallery&&(!Number.isFinite(gallery.floor)||!Number.isFinite(gallery.ceiling)
     ||gallery.ceiling<=gallery.floor))return null;
    if(gallery&&(gallery.exposed||referenceY<gallery.ceiling)){
     if(!Number.isFinite(gallery.floor))return null;
     height=gallery.floor;
    }
    top=Math.max(top,height);
   }
   return top;
  }
  // Counters must exist before spawn sampling invokes floorAt().
  const requestedY=Number.isFinite(start.y)?start.y:Infinity;
  const terrainSpawn=floorAt(start.x,start.z,requestedY);
  if(terrainSpawn===null)throw Error('Spawn outside supported world');
  // A saved position on a solid roof must not respawn beneath that roof.
  // Only accept roof support at or below the requested feet elevation;
  // ordinary ground spawns must not be lifted onto distant rooftops.
  const roofSpawn=Number.isFinite(requestedY)?roofSupportAt(start.x,requestedY,start.z):-Infinity;
  const initial=Math.max(terrainSpawn,roofSpawn);
  const state={x:start.x,z:start.z,y:initial,vy:0,grounded:true};
  // Generated structures and player edits use the same authoritative query
  // for walking and teleporting. Absence retains compatibility with worlds
  // whose structural adapter has not yet been connected; unknown answers
  // from a configured adapter are blocked, never assumed empty.
  function unavailable(error){
   const failure=new Error(String(error?.message||error));
   failure.collisionUnavailable=true;return failure;
  }
  function structureClear(x,y,z){
   const query=world.structuralObstructs;
   if(query===undefined)return true; // Legacy worlds without structural data.
   if(typeof query!=='function')return false;
   // Chunk eviction, unloaded edits or a failing adapter must not crash the
   // fixed-step loop or permit passage through unknown solid geometry.
   if(work)work.structuralQueries++;
   try{
    const blocked=query(x,y,z,world.PLAYER_HEIGHT,RADIUS);
    if(typeof blocked!=='boolean')throw TypeError('structuralObstructs must return a boolean');
    return !blocked;
   }catch(error){throw unavailable(error);}
  }
  // Gate collision shares fail-closed semantics with generated structures.
  // A temporarily unloaded gate index must not abort a teleport or frame.
  function gateClear(x,y,z){
   if(!world.gateRoad)return true;
   if(typeof world.gateRoad.obstructs!=='function'){
    if(!Array.isArray(world.gateRoad.parts))return false;
    return !world.gateRoad.parts.some(p=>p?.solid&&x+RADIUS>p.x&&x-RADIUS<p.x+p.w&&z+RADIUS>p.z&&z-RADIUS<p.z+p.d&&y+world.PLAYER_HEIGHT>p.y&&y<p.y+p.h);
   }
   if(work){work.structuralQueries++;work.obstructionQueries++;}
   try{
    const blocked=world.gateRoad.obstructs(x,y,z,world.PLAYER_HEIGHT,RADIUS);
    if(typeof blocked!=='boolean')throw TypeError('gateRoad.obstructs must return a boolean');
    return !blocked;
   }catch(error){throw unavailable(error);}
  }
  function snapshot(){return Object.freeze({...state});}
  // Committed edits share the vehicle world's logical collision callback.
  // Preview meshes and render detail must never determine occupancy.
  function editBlocks(x,y,z){
   if(world.editObstructs===undefined)return false;
   if(typeof world.editObstructs!=='function')throw new TypeError('editObstructs must be a function');
   if(work)work.editQueries++;
   const blocked=world.editObstructs(x,y,z,world.PLAYER_HEIGHT,RADIUS);
   if(typeof blocked!=='boolean')throw new TypeError('editObstructs must return a boolean');
   return blocked;
  }
  function structureBlocks(x,y,z){
   return !gateClear(x,y,z)||!structureClear(x,y,z);
  }
  function teleport(x,z,referenceY=Infinity){
   // A save restore or fast-travel destination must obey the same static
   // collision footprint as walking. Reject invalid destinations atomically.
   let base;
   try { base=floorAt(x,z,referenceY); } catch { return false; }
   let floor;
   try { floor=base===null?null:Math.max(base,Number.isFinite(referenceY)?roofSupportAt(x,referenceY,z):-Infinity); } catch { return false; }
   if(floor===null||!Number.isFinite(floor))return false;
   try{if(structureBlocks(x,floor,z))return false;}catch(error){if(error.collisionUnavailable)return false;throw error;}
   try { if(editBlocks(x,floor,z))return false; } catch { return false; }
   try {
    for(const [ox,oz] of [[0,0],[RADIUS,RADIUS],[-RADIUS,RADIUS],[RADIUS,-RADIUS],[-RADIUS,-RADIUS]]){
     const gallery=world.caveRoomAt?.(Math.floor(x+ox),Math.floor(z+oz));
     if(gallery&&!gallery.exposed&&floor<gallery.ceiling
      &&floor+world.PLAYER_HEIGHT>gallery.ceiling)return false;
    }
   } catch { return false; }
   state.x=x;state.z=z;state.y=floor;state.vy=0;state.grounded=true;
   // A successful world transition starts a new simulation timeline.
   // Do not replay a partial movement frame at the destination.
   accumulator=0;
   return true;
  }
  function moveAxis(axis,delta){
   // Sweep in quarter-voxel increments so a fast mobile frame cannot tunnel
   // through a one-cell wall or cave boundary between endpoint samples.
   if(delta===0)return false;
   const segments=Math.max(1,Math.ceil(Math.abs(delta)/.25));
   const part=delta/segments;
   let moved=false;
   for(let i=0;i<segments;i++){
    if(work)work.sweepSegments++;
    const nx=axis==='x'?state.x+part:state.x;
    const nz=axis==='z'?state.z+part:state.z;
    const floor=floorAt(nx,nz,state.y);
    if(floor===null)break;
    const climb=floor-state.y;
    if(climb>(state.grounded?MAX_STEP:.18))break;
    // Airborne motion stays at the current feet height; only a grounded
    // step-up occupies the raised floor. Use the same candidate pose for
    // structural and cave collision queries.
    const proposedY=state.grounded?Math.max(state.y,floor):state.y;
    // A grounded lift is a swept capsule movement, not a teleport to the
    // endpoint. Thin roofs between the old and raised feet must also block it.
    let liftBlocked=false;
    if(state.grounded&&proposedY>state.y){
     const liftSteps=Math.ceil((proposedY-state.y)/.05);
     for(let j=1;j<liftSteps;j++){
      const liftY=state.y+(proposedY-state.y)*j/liftSteps;
      if(structureBlocks(nx,liftY,nz)||editBlocks(nx,liftY,nz)){liftBlocked=true;break;}
     }
    }
    if(liftBlocked||structureBlocks(nx,proposedY,nz)||editBlocks(nx,proposedY,nz))break;
    // Sample the proposed elevated feet position across the capsule radius.
    // A gallery with a
    // solid roof must fit the entire player before entering it laterally.
    const samples=[[0,0],[RADIUS,RADIUS],[-RADIUS,RADIUS],[RADIUS,-RADIUS],[-RADIUS,-RADIUS]];
    let blocked=false;
    for(const [ox,oz] of samples){
     if(work&&typeof world.caveRoomAt==='function')work.caveQueries++;
     const gallery=world.caveRoomAt?.(Math.floor(nx+ox),Math.floor(nz+oz));
     if(gallery&&!gallery.exposed&&state.y<gallery.ceiling
      &&proposedY+world.PLAYER_HEIGHT>gallery.ceiling){
      blocked=true;break;
     }
    }
    if(blocked)break;
    if(axis==='x')state.x=nx;else state.z=nz;
    if(state.grounded){if(climb>0)state.y=floor;else if(climb<-.01)state.grounded=false;}
    moved=true;
   }
   return moved;
  }
  function nearbyStructures(x,z){
   // Optional canonical-world broadphase. The provider must return every
   // solid part intersecting the player's capsule footprint; otherwise
   // fall back to the complete structure list for collision correctness.
   const query=world.gateRoad?.queryParts;
   if(typeof query!=='function')return world.gateRoad?.parts||[];
   // A failed optional accelerator must not break movement when the
   // canonical structure list is still available. Do not swallow failures
   // for query-only worlds: without geometry there is no safe fallback.
   let candidates;
   try { candidates=query.call(world.gateRoad,x-RADIUS,z-RADIUS,x+RADIUS,z+RADIUS); }
   catch(error){
    if(!Array.isArray(world.gateRoad?.parts))throw error;
    return world.gateRoad.parts;
   }
   if(Array.isArray(candidates))return candidates;
   // Invalid broadphase results must not silently erase structural collision.
   if(Array.isArray(world.gateRoad?.parts))return world.gateRoad.parts;
   throw Error('Structural spatial query returned invalid candidates without fallback geometry');
  }
  function roofSupportAt(x,y,z){
   let support=-Infinity;
   for(const p of nearbyStructures(x,z)){
    if(work)work.structureCandidates++;
    if(!p||typeof p!=='object'||!p.solid||![p.x,p.y,p.z,p.w,p.h,p.d].every(Number.isFinite)||p.w<=0||p.h<=0||p.d<=0)continue;
    const top=p.y+p.h;
    if(top>y+.01||x+RADIUS<=p.x||x-RADIUS>=p.x+p.w||z+RADIUS<=p.z||z-RADIUS>=p.z+p.d)continue;
    support=Math.max(support,top);
   }
   return support;
  }
  function tick(input,dt){
   if(!Number.isFinite(dt)||dt<0)throw Error('Invalid time step');
   work={surfaceQueries:0,caveQueries:0,structuralQueries:0,obstructionQueries:0,structureCandidates:0,editQueries:0,waterQueries:0,sweepSegments:0};
   let failed=true;
   // A late collision-query exception must not retain movement from an earlier axis.
   const before={...state};
   try {
   const step=clamp(dt,0,.05);
   // Expose simulation time discarded by the bounded catch-up clamp.
   // These are diagnostics, not a substitute for a shared fixed-step loop.
   work.requestedSeconds=dt;
   work.simulatedSeconds=step;
   work.discardedSeconds=dt-step;
   const finiteAxis=value=>typeof value==='number'&&Number.isFinite(value)?clamp(value,-1,1):0;
   let vx=finiteAxis(input?.right),vz=finiteAxis(input?.forward);
   const len=Math.hypot(vx,vz);
   if(len>1){vx/=len;vz/=len;}
   const yaw=typeof input?.yaw==='number'&&Number.isFinite(input.yaw)?input.yaw:0;
   const rightX=Math.cos(yaw),rightZ=-Math.sin(yaw);
   const forwardX=Math.sin(yaw),forwardZ=Math.cos(yaw);
   // Count the direct water/feet surface probe as well as floorAt samples.
   if(work)work.surfaceQueries++;
   const feet=world.surfaceAt(Math.floor(state.x),Math.floor(state.z));
   // Optional water-volume query allows submerged cave pools without
   // treating dry terrain below sea level as water. Legacy worlds without
   // this query retain the previous sea-level behavior.
   if(work&&typeof world.isWaterAt==='function')work.waterQueries++;
   let water=false;
   if(typeof world.isWaterAt==='function'){
    // A missing water chunk is not evidence of immersion. Keep ordinary gravity.
    try { water=world.isWaterAt(state.x,state.y+world.PLAYER_HEIGHT*.5,state.z)===true; }
    catch { water=false; }
   } else water=!!feet&&state.y<world.SEA_LEVEL;
   const speed=SPEED*(water?.62:1);
   const dx=(vx*rightX+vz*forwardX)*speed*step;
   const dz=(vx*rightZ+vz*forwardZ)*speed*step;
   // Two-axis sweep permits sliding along terrain walls.
   moveAxis('x',dx);moveAxis('z',dz);
   if(input?.jump===true&&state.grounded){state.grounded=false;state.vy=JUMP_SPEED;}
   // Swimming is deliberately opt-in: an explicit water-volume query enables
   // controlled ascent, reduced gravity and terminal sinking velocity.
   // This avoids changing legacy below-sea-level terrain behavior.
   const swimming=water&&typeof world.isWaterAt==='function';
   // Remember the starting feet height for swept roof collision. Testing
   // only the destination can miss a thin ceiling during a fast ascent.
   const previousY=state.y;
   if(swimming){
    state.grounded=false;
    state.vy=clamp(state.vy+(input?.jump===true?14:-4)*step,-3,5);
    state.y+=state.vy*step;
   }else if(!state.grounded){
    state.vy=Math.max(-40,state.vy-GRAVITY*step);
    state.y+=state.vy*step;
   }
   // Sweep both ascent and descent through the same authoritative solid
   // query. A fast fall must not tunnel through thin player-built floors.
   // Unknown/failed occupancy queries stop the body at its last valid pose.
   let structuralLanding=false;
   if(state.y!==previousY){
    const destinationY=state.y;
    const intervals=Math.max(1,Math.ceil(Math.abs(destinationY-previousY)/.05));
    let safeY=previousY,blocked=false;
    for(let i=1;i<=intervals;i++){
     const candidateY=previousY+(destinationY-previousY)*i/intervals;
     try{
      if((!Array.isArray(world.gateRoad?.parts)&&typeof world.gateRoad?.queryParts!=='function'&&!gateClear(state.x,candidateY,state.z))||!structureClear(state.x,candidateY,state.z)||editBlocks(state.x,candidateY,state.z)){blocked=true;break;}
     }catch(error){
      if(!error.collisionUnavailable)throw error;
      // Keep the last explicitly clear vertical sample. Unknown geometry
      // is a temporary barrier, not permission to fall through the chunk.
      work.collisionUnavailable=true;work.error=error.message;
      blocked=true;break;
     }
     safeY=candidateY;
    }
    if(blocked){
     state.y=safeY;
     state.vy=0;
     // A downward structural collision is a landing, not an airborne stall.
     // Subsequent horizontal movement still checks the same occupancy query.
     if(destinationY<previousY){state.grounded=true;structuralLanding=true;}
    }
   }
   // A solid underground roof cannot be jumped through. Leave roofless
   // mouth tiles open so the transition is continuous with the outside.
   // Check all capsule footprint corners when rising beneath a cave roof.
   // The center alone can miss an adjacent lower roof while the head clips
   // through it. Do not constrain a player already standing on the surface.
   if(state.vy>0&&typeof world.caveRoomAt==='function'){
    let ceiling=Infinity;
    for(const [ox,oz] of [[0,0],[RADIUS,RADIUS],[-RADIUS,RADIUS],[RADIUS,-RADIUS],[-RADIUS,-RADIUS]]){
     if(work)work.caveQueries++;
     const gallery=world.caveRoomAt(Math.floor(state.x+ox),Math.floor(state.z+oz));
     if(gallery&&!gallery.exposed&&Number.isFinite(gallery.ceiling)){
      const roof=gallery.ceiling;
      const crossedFromBelow=previousY<roof
       &&previousY+world.PLAYER_HEIGHT<=roof
       &&state.y+world.PLAYER_HEIGHT>roof;
      const overlappingFromBelow=previousY<roof
       &&state.y<roof&&state.y+world.PLAYER_HEIGHT>roof;
      if(crossedFromBelow||overlappingFromBelow)
       ceiling=Math.min(ceiling,roof);
     }
    }
    if(ceiling<Infinity){state.y=ceiling-world.PLAYER_HEIGHT;state.vy=0;}
   }
   // Real structure roof/underside contacts use world geometry, never render LOD.
   if(Array.isArray(world.gateRoad?.parts)||typeof world.gateRoad?.queryParts==='function'){
    let landing=-Infinity;
    for(const p of nearbyStructures(state.x,state.z)){
     if(work)work.structureCandidates++;
     if(!p||typeof p!=='object'||!p.solid||![p.x,p.y,p.z,p.w,p.h,p.d].every(Number.isFinite)||p.w<=0||p.h<=0||p.d<=0||
        state.x+RADIUS<=p.x||state.x-RADIUS>=p.x+p.w||state.z+RADIUS<=p.z||state.z-RADIUS>=p.z+p.d)continue;
     if(state.vy>0&&previousY+world.PLAYER_HEIGHT<=p.y&&
        state.y+world.PLAYER_HEIGHT>p.y&&state.y<p.y+p.h){
      state.y=p.y-world.PLAYER_HEIGHT;state.vy=0;
     }
     const top=p.y+p.h;
     if(state.vy<=0&&previousY>=top&&state.y<=top)landing=Math.max(landing,top);
    }
    if(landing>-Infinity){state.y=landing;state.vy=0;state.grounded=true;}
   }
   const terrainFloor=floorAt(state.x,state.z,state.y);
   const floor=terrainFloor===null?null:Math.max(terrainFloor,roofSupportAt(state.x,state.y,state.z));
   if(floor!==null&&state.y<=floor){state.y=floor;state.vy=0;state.grounded=true;}
   else if(floor!==null&&state.y>floor+.01&&!structuralLanding){
    // A swept landing on a logical edit may be slightly above its face.
    // Recheck its support while stationary; removal must resume gravity.
    let supported=false;
    if(state.grounded){
     try{supported=(!Array.isArray(world.gateRoad?.parts)&&typeof world.gateRoad?.queryParts!=='function'&&!gateClear(state.x,state.y-.05,state.z))||!structureClear(state.x,state.y-.05,state.z)||editBlocks(state.x,state.y-.05,state.z);}
     catch(error){
      if(!error.collisionUnavailable)throw error;
      // Retain temporary support until the authoritative query returns.
      supported=true;work.collisionUnavailable=true;work.error=error.message;
     }
    }
    if(!supported)state.grounded=false;
   }
   const result=snapshot();
   failed=false;
   return result;
   } catch(error) {
    Object.assign(state,before);
    if(error.collisionUnavailable){work.error=error.message;return snapshot();}
    throw error;
   } finally {
    lastWork=Object.freeze({...work,failed});
    work=null;
   }
  }
  // Frame scheduler for the canonical runtime. All gameplay bodies can be
  // stepped from the same fixed cadence; rendering detail never changes it.
  // A bounded backlog prevents an inactive browser tab from causing a spiral.
  const FIXED_DT=1/60, MAX_FRAME_DT=.25, MAX_SUBSTEPS=4;
  let accumulator=0;
  function tickFrame(input,elapsedSeconds){
   if(!Number.isFinite(elapsedSeconds)||elapsedSeconds<0)
    throw Error('Invalid frame time');
   const accepted=Math.min(elapsedSeconds,MAX_FRAME_DT);
   const discardedInput=elapsedSeconds-accepted;
   // A failing world query must not leave a partially advanced frame behind.
   // Preserve the accumulator and player pose until every substep succeeds.
   const beforeFrame={...state};
   const beforeAccumulator=accumulator;
   const beforeProfile=lastWork;
   accumulator+=accepted;
   let steps=0;
   const totals={surfaceQueries:0,caveQueries:0,structuralQueries:0,obstructionQueries:0,structureCandidates:0,editQueries:0,waterQueries:0,sweepSegments:0};
   try {
    while(accumulator+1e-10>=FIXED_DT&&steps<MAX_SUBSTEPS){
     // A queued tap applies to the first simulated step only; a held jump
     // remains active across the frame. A zero-step frame consumes neither.
     const stepInput=input?.jumpOnce===true?{...input,jump:input.jump===true||steps===0}:input;
     tick(stepInput,FIXED_DT);
     const work=profileLastTick();
     if(work.failed)throw Error(work.error||'Physics query unavailable');
     for(const key of Object.keys(totals))totals[key]+=work[key];
     accumulator=Math.max(0,accumulator-FIXED_DT);
     steps++;
    }
   } catch(error) {
    Object.assign(state,beforeFrame);
    accumulator=beforeAccumulator;
    lastWork=beforeProfile;
    throw error;
   }
   // Discard ALL unprocessed whole steps after the bounded catch-up.
   // Retaining a full step here would advance the world on a zero-delta frame.
   const wholeBacklogSteps=Math.floor((accumulator+1e-10)/FIXED_DT);
   const droppedBacklog=wholeBacklogSteps*FIXED_DT;
   if(wholeBacklogSteps>0)accumulator=Math.max(0,accumulator-droppedBacklog);
   return Object.freeze({state:snapshot(),steps,alpha:Math.min(1,accumulator/FIXED_DT),
    simulatedSeconds:steps*FIXED_DT,discardedSeconds:discardedInput+droppedBacklog,
    droppedSeconds:discardedInput+droppedBacklog,
    activeBodies:1,...totals});
  }
  function resetClock(){accumulator=0;}
  function profileLastTick(){return lastWork;}
  return Object.freeze({tick,tickFrame,resetClock,snapshot,teleport,floorAt,profileLastTick,
   FIXED_DT,MAX_SUBSTEPS,
   GRAVITY,JUMP_SPEED,MAX_STEP,PLAYER_HEIGHT:world.PLAYER_HEIGHT});
 }
 root.CityVoxelPhysics=Object.freeze({createController,GRAVITY,JUMP_SPEED,MAX_STEP});
})(typeof window==='undefined'?globalThis:window);
