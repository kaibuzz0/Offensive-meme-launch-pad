import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../city-voxel-physics.js', import.meta.url), 'utf8'), context);
function world(ceiling, obstructs = () => false) {
  return {
    PLAYER_HEIGHT: 7.2, SEA_LEVEL: -100,
    surfaceAt(x) { return { height: x >= 1 ? 0 : -1 }; },
    caveRoomAt(x) { return x >= 1 ? { floor: 1, ceiling, exposed: false } : null; },
    gateRoad: { obstructs },
  };
}
test('low raised roof rejects grounded step', () => {
  const p = context.CityVoxelPhysics.createController(world(7.6), { x: .4, z: 0 });
  for (let i = 0; i < 10; i++) p.tick({ right: 1 }, .05);
  assert.ok(p.snapshot().x < .73);
  assert.equal(p.snapshot().y, 0);
});
test('sufficient raised roof accepts grounded step', () => {
  const p = context.CityVoxelPhysics.createController(world(9), { x: .4, z: 0 });
  for (let i = 0; i < 10; i++) p.tick({ right: 1 }, .05);
  assert.ok(p.snapshot().x > 1.1);
  assert.equal(p.snapshot().y, 1);
});
test('airborne structural clearance uses actual feet rather than raised terrain', () => {
  const observed = [];
  const p = context.CityVoxelPhysics.createController(world(20, (x, y) => {
    observed.push({ x, y });
    return false;
  }), { x: .4, z: 0 });
  p.tick({ jump: true }, .05);
  p.tick({}, .05); // rise above the step before testing lateral airborne clearance
  const before = p.snapshot();
  assert.equal(before.grounded, false);
  observed.length = 0;
  p.tick({ right: 1 }, .05);
  const final = p.snapshot();
  const verticalStart = observed.findIndex(q => q.y > before.y + 1e-9);
  assert.ok(verticalStart > 0, 'horizontal queries must precede ascent');
  const horizontal = observed.slice(0, verticalStart);
  assert.ok(horizontal.some(q => q.x >= .73), 'must query the raised boundary');
  for (const q of horizontal) assert.ok(Math.abs(q.y - before.y) < 1e-9);
  assert.ok(Math.abs(final.x - (before.x + .75)) < 1e-9);
  assert.ok(final.y > before.y && !final.grounded);
  let previous = before.y;
  for (const q of observed.slice(verticalStart)) {
    assert.ok(Math.abs(q.x - final.x) < 1e-9);
    assert.ok(q.y > previous && q.y - previous <= .05 + 1e-9);
    previous = q.y;
  }
  assert.ok(Math.abs(previous - final.y) < 1e-9);
});

test('visual detail changes do not alter shared controller movement or collision', () => {
  const low = world(9);
  const high = world(9);
  low.visualDetail = 'compatibility';
  high.visualDetail = 'accelerated';
  const a = context.CityVoxelPhysics.createController(low, { x: .4, z: 0 });
  const b = context.CityVoxelPhysics.createController(high, { x: .4, z: 0 });
  const sequence = [
    [{ right: 1 }, .05],
    [{ right: 1, forward: 1, yaw: .3 }, .05],
    [{ jump: true, right: 1 }, .05],
    [{ forward: 1, yaw: -.4 }, .05],
    [{ right: -1 }, .05],
  ];
  for (const [input, dt] of sequence) {
    assert.deepEqual({ ...a.tick(input, dt) }, { ...b.tick(input, dt) });
  }
});

test('oversized frame delta cannot advance more than the bounded controller step', () => {
  const a = context.CityVoxelPhysics.createController(world(20), { x: .4, z: 0 });
  const b = context.CityVoxelPhysics.createController(world(20), { x: .4, z: 0 });
  assert.deepEqual({ ...a.tick({ right: 1 }, 3) }, { ...b.tick({ right: 1 }, .05) });
});

test('fast diagonal motion cannot tunnel through a narrow gate boundary', () => {
  const hits = [];
  const w = world(20, (x, y, z) => {
    hits.push([x, y, z]);
    return x >= .73 && x < 1.05;
  });
  const p = context.CityVoxelPhysics.createController(w, { x: .4, z: 0 });
  for (let i = 0; i < 6; i++) p.tick({ right: 1, forward: 1 }, .05);
  assert.ok(hits.length > 0, 'must query the gate collision geometry');
  assert.ok(p.snapshot().x < .73, 'quarter-voxel sweep must not skip a thin obstruction');
  assert.ok(p.snapshot().z > 0, 'unblocked axis should still slide forward');
});

test('teleport to invalid coordinates leaves the player state unchanged', () => {
  const p = context.CityVoxelPhysics.createController(world(20), { x: .4, z: 0 });
  const before = { ...p.snapshot() };
  assert.equal(p.teleport(1000000, 0), false);
  assert.deepEqual({ ...p.snapshot() }, before);
});

test('jumping under a neighboring cave roof respects capsule footprint clearance', () => {
  const w = {
    PLAYER_HEIGHT: 7.2, SEA_LEVEL: -100,
    surfaceAt() { return { height: -1 }; },
    caveRoomAt(x) { return x >= 1 ? { floor: 0, ceiling: 8, exposed: false } : null; },
  };
  // Center remains outside the roof tile; the capsule radius reaches into it.
  const p = context.CityVoxelPhysics.createController(w, { x: .8, z: 0 });
  p.tick({ jump: true }, .05);
  p.tick({}, .05);
  assert.ok(p.snapshot().y <= .8 + 1e-9, 'head must not cross adjacent cave roof');
  assert.equal(p.snapshot().vy, 0, 'roof contact must cancel upward velocity');
});
