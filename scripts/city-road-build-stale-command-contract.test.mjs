import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoadBuildInteraction } from '../city-road-build-interaction.js';
import { buildFixture } from './road-build-fixture.mjs';

test('delayed pickup response cannot repaint a newer cross-tab committed build', async () => {
  let resolvePickup;
  let durable = buildFixture(1, { timber: 8 }, []);
  let commandCalls = 0;
  const displayed = [];
  const interaction = createRoadBuildInteraction({
    read: async () => structuredClone(durable),
    collectRoadSupplies: () => { commandCalls++; return new Promise(resolve => { resolvePickup = resolve; }); },
    placeWorkbench: async () => { throw new Error('unexpected placement'); }
  }, { onCommitted: record => { displayed.push(record.revision); return true; } });
  await interaction.restore();
  const pending = interaction.collect({ x: 1, y: 2, z: 3 });
  // Simulate a newer durable write while a command response is delayed.
  durable = buildFixture(3, { timber: 0 }, [{ id: 'bench', x: 4, z: 5 }]);
  // The interaction lock must prevent a concurrent restore from racing the command.
  assert.equal(await interaction.restore(), null);
  resolvePickup(buildFixture(2, { timber: 8 }, []));
  assert.equal((await pending).revision, 2);
  assert.equal(commandCalls, 1);
  assert.equal(await interaction.refreshScene({ force: true }), true);
  assert.deepEqual(displayed, [1, 2, 3]);
  assert.equal(interaction.snapshot.revision, 3);
  assert.equal(commandCalls, 1);
});
