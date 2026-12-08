import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoadBuildInteraction } from '../city-road-build-interaction.js';
import { buildFixture } from './road-build-fixture.mjs';

// A failed scene presentation is not a failed durable transaction.
test('renderer rejection recovers committed geometry without spending twice', async () => {
  let durable = buildFixture(0, { timber: 8 }, []);
  let spendCalls = 0;
  let renderReady = false;
  const presented = [];
  const commands = {
    read: async () => structuredClone(durable),
    collectRoadSupplies: async () => { throw new Error('unexpected pickup'); },
    placeWorkbench: async () => {
      spendCalls++;
      durable = buildFixture(1, { timber: 0 }, [{ id: 'bench', x: 4, z: 8 }]);
      return structuredClone(durable);
    }
  };
  const interaction = createRoadBuildInteraction(commands, {
    onCommitted: async record => {
      presented.push(record.revision);
      return renderReady;
    }
  });
  await interaction.restore();
  const saved = await interaction.place({ player: { x: 0, y: 0, z: 0 }, position: { x: 4, z: 8 } });
  assert.equal(saved.revision, 1);
  assert.equal(spendCalls, 1);
  assert.equal(interaction.snapshot.inventory.timber, 0);
  renderReady = true;
  assert.equal(await interaction.refreshScene(), true);
  assert.deepEqual(presented, [0, 1, 1]);
  assert.equal(spendCalls, 1);
  assert.deepEqual(interaction.snapshot.journal.edits, [{ x: 4, y: 0, z: 8, block: 'workbench' }]);
});

test('renderer reset replays newer cross-tab state without replaying commands', async () => {
  let durable = buildFixture(2, { timber: 3 }, []);
  let writes = 0;
  const presented = [];
  const interaction = createRoadBuildInteraction({
    read: async () => structuredClone(durable),
    collectRoadSupplies: async () => { writes++; throw new Error('unexpected pickup'); },
    placeWorkbench: async () => { writes++; throw new Error('unexpected placement'); }
  }, { onCommitted: record => { presented.push(record.revision); return true; } });
  await interaction.restore();
  durable = buildFixture(3, { timber: 1 }, [{ id: 'bench', x: 8, z: 8 }]);
  assert.equal(await interaction.refreshScene({ force: true }), true);
  assert.deepEqual(presented, [2, 3]);
  assert.equal(interaction.snapshot.revision, 3);
  assert.equal(writes, 0);
});

test('cold renderer refresh restores durable construction without any gameplay command', async () => {
  const durable = buildFixture(4, { timber: 0 }, [{ id: 'bench', x: 6, z: 9 }]);
  let reads = 0;
  let commands = 0;
  const shown = [];
  const interaction = createRoadBuildInteraction({
    read: async () => { reads++; return structuredClone(durable); },
    collectRoadSupplies: async () => { commands++; throw new Error('must not collect'); },
    placeWorkbench: async () => { commands++; throw new Error('must not place'); }
  }, { onCommitted: record => { shown.push(record); return true; } });
  assert.equal(interaction.snapshot, null);
  assert.equal(await interaction.refreshScene(), true);
  assert.equal(reads, 1);
  assert.equal(commands, 0);
  assert.deepEqual(shown[0].journal.edits, durable.journal.edits);
  assert.equal(interaction.snapshot.revision, 4);
});

test('cold renderer refresh reports failure when presentation is unavailable', async () => {
  const interaction = createRoadBuildInteraction({
    read: async () => (buildFixture(1, {}, [])),
    collectRoadSupplies: async () => { throw new Error('unexpected'); },
    placeWorkbench: async () => { throw new Error('unexpected'); }
  }, { onCommitted: () => false });
  assert.equal(await interaction.refreshScene(), false);
  assert.equal(interaction.snapshot.revision, 1);
});
