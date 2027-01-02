# Agent entry point

**Aim for realism across the whole library.** Every sound, voice and 3D model
should sound, look and move like its real-world counterpart in use. Apply this
goal to new work, changes and reviews of existing assets.

- Compare sounds with public recordings of the same source and action. Listen
  at matched levels, both in isolation and at the intended distance. Check
  timbre, timing, natural variation and how the sound follows movement.
- Compare models with public measurements, photos and footage. Check scale,
  shape, material response, contact and motion up close and at the intended
  viewing distance.
- Cite the references and follow [PROVENANCE.md](PROVENANCE.md). Public access
  alone does not grant permission to redistribute a recording or image.
  Show comparable before and after examples for changes. Report what you
  heard or saw separately from measurements and automated checks. Say what
  remains unverified.

**One shared model per thing.** Foundry merges the best parts of the models that
projects already have into one generator and improves it. New models start here
too, never in a project. Never add a parallel or
simplified model. Follow [the full rule](DOWNSTREAM.md#one-shared-model-per-thing)
for every new or changed model.

Choose your task first.

- **Generate an object** using the following contract. Keep the checkout read-only and use a separate output directory.
- **Update an application** by following [DOWNSTREAM.md](DOWNSTREAM.md) immediately on a new stable release.
- **Modify Foundry** by starting with the maintainer workflow below.

## Generation contract

1. Read [catalog.json](catalog.json). Select an existing saved asset or a recipe by kind. Check schemaVersion, allowed parameters and origin. Convert millimetres to metres. Keep missing values at their documented defaults. Reject unknown options. Never silently clamp a requested size.
2. Use Node 24 and the locked dependencies from npm ci --ignore-scripts. Build an argument array, with the options serialized as one JSON argument. Never interpolate user text into a shell. For example, “28 cm walnut clock, twelve marks, no seconds” becomes
   `["node","tools/make.js","clock","out/wall.glb","{\"diameter\":0.28,\"rim\":\"walnut\",\"numbers\":\"none\",\"ticks\":12,\"second\":null}"]`.
   Create the output directory first. Pick a fresh filename. Studio JSON has kind and options. Pass only options as the last argument.
3. Reload the result with GLTFLoader using the example in test/recipes.test.js. Measure Box3 in metres with precise=true. Check clock width, depth and rear plane or vessel height, base and cavity. Check that the shaker retains its three named parts. Reject non-finite vertices and missing materials. Render close and at target distance for visual requests. Report measurements separately from visual observations.
4. Return the asset path, tag or SHA, exact recipe, measured bounds, checks performed, rights assumptions and any unverified details. Never claim that a unit test proves photorealism.
5. For character or speech requests follow [RECIPES.md](RECIPES.md). Use only authorized local inputs. An absent input is a dependency to report. Keep outputs private unless redistribution is verified.
## Working on realistic assets

Read CONTRIBUTING.md, PROVENANCE.md and UPSTREAM.md. For each request, identify
the physical object, units, reference dimensions, intended camera distance
and material response. State assumptions. Build a reusable recipe plus a preset.
Prefer geometry for silhouette and contact surfaces. Reserve maps for details
below that scale. Keep generated variation deterministic.

For humans preserve vertex correspondence across shapes, check eye spacing
and neck joins, and test synthetic data before using licensed local inputs.
Keep character identity, dialogue, credentials and any unverified assets outside
this tree. Document evidence and limitations. Do not copy host histories.

Run npm test. Inspect two sizes or finishes in the studio, including a phone
viewport. For new modules update the sync catalog and exercise a host update.
Record any changed APIs, generated assets and delivery costs in the release.

## Maintainer workflow

For changes to Foundry read [.orchestra/project.md](.orchestra/project.md)
first, then follow [.orchestra/shared/ORCHESTRA.md](.orchestra/shared/ORCHESTRA.md)
from its read map. Apply chat intake to change requests even outside a run.
Consumer-only use does not start the Foundry queue.
