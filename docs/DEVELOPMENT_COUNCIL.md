# Meme City — 15-workstream development council

> **Current integration directive (2026-11-08; supersedes older stage/legacy-mode language below):** Ship ONE canonical first-person game with a single seeded world/state/gameplay/save contract and one homepage/PWA Play route. Offline Solo requires no wallet; multiplayer uses the same gameplay implementation. WebGL and compatibility rendering must consume the same world snapshot, geometry identifiers, collisions and interactions; automatic LOD/resolution/render distance are device adaptations, not separate game editions. Retain old URLs and original saves until versioned, idempotent, validated migration with recoverable backups and cross-renderer parity is demonstrated. The atlas remains an in-game control. The immediate release gate is homepage Play → fortress/mountain skyline → wooded road → lit interior → persistent interaction. #43 owns integration; #46 visual/rig/materials; #53 flight only after shared vehicle controls. #47/#57 measure budgets and browser acceptance; #49 owns physics; #48 owns workbench ledger; #45/#56 owns seeded settlements and NPC descriptors. Avoid competing rewrites. PR-only work is not deployed work; CI is not visual verification.


**Purpose:** Develop one original, expandable, Minecraft-scale *feature set* for Meme City without replacing the existing first-person wilderness or accidentally breaking the original Solo game. This is an independent game, not a Minecraft clone or a plan to use Minecraft code/assets.

**Current baseline (source-level, not public acceptance):** The existing first-person route is `city.html?terrain=1`, with seeded biomes, quarter-meter voxel definitions, caves, WebGL and a bounded meshing pipeline. These features must be verified in the current running build rather than assumed from documentation. Keep existing saves and old URLs recoverable **during migration**, not as permanent separate editions.


## Living-world terrain edit integration gate (2026-11-19; #45/#55/#56)

**Source-level finding, not a shipped feature:** `city-terrain-mode.js` on main has no wildlife invalidation call, while draft PR #161 exposes `invalidateAtVoxel(x, z)` for the wildlife chunk cache. The integration owner must first establish which canonical gameplay path commits voxel edits; do not attach invalidation to a speculative UI click or a rejected edit. The current `city-terrain-mode.js` still describes a separate terrain mode and save; its retirement depends on the versioned migration and parity gate above.

**Required shared edit event:** after a successful, durable terrain-edit transaction, publish the changed **world-space voxel X/Z** (including negative coordinates) to the active wildlife manager. Do not invalidate before ledger validation or after failed edits. For multi-voxel operations, deduplicate affected chunk keys and invalidate each exactly once; include adjacent chunks only if their actual habitat sampling footprint overlaps the edit. An unloaded chunk requires no eager generation: its next activation must sample the edited terrain. Retain immutable seeded population descriptors and separate mutable actor state. In multiplayer, accept only server-authorized edit commits.

**Exact-head acceptance before merging #161:** (1) rejected edit leaves cached wildlife and terrain unchanged; (2) successful edit invalidates the affected chunk, preserving neighbor cache and stable actor IDs; (3) negative X/Z and chunk-boundary edits map correctly; (4) unload/re-enter and save/reload preserve the terrain edit and regenerate habitat from the edited column; (5) WebGL and compatibility renderer agree on actor positions, collisions and interactions; (6) homepage Play → fortress → wooded road → lodge demonstrates the same result with offline Solo. Run `npm test`, `npm run check`, desktop/mobile Chromium smoke and compare measured frame-time/cache budgets against #47/#57 baseline. Record PR head SHA and actual browser evidence; a green unit test is not a public release.

**Ownership:** #48 publishes the committed edit/ledger event; #45/#55 consumes it and maintains population/cache invariants; #46 renders shared actor descriptors; #49 owns physical collisions; #43 resolves PR #161 dependency and migration order; #47/#57 validate exact-head parity and runtime budgets. No new dependency is justified for this event bridge.

## ChatGPT hourly development automations (GitHub research paused)

**Scheduled GitHub-only research is paused by user request (November 6, 2026).** [`meme-city-council.yml`](../.github/workflows/meme-city-council.yml) is now **manual-dispatch only**, with no cron or automatic push trigger. The user's account currently supports five active **ChatGPT** scheduled tasks; those five hourly coding workstreams jointly own the 15 issues below, with launches staggered 12 minutes apart. Each ChatGPT run is instructed to implement code, update a scoped PR, and verify tests where connected execution tools permit. The old GitHub-only research scanner can still be invoked manually but is no longer a scheduled development task.

