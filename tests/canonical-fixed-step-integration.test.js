import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source=readFileSync(new URL('../city-terrain-mode.js',import.meta.url),'utf8');
const start=source.indexOf(' function frame(t){');
const end=source.indexOf(" $('#pause-toggle').addEventListener",start);
const frame=source.slice(start,end);

test('canonical movement uses bounded 60 Hz simulation and shared collision snapshot',()=>{
 assert.ok(start>=0&&end>start);
 const controller=readFileSync(new URL('../city-voxel-physics.js',import.meta.url),'utf8');
 assert.match(controller,/FIXED_DT=1\/60, MAX_FRAME_DT=\.25, MAX_SUBSTEPS=4/);
 assert.match(frame,/physics\.tickFrame\(input,/);
 assert.match(frame,/const position=framePhysics\.state/);
 assert.match(controller,/steps<MAX_SUBSTEPS/);
 assert.doesNotMatch(frame,/player\.[xy]\s*\+=\s*move\./);
 assert.doesNotMatch(frame,/player\.[xy]\s*=\s*player\.[xy]\s*\+\s*move\./);
});

test('atlas, pause, visibility and blur cannot accumulate physics debt',()=>{
 assert.match(frame,/Atlas is a read-only view/);
 assert.match(frame,/else\{physics\?\.resetClock\(\);status\.dataset\.physicsSteps='0';\}/);
 assert.match(source,/visibilitychange[^\n]*physics\?\.resetClock\(\)/);
 assert.match(source,/blur[^\n]*physics\?\.resetClock\(\)/);
 assert.match(source,/running=true;physics\?\.resetClock\(\);last=performance\.now\(\)/);
});

test('missing physics controller fails closed with observable diagnostics',()=>{
 assert.match(frame,/status\.dataset\.physicsUnavailable='true'/);
 assert.match(frame,/status\.dataset\.physicsActiveBodies='0'/);
 assert.match(frame,/status\.dataset\.physicsWorkMs=workMs\.toFixed\(3\)/);
 assert.match(frame,/status\.dataset\.physicsDroppedMs=/);
});
