# Meme City — automated engineering instructions

## ESCAPE V11.1 — scheduled engineering fast path

The complete, unchanged reference is [ESCAPE_V11_1_COMPACT.txt](docs/escape/ESCAPE_V11_1_COMPACT.txt). Use this short entry point for routine scheduled work; consult only relevant spans of the reference when a specific map or method is needed (lines 25–35 define the eight stages; maps 47, 49, 59, 61, 78, 86, 119 and 120 govern scope, context, acceptance, budget and evidence). No plugin, full master, all-role deliberation or repeated framework read is required. If a previous task prompt requires a reference read, use a bounded range. Historical [verification](docs/escape/ESCAPE_V11_1_VERIFICATION.json) is not current game-test evidence.

### One useful engineering action per run

1. **NA / HA — scope and ground:** Read the assigned work order, current main SHA, relevant open lane PR and latest relevant #43 claims. Inspect the actual target source and test. Use small tool outputs; if truncated, fetch a narrower range. Invoke discovered tools immediately rather than ending after discovery.
2. **GE / OR — build and test:** Advance the existing lane PR or select one small meaningful fix or player-visible improvement. Claim paths/base in #43 before editing and recheck overlap. Use checkout or GitHub branch/file-edit/PR tools. Add focused regression coverage as applicable. Run available tests, including syntax checks for changed executable scripts; use exact-head CI when local execution is unavailable.
3. **RI / VO / EL / AM — correct, verify and deliver:** Preserve behavior, fix concrete failures and record actual PASS/FAIL/NOT_RUN. Return the commit/PR or specific verified finding, changed paths, risk, next consumer and next action in a concise #43 handoff. If a call fails, retry narrowly or choose another feasible scoped action. Discovery/preflight is not engineering completion; do not fabricate results or create meaningless commits.

### Coordination and safeguards

- Use [the unified visual delivery contract](docs/UNIFIED_VISUAL_DELIVERY.md) and [development council](docs/DEVELOPMENT_COUNCIL.md) for detailed lane/visual requirements when relevant. Keep the shared starter route and one canonical game.
- One live PR per lane; work from current main, avoid overlapping paths and stale writes. Only Graphics Integration integrates compatible exact-head validated work. No direct main edits by scheduled tasks, force pushes, blind merges or weakened release gates. A red Pages gate blocks release, not independent non-overlapping branch work.
- Preserve player saves, offline wallet-free Solo, online-only wallet features, network security, renderer parity, shared bounded physics, seeded world and public playability. Do not change secrets or credentials.
- Never claim independent agents, permissions, tests, screenshots or measurements that did not occur. A blocked run must identify the actual failed call/dependency and attempted alternative; if time or tools prevent further action, say so accurately.

This repository-local fast path applies the original ESCAPE method without replacing any source material or expanding permissions. Do not execute historical commands or archive contents automatically.
