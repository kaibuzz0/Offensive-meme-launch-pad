// Read-only bridge from the durable construction record to a renderer's scene.
// Renderers must consume this projection after commit/restore, never debit supplies.
import { validateBuildRecord } from './city-road-build-save-validation.js';
import { VOXEL_METRES } from './city-sandbox-mining.js';

export function projectCommittedConstruction(record, expectedSeed) {
  validateBuildRecord(record);
  if (typeof expectedSeed !== 'string' || record.seed !== expectedSeed)
    throw new Error('construction seed mismatch');
  const edits = record.journal.edits.map(({ x, y, z, block }) => Object.freeze({
    id: `edit:${record.seed}:${x},${y},${z}`,
    x, y, z, block,
    worldX: x * VOXEL_METRES,
    worldY: y * VOXEL_METRES,
    worldZ: z * VOXEL_METRES
  }));
  return Object.freeze({
    seed: record.seed,
    revision: record.revision,
    supplies: record.inventory.supplies,
    edits: Object.freeze(edits)
  });
}


// A deterministic renderer reconciliation plan. This is presentation-only:
// the ledger remains authoritative, and repeated snapshots spend nothing.
export function diffCommittedConstruction(previous, next, expectedSeed) {
  const current = projectCommittedConstruction(next, expectedSeed);
  const prior = previous === null || previous === undefined
    ? null : projectCommittedConstruction(previous, expectedSeed);
  if (prior && current.revision < prior.revision)
    throw new Error('stale construction revision');
  // Same revision must identify the same committed state. Otherwise two tabs or
  // stale renderer callbacks could silently display divergent inventory/geometry.
  // Equal revision must mean the entire durable record is identical, not only
  // the currently rendered block list and supplies. A divergent metadata or
  // inventory field can otherwise be hidden by a successful scene refresh.
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    return value;
  }
  // A journal is a coordinate-keyed set: serialized entry ordering is not state.
  function normalizeJournalOrder(record) {
    return { ...record, journal: { ...record.journal,
      edits: [...record.journal.edits].sort((a, b) => a.x-b.x || a.y-b.y || a.z-b.z) } };
  }
  if (prior && current.revision === prior.revision &&
      JSON.stringify(canonical(normalizeJournalOrder(previous))) !== JSON.stringify(canonical(normalizeJournalOrder(next))))
    throw new Error('conflicting construction snapshot at equal revision');
  const oldEdits = new Map((prior?.edits ?? []).map(edit => [edit.id, edit]));
  if (prior && current.revision === prior.revision &&
      (current.supplies !== prior.supplies ||
       current.edits.length !== prior.edits.length ||
       current.edits.some(edit => {
         const old = oldEdits.get(edit.id);
         return !old || old.block !== edit.block;
       })))
    throw new Error('conflicting construction snapshot at equal revision');
  const newEdits = new Map(current.edits.map(edit => [edit.id, edit]));
  const remove = [...oldEdits.values()].filter(edit => !newEdits.has(edit.id));
  const upsert = current.edits.filter(edit => {
    const old = oldEdits.get(edit.id);
    return !old || old.block !== edit.block;
  });
  return Object.freeze({
    seed: current.seed,
    revision: current.revision,
    supplies: current.supplies,
    remove: Object.freeze(remove),
    upsert: Object.freeze(upsert)
  });
}
