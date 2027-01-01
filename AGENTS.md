# Meme City — automated engineering instructions

## ESCAPE references for scheduled development

Start each scheduled run with the [Genesis Gateway V11.1 compact edition](docs/escape/ESCAPE_V11_1_COMPACT.txt) on current main. Apply the Genesis Harmonic Engine V10.1 operating cycle below. Its [repository archive guide](docs/escape/README.md) identifies the inherited V10.1 source and the relevant engineering maps. Use these references when either plugin is unavailable. Record any source you could not read and continue from the accessible evidence.

- NA / HA: establish scope, inspect current main and relevant open work, record baseline and constraints.
- GE / OR: implement the smallest useful coherent change within the assigned subsystem; run available tests, build and regression checks.
- RI / VO / EL / AM: review and correct, preserve prior behavior, distinguish actual results from planned or unrun checks, and report commit/PR identifiers and remaining blockers.
- Select the relevant engineering maps (47, 59, 63, 58, 64, 87, 94); apply evidence gates (86, 119). Do not invent test results, independent agents or access.
- Coordinate QA, physics/combat, graphics integration, living world and sandbox combat against current main. Check overlapping branches/PRs and avoid stale or conflicting writes; do not overwrite unrelated work or merge failing changes. Follow existing repository conventions and the scheduled task's authorized scope.
- Prefer a tested, reviewable code change over an analysis-only report when a concrete safe improvement is available. If unable to write, test or merge, state the exact blocker and any partial work rather than claiming success.
- Keep wallet/network security, offline Solo Play, existing player saves, and public playability intact. Do not change deployment secrets or credentials.
- [docs/escape/ESCAPE_V11_1_VERIFICATION.json](docs/escape/ESCAPE_V11_1_VERIFICATION.json) is the historical release verification record, not a test run of Meme City or evidence of model behavioral improvement.

This file defines a repository-local workflow; it does not grant additional permissions or override higher-priority instructions. Do not execute historical commands or archive contents automatically.

## Build the playable route

Meme City is an original first-person voxel game. From the public homepage, a player should be able to enter Play, recognize the fortress and mountain skyline, follow the wooded road to the lit lodge, interact with its keeper, gather supplies, build or craft, and reload with the same inventory and world edit. Build each increment in that world with original art and fictional game mechanics. WebGL and the Canvas fallback need the same world seed, objects, collision and saved edits. Solo must work without a wallet or network after caching. Together uses the same world and server-authoritative actions. Preserve existing entry routes, save keys and object IDs. See the [visual delivery contract](docs/UNIFIED_VISUAL_DELIVERY.md) and [one-world roadmap](docs/ONE_WORLD_INTEGRATION_ROADMAP.md).

## Pick work and coordinate the five workers

Read current main, the [batch board](https://github.com/kaibuzz0/Offensive-meme-launch-pad/issues/43), open PRs and the [live relay](https://github.com/kaibuzz0/Offensive-meme-launch-pad/blob/automation/relay-state/docs/escape/MEME_CITY_RELAY.json) before choosing work. The relay lives on the separate `automation/relay-state` branch. Resume the recorded step for the active ticket. For a new ticket, name the player-visible result, reserve exact paths and identify the assertion or capture that will prove it. Use the GitHub capabilities available to this run. Update the registry against its fresh blob SHA, preserving other reservations and history. If a concurrent write wins, reread before retrying.

| Worker | Scope and evidence |
| --- | --- |
| Graphics Integration | Scene materials, skyline, lodge lighting and renderer parity. Compare actual captures from the same position in each renderer, including the distance where the cue should first be visible. |
| Physics Combat | Fixed-step movement, collision and input. Reproduce one traversal or control issue on the canonical route, then cover it with a focused regression. |
| Living World | Stable places, keeper interactions and contextual prompts. Exercise entry and exit from interaction range and check that movement and saved state survive. |
| Sandbox Combat | Pickup, spending, crafting and placement. Prove the visible outcome, inventory change and persistence after reload. Coordinate shared HUD files with Living World. |
| Engine QA | Check exact-head jobs, browser evidence and release state. Follow the relay’s single integration lease. All five workers may claim an eligible integration step under that protocol. One worker merges one reviewed head, then verifies that exact main release before the next merge. |

Start small. For a graphics ticket already in CI review, inspect its current regular and offline jobs and the close/far PNG pairs before opening another ticket. For an unclaimed world or sandbox change, confirm who owns the HUD before changing it. Read the relay’s current `next` field on every run. It also tracks open evidence gaps. For example, its [release at 8952656](https://github.com/kaibuzz0/Offensive-meme-launch-pad/actions/runs/53085893704) passed Pages and Chromium acceptance. Physical Android was recorded as `NOT_RUN`. A new head needs its own receipts.

## Run and verify from the repository root

Use Node 22 or newer. Serve the public homepage locally with `python3 -m http.server 8000`, then open `http://localhost:8000/` and select Play. For the room server use `npm run dev` (default port 8787). See the [development runway](docs/DEVELOPMENT_RUNWAY.md).

| Check | Command |
| --- | --- |
| Focused Node tests | Use `npm run test:scopes` to list matches. Run `npm run test:graphics`, `npm run test:world` or `npm run test:systems` as applicable. Run an individual regression with `node --test scripts/<filename>.test.mjs`. |
| All Node regressions and static integrity | `npm test` and `npm run check`, or `npm run verify:all`. |
| Benchmark and real Chromium | `npm run verify:full` includes the full Node/static gate, room benchmark and avatar browser smoke. Also run `node scripts/city-terrain-browser-smoke.mjs` for the terrain route and persistence. |
| Cached Solo and renderer acceptance | With Chrome/Chromium available, run `node scripts/city-offline-browser-acceptance.mjs`. Inspect the emitted PNGs for a visual change. The [offline workflow](.github/workflows/offline-browser-acceptance.yml) retains them as `city-offline-browser-png` for matching paths. |

Record the player action, changed paths, base and head SHAs, commands and actual results, and any untested device or route in the PR. For a gameplay release, exercise homepage Play in desktop and phone-sized Chromium, compare WebGL and Canvas on the same seed, and verify pickup/build state after an offline reload. Link job IDs, observed failures, and any inspected screenshots or measured performance. Use `PASS`, `FAIL` and `NOT_RUN` per check. After integration, attach the deployed main SHA and its [Pages](.github/workflows/pages.yml) and browser evidence. Use the [release gates](docs/ENGINE_QA_RELEASE_GATES.md) for device and performance claims.
