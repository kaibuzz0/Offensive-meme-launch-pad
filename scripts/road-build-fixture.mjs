// Complete, seed-scoped durable records for presentation-only test doubles.
import { createVoxelEditJournal } from '../city-sandbox-mining.js';
import { BUILD_STATE_VERSION } from '../city-road-build-transaction.js';
export function buildFixture(revision, inventory, edits = []) {
  const seed = 'road-render-fixture';
  const journal = createVoxelEditJournal(seed);
  for (const edit of edits) journal.apply({ x: edit.x, y: edit.y ?? 0, z: edit.z, block: edit.block ?? 'workbench' });
  // Earlier committed changes may have been removed; revision is a transaction
  // counter, not the number of currently surviving voxel records.
  const snapshot = { ...journal.snapshot(), revision };
  createVoxelEditJournal(seed, snapshot);
  return { version: BUILD_STATE_VERSION, seed, revision,
    inventory: { supplies: 0, ...inventory }, journal: snapshot };
}
