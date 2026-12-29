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
node tools/sync.js update ../my-app v0.1.0 clock glass materials human
node tools/sync.js verify ../my-app
```

The app must have a src directory. Import from src/realism-foundry-3d and
commit the entire generated directory including LICENSE and foundry.lock.json.
The lock records the upstream commit, tag, modules and SHA-256 of each file.
The host supplies Three.js and a TypeScript-capable build. The human module
is standalone. Select objects for the full interactive factories and registry.
Clock alone selects the lightweight canvas dial. Materials alone selects
the texture generators. A static art pipeline can instead keep a recipe and
regenerate the GLB with the pinned release.

## Pick up collective improvements

Run this in a scheduled host check with both repositories checked out and
full upstream history. Use the reviewed local sync tool. Fetching tags
does not execute scripts from a new version.

```sh
git fetch origin --tags
version=$(git tag --list 'v*' --sort=-v:refname | grep -Ex 'v[0-9]+\.[0-9]+\.[0-9]+' | head -1)
node tools/sync.js check ../my-app "$version"
```

Exit 0 means current. Exit 3 means an update is available. Other failures
need investigation. On 3, have a worker review the release and run
`node tools/sync.js update ../my-app "$version"` in an isolated checkout.
Inspect the diff and run host tests and a visual comparison before committing.
The selected modules carry forward. The tool checks Git ancestry and stops on
local edits, unexpected files or a divergent history. This moves the dependency
forward without merging the entire Foundry history into the app. A new pin
can include changes unrelated to your chosen modules. Roll back by reverting
the host update commit. Never follow a moving main branch in production.

## Give back

If verify reports drift, compare the affected file against the pinned source.
Reproduce the improvement here with a small example and regression test.
Strip host data and check the rights. Submit that focused change to Foundry.
Once released, preserve the original patch separately, restore the pinned
file deliberately, then update all interested hosts. No tool uploads a host's
files. Each host controls adoption and deployment.
