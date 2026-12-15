# Ship background fallback

- [x] Reproduce it yourself on the matching surface via the driver skill.
  - Existing spacecraft test explicitly expects missing backgrounds for Hangar/Orbit/Dock; user's screenshot shows those empty backgrounds. Implementation assigns undefined outside free galaxy ships.
- [x] Binary-search the cause.
  - Single cause: ShipRow spaceBackground fallback is undefined. All callers searched: single shared ShipRow for all list rows. STU shiplistmacros.twig invokes shipmacros.twig shipimage, which unconditionally includes warp_1.png before optional warp layers.
- [x] Plan the fix.
  - Data shape: data-space-background always stars|hyperspace. Choose hyperspace only for GALAXY, not carried, not docked, active WARPDRIVE. Otherwise stars, including hangar/system/dock.
  - Option A: conditional fallback in shared ShipRow (selected, changes only view and regression).
  - Option B: CSS default background on all spacecraft cells (rejected, hides domain choice in a selector and needs unrelated markup/styling changes).
  - Focused correction preserves API/state/signature/ownership/security/transactions; existing targeted component test exercises all affected states. No new architecture or runtime state.
- [x] Implement scoped correction and verify on the same surface.
  - Ownership: one ticket-coder edits spacecraft.tsx and spacecraft.spec.tsx; parent reviews diff and runs focused page suite. Preserve other work.
  - ticket-coder changed the existing background test first. Targeted failing-before evidence: received null, expected stars for excluded ship context. It then flattened ShipRow to hyperspace when all free-galaxy/active-warp conditions hold, stars otherwise. Targeted regression passed.
  - Parent reviewed the exact two-file diff against this plan; full spacecraft.spec.tsx passed, 26 tests. git diff --check passed. Existing duplicate React key warnings persist. No API/assets/CSS/state changes; ordinary stars and hyperspace styling already verified in the prior work. Uncommitted follow-up; no new push authorized.
- [x] Stage the commits so the failing repro lands before the fix in git history.
  - skip: no commit requested for this new follow-up; capture failing/passing test locally.
- [x] Run Opening a PR.
  - skip: no PR requested.

Scope inventory: apps/frontend/src/pages/spacecraft.tsx shared ShipRow; apps/frontend/src/pages/spacecraft.spec.tsx background test. Existing CSS and image assets already support stars; API DTO, fixtures, config and exports unchanged. No user-data effects.

Throughput: blocking steps=STU/current conditional inspection; independent workstreams=n/a, two coupled files; shared mutable state=exclusive ownership of those files and preserve Trade work; smallest decomposition=one small coding agent followed by parent review.
