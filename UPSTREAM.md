# Using Foundry as upstream

Foundry owns the reusable recipe. The application owns the recipe parameters,
placement, performance budget, lighting and interaction. Keep those decisions
in a small local adapter so an upstream change is easy to review.

## Recommended for applications

Keep a separate Git clone of Foundry. Commit a **selected, pinned snapshot**
in the application. This works offline, imports only the requested modules
and avoids a runtime connection to GitHub. From the Foundry clone, run

```sh
git fetch origin --tags
git checkout --detach v0.3.0
node tools/sync.js update ../my-app v0.3.0 clock glass materials human
node tools/sync.js verify ../my-app
```

The app must have a src directory. Import from src/realism-foundry-3d and
commit the entire generated directory including LICENSE and foundry.lock.json.
The lock records the upstream commit, tag, modules and SHA-256 of each file.
The host supplies Three.js and a TypeScript-capable build. The human module
is standalone. The people module
holds the whole human generator and needs only Three.js. The mannequin module holds the
body shaping and foot contact files, which need no Three.js. Select objects for the full interactive factories and registry.
Clock alone selects the lightweight canvas dial. Grip closes the hand of a host's own rigged figure round a glass and needs only
Three.js. Glass selects the
profiles and the handle, which need only Three.js. Materials alone selects
the texture generators. Timber selects the weathered board finish and
needs only Three.js. Drink holds the drinks with the glasses and cups that they fill. Espresso holds the machine with its grinder and jug, and espressoActions adds the coffee that runs from it. Surfaces holds the floors, worktops, panelling and coffered ceiling. Dog holds the five breeds with their skeleton and poses. Cat holds seven breeds and their kittens on the same skeleton. Toys holds the foam-dart blasters with their gear and the light sabre. SandToys, earthworm and dugTurf hold what is used for digging on a lawn. Duck holds the mallards with their plumage, skeleton and moves. A static art pipeline can instead keep a recipe and
regenerate the GLB with the pinned release.

## Pick up collective improvements

Follow [the downstream agent workflow](DOWNSTREAM.md) on every stable release that
[changes one of your modules](DOWNSTREAM.md#does-a-release-matter-to-this-project).
Use the latest published stable release from GitHub, never an arbitrary tag.

Follow the [release check](DOWNSTREAM.md#trigger-and-default-action) to review
the sync tool and create a separate Foundry worktree at the target release
**before checking**. Use that same tool for the update. Exit 0 means current,
3 means an update is available, and other failures need investigation.
On 3, have a worker review the release and run
`node "$release/tools/sync.js" update "$HOST" "$tag"` in an isolated host checkout.
Inspect the diff and run host tests and a visual comparison before committing.
The selected modules carry forward. The tool checks Git ancestry and stops on
local edits, unexpected files or a divergent history. This moves the dependency
forward without merging the entire Foundry history into the app. A new pin
can include changes unrelated to your chosen modules. Roll back by reverting
the host update commit. Never follow a moving main branch in production.

## Give back

If verify reports drift, compare the affected file against the pinned source.
Reproduce the improvement here with a small example and regression test.
Remove host data but keep the quality, and check the rights. Merge it into the
existing generator as described in
[one shared model per thing](DOWNSTREAM.md#one-shared-model-per-thing).
Once released, preserve the original patch separately, restore the pinned
file deliberately, then update all interested hosts. No tool uploads a host's
files. Each host controls adoption and deployment.