The **five active ChatGPT automations are implementation-oriented**, and each is responsible for three of the 15 issue-owned specialties. Their ability to modify GitHub depends on the available connected GitHub actions in the scheduled run. The separate **manual-only GitHub research scanner** has no AI model credential and never installs libraries or writes game code. Human review and exact-commit CI remain required for integration.

The workflow uses only `GITHUB_TOKEN` with `contents: read`, `pull-requests: read` and `issues: write`; no other credentials are needed for public-repository research. It avoids repeating identical comments. If GitHub Search API is unavailable, the issue task is reported **blocked**, not fabricated as completed.

## Fifteen independent development lanes

| # | Workstream | Issue | Primary responsibility | Priority |
|---|---|---|---|---|
| 01 | Roadmap and integration | [#43](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/43) | Dependencies, handoffs, sequencing, integration gates | P0 |
| 02 | Open-source libraries | [#44](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/44) | Library/license research and integration spikes | P0 |
| 03 | Biome world generation | [#45](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/45) | Seeded biomes, rivers, mountains, terrain seams | P1 |
| 04 | Realistic graphics | [#46](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/46) | Materials, lighting, water, landscape detail | P1 |
| 05 | Android performance | [#47](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/47) | Voxel workers, mesh priority, mobile GPU budget | P0 |
| 06 | Mining and crafting | [#48](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/48) | Mining, edits, recipes, building, persistent inventory | P1 |
| 07 | Character movement | [#49](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/49) | Full 3D collision, caves, climbing, swimming | P0 |
| 08 | Melee combat | [#50](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/50) | Fists, swords, knives, blocking, combos | P2 |
| 09 | Ranged combat | [#51](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/51) | In-game guns, explosives, hit detection and visual effects | P2 |
| 10 | Cars and trucks | [#52](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/52) | Driving, suspension, collision, vehicle saves | P2 |
| 11 | Aircraft | [#53](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/53) | Game flight mechanics, takeoff/landing, controls | P2 |
| 12 | Drones | [#54](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/54) | Remote scouting, battery, camera, return-home | P2 |
| 13 | Birds and wildlife | [#55](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/55) | Ecosystems, flocks, AI creatures, spawning | P2 |
| 14 | NPCs and stealth | [#56](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/56) | Patrols, perception, factions, hiding and combat AI | P1 |
| 15 | Multiplayer and QA | [#57](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/57) | State sync, server validation, saving, security, release gates | P0 |

The machine-readable source of role names, issue IDs, GitHub research queries, dependency edges and owner paths is [`DEVELOPMENT_COUNCIL.json`](DEVELOPMENT_COUNCIL.json).


## Release integration checkpoint — 2026-11-21 (source verified; not deployment acceptance)

**Current delivery rung: A, blocked.** The main-branch `sw.js` precaches only `offline.html` and three icons, and navigation falls back to the offline information page. It does **not** establish wallet-free disconnected Solo. Do not mark offline Play accepted from static dependency audits or green unit tests. The existing overlapping offline-cache proposals (#201 and #228) must be reconciled into one bounded, version-consistent service-worker implementation; neither should be merged without exact-head browser evidence. Preserve the online Play path and original saves during this work.

**Smallest cross-owner release batch:** #43 owns canonical homepage bootstrap, service-worker integration, save-migration sequencing and the PR merge queue. QA (#47/#57) inventories all game-entry scripts, dynamic imports, workers, CSS and assets; measures cached bytes and performs online install → network disconnect → homepage Play → first-person movement → interaction → save/reload → reconnect/update in desktop and emulated mobile Chromium, labeling physical Android separately. Physics (#49) verifies fortress-to-road traversal with shared collision. Living World (#45/#56) maintains stable seeded geometry/landmark identifiers. Sandbox (#48) verifies atomic pickup/workbench/place/reload with repeat-safe journal migration. Graphics (#46) verifies the *same* fortress, skyline, road and lit interior through accelerated and compatibility renderers and records startup/frame-time/draw/mesh impact. Flight (#53) remains gated on #52 shared seat/control/save, not a parallel scene.

**Merge/retirement gate:** Confirm exact-head `npm test`, `npm run check`, original Solo regression, first-person Chromium, disconnected Solo, legacy-save migration/repeatability, renderer parity and live Pages homepage-to-game screenshots. A green PR without these required tests is not automatically eligible. Do not retire low/legacy entry URLs or public selectors until their old saves are preserved and their redirects are verified. Record separate states: implemented in PR, merged to main, deployed to Pages, and visually interacted with on the public URL. Existing research candidates in #44 take priority over duplicate searches; no new rendering dependency is approved without license and measured runtime review.

## Active release gate (2026-11-16; historical checkpoint; newer release checkpoint above applies)

The operative contract is [CANONICAL_GAME_RELEASE_CONTRACT.md](CANONICAL_GAME_RELEASE_CONTRACT.md). **Rung A is not yet visually accepted; do not treat Stage B/C descriptions below as permission to release parallel gameplay.** Current first complete route: homepage Play → wallet-free Solo → fortress/arch → wooded road → lit lodge/interior → pickup/workbench/place → reload. Preserve existing saves and public entry URLs until repeat-safe migration and WebGL/Canvas parity are proven. #43 owns entry, dependency review, release and deployment; #46 renderer and visual rig; #53 flight only after #52 shared vehicle seat/controller/save. #49 owns traversal and collision; #45/#56 own stable world/actor IDs; #48 owns the atomic item/edit ledger; #47/#57 own exact-head mobile/desktop Chromium and measured device budgets. Draft, failed, stacked or parity-unverified PRs are **not** merge candidates. In particular #168 depends on #157; #180 and #183 require fresh exact-head review; #161 remains draft. These PR observations are a 2026-11-16 checkpoint, not permanent statuses. No public visual acceptance or physical Android performance is asserted here.

The stages below are **historical workstream organization**, not the current release ladder. For the current A–F acceptance order, use the canonical contract and #43.

## Project delivery order

**Stage A — protect and stabilize the engine (P0).** Owner 01 sequences and integrates; owners 02 and 05 assess dependencies and real Android performance; owners 07 and 15 harden 3D player/world physics and multiplayer state boundaries. Goal: stable first-person controller and consistent saved state under realistic movement and load.

**Stage B — make the canonical world interactive (P1).** Owners 03, 04 and 06 expand terrain realism, deterministic editable blocks, resources, crafting and building. Owner 14 establishes stealth and NPC entity interfaces. Goal: complete a seed-stable gameplay loop, not just a beautiful static map.

**Stage C — feature modules (P2).** Owners 08–13 develop modular melee, guns/explosion gameplay, cars, planes, drones and wildlife. These should begin as independently testable simulations. They can be implemented in parallel but must not be attached to the playable world until the P0 interfaces and integration tests exist.

**Stage D — integration and release.** Owner 01 reviews exact-head CI, gameplay acceptance, save migration and release dependencies; owner 15 checks server-authoritative state and regressions. The integration owner may merge compatible reviewed green PRs and verify Pages plus the actual public path. The manual-only GitHub research scanner never merges.

## Candidate libraries worth evaluating

These are candidates, **not installed dependencies**. Confirm actual LICENSE files, transitive dependencies, version compatibility, WebGL1/Android performance and final bundle size before any import.

| Candidate | Potential use | Repository-reported license | Caution |
|---|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) | Graphics and glTF handling | MIT | A full rendering migration could break the existing native WebGL1 voxel game |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | More complete 3D game rendering stack | Apache-2.0 | Evaluate only in a separate benchmark; avoid replacing a working engine blindly |
| [Rapier](https://github.com/dimforge/rapier) | Character and vehicle physics | Apache-2.0 | WASM startup, memory and Android integration costs need measurement |
| [Yuka game AI](https://github.com/Mugen87/yuka) | NPC steering, navigation, perception | MIT | Check actual maintenance and lightweight modular import options |
| [geckos.io](https://github.com/geckosio/geckos.io) | WebRTC-based real-time state transport | BSD-3-Clause | WebRTC/UDP server infrastructure is more involved than static GitHub Pages |

## Hard safety and quality boundaries

1. **One world and backward compatibility.** No permanent parallel game editions. Preserve existing seeded biomes and prior save data; migrate Solo into the shared game while retaining wallet-free offline access. Redirect old URLs only after verified, recoverable migration and gameplay parity.
2. **One responsibility per PR.** Each code-writing agent creates a separate workstream-specific branch and clearly documents the merge dependency. Avoid editing someone else's owner path without coordination through #43.
3. **Verify before merge.** Run `npm test`, `npm run check`, and canonical Play desktop/Android browser acceptance on the exact PR head; keep legacy-entry migration regression tests until redirects are verified. Distinguish emulator from physical Android evidence.
4. **Security first.** Server authority for multiplayer inventories, damage, world edits and vehicle state; input validation; limit CPU/GPU/worker budgets; no credential or signing-key persistence in game saves.
5. **Game-only weapons.** Guns, swords, knives, explosives and drones are fictional game mechanics, not real-world instructions.
6. **No copyrighted code/assets without permission.** Only import code/assets after license review and attribution. Prefer original game materials and models.
7. **Release-controlled merging.** The integration owner may merge reviewed, compatible, exact-head-green PRs after required browser and migration acceptance. Research scanners never merge. Draft, failing, conflicting or visually unverified gameplay PRs remain blocked.

## Operations

- Monitor scheduled runs under [GitHub Actions](https://github.com/kaibuzz0/Offensive-meme-launch-pad/actions/workflows/meme-city-council.yml).
- Review active tasks under [Issues](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues?q=is%3Aissue+is%3Aopen+%22Council%22).
- ChatGPT owns five hourly scheduled automations covering all 15 workstreams, due to the active-task limit. These are distinct from the now manual-only GitHub scanner.
- To start an eligible GitHub Copilot coding agent, open a numbered issue, choose **Assignees → Copilot**, and review its created PR. Availability depends on the repository and GitHub Copilot plan.
- Pause research by disabling `meme-city-council.yml` in GitHub Actions or removing its scheduled trigger. Scheduled GitHub Actions runs are not precise real-time timers.


## Release integration checkpoint — 2026-11-14 (Graphics #46 / Flight #53 / Council #43)

**Status: blocked on rung A/B; this section is a dependency contract, not proof of deployed gameplay.** The public entry remains `https://kaibuzz0.github.io/Offensive-meme-launch-pad/` → `city.html?terrain=1`; legacy entry routes must remain accessible until tested save migration and renderer parity. No new quality-mode editions are permitted. Do not equate passing Node tests with a traversable mobile fortress gate.

**First executable acceptance slice:** From the homepage Play action, launch wallet-free Solo, see fortress/mountains, traverse the gate and wooded road on touch controls, enter a lit building, collect a supply, place a workbench, reload and see the same workbench with the same ledger. Run this both with WebGL enabled and forcibly disabled, against the *same seed, actor/structure IDs, collision and saved edits*. Capture screenshots, browser errors and FPS/frame-time distributions, and distinguish Chromium emulation from physical Android.

**Integration dependency and ownership:**

1. **QA #47/#57:** reproduce PR #161's mobile Chromium fortress-gate timeout (reported ~12 FPS, 89 chunks, 260k vertices), capture frame-time percentiles, render/mesh/chunk queues, controller position/velocity and collision contacts at each gate step. Determine whether movement is blocked or frames are starved before changing acceptance thresholds. Establish measured numerical budgets and verify WebGL-disabled startup.
2. **Physics #49:** own controller/arch collision and touch traversal; publish a fixed-seed reproducible route and contact diagnostics. Graphics must not rewrite movement/physics.
3. **Living World #45/#55/#56:** own deterministic actor and structure descriptors, immutable chunk/world snapshots, stable IDs and seed/version rules. Fox visuals in PR #161 must derive from these same descriptors in both backends; never mutate frozen world objects in tests.
4. **Sandbox #48:** own one atomic supply pickup → inventory debit → workbench placement transaction, persistence and repeat-safe reload; document the stable object ID, placement transform and save schema consumed by renderers. No duplicate item ledger.
5. **Graphics #46 / integration #43:** own scene materials, WebGL/Canvas parity, adaptive rendering scheduler and canonical Play routing. First isolate gate performance without reducing interaction/collision or replacing the scene with a flat map. Merge only exact-head green, nonconflicting PRs with browser and migration evidence; verify Pages publication and the actual homepage-to-game path. Flight #53 consumes Physics' common vehicle/seat controls and Living World's world queries *after* the ground vehicle contract passes; do not add a second flight-only world or controller.

**Migration release order:** inventory every current entry URL, state key and worldgen version → read legacy saves into immutable backups → transform to versioned canonical records → validate IDs, transforms, inventory balances and world edits → preserve unknown/unmappable records in a recovery envelope → commit active save only after validation → repeat migration to prove idempotence → compare WebGL/Canvas and offline Solo gameplay → then redirect old URLs and remove public duplicate selectors. Preserve the atlas as an in-game feature. Roll back on any failed validation; never delete original data automatically.

**PR disposition:** PR #161's source-level fox/test work is not a public release; gate traversal and compatibility-renderer browser acceptance remain blockers. Historical PR #80 and PRs #82/#160/#162 are investigation leads, not automatic merge instructions. Re-check exact head, draft/mergeability, CI and overlapping files before action. Continue using the existing #44 deduplicated reuse shortlist; no engine replacement without license, bundle and mobile measurements.

**Release evidence template:** source commit and PR; exact-head `npm test`/`npm run check`; desktop and mobile Chromium Play→gate→road→interaction→reload; WebGL-disabled parity; screenshots and frame-time/RAM/mesh measurements; merged main SHA; Pages deploy SHA/time; live URL and what a visitor actually sees. Mark absent evidence explicitly as *not verified*.

## Unified game contract — 2026-11-07 (supersedes permanent parallel-mode requirements)

**Current delivery rung: A → B.** Ship the homepage → first-person fortress/mountain skyline → wooded road → lit clan building → persistent gather/build interaction, then measure mobile frame-time and memory. Do not claim that a module or green test alone is a public visual release. The canonical first-person entry is currently `city.html?terrain=1`; `city.html` and historic query URLs remain recoverable until equivalent gameplay, saves, and entry redirects are tested. The public homepage must offer one prominent Play action and an accessible wallet-free offline Solo option. **Do not remove or redirect old entrypoints yet.**

### Contracts and owner boundaries

- **World:** one seeded coordinate/voxel/chunk identity, quarter-meter edit resolution, 132 clustered biome definitions, persistent landmarks and stable worldgen version. Living World (#45/#55/#56) owns generation, settlement/NPC content and world-query APIs; generated scenery and gameplay collision must use identical geometry IDs.
- **Player and state:** one authoritative movement/interaction/inventory/equipment model for Solo and multiplayer, with bounded fixed-step simulation. Physics (#49/#50/#52) owns movement, collision, seats and ground vehicles; Sandbox (#48/#51/#54) owns atomic edits, crafting, item ledger, ranged tools and drones. Never implement competing controllers or ledgers.
- **Rendering:** Graphics (#46) owns visual materials, first-person camera, avatar/held-item socket contract, building kits, detail scaling and compatibility rendering. Both WebGL1 and fallback backends must consume the same world objects, player pose and gameplay events; a fallback cannot silently replace gameplay with a different 2D game. Flight (#53) uses shared world/player/seating/save interfaces, not a second scene.
- **Quality and persistence:** QA (#47/#44/#57) owns reproducible startup, frame-time percentile, stalls, memory, mesh/draw, long-travel, save/reload and mobile-viewport baselines. Adapt LOD, render distance, resolution and effects automatically without changing collision, objects or progression. Maintain the 24 MiB mesh budget until a measured revision is reviewed.
- **Integration:** #43 owns shared bootstrap/homepage files, dependency graph, PR queue, schema/entry migrations and release gates. Coordinate any shared-file edits here before pushing. No unreviewed direct-to-main changes.

### Migration order and release gates

1. Inventory current entry URLs, rendering backends, world generators, stores, and active PRs; record a mapping of old save keys and schema versions before modifying them. Keep original saves recoverable.
2. Add a versioned, repeat-safe **copy/validate/activate** migration. Preserve the original save until successful readback; quarantine unmappable fields rather than silently deleting them. Test legacy fixtures, repeated migration, interruption and reload.
3. Unify world queries, player controller, inventory and interaction contracts behind the existing working terrain implementation; port useful original Solo mechanics in bounded playable slices. Require WebGL1 and fallback scene/interaction parity.
4. Ship one real player-eye-level route and persistent interaction, with desktop and mobile-viewport Chromium evidence; then promote first-person as the primary Play action. Keep offline Solo wallet-free.
5. Only after parity, migration and link checks redirect historic entry URLs to the canonical game and retire duplicate mode selectors/runtimes. Retain recoverable Git history and a rollback path.

### Current integration dependency queue

| Order | Deliverable | Owner | Gate |
| --- | --- | --- | --- |
| 1 | Homepage entry and fortress-road scene/interactions | #43 + #45 + #46 + #48 | Real public path; mobile/desktop pixel and interaction checks |
| 2 | Save inventory, versioned migration and replay | #57 + #48 + #43 | Old saves preserved, repeated migration and reload |
| 3 | Shared world/physics/render parity and automatic detail | #49 + #47 + #46 | Identical scene/collision/interaction across backends; measured budgets |
| 4 | Starter lodge/interior, workbench and first complete gather/build loop | #45 + #48 + #46 | Actual terrain geometry, door/collision, saved inventory/build |
| 5 | Curated free wardrobe and held-item loadout | #46 + #49 + #48 | Preview/equip/render/reload on touch and desktop |
| 6 | NPC encounter, vehicles, then aircraft | #56 + #52 + #53 | Same world/controller/save, bounded simulation |

**PR review rule:** record exact head SHA, merge conflicts, test and browser evidence, release dependency and Pages publication. Merge only reviewed green compatible PRs; verify public homepage, asset loads and actual interaction after deployment. Do not fabricate physical Android measurements from emulation. Update this queue when code or CI establishes a different blocker.

**Reuse research:** consult #44 before adding a dependency. Verify upstream revision, LICENSE and attribution, browser/WebGL1/PWA compatibility, size and measured runtime effect. Existing Three.js/Babylon/Rapier candidates are not approved engine replacements. User-provided reference archive `makethegameactuallylooklikethis.zip` is art direction, not licensed source content.

## Integration release gate — 2026-11-15 (#43/#46/#53)

**Current delivery rung: A→B; no claim of public acceptance.** The next *single* player-facing slice is homepage Play → fortress/mountain skyline → wooded road → lit interior → roadside pickup → workbench placement → reload with the same inventory and edited geometry. A successful unit test or source-level feature is not evidence that this route works in the deployed browser. Preserve wallet-free offline Solo.

**Shared contracts and file ownership:** #45/#56 owns deterministic seed/world-version, stable chunk/object IDs, generated settlements and NPC descriptors; #49/#52 owns fixed-step collision, rig proportions, seat/vehicle motion and touch/desktop controls; #48/#51/#54 owns the atomic inventory/edit journal, equip/use rules and game-only projectile/drone interactions; #46/#53 owns one renderer-facing immutable scene snapshot, avatar sockets/materials/LOD, automatic device detail and aircraft visuals/controllers integrated through #49's movement contract; #47/#57 owns cross-renderer parity, mobile budgets, browser acceptance and save/security regression evidence. #43 sequences and merges. No owner may create a second authoritative state store, world generator, public game edition or separate flight world.

**Canonical data path:** `seed + worldgenVersion + validated edit journal → stable world snapshot → shared collision/interaction queries → WebGL or Canvas renderer`. Both backends must display the same object IDs, positions, material identities and committed edits. Render quality may adapt draw distance, mesh LOD, resolution, shadows and job scheduling, never geometry semantics, collision or loot. Player/vehicle state and equipment IDs are shared between Solo and authoritative multiplayer; first-person hands and visible avatar use the same loadout. The atlas is a view of this world, not another mode.

**Migration sequence (non-destructive):** (1) enumerate current IndexedDB/localStorage keys, worldgen versions, mode URLs and save schemas; (2) snapshot raw originals under versioned backup keys; (3) map known IDs and coordinates into a staged versioned save, retaining unknown records verbatim in an unmapped sidecar; (4) validate counts, balances, geometry edits and round-trip readback; (5) atomically activate only a validated staged save; (6) repeat migration to prove idempotency and test interrupted writes/two-tab races; (7) only after WebGL/Canvas and public Play parity, redirect old URLs and remove duplicate public mode selectors. Never delete originals or unknown entries automatically.

**Dependency/merge order:** first reconcile duplicate homepage smoke tests (#170/#173) and preserve the PWA shortcut; then stabilize world/lodge IDs (#160/#158), integrate fixed-step physics (#157 before stacked #168), and connect merged roadside pickup to #82's atomic workbench ledger and both live renderers. Resolve PR #175's contract conflict against this council rather than creating a parallel policy document. PR #177's MP4 range handling requires exact-head 206/416/HEAD regression evidence before merging. Draft/conflicted PRs are not release-ready regardless of prior green runs. #53 flight follows a tested ground vehicle/seat controller and uses the same collision/world snapshot.

**Evidence required for promotion:** exact head SHA, `npm test`, `npm run check`, original Solo and first-person Chromium from homepage, phone-sized portrait and landscape touch/dual-stick interaction, WebGL/Canvas same-seed screenshots and state assertions, old-save migration and reload, offline wallet-free Solo, GitHub Pages deployed SHA, and actual public Play interaction. Record physical Android measurements separately from emulation using `QA_MOBILE_RELEASE_BUDGETS.md`; proposed budgets are not observed performance. No forced merge, speculative FPS claim or homepage promotion without this evidence.
