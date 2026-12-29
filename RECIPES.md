# Local recipes and tools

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
- **Materials** include brass, walnut, velvet, steel, porcelain, ink, enamel,
  creamware, celadon and glass. [The registry](src/materials.js) supplies editable starting points.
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

### Clock faces

Set `numbers` to `arabic`, `roman` or `none`. Use `ticks: 60` for the
minute track or `ticks: 12` to show only the selected hour style. With
no numerals the hour marks remain. Set `second` to 0–59 or null to remove
the hand. The hands are separate meshes. Call `setTime(h,m,s)` from your
own time source to animate them. A GLB captures the chosen time.
The walnut frame uses continuous vertex colours for grain. Keep COLOR_0
when optimizing for a target engine.

### Bar tools

The three-piece shaker has a tin, shoulder and removable cap. The double
jigger has a rolled lip. Both stand at Y=0 with their axis pointing up.
Changing height scales the whole model. These visual props are not calibrated
measures.

```sh
npm run make -- shaker shaker.glb '{"height":0.23,"finish":"steel"}'
npm run make -- jigger measure.glb '{"height":0.108,"finish":"brass"}'
```

### Coffee mug

A turned ceramic body with a round rim, a foot ring, an open cavity and a
handle that blends into the wall. The base centre is at the origin, +Y is up
and the handle points toward +X. All sizes are in metres.

```sh
npm run make -- mug mug.glb '{"glaze":"celadon"}'
npm run make -- mug espresso.glb '{"height":0.06,"radius":0.031,"handle":0.015,"tube":0.005,"attachment":0.033}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| height | 0.09 | 0.06–0.16 | Base to rim |
| radius | 0.04 | 0.03–0.06 | Outside of the rim |
| taper | 0.0032 | 0–0.012 | How much smaller the base radius is |
| wall | 0.004 | 0.002–0.008 | Thickness across the wall |
| floor | 0.004 | 0.002–0.015 | Height of the cavity floor |
| handle | 0.026 | 0.014–0.029 | Radius of the handle's half circle |
| tube | 0.007 | 0.003–0.009 | Radius of the handle's cross-section |
| attachment | 0.0495 | 0.025–0.12 | Height of the middle of the handle |
| glaze, interior | creamware | any finish | Outside with handle, and cavity |
| segments | 96 | 24–256 | Steps around the body. Use a multiple of four for exact width. |

The handle's centre lies 2 mm outside the rim, so the mug reaches
radius + 0.002 + handle + tube from its axis: 75 mm at the defaults.
Some sizes depend on each other. The handle with its blend has to end below the
rim and above the base, and the tube may be at most half the handle radius.
Other combinations stop with an error that says what to change. Below 87 mm in
height, choose a smaller handle too. `minWith` and `maxWith` in
[the catalog](catalog.json) give values that fit at the limits.

Creamware has a roughness of 0.30 and celadon 0.20. `Body`, `Base` and `Handle`
share one material and `Cavity` has its own, so each can be replaced after
loading. On `Body`, U runs once around from behind the handle and V from base to
rim, ready for a wrapped decoration. Give `Body` its own material first, or the
decoration also lands on the handle.

In an app, select the `mug` module and call the factory.

```js
import { mug } from './src/realism-foundry-3d/mug.js'
scene.add(mug({ glaze: 'celadon' }).root)
```
