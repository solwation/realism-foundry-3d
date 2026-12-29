# Realism Foundry 3D

I started this library because I kept needing the same everyday things in different
3D worlds. If I spend an evening getting the lip of a drinking glass right, I want
that work to improve the next scene I build. I also want someone building their
first world to be able to start there, change the glass to fit their own table
and share what they learn.

**Realism is the goal.** A clock should sit flush against the wall. Its hands
should clear one another. A glass should have a hollow bowl, a rolled rim and a
liquid level that makes sense for the amount poured. Each recipe exposes the
decisions you might want to change.

[Get a model](#start-with-an-object) · [Make a character](#character-tools) · [Use Foundry upstream](UPSTREAM.md) · [Contribute](CONTRIBUTING.md)

![Object studio showing a 340 mm brass wall clock and its editable recipe](examples/studio.png)

## Start with an object

Open a [brass clock](examples/clock.glb), [walnut clock](examples/walnut.glb)
or [stemmed glass](examples/goblet.glb) in a glTF viewer or import it in Blender.
The files use metres and Y up. For a live preview, install Node 24 and run these
commands in a clone of this repository.

```sh
npm ci
npm test
npm run preview
```

Open [the local studio](http://127.0.0.1:4187). Choose an object, finish,
size and angle. The panel shows the recipe. Export a variant with a new filename.

```sh
npm run make -- clock kitchen.glb '{"diameter":0.28,"depth":0.03,"rim":"steel","face":"porcelain","ticks":12,"second":null}'
npm run make -- glass tulip.glb '{"shape":"ipa","height":0.17}'
```

GLB export keeps geometry and solid PBR finishes. Omit the live texture
resolution when exporting. The GLB captures one time. To turn the hands in
a Three.js app with TypeScript support, use the factory directly.

```js
import { clock, glass } from './src/objects.js'
const wall = clock({ diameter: .36, rim: 'walnut', resolution: 256 })
wall.setTime(15, 30, 0)
scene.add(wall.root)
const cup = glass({ shape: 'weizen', height: .24 })
scene.add(cup.root)
```

- **Clock** faces +Z, back at Z=0. Diameter 0.08–3 m, depth 0.005 m to half
  the diameter. Pick 12 or 60 marks, rim, face, hands and accent. Supply
  integer hours 0–23, minutes and seconds 0–59. Set second to null to omit
  the second hand. For distant clocks use [the single-mesh dial](src/dial.ts)
  with a 256×256 canvas, customizable ink, paper, accent and numerals.
- **Glass** stands at Y=0. Choose default, stout, lager, weizen, ipa, belgian,
  sour, snifter or taster. Height scales the whole vessel including the wall.
  [The profile library](src/glass.ts) uses millimetres and millilitres internally.
  Use pourGlassFor and pourProfiles when matching a pour to a serving size.
- **Materials** include brass, walnut, velvet, steel, porcelain, ink, enamel
  and glass. [The registry](src/materials.js) supplies editable starting points.
  Brass, walnut and velvet accept generated colour and roughness maps at
  64–1024 pixels in powers of two. Use environment lighting for metal and
  transmission. Dispose of geometries, maps and materials when retiring an object.

## Character tools

[The human module](src/human.ts) reads grouped OBJ meshes and sparse targets,
mixes body proportions, solves for height, locates the eyes, cuts a head and
preserves vertex correspondence for facial morphs. For a neutral head with
the origin between the eyes, point the following command at a legally obtained
local MakeHuman hm08 data directory containing 3dobjs/base.obj and targets/macrodetails.

```sh
node tools/head.js /path/to/data portrait.obj '{"years":42,"male":false,"weight":0.55,"muscle":0.4}'
```

Age spans 25–90. Weight, muscle and height are normalized 0–1. The output
is untextured head geometry in metres. Clothing, hair, rigging and character
identity remain separate. No human datasets or model weights are distributed.

## Speech clips

[The voice recipe](tools/voice.sh) accepts a local WAV or UTF-8 text with a
local Piper model and matching JSON. It uses FFmpeg for filtering, compression
and mono 24 kHz MP3 encoding. Check the printed loudness and peaks and listen
for clipped consonants. Keep pronunciations separate from displayed text.

```sh
bash tools/voice.sh approved-take.wav line.mp3
echo 'Good morning' | bash tools/voice.sh /path/to/authorized.onnx line-two.mp3
```

Check the rights to each voice, dataset and output before sharing. The
[license](LICENSE) covers this project's own contributions. See
[provenance](PROVENANCE.md) and [instructions for coding assistants](AGENTS.md).
