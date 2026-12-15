# Ship background motion

- [x] Reproduce it yourself on the matching surface via the driver skill. Native browser host failed; headless Edge reached the actual stylesheet. It reported OS prefers reduced motion=true, explaining the static background. User then disabled that setting and confirmed the animation works in Vivaldi.
- [x] Binary-search the cause. PNG chunks and CRCs are valid. The existing texture is radial. Stars are static; hyperspace uses APNG only under no-preference.
- [x] Plan the fix. Data shape stays data-space-background=stars|hyperspace on the image cell. No API, DTO, state or caller changes.
  - Option A: regenerate APNG frames and keep two separate motion/still assets.
  - Option B (selected): one horizontal still texture with a repeating CSS background moving by exactly one tile to the left. Reduced motion keeps the same texture still. CSS owns motion; asset owns appearance.
- [x] Implement the scoped CSS/asset correction. ticket-coder implemented only CSS; parent replaced texture, reviewed CSS, then changed duration from 2s to 8s after user feedback that it was too fast.
- [x] Verify on the same surface. Headless Edge against Vite-served styles and actual table cells: texture loaded 384x128; X=0px to -192px at midpoint; fixed Y and ship position; displacement equals tile width; animation advances; reduced motion stops animation and retains texture; stars remain still. Final duration=8s; OS reduced motion=false after user's change. spacecraft.spec.tsx: 26 tests passed, with React duplicate-key warnings. git diff --check passed.
- [x] Stage the commits so the failing repro lands before the fix in git history.
  - skip: user has not authorized a commit; preserve failing/passing evidence locally.
- [x] Run Opening a PR.
  - skip: no commit or PR requested.

Scope: styles.css and replacement ship-hyperspace-still.png. The old APNG remains unreferenced to avoid unnecessary deletion outside the requested change. All callers of data-space-background and all three existing asset references were searched. Keep spacecraft state and starfield unchanged. Existing Trade changes are outside this task.

Principles: Fix Root Causes replaces radial geometry and APNG-dependent motion at the CSS source. Prove It Works checks the served CSS on real table cells, with reduced-motion both ways.

Image generation: built-in image_gen, edit target ship-hyperspace-still.png. Prompt: preserve dark navy sparse cool white-blue stars; replace radial trails with horizontal trails with heads on left and tails on right; seamless horizontal tile; no tunnel, ships, text or clouds. Generated source: /Users/TMUNDIN/.codex/generated_images/01a26582-caae-7e10-9f6d-cabdefa53b7d/exec-c47ebee1-ece0-4ee1-af48-658b073d9952.png. Resized using sips to 384x128 and copied to apps/frontend/src/assets/ship-hyperspace-still.png. No new dependencies.

Model routing: bounded CSS work delegated to available ticket-coder role; parent handled texture, verification and final 8s adjustment. Planning/review used the current session without a model switch. No commit created. Full workspace suites/build skipped per immediate-check scope.

## Approved visual refinement

User approved longer horizontal streaks, icy-blue/white light, subtle halos and varied lengths/brightness. Only the texture was replaced; 384x128 dimensions, leftward direction, 8-second period and motion preferences remain unchanged. No new code or dependency. Built-in image_gen source: /Users/TMUNDIN/.codex/generated_images/01a26582-caae-7e10-9f6d-cabdefa53b7d/exec-662da33f-4b95-438c-8e8d-5855e6ec928d.png. Resized using sips and saved to apps/frontend/src/assets/ship-hyperspace-still.png.

Final prompt:

> Use case: precise-object-edit. Edit target: the attached current game UI hyperspace texture. Keep the same wide 3:1 composition, nearly black navy background, evenly scattered particles and calm uncluttered retro space-strategy appearance. Make this look more like the blue-white STAR WARS HYPERSPACE viewed SIDE-ON, while keeping it readable behind tiny ship sprites. Replace most isolated tiny star dots with LONGER, very thin, perfectly HORIZONTAL icy-blue/white light streaks of varied lengths and brightness. At the final display size 384x128 px, most streaks should be about 10-25 px long and 0.5-1 px thick, a few prominent streaks 30-45 px long and 1-2 px thick, with plenty of dark space between. Many faint blue streaks, a handful of brighter white streaks with a restrained soft electric-blue halo. Bright leading heads at the LEFT, fading thin blue trails toward the RIGHT, because the whole texture scrolls FROM RIGHT TO LEFT. Increase the icy-blue color and sense of depth through varied lengths and brightness, NOT perspective. The texture must tile seamlessly horizontally, with matching dark navy color at both left and right edges, and no seam. Keep dark navy dominant, gentle luminosity, no excessive bloom. NO vanishing point, NO central tunnel, NO radial/diagonal/curved lines, NO clouds, NO nebula, NO ships, NO planets, NO text. This is the background only, no frame or interface.

Verification: actual Vite-served texture and table checked in headless Edge. All motion fixture assertions passed, including asset load, leftward displacement, fixed ship position, matching tile period, animation advancement, reduced-motion fallback and retained 8s duration. Screenshot visually inspected at table scale. git diff --check passed. Existing 26 passing spacecraft tests were not repeated because only the bitmap changed. No full build or commit.

## Requested commit and push

Created commit 2d07be0f (fix(frontend): refine horizontal hyperspace animation) with --only and the two exact production paths. Existing staged Trade renames and all other changes preserved. Push pending user's scope decision: origin/main is at 50da10b2, while local main also includes previously unpushed c3ffe386 (colony integration tests). A normal push would include that unrelated commit too.

User approved including c3ffe386. Pushed both commits to origin/main. Remote refs/heads/main verified at 2d07be0ffe9c8c63fcba518e2236c9e27819a793, matching local HEAD. The sandbox blocked the push's local remote-tracking ref write; git fetch origin main with elevated permission updated origin/main successfully. No Trade changes included.
