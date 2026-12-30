# Provenance

The maintainer authorized MIT redistribution of selected project-authored
components on 2026-12-29, and on 2026-12-30 directed that the people of Lunden and
UntappdBolaget be merged into one shared generator here. These grants concern only the selected contributions.
The original projects retain their own terms.

| Component | Origin and changes |
| --- | --- |
| dial.ts | UntappdBolaget wall-clock.ts, revision 1bc2b07b2. Separated drawing and geometry from the application clock, audio and camera. |
| glass.ts | UntappdBolaget glass-profile.ts, 19dbed128. Local ID union and standalone profiles. |
| Irish glass and handle.ts | New Foundry work for issue 24. The footed glass has proportions estimated from general knowledge of glasses for hot drinks. No product was measured or copied. The handle joint was moved out of mug.js, unchanged. |
| finishes.ts | UntappdBolaget surfaces.ts, 62752cee7. Procedural grain, brushed metal and fabric only. |
| human.ts | UntappdBolaget people-build.ts, c768d6011. Project-written math and file readers. No MakeHuman software, data or generated faces. |
| Shaker and jigger | Project-authored turning profiles from UntappdBolaget mixing-tools.ts and bar-tools.ts at 6f04a3564. Excludes product labels, scene and character logic. |
| Coffee mug, creamware and celadon | New Foundry work for issue 8. Geometry written from the listed illustrative dimensions. No imported models, scenes, graphics or scans. |
| Round bowl of the mug | New Foundry work for issue 15. An ellipse on a foot ring, with proportions estimated from general knowledge of cappuccino cups. No product was measured or copied. |
| saucer.js and saucer.glb | New Foundry work for issue 16. A turned profile with proportions estimated from general knowledge of coffee saucers. No product was measured or copied. |
| timber.js and board | New Foundry work for issue #9. Original procedural pattern and shader code, written from general knowledge of sawn timber and checked on synthetic boards only. No host code, scans, photographs or textures. |
| body-shape.js and foot-contact.js | New Foundry work for issue 7. No host code or datasets. The mannequin made for the same issue was replaced by the human below. |
| human-data.js | Derived from MakeHuman's base mesh hm08, macro and head targets, default rig and weights at makehumancommunity/makehuman a8bc2d54ff0ac92e78ff71431b1023eda42bf482, CC0 1.0 by its LICENSE.md, section C. Read as data. No MakeHuman program code, which is AGPL. |
| people.js, posing in human.ts, tools/human-data.js and the saved people | Issue 17. Face proportions, colours, expressions, eyes and brows from Lunden's avatarhead.js at b77c0bdf2. Posing from UntappdBolaget people-build.ts at 895d80b. The clothes, shoes, hair and foot placement are new. Invented people only: no scans, photographs or likeness, and none of the hosts' named characters. |
| voice.sh | New implementation of the project's documented offline speech processing recipe. No voices or binaries. |
| icon.png and .github/social-preview.png | Rendered by [ci/icon.js](ci/icon.js) from the human above, so nobody real is shown. |
| Studio, registry, tools, 3D clock and examples | New Foundry work. GLBs generated from the recipes below. Studio image captured locally with procedural lighting. The Pages build serves selected Three.js modules with their MIT license (three-LICENSE.txt). |

```sh
node tools/make.js clock clock.glb
node tools/make.js clock walnut.glb '{"diameter":0.45,"rim":"walnut","numbers":"roman","ticks":60,"second":37}'
node tools/make.js shaker shaker.glb
node tools/make.js jigger jigger.glb
node tools/make.js mug mug.glb
node tools/make.js mug cappuccino.glb '{"height":0.06,"radius":0.048,"bowl":1,"wall":0.0035,"handle":0.015,"tube":0.005,"attachment":0.036}'
node tools/make.js saucer saucer.glb '{"well":0.027}'
node tools/make.js glass goblet.glb '{"shape":"belgian"}'
node tools/make.js glass irish.glb '{"shape":"irish"}'
node tools/make.js board board.glb '{"length":0.6,"width":0.18,"thickness":0.032,"seed":7}'
node tools/make.js human woman.glb '{"height":1.68,"figure":0,"age":34,"skin":"tan","hairColour":"espresso","shirt":"ochre","trousers":"navy","smile":0.35}'
node tools/make.js human older-man.glb '{"height":1.8,"age":70,"weight":0.4,"skin":"fair","hairColour":"grey","eyes":"blue","shirt":"navy","trousers":"sand","jaw":0.4}'
```

Three.js is installed separately. FFmpeg and Piper are optional local tools.
External inputs and outputs derived from them need independent review.
No labels, branded artwork, private scenes, personal likenesses, text corpora,
recordings, third-party models or application histories are included.
