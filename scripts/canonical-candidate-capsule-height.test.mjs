import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../city-voxel-physics.js', import.meta.url), 'utf8'), context);

test('airborne structural query uses actual feet, not raised terrain ahead', () => {
  const checked = [];
  const world = {
    PLAYER_HEIGHT: 7.2,
    SEA_LEVEL: -100,
    surfaceAt(x) { return { height: x >= 1 ? -0.7 : -1 }; },
    gateRoad: { obstructs(x, y) { checked.push({ x, y }); return false; } },
  };
  const controller = context.CityVoxelPhysics.createController(world, { x: 0.4, z: 0 });
  controller.tick({ jump: true }, 0.01);
  const airborneFeet = controller.snapshot().y;
  assert.equal(controller.snapshot().grounded, false, 'jump should put player airborne');
  checked.length = 0; // Exclude grounded structural queries made during takeoff.
  controller.tick({ right: 1 }, 0.05);
  const final = controller.snapshot();
  const verticalStart = checked.findIndex(p => p.y > airborneFeet + 1e-9);
  assert.ok(verticalStart > 0, 'horizontal queries must precede a nonempty ascent sweep');
  const horizontal = checked.slice(0, verticalStart);
  const vertical = checked.slice(verticalStart);
  assert.ok(horizontal.some(p => p.x >= 0.73), 'sweep should query the raised terrain boundary');
  assert.ok(horizontal.every(p => Math.abs(p.y - airborneFeet) < 1e-9), 'airborne horizontal collision must query at current feet height');
  assert.ok(Math.abs(final.x - 1.15) < 1e-9, 'clear horizontal movement must reach its destination');
  assert.ok(final.y > airborneFeet && !final.grounded, 'clear ascent must remain airborne');
  let previous = airborneFeet;
  for (const p of vertical) {
    assert.ok(Math.abs(p.x - final.x) < 1e-9, 'vertical sweep must use final horizontal position');
    assert.ok(p.y > previous && p.y - previous <= 0.05 + 1e-9, 'ascent samples must be ordered and bounded');
    previous = p.y;
  }
  assert.ok(Math.abs(previous - final.y) < 1e-9, 'vertical sweep must reach final feet height');
});

test('grounded structural query uses stepped-up feet height', () => {
  const checked = [];
  const world = {
    PLAYER_HEIGHT: 7.2,
    SEA_LEVEL: -100,
    surfaceAt(x) { return { height: x >= 1 ? 0 : -1 }; },
    gateRoad: { obstructs(x, y) { checked.push({ x, y }); return false; } },
  };
  const controller = context.CityVoxelPhysics.createController(world, { x: 0.4, z: 0 });
  controller.tick({ right: 1 }, 0.05);
  assert.ok(checked.some(p => p.y === 1), 'grounded step must query at raised feet height');
});
