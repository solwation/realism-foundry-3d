# Provenance

The maintainer authorized MIT redistribution of selected project-authored
components on 2026-12-29. These grants concern only the selected contributions.
The original projects retain their own terms.

| Component | Origin and changes |
| --- | --- |
| dial.ts | UntappdBolaget wall-clock.ts, revision 1bc2b07b2. Separated drawing and geometry from the application clock, audio and camera. |
| glass.ts | UntappdBolaget glass-profile.ts, 19dbed128. Local ID union and standalone profiles. |
| finishes.ts | UntappdBolaget surfaces.ts, 62752cee7. Procedural grain, brushed metal and fabric only. |
| human.ts | UntappdBolaget people-build.ts, c768d6011. Project-written math and file readers. No MakeHuman software, data or generated faces. |
| Shaker and jigger | Project-authored turning profiles from UntappdBolaget mixing-tools.ts and bar-tools.ts at 6f04a3564. Excludes product labels, scene and character logic. |
| Coffee mug, creamware and celadon | New Foundry work for issue 8. Geometry written from the listed illustrative dimensions. No imported models, scenes, graphics or scans. |
| voice.sh | New implementation of the project's documented offline speech processing recipe. No voices or binaries. |
| Studio, registry, tools, 3D clock and examples | New Foundry work. GLBs generated from the recipes below. Studio image captured locally with procedural lighting. The Pages build serves selected Three.js modules with their MIT license (three-LICENSE.txt). |

```sh
node tools/make.js clock clock.glb
node tools/make.js clock walnut.glb '{"diameter":0.45,"rim":"walnut","numbers":"roman","ticks":60,"second":37}'
node tools/make.js shaker shaker.glb
node tools/make.js jigger jigger.glb
node tools/make.js mug mug.glb
node tools/make.js glass goblet.glb '{"shape":"belgian"}'
```

Three.js is installed separately. FFmpeg and Piper are optional local tools.
External inputs and outputs derived from them need independent review.
No labels, branded artwork, private scenes, personal likenesses, text corpora,
recordings, third-party models or application histories are included.
