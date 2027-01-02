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
**Segments by distance** estimates how many segments keep the outline round at a few
distances. It changes nothing until you choose **Use**.

```sh
npm run make -- clock kitchen.glb '{"diameter":0.28,"depth":0.03,"rim":"steel","face":"porcelain","ticks":12,"second":null}'
npm run make -- glass tulip.glb '{"shape":"ipa","height":0.17}'
npm run make -- glass irish.glb '{"shape":"irish"}'
npm run make -- glass coupe.glb '{"shape":"coupe"}'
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
- **Glass** stands at Y=0. Choose [one of twenty-one shapes](#choose-a-glass).
  Height scales the whole vessel including the wall.
  [The profile library](src/glass.ts) uses millimetres and millilitres internally.
  Use pourGlassFor and pourProfiles when matching a pour to a serving size.
- **Materials** include brass, gilt, walnut, mahogany, velvet, steel, porcelain, ink, enamel,
  creamware, celadon and glass. [The registry](src/materials.js) supplies editable starting points.
  Brass, steel, walnut, mahogany and velvet accept generated colour and roughness maps at
  64–1024 pixels in powers of two. For stainless steel use
  `material('steel', { resolution: 128, polish: 'brushed' })` or `polish: 'polished'`.
  The brush runs along U. The bar tools and coffee equipment use a 64 mm repeat
  at full detail. Resolution zero keeps the original untextured finish. Use environment lighting for metal and
  transmission. Dispose of geometries, maps and materials when retiring an object.

### Choose a glass

| Shape | Glass | Height, mm | Drink reaches, mm | Held by |
| --- | --- | --- | --- | --- |
| `default`, `stout`, `lager`, `weizen`, `ipa`, `belgian`, `sour`, `snifter`, `taster` | Beer glasses, scaled to the serving by `pourGlassFor` | 101–241 | from `pourGlassFor` | wall, bowl or stem |
| `irish` | Footed glass for [hot drinks](#fill-the-glass-for-hot-drinks) | 143 | from `fillHeight` | handle |
| `tulip` | Stemmed tulip for a whole beer | 148 | 143 | bowl |
| `beerMug` | Heavy mug with ten flat sides | 131 | 128 | handle |
| `wine`, `whiteWine` | Red and white wine glass | 210, 187 | 133, 127 | stem |
| `flute` | Sparkling wine | 217 | 200 | bowl |
| `coupe` | Cocktails without ice | 136 | 128 | stem |
| `tumbler` | Spirits on ice | 97 | 58 | wall |
| `highball` | Long drinks | 153 | 126 | wall |
| `nosing` | Neat spirits | 116 | 33 | bowl |
| `shot` | 4 cl | 59 | 48 | wall |
| `mixing` | Mixing glass | 148 | 125 | wall |

Each entry in `GLASS_SHAPES` ([glass.ts](src/glass.ts)) also holds plain data for the drink and the hand,
in the shape's own millimetres. `floor` is the bottom of the cavity and `full` the usual height
of the drink, foam included. `innerRadius(shape, y)` gives the inside radius. `hold` names the part that a
hand takes (`wall`, `bowl`, `stem` or `handle`), the height `at` the middle of the fingers, and
the stretch `from`–`to` that is free for them. `outerRadius(shape, y)` gives the radius to close
the fingers round, and `shape.handle` the middle line and thickness of a handle, which points toward +X.

For close views, `glass({ shape: 'beerMug' })` keeps the ten flat sides
and their rounded joins. With more than 32 `segments` and the glass finish,
a one-pixel-wide glTF volume map varies the refraction from the two walls
to the rolled rim, solid base and stem. The handle uses its tube diameter.
A thick base ends at the floor of the cavity. A foot under a stem counts down
to the table, and where it is flat it stays clear out to its rim.
Give the scene an environment for reflections and opaque scenery to refract.
The WebGL material adds a second reflection from the environment, with a
wider dark edge on solid glass. The studio restores it when loading the saved
GLB. After GLTFLoader in an app, call `shadeGlass(gltf.scene)` from
`src/objects.js` to do the same. Other viewers with volume support still use
the depth map, whose red channel is 0 on a flat foot. These are estimated light paths, without tracing multiple
bounces through both walls.

For a phone or a distant glass, use 24 to 32 `segments`. Up to 32 inclusive,
the material keeps the original fixed depth and skips the map and extra
reflection. The beer mug always gets enough columns for its flat
sides. Turn its drink with `vesselSegments(shape, segments)`.
With `vessel: 'hidden'`, `drink` has as many sides as a light mug (`vesselSegments(shape, segments, true)`), so that it lies
against one that you draw with 20 segments.

For glasses far away, `vesselGeometry(shape, 20, scale, { deviation: .1 })` also drops the rows that are not needed
to stay within 0.1 mm of the curve, about half the triangles: 600 for a pint, 2,700 for a wine glass. Add `single: true`
to leave the inside of the wall out when the material shades both sides of one skin. With 14 segments and `deviation: .2` too, every glass is under 1,000. For the beer mug's columns, ask `vesselSegments(shape, 20, true)`.

### Fill the glass for hot drinks

The [drinks](#drinks) below fill this and every other glass. Use these measures to pour your own.

The `irish` shape has two parts, `Vessel` and `Handle`, with separate glass materials for the wall and the solid tube.
The handle points toward +X. The glass is 143 mm high and 70 mm wide without the handle,
and holds 240 ml to 9 mm below the rim. `innerRadius(shape, y)` gives the inside
radius at a height and `fillHeight(shape, ml)` the height that a volume reaches, in
the shape's own millimetres. `pourProfiles` turns two such heights into outlines for
coffee with a layer of cream that both meet the wall.

```js
import { GLASS_SHAPES, fillHeight, pourProfiles, rimOf } from './src/realism-foundry-3d/glass.ts'
import { glass } from './src/realism-foundry-3d/objects.js'
const shape = GLASS_SHAPES.irish, height = .143, scale = height / (rimOf(shape) + 1), segments = 64
const { liquid, cap } = pourProfiles(shape, fillHeight(shape, 170), fillHeight(shape, 205))
const turned = line => new LatheGeometry(line.map(([r, y]) => new Vector2(r * scale, y * scale)), segments)
scene.add(glass({ shape: 'irish', height, segments }).root,
  new Mesh(turned(liquid), coffee), new Mesh(turned(cap), cream))
```

Use the same `segments` for the drink as for the glass, or its corners can pass the wall.
An app that installs only the `glass` module makes the vessel with
`vesselGeometry(shape, segments, scale)` and the handle from `handleGeometry(glassHandle(shape, segments)).scale(scale, scale, scale)`
in [handle.ts](src/handle.ts). The coffee mug's handle comes from the same code.

## Reviewing motion

The bar below an open model has what it can do. **Play** starts the movement
whose name stands beside it, and the name opens the list of the others. Choosing
one starts it. **Stop** shows while something moves and restores the original pose,
props and light levels without moving the camera. A person from the library gets the
skeleton it needs when you press **Play**. Editing a setting or downloading also
stops what plays. A shared link always opens at rest.

- **GLB clip** comes from the selected file. **Model clip** comes from the
  generated object's animation list.
- **Library action** comes from the same [Human actions](#human-actions) and
  [Pour espresso](#pour-an-espresso) that projects can use. An embedded Walk
  clip takes precedence. **Sit** settles on the seat, and a poured cup stands on
  the tray, until you stop or change the selection.
- **Studio demo** moves the object's own joints or lights for inspection.
  Try the door on Drinks fridge or the horn, record and crank on Horn
  gramophone. A dog has extra controls such as breathing and,
  when standing, walking in place. A human with a humanoid skeleton can
  turn or nod its head, and with live expressions show them and move its eyes. Demos never add animation tracks to a GLB.
- Click or tap a door, flap or hatch on the model to open it, and again to close
  it. Drag it to move it as far as you want, also a lever, a lid or a handlebar. It follows the pointer, stops at its
  ends and stays where you let go. A click then takes it to the nearer end, and
  **Escape** puts it back. Drag beside the model, or along either side of the
  view, to orbit.
- Pan to see loose fabric move. Try [Walker](examples/walker.glb), the
  [Fir wreath](examples/wreath.glb) or a bow. Hold **Space** and
  drag, slide two fingers or focus the preview and hold **Space** while
  pressing an arrow key. Reverse direction and let go. The fabric trails
  the movement and settles. Dragging with one pointer or pressing an arrow
  key alone orbits the camera. Scroll or pinch to zoom. **Reset view**
  restores the camera. The GLB keeps the [cloth attachments](#cloth-motion).
  The camera and fabric displacement stay in the studio.
- The bar disappears when the selected model has nothing that moves.
  Reduced motion disables light and flame demos as well as fabric movement.
  A pour then keeps its flow, without the waver of the streams and the coffee.

## Sharing a model

Choose **Copy link** in the [studio](https://solwation.github.io/realism-foundry-3d/).
The link of an unchanged model loads its saved GLB. Once a setting is changed, the link
rebuilds the model from its recipe. The recipient can orbit, zoom and choose **Customize** to
open those settings. `#tools=clock` opens a kind of model with nothing chosen.
Valid changes update the address in place. If two sizes cannot fit together,
the preview and link keep the last valid model. Camera position and zoom stay
local. With a photo skin, choose **Remove photo skin** to enable sharing.
Links never include photos, their filenames or photo-derived textures.

The library opens with the models that are new in the last ten releases, then the
changed ones, each with the latest first, then the rest. A search puts the closest match first.
It keeps its search, category, tags and sorting in the address, for
example `?q=clock&tags=walnut&sort=name#library`. Share such an address
with `#library` at the end to open the list. After a model is chosen the address
ends with that model instead, and opens it first. **Copy link** shares only the model.

The fragment `#model=1.<code>.<check>` carries base64url UTF-8 JSON with
metres, recipe kind, saved example ID (or null) and named options sorted by
key, including resolved defaults and seeds. A checksum covers the code and
parameter units. The studio validates every option against the catalogue and
looks up IDs only among saved examples. It rejects damaged, unsupported or
oversized fragments (over 4,096 characters) and incompatible presets.

A newly added control uses its default for older links. Removed options,
renamed keys or changed units can make an old link incompatible. Rendering
uses the current generator and the recipient’s motion preferences. Keep a
downloaded GLB if you need to preserve the exact file across releases.

### Updating an open studio tab

The studio checks the deployed site every two minutes. Choose **Nu** (Now)
to update, or **Senare** (Later) to keep working without another prompt for
that build. **Nu** always works, also while something plays or a file is made.
A visible tab waits for five minutes without input and gives 15 seconds’
notice. Any interaction cancels the countdown. A hidden tab can update after
two minutes. Browser background limits can delay the check, so a page that
comes back after two minutes or more checks and updates at once, unless you have
already pressed or typed something.

By itself the page waits for camera gestures, exports and a value that is not
valid yet. It also waits for a local photo skin, even while another model is open. No photos
or textures are stored for the update, so **Nu** keeps the person but not that
skin, and the prompt says so. Playback stops. A compatible model,
editor and camera resume after the reload. “Studion är uppdaterad” confirms
that the requested build loaded. A normal refresh keeps the usual link behavior.

The `id` in the deployed `build.json` identifies the built files. Rebuilds of
the same files keep that ID. The separate `built` time helps ignore older
responses. Run `node ci/updates.js` with the browser test dependencies to
exercise two local deployments under the Pages project path.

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

### Build a body and face offline

Sync the standalone `human` module for work that needs the original hm08
vertex numbers, such as expressions and contact poses. Use an authorized
local data directory and run this TypeScript example from the consumer root
with Node 24 and `HM_DATA` set to that directory.

```ts
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { humanBuilder, parseObj, parseTarget, type Profile, type Target } from './src/realism-foundry-3d/human.ts'

const read = (file: string) => readFile(join(process.env.HM_DATA!, file), 'utf8')
const base = parseObj(await read('3dobjs/base.obj'))
const cache = new Map<string, Target>()
const build = humanBuilder(base, async name => parseTarget(await read(`targets/${name}.target`)), cache)
const profile: Profile = { male: false, age: .5, muscle: .5, weight: .5, height: .5,
  ethnic: { african: 1/3, asian: 1/3, caucasian: 1/3 } }
const plain = await build(profile)
const detailed = await build(profile, { 'head/head-fat-incr': .5 })
```

The loader returns a parsed `Target` or a promise for one. The optional
cache belongs to one target set. Its keys are paths relative to `targets/`
without the extension, including `macrodetails/` for the body. A height
solver can reuse a loaded macro by looking up `macrodetails/` plus the
name from `macroWeights`. Nonzero details are added after the body mix.

Each result is a fresh array of points in decimetres, Y up, facing +Z.
Keep `base.faces` for the original groups and use the same indices with
`eyeOf`, `Pose` and the matching `parseSkeleton` and `parseWeights` data.
Keep profiles, source files, animation and compression in the consumer's
offline build. The module supplies no data and performs no file or network
access. Foundry uses this same builder for its standard figures. To compare
against the committed data with a populated local directory, run
`NO_NETWORK=1 HM_DATA=/path/to/data node tools/human-data.js --check`.

**Children.** `age: childAgeOf(years)` gives a body of 4–14 years from the source's
own shapes for a small child, a child and a young adult. Other ages are refused.
`ageOf` stays the adults'. Scale the result to the height you want, since the mix's own
height is up to 24 cm short of measured children's, least at 8 to 10 years. Measured
against 4,127 children in Snyder 1977, stature in head heights:

| Years | 4 | 6 | 8 | 10 | 12 | 14 |
| --- | --- | --- | --- | --- | --- | --- |
| Measured, both sexes | 5.66 | 6.23 | 6.75 | 7.06 | 7.44 | 7.77 |
| Boy | 5.76 | 6.26 | 6.66 | 6.90 | 7.04 | 7.15 |
| Girl | 5.77 | 6.31 | 6.76 | 7.04 | 7.12 | 7.23 |

At 12 and 14 the head is 5 to 8 % too large in the raw mix, because more of the
adult shape would also bring an adult's build. The shared `child` generator below
adjusts head-to-stature along the measured Snyder 1977 curve across 4–14 years.

### `child` — shared child figure (4–14 years)

`child(options)` and `childSteps(options, spent)` in `src/people.js` (delivered by
the `people` sync module alongside `human`) generate a gender-neutral child from 4
to 14 whole years, `1.00–1.85` m tall, standing on `Y=0` facing `+Z`.

- **Default height by age** (`childHeight(age)`, Snyder 1977 combined medians):
  4 yr = `1.01` m, 5 yr = `1.08` m, 6 yr = `1.15` m, 7 yr = `1.21` m, 8 yr = `1.27` m,
  9 yr = `1.33` m (default), 10 yr = `1.38` m, 11 yr = `1.44` m, 12 yr = `1.49` m,
  13 yr = `1.55` m, 14 yr = `1.60` m. Omit `height` (or pass `null`) to use the age median.
  A tall teenager can be up to `1.85` m. That is two standard deviations over the median for boys
  near the end of their fifteenth year (1.84 m at 14 years 11 months, WHO 2007). The head grows by only 3 % from 1.60 to 1.85 m.
- **No adult traits:** `figure`, `muscle`, `beard`, `beardColour`, `moustacheColour`,
  `grey`, `complexion`, and `balding` are not accepted and throw `RangeError`.
- **Always fully dressed:** `shirt`, `trousers`, `shoes`, and `skirt` do not accept
  `'none'`. Skirts and dresses include opaque knit leggings underneath — no underwear
  and no bare body surface under clothes. With a skirt, dress or shorts, **socks**
  accepts the same choices as on an adult. The cuff follows the child's height.
- **Clothes & accessories:** `top` (`t-shirt`, `tank-top`, `long-sleeve`, `button-up`, `hoodie`), `sleeves` (`rolled`,
  `elbow`, `long` on `button-up`), `jacket` (`none`, `blazer`, `zip`, `coat`, with `jacketColour` and
  `jacketPattern`), `bottom` (`trousers`, `wide`, `shorts`, `skirt`, `dress`), hair, skin tones, glasses,
  and hats use the same option
  names as `human`, including all 18 named cloth colours and custom `#rrggbb` hex
  colours on cloth options (`shirt`, `trousers`, `skirt`, `shoes`, `jacketColour`,
  `hatColour`).
- **Shoes:** `shoeStyle` defaults to `trainers`. Choose `leather` for the shared lace-up
  shoe, `boots` for laced boots with a rolled cuff or `sandals` for open toes and three
  straps. These scale with the child's height. All styles take a named colour or `#rrggbb` in `shoes`, a relative `shoeSize` from
  0.92 to 1.08 and `shoeDetail` (`high` or `low`). Both `medium` and `low` use low-detail shoes.
- **Headphones** are off by default (`headphones: "none"`). Choose `"over-ear"` to fit
  the cups around the ears and the band over the hair. Remove any hat first.
  Choose `"neck"` to rest the cups on the chest and keep the hat. Both work with
  glasses. Set `headphonesColour` to `black` (default), `white`, `silver`, `navy` or
  `red`. The [shared headphones](#glasses-headphones-and-jewellery) follow the head
  or upper chest through the same poses as the adult pair.
- **Jewellery and watches** use the [shared styles](#glasses-headphones-and-jewellery)
  and default to off. Try `earrings: 'drops'`, `necklace: 'pearls'`, `ring: 'left-ring'`,
  `bracelet: 'left-braided'`, `watch: 'left-sport'`, `watchStrap: 'red'`,
  `watchDial: 'white'` and `metal: 'silver'`. Long sleeves and jackets hide both
  wrist pieces. Over-ear headphones cover the lobes, so the child model omits
  earrings under the cups. Headphones around the neck sit over the necklace
  and leave earrings visible. The ring uses a thinner band to fit between fingers.
- **Poses, actions & live face:** `stand` (`flat`, `ramp`, `step`, `seat` with `seat`
  in `0.26–0.60` m, default `0.36` m), `hold` (`none`, `left`, `right`, `both`,
  `left-mug`, `right-mug` — no alcohol), `skeleton: 'humanoid'`, `animation: 'walk'`,
  `humanActions(root)` (`Idle`, `Walk`, `Run`, `Sit`), `expressions: 'live'` with
  `humanFace(root)`, `humanArms(root)` for [growing arms](#growing-arms). Choose `detail: 'medium'` for conversation or `'low'` across a room.
  Both support `meshes: 'merged'`.

```sh
node tools/make.js child listener.glb '{"age":4,"headphones":"over-ear","headphonesColour":"red","glasses":"round"}'
node tools/make.js child traveller.glb '{"age":14,"headphones":"neck","headphonesColour":"white","hat":"felt","top":"button-up"}'
node tools/make.js child child.glb '{"age":8,"skin":"light","seed":7,"freckles":0.3,"hair":"tousled","hairColour":"auburn","shirt":"red","pattern":"stripes","trousers":"denim","shoes":"navy","smile":0.4}'
```

## Speech clips

[The voice recipe](tools/voice.sh) accepts a local WAV or UTF-8 text with a
local Piper model and matching JSON. It uses FFmpeg for filtering, compression
and mono 24 kHz MP3 encoding. Check the printed loudness and peaks and listen
for clipped consonants. Keep pronunciations separate from displayed text.

```sh
bash tools/voice.sh approved-take.wav line.mp3
echo 'Good morning' | bash tools/voice.sh /path/to/authorized.onnx line-two.mp3
```

### Recording a batch

Keep a host's dialogue, approved inputs and outputs outside this checkout.
Use Node 24, Bash, FFmpeg with libmp3lame and FFprobe. For synthesis also
install Piper locally, with the approved model's matching .onnx.json beside it.
Save a UTF-8 JSON array in lines.json, for example
`[{"id":"welcome-1","text":"Good morning!"}]`. Use either of these commands.

```sh
bash tools/voice.sh --batch /private/lines.json /private/takes /private/new-clips
bash tools/voice.sh --batch /private/lines.json /private/approved.onnx /private/new-speech
```

The first reads welcome-1.wav from the takes directory. Check by ear that
the recording matches the text. The second sends each line to Piper on stdin.
Use 1–1000 entries in at most 1 MiB. Each has only a unique id (1–64 lowercase
ASCII letters, digits, underscores or hyphens, starting with a letter or digit,
excluding Windows device names) and nonblank single-line text (up to 2000
UTF-16 units, no control characters).

Choose a fresh output directory under an existing parent. Use the batch only
when manifest.json exists. On error, partial files remain for diagnosis.
Each id gets one mono 24 kHz, 64 kb/s MP3. The manifest records the recipe,
SHA-256 hashes, bytes and measured levels after encoding. We allow 2 LU
either side of −19 LUFS and a true peak up to −1 dBTP. Very short clips
can lack a measurable integrated level. Check the take and FFmpeg version
before retrying in another directory. Listen before using the clips and
verify distribution rights separately.

### Playing them

Sync `voicePlayer` to play recorded lines in a room and to move a mouth with them. It needs no Three.js and no
catalogue. The host says which clip, from where, and who says it.

```js
import { createVoicePlayer } from './realism-foundry-3d/voice-player.js'

const voices = createVoicePlayer(audioContext, { output: speechVolume, limit: 2 })
const turn = voices.play('/voices/hello.mp3', { position: { x: 1, y: 1.6, z: -2 }, pitch: -2, size: 1.1, room: .2 })
// each frame
face.set({ speech: turn.speech() })
turn.move(mouthPosition)
// when it is over: 'ended', 'stopped', 'failed' (see turn.error) or 'refused'
await turn.ended
```

Each of these changes one thing of the recording and leaves the others. **They never add or change a word.**
What was said, the mood, the age and the dialect are in the recording.

| Setting | From, usual, to | What it does |
| --- | --- | --- |
| `pitch` | −8, 0, 8 semitones | a lower or higher voice. The further off, the more it sounds processed |
| `size` | 0.8, 1, 1.25 | the speaker's throat and mouth: a small, bright voice or a large, dark one |
| `pace` | 0.6, 1, 1.6 | slower or faster |
| `warmth` | −1, 0, 1 | thin and crisp, or full and soft |
| `strength` | −1, 0, 1 | a low voice or a raised one, 6 dB either way. Peaks are turned down, never cut off |
| `room` | 0, 0, 1 | none, a small room at 0.1, a hall at 1 |

An unknown name or a number out of bounds throws. `rate`, from 0.5 to 2, is a plain faster playback, with pitch,
size and pace together.

- **Untouched by default.** Without settings the browser plays the decoded recording itself, sample for sample.
- **At once or soon.** An AudioBuffer without changes starts in the call. A URL is fetched only when it is played. To
  have a line ready, keep the buffer from `await voices.prepare(url, settings)` and play that.
- **Cost.** Changing one second of speech takes some 5 to 20 ms on a desktop computer, once per play. It is done 6 ms at a
  time, so the picture keeps moving. Warmth and strength alone take 2 ms. `room` costs a ConvolverNode while the line
  plays. A second in memory is about 190 kB.
- **Turns.** At most `limit` run at once, those still loading included. One more is refused, or takes the oldest one's
  place with `replace: true`. `turn.stop()`, an AbortSignal as `signal`, `voices.stop()` and `voices.close()` stop also
  what is still loading. Nothing stays connected afterwards.
- **Place.** `position` is in metres, where the context's AudioListener is. Leave it out for a voice in both ears.
  `space` in createVoicePlayer takes other values for the [PannerNode](https://developer.mozilla.org/en-US/docs/Web/API/PannerNode).
  The room's answer comes from everywhere.
- **The mouth.** `turn.speech()` goes from 0 to 1 with the loudness of the next 40 ms on the audio clock, so it
  follows any pace and closes in a pause.
- **Silence.** A browser plays nothing before the visitor has tapped or pressed a key. A line played before that waits and is
  heard when the context starts, so check `context.state` first. Volume, mute, subtitles and when somebody speaks
  are the host's.

`voice-shape.js` has the same settings as plain numbers, for tools and export:
`shapeVoice(samples, sampleRate, { pitch: 3 })` returns new samples, and `voiceSettings` holds the bounds for sliders.

## Sounds

In Studio, open Sounds and voices and choose Sound effects. Pick a sound,
change its settings and seed, then play it once or save the WAV. The WAV
keeps the original level. Recipe JSON saves the kind, options and seed.

Sync `sounds` for sounds that are made from settings and a seed: no recordings, no download and no Three.js. The same
settings and seed give the same samples in a browser, a test and a file.

```js
import { sound, sounds } from './realism-foundry-3d/sounds.js'

const { channels, rate, loop } = sound('pour', { vessel: 'bottle', seconds: 4 }, 7)
const buffer = audioContext.createBuffer(channels.length, channels[0].length, rate)
channels.forEach((samples, i) => buffer.copyToChannel(samples, i))
```

| Sound | Settings | What is heard |
| --- | --- | --- |
| `pour` | `vessel` tap, can, bottle or measure, `seconds` 0.3–60, `fizz` | a drink poured, higher as the glass fills. A can and a bottle glug. Then a full glass, to loop if the stream goes on |
| `fizz` | `amount` 0.2–2 | the head of a beer as it settles |
| `rinse` | `seconds` 0.2–5 | spray inside an upturned glass |
| `murmur` | `people` 1–12, `seconds` 5–60, `laughter` | a full room, too far off to be understood. Stereo loop |
| `glasses` | | glasses that touch now and then, far off. Stereo loop |
| `weather` | `rain` 0–1, `wind` 0–1 | rain on a window and the wind in its frame. Loop |
| `grind`, `espresso`, `milk-steam` | `seconds` | the machines of a coffee bar |
| `bell` | `note` 1000–3000 Hz | a small brass bell on a counter |
| `bird` | `call` blackbird (default), greatTit, chaffinch, robin, gull-call, gull-laugh, gull-alarm, jackdaw, crow or magpie | a single phrase with a duration determined by its seed |
| `door` | `cue` street (default), swing-open, swing-shut, slide, wardrobe, cupboard-open or cupboard-shut | `travelSeconds` 0.2–2 (0.5) for swings, slides and closing a cupboard (use 0.32 for Lunden). The street door still shuts at 0.72 s. |
| `kitchen` | `appliance` dishwasher (default), hob, hood, microwave or toaster | steady 20 s loop |
| `kitchen-cue` | `cue` toaster-pop (default), toaster-down, microwave-ding, microwave-open, microwave-shut, oven-open, oven-shut, fridge-beep or fryer-beep | one 0.9 s slot |
| `brew` | `seconds` 4–60 (18) | filter coffee with a heater, bubbles and drips |
| `duck-call` | `voice` female (default) or male, `pitch` 0.7–1.4 | two to four fading quacks or one to two quieter rasps in a 0.96 s slot |
| `duck-wings` | `water` true or false (default) | a falling whistle and three beats, with an optional splash at the start |
| `cat-meow`, `cat-purr` | `voice` ordinary (default), kitten, trill or rasp, `pitch` 0.7–1.4, purr `seconds` 0.5–15 (4) | a changing vowel or a low pulse with uneven breaths, stronger upper harmonics for rasp and occasional rolled calls for trill |
| `cat-chatter`, `cat-hiss` | `pitch` 0.7–1.4 | two groups of jaw clicks with brief chirps, or a single rough breath |
| `pony-snort`, `pony-nicker`, `pony-whinny` | `pitch` 0.7–1.4 | one breath with varying nostril pulses, a low continuous greeting with varying pulses and a breathy release, or a whistle joined by a lower pulsing voice that outlasts it |
| `pony-step` | `pitch` 0.7–1.4 | one unshod hoof on packed dirt, with a low thud, a brief higher knock and shifting grit |
| `pony-shuffle`, `pony-tear` | | three scuffs or grass torn off while grazing |
| `woof` | `pitch` 0.7–1.4 | one 0.30 s bark. Vary the seed to change the attack, pitch contour and how soon the muzzle closes |
| `sabre-on`, `sabre-off`, `sabre-sizzle` | | a light sabre lit, put out, or held against something |
| `sabre-swing`, `sabre-hum` | `speed` 0–1 | the blade through the air, and its hum at that speed. The hum is a loop |
| `blaster-shot`, `blaster-magazine` | `move` in (default), out or drop | a foam dart let go, and the magazine pressed home, let out or dropped |
| `ball-bounce`, `net-swish` | bounce `force` 0.05–1 | a ball full of air on a hard floor, and one through a net |
| `billiard` | `contact` tip, ball (default), rail or pocket, `force` 0.25–1 | the tip of a cue, a ball or a cushion against a ball, or a ball that rattles in its pocket |
| `water-run` | `flow` tap (default) or shower | water that runs in a bathroom. Loop |
| `hand-wash`, `towel-rub` | `seconds` 0.5–15 | hands rubbed in running water, and dried. Play the first over `water-run` |
| `flush` | `seconds` 4–20 (6) | a toilet flushed, and the tank that fills for the rest of the time |
| `splash`, `swim-stroke` | stroke `under` true or false (default) | something heavy falls in, and one stroke above or below the surface |
| `bubbles`, `heartbeat`, `gasp`, `last-breath` | `count` 1–12, `strain` 0–1 | a diver: air that rises, the heart, the first breath at the surface, and the last one below |
| `mussel-knock`, `gulp` | knock `crack` true or false (default) | a mussel against the bed or cracked, and a swallow |
| `bite`, `chop` | bite `crunch` 0.4–1.5 | a bite with its crumbs and three chews, and a knife onto a board |
| `scoop-grounds`, `pour-frozen` | | ground coffee off a scoop, and frozen chips into a basket |
| `shatter` | `material` glass (default) or china | something brittle on a hard floor |
| `paper` | `move` rustle (default), crumple, drop or tape | a sheet handled, made into a ball, dropped as one, or taped up |
| `crayon`, `spray`, `splat` | crayon `speed` 0–1 | one stroke on paper, a burst from a can, and something wet against a wall |
| `cushion`, `landing` | landing `force` 0–1 | somebody sits down, and two feet after a jump or a fall |
| `dig`, `hedgehog-snuffle`, `squirrel-chirp` | chirp `pitch` 0.7–1.4 | a spade in a lawn, and two small animals |
| `machine` | `machine` vacuum (default), lift, garage-door, computer, electric-car or jet-pack, `speed` 0–1 (1) | a motor and its air at that speed. Loop |
| `fire`, `smoke-alarm` | | a fire's roar, and a shrill alarm. Loops |
| `fire-catch`, `fire-crackle`, `vacuum-slurp` | | a fire that is lit, a few cracks to play over it, and a crumb that disappears |
| `lift-chime` | `direction` up (default), down or passing | two notes, or one faint one for a floor on the way |
| `fuse-buzz`, `fuse-blow`, `breaker` | buzz `seconds` 1–20 (3) | the mains swell until a fuse goes, and the switch thrown back on |
| `firework` | `stage` launch, bang (default) or crackle | a rocket on its way up, or as it goes off |
| `thunder` | `near` 0–1 | a crack and a short roll near by, or a long low one far off |
| `toy-squeak`, `toy-plush` | squeak `pitch` 0.7–1.4 | a soft toy squeezed until it squeaks, or put down |
| `step` | `surface` | `boards` (default heel and toe), `wood`, `hard`, `grass`, `gravel`, `snow`, `snowCold`, `wet`, `stair`, `leaves` |
| `creak`, `door`, `tick` | | a sprung seat, the street door, a small clock |
| `glass`, `vessel`, `clink`, `ice`, `spoon`, `shake` | | a glass or a can set down, two glasses together, ice, a bar spoon, one stroke of a shaker |
| `cap-pop`, `tab-hiss`, `cork`, `sigh`, `stopper` | | a bottle or a can opened, a cork drawn, a sparkling wine opened quietly, a decanter's stopper |
| `lever-open`, `lever-close`, `fridge-open`, `fridge-shut`, `lift-bottle`, `lift-can` | | a tap's lever, a fridge, and a bottle or can taken out of it |

`sounds` holds the bounds and defaults of every setting, for sliders. An unknown name or a number out of bounds throws.

- **Kitchen.** Fade `sound('kitchen', { appliance: 'toaster' }, 7)` in and out in the host. The ticks repeat every half second. Play the lever and pop separately. The microwave latch sounds 420 ms after closing starts. The fridge and fryer alerts have two and three pulses. The microwave ding is one pulse.
- **Weather.** `sound('weather', { setting: 'leaves', rain: .6, wind: .3 }, 7)` mixes rain and rustling leaves. Choose `branches` for bare twigs. The outdoor filters run at 24 kHz before a low-pass filter and conversion to 12 kHz. Wind is normalized power. The host chooses surroundings and crossfades between loops.
- **Squirrel.** `squirrel-chirp` plays three rising pips when a squirrel accepts food in Lunden. This is a game reward. The [reference review](https://github.com/solwation/realism-foundry-3d/issues/415) found no evidence that a red squirrel makes this call when fed.
- **Birds.** `sound('bird', { call: 'robin' }, 7)` renders one call at 24 kHz. The great tit pairs a longer high whistle with a short reply. The chaffinch fits an abbreviated song into its original slot (about one second). Its descending run speeds up and ends with a quick turn and a final accent. The gull has a single rising and falling flight call, a short laughing series and a more widely spaced alarm with a rough ending. The jackdaw has short arched calls, the hooded crow a rougher croak and the magpie uneven chatter. European robin phrases can stay low or switch from a high group to lower whistles. Read the duration from `channels[0].length / rate`. The output includes the relative species level, 20 ms of lead time and a 50 ms tail after the phrase. Use `soundSteps` for incremental rendering. The host chooses species, perches, timing and distance.
- **Cats.** `sound('cat-meow', { voice: 'kitten' }, 7)` returns a short call in a fixed 1.32 s slot. Trailing silence leaves room for the longest raspy call. Try the same seed with `ordinary`, `rasp` and `trill` to hear a longer vowel, a hoarse call and a short rolling greeting. A purr swells and recedes with each breath. The trill voice adds a rolled greeting with several seconds between calls. It ends in silence. Schedule repeats and stop purring in the host.
- **Ponies.** `sound('pony-nicker', { pitch: 1.1 }, 7)` gives a higher greeting.
  Keep the original gain at playback (snort and nicker 1, whinny 1.3, hoof 0.8,
  shuffle 0.6, grass 0.5). The host schedules the calls and sets their position.
- **Toys.** `sound('billiard', { contact: 'rail', force: .4 }, 7)` is a soft touch of the cushion. The levels between the
  toys are already right, so one gain serves them all. Loop `sabre-hum` at `speed` 0. Raise its `playbackRate` to 1.4
  and its gain to 2 as the blade moves, and fade it in and out over 0.2–0.3 seconds. The host decides when something hits and how hard.
- **Water.** `sound('water-run', { flow: 'shower' }, 7)` is a seven-second loop. Fade it in and out over a quarter of a
  second. The levels between the water sounds are right as they are. Below the surface the host muffles everything else.
- **Machines.** `sound('machine', { machine: 'lift', speed: .4 }, 7)` is a ten-second loop. Render two or three speeds and
  fade between them as the speed changes, or move `playbackRate` a little. At `speed` 1 a lift goes 2 m/s and a car 36 km/h. Kitchen machines are `kitchen`.
- **Footsteps.** `sound('step', { surface: 'snowCold' }, 7)` gives a crunch with a high squeak.
  Pick the surface in the host, vary the seed per contact and keep the existing playback gain
  (0.38 in Lunden). Each step takes 240 ms, 5,760 mono samples at 24 kHz.
- **Many short sounds.** `soundSheet([['step', 4], ['ice', 3]], seed)` puts them in one buffer, each take a little
  different. `shots.step[0]` is where the first lies and how long it is, in seconds, for `source.start(0, at, seconds)`.
- **Without a stall.** A murmur takes some 0.2 seconds to make on a desktop computer. `soundSteps` and `soundSheetSteps` are generators
  that pause wherever `spent()` says so. Call `next()` for a few milliseconds at a time.
- **The host's own.** Where a sound comes from, when it is heard, how loud it is, and mute. The levels in the samples are
  not evened out between sounds, so give each its own gain.

Check the rights to each voice, dataset and output before sharing. The
[license](LICENSE) covers this project's own contributions. See
[provenance](PROVENANCE.md) and [instructions for coding assistants](AGENTS.md).

### Swedish voices

In Studio open **Sounds and voices** from the library, or use
[`#sounds`](https://solwation.github.io/realism-foundry-3d/#sounds).
Search by voice ID, description or a word in the recorded line. Choose a
speaker and line, then press **Play**. Only playback and WAV export fetch
audio. The face follows the recording. Changing the line or a setting stops
the current turn. Press Play again or reset the six playback settings.
Age, dialect, mood and wording require another recording.

**Recipe JSON** keeps the speaker and take IDs, recording details, file
hash, gain and settings. **Download WAV** renders the chosen performance
as 24 kHz, 16-bit PCM, including the stereo tail if room is turned up.
It uses the same processing as playback. The browser may resample the
live preview to its audio device.

Choose the `voices` sync module for all ten synthetic speakers or the modules
you need, for example `voiceSvF1 voiceSvM3 voiceSvHost`. Each includes
`voices.js` with the full catalogue. Only the chosen speakers' MP3s come
with it. The host can list just the speakers whose `module` occurs in its
lock. No sound travels with the people or their 3D files.

```js
import { voices, voiceTake } from './src/voices.js'
const line = voiceTake('sv-f1', 'hi')
console.log(line.text, line.file, line.bytes)
```

For the original sound pass the speaker's `settings` to `voiceRecipe` from
`voicePlayer`. These voices have no overrides. They play at their recorded
pitch and speed, without added colour or room. Read the bounds and defaults
from `voiceSettings` in `voice-shape.js` and save a player's choices separately.

Serve the selected files unchanged and request `line.file` relative to
the host's audio directory only on playback. A transcript describes the
actual take. Changing its spelling does not produce new speech. Give each
character a stable voice ID in the host. A role, a real name and dialogue
specific to an application stay there.

These 80 takes total 1,200,592 bytes. The host also has `bye`, `thanks` and `cheers`. Guests keep their first four
lines. Look up available reactions in each speaker's `takes` before
offering one. For example, sv-f2 has a sob (`cry`), while sv-m2 still has
just the original four lines. The additional sv-m5 lines are
`hi`, `bye`, `thanks`, `laugh`, `ouch`, `cry` and `scream`. Select takes by ID to keep the
same lines and download size when the catalogue grows.

For a dry single voice start at a
linear gain of 0.38, lower for a crowd. See [origins and measured
levels](PROVENANCE.md#swedish-speech). The host can drive a figure's
`speech` with the RMS of the next 40 ms on the audio clock multiplied by
six and capped at one. Reset to zero on silence or stop.

### Clock faces

Sync `objects` for the complete wall clock. The smaller `clock` module
supplies dial drawing and hand angles for distant views.

Set `numbers` to `arabic`, `roman` or `none`. Use `ticks: 60` for the
minute track or `ticks: 12` to show only the selected hour style. With
no numerals the hour marks remain. Set `second` to 0–59 or null to remove
the hand. The hands are separate meshes. Call `setTime(h,m,s)` from your
own time source to animate them. A GLB captures the chosen time.

Arabic figures share the tap labels’ outlines. Roman capitals follow the
rim, with their feet towards the spindle. The minute hand ends among the
minute marks and the hour hand about seven tenths of the way out, so both
pass over the numerals, as on real clocks. Each hand has a
soft shadow from a fixed upper-left light. When turning a hand manually in
an exported file, give its shadow the same Z rotation (for example
`Hour` and `HourShadow`) and keep the shadow’s position fixed.

The case sits against the wall at Z=0 and faces +Z. On a 40 mm case the
dial sits 14 mm from the wall. The hour, minute and second hands turn on
the `Arbor` at 18, 22 and 26 mm, below the `Pivot` cap. These offsets scale
with depth. Keep COLOR_0 for the dial shading and walnut grain.
For very shallow clocks, keep the camera near plane close enough to
the clock to resolve its markings. Studio uses one fifth of the distance
to the orbit target.

The default `glass` is `domed`, including on older links. The `Glass` mesh
uses alpha blending and picks up reflections from the host environment
map. It does not simulate refraction. Choose `none` for an open face.
Both versions have the same outer dimensions.

```sh
npm run make -- clock open-clock.glb '{"glass":"none"}'
```

The saved brass and walnut clocks have 11,847 and 114,599 triangles
respectively. Omitting the glass saves 3,648 triangles and one mesh.

### Bar tools

The three-piece shaker has a tin, shoulder and removable cap. The double
jigger has rolled rims and, from 32 segments, measure lines inside both cups. Both
stand at Y=0 with their axis pointing up. Changing height scales the whole
model. These visual props are not calibrated measures. `segments` sets the sides
and how finely the curves of the profile are followed, up to 64. Past 64 only
the sides grow.

```sh
npm run make -- shaker shaker.glb '{"height":0.23,"finish":"steel"}'
npm run make -- jigger measure.glb '{"height":0.108,"finish":"brass"}'
```

Select the `objects` sync module for the [mat and tools](examples/tool-mat.glb)
or any of them separately. Use the factories in [objects.js](src/objects.js).
They return a `root` in metres with +Y up, ready to stand or lie on Y=0.
For a counter view at 0.4–1 m keep the high default and light the metal with
an environment. On a phone use `detail: 'low'` or 24 segments for the
spoon, glass, jigger and shaker.

| Recipe | Size and options | Placement |
| --- | --- | --- |
| [Mixing glass](examples/mixing.glb) | `glass({ shape: 'mixing' })`, 86 mm body, 3.5 mm wall and 14 mm floor | Stand at X = −0.07 on the mat and turn −1.2 radians about Y |
| [Strainer](examples/strainer.glb) | `strainer()`, a Hawthorne strainer 89 mm across its ears, with a coil spring round the edge. At low detail the spring is one ribbed ring with 45 ridges. Choose steel (default) or brass for `finish` | Centre of the spring, grip along +X. Subtract the returned `seat` from rim height to set it on a glass |
| [Bar spoon](examples/bar-spoon.glb) | `spoon({ style: 'bar' })` has an eleven-turn shaft and a counterweight. See [spoon](#spoon) | Bowl up, handle toward +Z. Turn about Y by π/2 to lie across the mat with 15 mm overhang at either end |
| [Ice scoop](examples/scoop.glb) | `scoop()`, 105 mm grip welded to a 56 mm wide pan, pressed in one piece with an arched back and a rolled rim. Pan `length` 0.06–0.18 m, default 0.122. Steel (default) or brass `finish` | Open pan toward +Z. Turn about Y by π/2 to lie along the mat |
| [Corkscrew](examples/corkscrew.glb) | `corkscrew()`, 165 mm tall, with geared arms. Choose walnut (default, with a turned grain at high detail), brass or steel for `handle`. `shaft: 'rack'` makes it work in a cork, see [below](#drawing-a-cork) | Bell on the counter. Rotate the two arms about local Z and the worm about Y |
| [Dash bottle](examples/dash.glb) | `bottle({ shape: 'dash', liquid: 'amber' })`. See [bottles](#bottles-and-cans) | Stand upright with the paper facing +Z |
| [Coaster](examples/coaster.glb) | `coaster()`, 96 × 3 mm. `wet` from 0 (dry default) to 1 spreads a darker, glossier ring across the gold print. A normal map shows the swelling without moving the contact plane. `print: 'none'` leaves white paper for your own map and paints no pixels. `segments` 8–128 sets the sides, otherwise 96, or 16 at low detail | Stand a glass at Y = 0.003 |
| [Bar mat](examples/tool-mat.glb) | `toolMat()`, 260 × 130 mm. `layout` is `set` by default, or `bare` | Centre of the rubber base. Set tools at the returned `top` of 0.008 m |

The assembled mat keeps the shaker at X = 0.07. In the glass frame the
jigger stands at X = 0.016 and the spoon tip at X = −0.021. Both rest on
the floor. The spoon leans 0.112 radians through the opening in the
strainer. Each tool stays separate for the host to move. The scoop,
corkscrew, dash bottle and coaster are separate props for other stations.

The printed coaster uses a 768 × 768 colour map (256 × 256 at low detail).
The top and cut edge share this map on the second UV set. The normal and
roughness maps use the first UV set at 128 × 128 (96 × 96 at low detail).
The plain coaster keeps the original top UVs and carries no textures.

```js
import { toolMat, corkscrew } from './src/realism-foundry-3d/objects.js'
const { root, top } = toolMat({ layout: 'bare', detail: 'low' })
const { root: opener, arms, worm } = corkscrew()
opener.position.y = top
root.add(opener)
arms[0].rotation.z = -1.2  // Left
arms[1].rotation.z = 1.2   // Right
worm.rotation.y = Math.PI // Worm carries both grip and spiral
scene.add(root)
```

These pivots support posing. The host supplies the motion and timing.
The models omit hands, branding, loose ice and drink selection.

#### Drawing a cork

By default the grip rests on the bridge and the tip stays 13 mm above the
bell's foot. `corkscrew({ shaft: 'rack' })` puts a grooved rack between grip
and worm, so the worm goes down through a cork while the arms rise.

| `drive` | Worm Y | Tip below the bell's foot | Arms about Z | Height |
| --- | --- | --- | --- | --- |
| 0 (default) | 0.065 m | 2 mm above it | 0, hanging | 217 mm |
| 1 | 0.016 m | 46 mm | ±2.5 radians, up | 168 mm |

Everything between is linear. The teeth of the arms roll on the rack without
slipping, so their gears are larger here and the hinges stand at X = ±23 mm instead
of ±18 mm. Read the arms' positions from the nodes. The bell's foot stays at
Y = 0, so put the root on the bottle's lip. The factory also returns `travel` (0.049 m) and
`pose(drive, turned)`:

```js
const { root, pose } = corkscrew({ shaft: 'rack' })
pose(t)        // Screw in, t from 0 to 1: the worm follows its own thread.
pose(1 - t, 1) // Press the arms down: the cork comes up without turning.
```

In a loaded GLB, move `Worm`, `Left` and `Right` by the same numbers.

### Bottles and cans

One [bottle generator](src/bottle.js) covers beer, wine, spirits and drinks
cans. The base is centred on Y=0, +Y points up and the blank label faces +Z.
The proportions are illustrative estimates from two projects. Allow about
0.3–1 m for close inspection and 1–3 m for a shelf.

```sh
npm run make -- bottle beer.glb
npm run make -- bottle wine.glb '{"shape":"burgundy","glass":"olive","liquid":"red","level":0.8}'
npm run make -- bottle tall-can.glb '{"shape":"can","height":0.165,"detail":"low"}'
npm run make -- bottle triangular-bottle.glb '{"shape":"triangular","radius":0.04428,"glass":"clear","optics":"alpha","liquid":"amber","level":0.78}'
npm run make -- bottle shelf.glb '{"shape":"malt","glass":"clear","closure":"screw","detail":"shelf"}'
```

| Shape | Nominal height in mm, in the same order | Moving parts |
| --- | --- | --- |
| `beer` (default) | 236 | Crimped `Cap` centred 232 mm above the foot |
| `dash` | 138 | Open brass `Dasher` with its pivot at the lip |
| `can` | 116 | `Tab` pivots at the rivet and `Score` at the far edge of the opening |
| `bordeaux`, `burgundy`, `flute`, `champagne` | 300.4, 297.4, 329.4, 326.5 | Lift `Foil` then `Cork` at the lip. The lower `Sleeve` stays in place. |
| [`triangular`](examples/triangular-bottle.glb) | 287.5 | Lift the stopper. The label faces the broad side and one rounded corner points back. |
| `malt`, `square`, `pot`, `apothecary`, `squat`, `round`, `bell` | 288.5, 275.5, 280.5, 228.5, 241.5, 242.5, 292.5 | Lift `Stopper` at the lip with its `Cap` and `Cork` |
| `tall`, `column`, `slim` | 277.4, 299.4, 300.4 | Screw `Cap` pivoting at the lip |

Omit `height` or use null for the shape's nominal size. Selecting a shape
in the studio restores this size. An explicit `height` of 0.09–0.45 metres
includes the closure and scales the whole bottle. A can keeps its 66 mm
body diameter and varies only the straight wall. To open it, rotate
`Tab` about local X by 1.15 radians and `Score` by −1.3 radians.

To set width independently, give `radius` in metres, half the glass width
along X before adding paper. For example, `{ shape: 'malt', height: .28,
radius: .0425 }` makes an 85 mm body. Omit it or use null to keep the
original proportions. `bottleRadius(shape, height, closure)` returns
`{ natural, min, max }` in metres. The range is 75–130% of the shape's
natural radius at that height. Cans have a fixed 33.25 mm radius.
In the studio set height first, since it restores the natural radius.

For rectangular glass use `{ shape: 'square', height: .261, radius: .038,
depth: .054 }`. This glass measures 76 mm along X and 54 mm along Z,
with a total height of 261 mm including the stopper. `depth` measures
the full glass body from front to back in metres. Only `square` accepts
it. Its range is twice the radius range at the chosen height. Omit it
or pass null for equal width and depth. In the studio set height first,
then radius and depth. Changing height restores both proportions.

Only the bottle body and shoulders change with radius or depth. Neck, closure,
wall inset and paper height stay put. A front panel retains its cut length
along the facets. A full wrap always covers the new circumference.

Choose `glass` from amber (default), clear, olive, green or blue. Cans
are opaque aluminium. `liquid` is gold (default), amber, red, straw or clear.
Gold is a lager and amber a whisky, golden at the foot and deeper above. In
amber glass both turn dark brown, as in a full beer bottle. Clear is gin or
water: one sees its surface, and with `optics: 'alpha'` a faint body too.
`level` is the estimated fraction left by volume, from 0 (omit `Liquid`) to
1 (default, filled below the closure). The surface stays level in the
upright model. The tint and meniscus use PBR materials and vertex colours.
Light the glass with an environment and put a background behind it for
transmission. For a single scene pass choose `optics: 'alpha'` for blended
glass without refraction. Shelf glass already uses blending and cans are
opaque. For a phone set `detail` to low (24 sides, against 72 for the
default high). Both settings keep the closure, pivots and paper. For shelves
and fridges with many packages set it to [shelf](#a-shelf-of-bottles).

The table shows what closes each shape by default. Set `closure` to use
another one that fits:

| `closure` | Fits | Above the lip |
| --- | --- | --- |
| `standard` (default) | The closure in the table above | |
| `crown` | `beer` and all wine shapes | 3 mm |
| `screw` | Every bottle but `champagne` | 3.4 mm |
| `stopper` | Every bottle but `dash` | 24.5 mm |
| `cork` | Every bottle but `dash`. Pushed back into an opened bottle. Wine keeps its cut foil as `Sleeve` | 16.5 mm |
| `foil` | `beer`, the still wines, `malt`, `pot`, `round`, `bell` and `slim` | 1.4 mm |
| `wired` | `beer`, `flute` and `champagne` | 25.5 mm |

A pair that cannot fit gives a RangeError that lists what does. In code
`bottleClosures(shape)` returns that list and `bottleHeight(shape, closure)` the
nominal height. The glass stays the same whatever closes it. Leave `height` out to keep its size too.

`bottle` returns `root` and `points`, at every detail and in metres: `top`,
`lip`, `fill` (the surface of the drink, null when empty) and `label` with `low`,
`high` and `sweep`, the angle the paper covers around the front.

Glass bottles also return `held` for [the hand grip](src/grip.js). It follows
the facets at each finger. The hand closes halfway up the paper. Keep
the label facing local +Z when attaching the bottle.

```js
const { root: whisky, held } = bottle({ shape: 'triangular', radius: .04 })
const { root: guest } = human({ hold: 'right', held })
whisky.position.y = -held.at
guest.getObjectByName('rightGrip').add(whisky)
```

Select the `bottle` sync module to supply your own artwork in Three.js.
`Label` has UVs from 0 to 1. U runs left to right with 0.5 at the front
and V runs from the bottom to the top. On beer bottles, dash bottles
and cans the print wraps all the way to a seam at the back. Keep the main design
in the middle third. Other labels cover a front panel. These UVs are
the same in the saved GLB and the live model.

Keep full wraps visible and opaque. The model omits hidden portions of the
wall and drink behind them. Composite transparent ink over an opaque stock
colour before assigning the texture. High detail gives bottle labels a thin
cut edge and a paper grain normal map. Low detail skips the map. A can uses
an aluminium finish on the print area. Reduce its material's `metalness`
for opaque paint.

The live model biases the liquid away from the paper at grazing angles.
glTF does not store this depth setting. In Three.js after loading a GLB,
set `polygonOffset` to true and `polygonOffsetFactor` and `polygonOffsetUnits`
to 1 on the `Liquid` material if present.

```js
import { SRGBColorSpace } from 'three'
import { bottle } from './src/realism-foundry-3d/bottle.js'

const { root } = bottle({ shape: 'malt', glass: 'clear' })
const paper = root.getObjectByName('Label').material
artwork.colorSpace = SRGBColorSpace
artwork.flipY = true
paper.color.set(0xffffff)
paper.map = artwork
paper.needsUpdate = true
scene.add(root)
```

#### A shelf of bottles

`detail: 'shelf'` is the same package as an outer surface only, from the same
profiles. Outline, size, `points` and label UVs match the default model, so a
hand can take a bottle off the shelf and hold the close-up one. It is for about
1.5 m and further. `sides` is 12 (default) or 8 for phones. A square bottle has flat
sides and cut corners at both. Below 1 m the 8 sides show in the lower edge
of the label.

Every part has the same attributes, with its colour in the vertices, so parts
that share a material name merge as they are. Any mixture of bottles and cans
becomes four draws: `Shelf glass`, `Blank paper`, `Shelf metal` and
`Shelf cork and lacquer`. The glass is one surface with the drink baked in up to `points.fill`,
without the transmission pass of the close-up model.

| 100 mixed packages | Triangles | Draws |
| --- | --- | --- |
| `low` | 209,948 | 495, and most again for transmission |
| `shelf`, 12 sides | 39,106 | 4 |
| `shelf`, 8 sides | 26,214 | 4 |

```js
import { Mesh } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bottle } from './src/realism-foundry-3d/bottle.js'

const batches = new Map()
for (const { options, x, y, z } of stock) {
  const { root } = bottle({ ...options, detail: 'shelf', sides: 8 })
  root.position.set(x, y, z)
  root.updateMatrixWorld(true)
  root.traverse(part => {
    if (!part.isMesh) return
    const { name } = part.material
    if (!batches.has(name)) batches.set(name, { material: part.material, parts: [] })
    batches.get(name).parts.push(part.geometry.applyMatrix4(part.matrixWorld))
  })
}
for (const { material, parts } of batches.values()) scene.add(new Mesh(mergeGeometries(parts), material))
```

To print the labels, give `Blank paper` one atlas and move the UVs of each `Label`
into its own cell before merging. Overwrite `geometry.attributes.color` to
tint a cap or a bottle. Use straight RGBA for the glass. Clear bottles reuse their
vertices with a second, reversed set of glass triangles for the far wall.
This keeps four draws and adds one index per original glass index. The liquid
level is baked into the wall and can be hidden behind the label.

### Coffee mug

A turned ceramic body with a round rim, a foot ring, an open cavity and a
handle that blends into the wall. The base centre is at the origin, +Y is up
and the handle points toward +X. All sizes are in metres.

```sh
npm run make -- mug mug.glb '{"glaze":"celadon"}'
npm run make -- mug espresso.glb '{"height":0.06,"radius":0.031,"handle":0.015,"tube":0.005,"attachment":0.033}'
npm run make -- mug cappuccino.glb '{"height":0.06,"radius":0.048,"bowl":1,"wall":0.0035,"handle":0.015,"tube":0.005,"attachment":0.036}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| height | 0.09 | 0.06–0.16 | Base to rim |
| radius | 0.04 | 0.03–0.06 | Outside of the rim |
| taper | 0.0032 | 0–0.012 | How much smaller the base radius is |
| bowl | 0 | 0–1 | From a straight body to a round bowl on a small foot ring |
| wall | 0.004 | 0.002–0.008 | Thickness across the wall |
| floor | 0.004 | 0.002–0.015 | Height of the cavity floor |
| handle | 0.026 | 0.014–0.029 | Radius of the handle's half circle |
| tube | 0.007 | 0.003–0.009 | Half the radial thickness at the grip |
| attachment | 0.0495 | 0.025–0.12 | Height of the middle of the handle |
| glaze, interior | creamware | any finish | Outside with handle, and cavity |
| segments | 96 | 24–256 | Steps around the body. Use a multiple of four for exact width. |

The handle's centre lies 2 mm outside the rim, so the mug reaches
radius + 0.002 + handle + tube from its axis: 75 mm at the defaults.
The grip tapers into two pads that follow the cup wall. Its half-width
along Z is up to 1.34 times `tube`. Slender grips through 4 mm keep a
round middle for the fingers. At 40 segments or fewer the handle uses
32 bends instead of 40.
Some sizes depend on each other. The handle with its blend has to end below the
rim and above the base, and the tube may be at most half the handle radius.
Other combinations stop with an error that says what to change. Below 87 mm in
height, choose a smaller handle too. `minWith` and `maxWith` in
[the catalog](catalog.json) give values that fit at the limits.

With `bowl` the body rounds out from a foot ring, 4 mm high at 1, and the lower
end of the handle bends in to meet it. The foot radius is
(radius − taper) × (1 − 0.46 × bowl), the cavity keeps an even wall and its bottom
becomes one smooth curve. These sizes give everyday cups. Volumes are to 6 mm below the rim.

| Cup | Options besides `bowl` | Volume |
| --- | --- | --- |
| Cappuccino, `bowl` 1 | height 0.06, radius 0.048, wall 0.0035, handle 0.015, tube 0.005, attachment 0.036 | 200 ml |
| Large latte, `bowl` 1 | height 0.07, radius 0.056, handle 0.0185, tube 0.006, attachment 0.041 | 330 ml |
| Espresso, `bowl` 0.8 | height 0.06, radius 0.032, wall 0.003, handle 0.014, tube 0.004, attachment 0.036 | 90 ml |

On mugs, saucers and snack bowls, `porcelain`, `creamware` and `celadon`
have a fired glaze. Light them with a room environment. The wall reflects
at about 0.12 roughness. The glaze thins at the rim (0.20), pools in the
inside turn (0.08) and leaves a dry foot (0.80). On cups it also gathers
just above the foot and around the two handle joints. The stein has the same
gloss over its grey and cobalt body. These are artistic estimates. Tiny
colour and roughness maps and slight changes to the normals travel in the
GLB. No shader or live effect is needed. The maps use the second UV set
on cups and saucers and the first on snack bowls and the stein.

`Body`, `Base` and `Handle`
share one material and `Cavity` has its own, so each can be replaced after
loading. On `Body`, U runs once around from behind the handle and V from base to
rim, ready for a wrapped decoration. Give `Body` its own material first, or the
decoration also lands on the handle.

In an app, select the `mug` module and call the factory.

```js
import { mug } from './src/realism-foundry-3d/mug.js'
scene.add(mug({ glaze: 'celadon' }).root)
```

To fill a cup, ask for the inside radius at the height of the drink, with the same
options. A disc of that radius and the same `segments` meets the wall.

```js
import { mug, mugInside } from './src/realism-foundry-3d/mug.js'
const cup = { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }
const coffee = new Mesh(new CircleGeometry(mugInside(.052, cup), 96).rotateX(-Math.PI / 2), crema)
coffee.position.y = .052
scene.add(mug(cup).root, coffee)
```

### Saucer

A turned ceramic plate with a foot ring, a flat well for the cup, a low step around
it and a shallow curve up to a round rim. The base centre is at the origin and +Y
is up. The plate is 3.6 mm thick. All sizes are in metres.

```sh
npm run make -- saucer saucer.glb '{"well":0.027,"glaze":"celadon"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| radius | 0.075 | 0.05–0.1 | Outside of the rim |
| height | 0.02 | 0.014–0.03 | Table to rim |
| well | 0.0395 | 0.018–0.045 | Radius of the flat middle, at least 25 mm less than the radius |
| glaze | creamware | any finish | The whole plate |
| segments | 96 | 24–256 | Steps around the plate. Use a multiple of four for exact width. |

The default holds the default mug. For another cup, let the well be 2 to 3 mm wider
than the cup's foot radius, which is (radius − taper) × (1 − 0.46 × bowl).

| [Cup](#coffee-mug) | Saucer options |
| --- | --- |
| Cappuccino | well 0.027 |
| Large latte | radius 0.085, height 0.022, well 0.0315 |
| Espresso | radius 0.058, height 0.017, well 0.021 |

The factory returns the height where the cup stands, 7 mm. A saved GLB has the same
number in `userData.stand` on the `Saucer` node. Select the `saucer` module, which
includes the mug.

```js
import { mug } from './src/realism-foundry-3d/mug.js'
import { saucer } from './src/realism-foundry-3d/saucer.js'
const { root, stand } = saucer({ well: .027 })
const cup = mug({ height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }).root
cup.position.y = stand
root.add(cup)
scene.add(root)
```

### Spoon

The teaspoon has a dished bowl, rounded edges and a shallow rib that
fades before the handle tip. Steel reflects the room. Above 24 segments
it uses the shaker’s polished steel maps. Smaller meshes keep the same
base colour and nominal roughness without maps. It lies on
Y=0 on the bottom of its bowl and the tip of its handle, bowl toward -Z and handle
toward +Z. The bowl is 0.24 of the length wide. The bar style keeps an
18 mm wide bowl at all lengths, with a thinner lip and a twisted shaft.

```sh
npm run make -- spoon spoon.glb '{"length":0.1,"finish":"brass"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| style | tea | tea, bar | The bar style rests on the bowl and the counterweight. |
| length | 0.125 for tea, 0.29 for bar | 0.09–0.35 | Tip to tip. 0.1 is a coffee spoon, 0.125 a teaspoon, 0.2 a tablespoon. |
| finish | steel | any finish | Steel, brass and porcelain all work |
| segments | 48 | 16–128 | Steps around a section, and half the rows along it |

On a [saucer](#saucer) it rests on the plate at both ends, beside the cup. With
`rotation.order = 'YXZ'`, place it at x, y, 0 with this pitch about X and roll about Z.
Turn a parent about Y to choose the side. Select the `spoon` module.

| Saucer for | length | x | y | pitch | roll |
| --- | --- | --- | --- | --- | --- |
| Cappuccino | 0.115 | 0.052 | 0.0192 | -0.006 | -0.073 |
| Espresso | 0.095 | 0.038 | 0.0164 | -0.001 | -0.099 |
| Large latte | 0.125 | 0.0595 | 0.021 | -0.0125 | -0.053 |

### Drinks fridge and glass shelf

Select the `storage` module. Both models stand on Y=0 with +Z toward the
user. The origin is at the centre of the base. Sizes are in metres. Use the
saved [fridge](examples/fridge.glb) or [glass shelf](examples/glass-shelf.glb)
for the bar dimensions. These are illustrative fittings for a room view
at about 1–3 m. In high detail the cabinet is veneered: the grain stands on
stiles and sides and lies on rails, top and plinth, under a clear coat. The
picture is part of the GLB. Low detail keeps one plain colour and no pictures.

```sh
npm run make -- fridge open.glb '{"width":0.74,"height":0.8,"shelves":2,"finish":"steel","detail":"low","open":1}'
npm run make -- glassShelf rack.glb '{"width":0.74,"shelves":2,"height":0.4,"finish":"steel","detail":"low"}'
```

| Option | Fridge | Glass shelf |
| --- | --- | --- |
| width | 0.55–1.2, default 0.84 | 0.32–1.2, default 0.95 |
| height | 0.68–1.2, default 0.88 | Up to 0.95, default null for the natural height below |
| shelves | 1–4 including the floor, default 3 | 1–3 including the top, default 1 |
| finish | brass (default) or steel trim | brass (default) or steel trim |
| detail | high (default) or low | high (default) or low |
| open | 0 (shut, default) to 1 (0.7 radians) | — |

The fridge cabinet is 0.65 deep. The two pulls bring the closed depth to
0.759. Their centres sit 0.04 to either side of the centre line. The left
pull is part of `FixedBead` on the stationary `Fixed` panel. The right
pull stays in `Door` as `Handle`, with the frame, gasket and glass.
Rotate `Door` about local Y at the front right corner
`[width / 2, 0, 0.325]`. The dark seals on the 6 mm panes are
`FixedGasket` and `Door/Gasket`. Emissive strips and a shaded enamel
liner suggest the cool light without adding lights to the host scene.
In high detail a cold unit sits on the back wall above the top shelf, with a
fan behind a wire guard, air slots and a lit thermometer at 3.5°. It is flat
enough to leave every place free. `Door/Gasket` has a soft fold between two ribs.

The shelf has a 0.305 deep glass plate over an open lacquered frame with
a front bead (overall depth 0.308). Each `Base` is now 0.012 of glass
in place of the rubber mat. The default `Worktops` frame is 0.054 high,
keeping the contact surface at 0.066. Each additional level adds 0.30
in natural height.
Selecting a new level count in Studio returns to this height. For a custom
height allow at least 0.036 for one thin shelf, 0.246 for two or 0.426
for three. A taller single shelf stands on legs.

Use an environment map for room reflections. Keep the glass material
and RGBA vertex colours together when batching. The face uses alpha
0.17 on the doors, 0.23 on the interior shelves and 0.29 on the rack.
The bevel and green edge use 0.91. Both detail levels use standard glTF
alpha blending without a refraction pass. Check sorting with transparent
stock from the host, especially where transparent meshes overlap.

```js
import { fridge, glassShelf } from './src/realism-foundry-3d/storage.js'
// Include the objects module to place a glass.
import { glass } from './src/realism-foundry-3d/objects.js'

const cooler = fridge({ detail: 'low' })
cooler.door.rotation.y = 0.7
const rack = glassShelf({ shelves: 2 })
const first = rack.places[0]
const cup = glass({ height: 0.14 }).root
cup.position.set(first.x, first.y, first.z)
rack.root.add(cup)
```

Both return `root` and `places`. The same array is in `userData.places`
on the GLB node `Fridge` or `GlassShelf`. Each entry has zero-based
`shelf` (bottom up), `row` (front to back), `column` (left to right)
and local `x`, `y`, `z` at the contact surface. The default fridge has
two rows of 11 places at each of 0.11, 0.37 and 0.58. Place flat bases
directly there. The default glass plate has three rows of nine places. Width changes
the number of columns while keeping the 0.072 bottle pitch or 0.105 glass
pitch. The host chooses items that fit the spacing and clearance, manages
stock and reach, and animates the door.

With the locked Three.js version the default fridge has 5,830 triangles across 16 meshes and the shelf 568
across three. Low detail keeps the same places and reduces those counts
to 1,080 and 88 triangles. Three.js r170 uses more segments at the ends
of each handle, bringing the fridge to 6,630 and 1,208 triangles respectively.

### Lamps

Select the `lamp` module for the [opal pendant](examples/lamp.glb), wall
sconce, pleated counter lamp and votive. Each stands on Y=0 with +Y up.
Measure the pendant from the bottom of its finial and the sconce from the
bottom of its stem. The sconce faces +Z, with the wall at Z = −0.095 m.

```sh
npm run make -- lamp pendant.glb '{"drop":0.45}'
npm run make -- lamp counter.glb '{"style":"table","size":0.8,"finish":"steel","glow":0.65,"colour":"ivory","detail":"low"}'
```

| `style` | Default height (m) | Light Y (m) | Range (m) |
| --- | ---: | ---: | ---: |
| pendant (default) | 0.605 | 0.12 | 5 |
| sconce | 0.560 | 0.36 | 3.5 |
| table | 0.477 | 0.36 | 5 |
| votive | 0.1121 lit | 0.10 | 1.31 |

The proportions come from the bar. The electric light ranges are Lunden
estimates. The votive uses the bar's candle position and range. Set
`size` to 0.5–2 (default 1) to scale the fixture and its range. The pendant
rod's `drop` stays in metres, from 0.04 to 1.5 (default 0.32). Mount the
ceiling plate at `0.285 * size + drop` above the origin. Choose `brass`
(default) or `steel` for `finish`. Set `colour` to `warm` (default), `amber`
or `ivory` and `glow` to 0–1 (default 1). Zero extinguishes the flame.

```js
import { Vector3 } from 'three'
import { lamp } from './src/realism-foundry-3d/lamp.js'

const { root, light, flame } = lamp({ style: 'votive' })
root.position.set(0.92, 1.04, 0.685)
scene.add(root)
const position = root.localToWorld(new Vector3(...light.position))
flame.rotation.z = 0.04
```

The same `light` data survives in `Lamp.userData.light` in the GLB.
It holds the resting `position` in local metres, `range`, numeric sRGB
`colour` and relative `glow`. The app supplies lights, flicker, shadows
and bloom. Turn `Flame` at the wick or swing `Pendant` at the canopy.
For a swinging lamp use the world position of `Opal` as its light centre.

Use an environment to reflect in the metal. Check at about 1 m for the
electric lamps and 0.25 m for the candle. For phones choose `detail: 'low'`
(876–1,656 triangles). The default `high` uses 2,868–4,344 triangles.
The fixtures have three meshes each, and a burning candle one more for its
flame, or two at `high`, where a hotter core burns in a soft veil.

At `high` the glass is brightest where you look straight through it, with the
bulb faintly behind it, and the flame fades at its outline. A small shader
change does that, so a GLB keeps the painted brightness and colours alone.

### Tap tower

Select the `taps` module for one counter-mounted tower. The dimensions come from
the bar model at its own scale. The 214 mm spacing, walnut grips, polished
faucets, ribbed tray and twin glass rinsers stay the same as the column grows.
Use an environment light for the brass and the glazed pulls. The model is
intended for views across a counter (about 1–2 m) and close views around 0.45 m.

```sh
npm run make -- taps tower.glb
npm run make -- taps small.glb '{"count":2,"height":0.5,"finish":"steel","lever":"round","glaze":"green","detail":"low"}'
```

| Option | Default | Choices |
| --- | --- | --- |
| count | 3 | 1–6 taps |
| height | 0.467 m | 0.45–0.65 m to the top of the highest pull at rest |
| finish | brass | brass, steel |
| lever | mixed | mixed (tall in the middle), round, tall |
| glaze | ivory | ivory, green, wine, blue |
| tags | mixed | mixed, none, card, star, clock, barrel, glass |
| detail | high | high, low for phones |

The centre of the column foot sits at the origin, Y up. Guests look from +Z.
The default [tower](examples/taps.glb) measures 0.704 × 0.467 × 0.249 m.
It has 22,836 triangles, brushed brass and 48 sides around each porcelain pull.
The low version has 7,022 triangles and 16 sides on the pulls and bands. It shades the
joints with vertex colours and skips the brush maps. Both versions use raised
rims on the star and barrel and the same curved digit outlines for built-in
signs. A supplied texture replaces the lettering.
Facing the signs, read taps left to right. The factory returns `points` in
that order and the GLB stores them on the `Taps` node in `userData.points`.
Each entry gives three [x, y, z] positions in tower metres. The pivot stays
fixed while the lever turns around X. The knob is the hand position at rest.
The spout is the centre of the open lip on the server's side. On the middle
tap these are [0, 0.247, 0], [0, 0.43, 0] and [0, 0.184, −0.091].

```js
import { taps } from './src/realism-foundry-3d/taps.js'

const { root, points, levers } = taps({ count: 2 }, {
  plate: '7 8',
  labels: ['7', '8'],
  hangers: [[{ shape: 'card', face: 'A' }, { shape: 'star', face: '7' }], []]
})
levers[0].rotation.x = -.3
for (const part of levers[0].children) {
  if (part.name.startsWith('Hanger-')) part.rotation.x = -levers[0].rotation.x
}
```

The optional second argument is for the application. Use short text or a
Three.js texture for the curved `Plate`, each oval `Label-1` and each hanging
`Tag-1-1`. The built-in lettering uses capitals A–Z, ÅÄÖ, digits, spaces,
period, slash, plus and minus. For other lettering supply an sRGB texture
with `flipY = false` and its top at v=0. Allow 320 × 128 for the plate, a
square cropped to an oval for a label and a square clipped to the casting
for a tag. Use up to four tags on each `Lever-1`, with cards first and up
to two castings last. The metal band carries a rigid rail 61 mm in front of
the lever axis. Each `Hanger-1-1` pivots on it with three taut links and an
eyelet. Signs scale to fit side by side. The example above keeps them
vertical during a slow pull towards the server, as in the studio demo.
The GLB stores the rest pose and pivots. Swing and inertia are not simulated.
An empty array on a lever leaves it bare. The host chooses
the signs and handles movement, pouring and the rights to any supplied art.

For a close view of one pour, `tapOutlet({ segments: 40, finish: 'brass' })`
from the same module gives the crossbar and one outlet, without the tower. They
stand where the middle tap of a 0.467 m tower has them. `Crossbar` and `Outlet`
have their own materials. `segments` is the number of sides, 10–128. `tip` is the
centre of the open lip, [0, 0.184, −0.091], and `flow` the way it points; both are
in the root's `userData.points` too. Start the stream at `tip`.

### Espresso machine, grinder and milk jug

A low machine with one or two groups, steam wands, a drip tray, a pressure gauge, a
pilot lamp and a rail for warm cups, and the grinder and the jug that go with it.
Base centre at the origin, +Y up, the barista toward +Z. All sizes are in metres.
Everything is in the `espresso` module.

```sh
npm run make -- espresso machine.glb '{"width":0.32,"groups":1,"style":"plain","panel":"creamware"}'
npm run make -- grinder grinder.glb '{"height":0.32,"body":"enamel"}'
npm run make -- jug jug.glb '{"height":0.11,"radius":0.04}'
npm run make -- bean bean.glb '{"length":0.012,"roast":"medium"}'
```

| Machine | Default | Range | Meaning |
| --- | --- | --- | --- |
| width | 0.44 | 0.28–0.9 | Two groups need 0.4. The depth is always 0.46. |
| height | 0.232 | 0.21–0.32 | Table to the plate where cups warm. The rail adds 24 mm. |
| groups | 2, or 1 under 0.4 wide | 1 or 2 | |
| style | deco | deco, plain | Deco adds a stepped crest and bars on the ends |
| body, panel, trim, grip | steel, ink, brass, ink | any finish | |
| segments | 32 | 12–96 | Steps around the round parts. Under 24 the smallest parts are plain too, which is enough across a room. |

| Grinder and jug | Default | Range |
| --- | --- | --- |
| grinder height | 0.26 | 0.24–0.4 |
| grinder body, trim, metal, hopper | ink, brass, steel, glass | any finish |
| jug height, to the lip | 0.08 | 0.07–0.15, at least twice the radius |
| jug radius | 0.031 | 0.028–0.055 |
| bean length | 0.0105 | 0.006–0.02 |
| bean roast | dark | light, medium, dark. The pale silverskin in the crease is whole on a light roast, and darker and partly gone on a dark one. |
| bean segments | 24 | 8–64. 8 is enough for beans on a drink seen across a table. From 24 it is made for a close look, with pits, silverskin and a smooth outline in 3,360 triangles. |

**Parts that move** have a node of their own: `Portafilter-1`, `Paddle-1` (turn it about
Z), `Wand-1` (swings about its joint), `Needle` (rotation.z from 2.2 at rest to -2.2 at
16 bar) and `Lamp`. `Gauge-glass` is the clear cover in front of the needle. Leave it
out of the shadow casters. The other meshes are one for each finish, so a machine that
stands still can be drawn in few calls.

**Points** say where things go: each group's `handle`, `cup` and `spout`, the `wands`,
`paddles`, the `rack` for cups and the grinder's `handle` and `chute`. The factories
return them, a saved GLB has them in `userData.points`, and `espressoPoints(options)`
gives them without building anything. `portafilter()` makes a loose handle whose
origin is the middle of its basket's rim. The jug returns its `lip` and the radius
`inside(y)` for the milk.

The grinder fork supports the basket when the portafilter is placed at `points.handle`.
The two outlets fit between the arms. The hopper uses one mesh for the visible beans
and a recessed core. Below 24 segments the beans use plain facets and the machine
omits the panel hardware and grain maps.

A **bean** lies along X on its round back with the crease up. Turn it over for the back.
From 24 segments the bean has colour and roughness maps for the silver skin and pores.
Three of them, each turned 120° about Y, garnish an espresso martini.

```js
import { espresso, grinder, jug, portafilter } from './src/realism-foundry-3d/espresso.js'
import { mug } from './src/realism-foundry-3d/mug.js'
const { root, points } = espresso()
const cup = mug({ height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 }).root
cup.position.set(...points.groups[0].cup)
root.add(cup)
scene.add(root)
```

#### Pour an espresso

`pourEspresso(root)` runs a shot: the paddle turns, the first dark drops fall, two thin
streams run from the two outlets of the portafilter into a cup on the tray, the coffee
rises under its crema and grows paler, and the streams thin, let go and end in a few
drops. It works on a machine from `espresso()` and on one loaded from a GLB, wherever it
stands and however it is turned or scaled. Select the `espressoActions` module.

```js
import { espresso } from './src/realism-foundry-3d/espresso.js'
import { pourEspresso } from './src/realism-foundry-3d/espresso-actions.js'

const { root } = espresso()
scene.add(root)
const pour = pourEspresso(root, { group: 2 })
let start = null
pour.sample(0)              // builds the cup and the coffee, for example while loading
button.onclick = () => { start = clock.elapsedTime }                     // run and replay
stopButton.onclick = () => { start = null; pour.reset() }                // stop
// In the render loop:
if (start !== null) pour.sample(clock.elapsedTime - start)
```

`sample(seconds)` shows the shot at that many seconds since its start. The same number
always gives the same picture, so an app can seek, pause or start over. After `duration`
it holds the full cup. `reset()` puts the paddle back and removes and frees everything
that the action made. The next `sample` builds it again.

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| group | 1 | 1 or 2 | Which portafilter. 1 is on the barista's left. Both can run at once. |
| cup | none | your cup's Object3D | Without one the action puts its own espresso cup on the tray. |
| glass, height | espresso, its own | as for a [drink](#drinks), or your options for `mug` | Which cup it is, or which glass |
| fill, colour | 0.8, #2a1108 | as for a drink | How full it gets. The top of the crema stays under the rim. |
| seconds | 7 | 3–40 | How long the streams run in full. A real shot takes about 25. |
| detail | full | full, light | `light` for a phone |
| reducedMotion | false | true, false | Leaves out the waver and the trembling |

**Timing** in seconds, with `seconds` at 7: the paddle is open at 0.35, drops fall from
1.05, the streams run from 1.7, the paddle is back at 8.7, the streams let go at 9.6 and
the last drop falls at 11.2. `duration` is 12.2 and `flow` is `[1.7, 9.6]`, for a sound.
More `seconds` move all that comes after the start of the streams.

**Your own cup** stands upright under the outlets before the first `sample`, in any parent,
with its base centre at its origin and +Y up. Use the point `cup` of the group. It has to
stand still while the action runs. The action hangs the coffee in it, never moves it and
gives it back empty. A cup that is too tall, tilted, full already or beside the streams
gives a RangeError on the first `sample`, and nothing changes. To let the guest keep the
coffee, put the same [drink](#drinks) in the cup afterwards:

```js
import { CUPS, drink } from './src/realism-foundry-3d/drink.js'
import { mug } from './src/realism-foundry-3d/mug.js'

const options = CUPS.espresso, cup = mug(options).root      // or options of your own
cup.position.set(...root.userData.points.groups[0].cup)
root.add(cup)
const pour = pourEspresso(root, { cup, glass: options })
// When the shot is over:
pour.reset()
cup.add(drink({ ...pour.contents, vessel: 'hidden' }).root)
```

`espressoActions(root, options)` lists one pour for each group, as the studio shows them.
Orders, sounds and who may touch the machine stay in your app.

**Coordinates.** Lengths are metres in the machine's own frame, and coffee falls along its
-Y. The streams start at `OUTLETS`, two points 11 mm to each side in the frame of
`Portafilter-1` or `-2`, so they follow a portafilter that you have moved. If you merged
the machine and dropped its nodes, `userData.points` is enough and no paddle turns.

**In a GLB** nothing of this travels: no cup, no coffee and no clip. The streams change
their shape in every frame, which a clip cannot hold. The GLB does carry the points and
the named paddle and portafilter that the action needs, so `pourEspresso(gltf.scene)`
runs there. Call `reset()` before you export.

**Cost.** Six draw calls and 20,000 triangles with its own cup, 8,900 with `light`. The
streams alone are one mesh of 2,280 or 792 triangles, rewritten on the CPU in under a
third of a millisecond. The first `sample` also draws the crema's texture, which takes a few
hundred milliseconds once, so take it while the app loads. The look of the coffee needs WebGLRenderer.

#### Steam

Select **Steam** for a visible jet from the left nozzle or **Steam wands**
to move the hardware. Studio skips the jet with reduced motion. The
`espresso` module also runs it without Studio.

```js
import { espresso, espressoSteam } from './src/realism-foundry-3d/espresso.js'
const machine = espresso().root
scene.add(machine)
const steam = espressoSteam(machine, { wand: 2, light: true })
const start = performance.now()
function frame(now) {
  steam.sample((now - start) / 1000)
  renderer.render(scene, camera)
  if (now - start < 3000) requestAnimationFrame(frame)
  else {
    steam.reset()
    renderer.render(scene, camera)
  }
}
requestAnimationFrame(frame)
```

Choose wand 1 (left, default) or 2 (right), viewed from +Z. Apply machine
and joint transforms before rendering. Time is absolute in seconds from
opening the valve. Each wisp follows the nozzle, spreads, rises along world
+Y and fades over 1.35 seconds. This is a visual approximation without
collision or fluid simulation. One draw uses 38 camera-facing quads, or
22 with `light: true`. Studio uses the lighter version on narrow screens
and at 16 segments or fewer.

Stop sampling and call `reset()` to remove the plume and release its
resources before export or disposal. To replay, restart the clock at zero.
GLB keeps the named wand joints. Pass the reloaded scene to `espressoSteam`
to recreate the runtime shader. The file has no embedded Steam clip.

### Bar stool, tufted banquette and lounge table

Select the `furniture` module. Measurements are in metres, with Y up, the
base centred on the floor and sitters facing +Z. The saved examples use
the bar dimensions for a typical view at 1–3 m. They have no room placement
or occupants.

```sh
npm run make -- stool low-stool.glb '{"height":0.65,"radius":0.175,"upholstery":"green","metal":"steel","detail":"low"}'
npm run make -- banquette booth.glb '{"length":1.8,"bays":3,"compression":1}'
npm run make -- loungeTable side-table.glb '{"height":0.58,"radius":0.32,"metal":"steel"}'
```

| Recipe | Height | Radius | Upholstery |
| --- | --- | --- | --- |
| [stool](examples/stool.glb) | 0.52–0.9, default 0.76 | 0.15–0.26, default 0.188 | oxblood |
| [banquette](examples/banquette.glb) | 0.9–1.3, default 1.13 | — | wine |
| [loungeTable](examples/lounge-table.glb) | 0.5–0.95, default 0.764 | 0.25–0.6, default 0.39 | — |

`upholstery` selects oxblood leather or wine or green velvet. All three
recipes accept `metal` (brass by default or steel) and `detail` (high by
default or low). The low setting omits texture maps and replaces individual
nailheads with a continuous bead. It retains the foot ring, channel tufting,
crown and compression.

High detail is for a close look. Leather folds where it is drawn to the nails,
velvet is dark where it faces you and lighter along its edges, and seats swell
with a cord along the front. Dark wood has the grain of the shared veneer, and
the rim of a table is worn. Low detail is meant for a host that puts its own
finish on the parts.

The stool looks used but looked after. `wear` goes from 0 for factory new to 1,
default 0.5. The seat is polished where people sit and rubbed along its rolled
edge, shoes have left fine scratches on the front of the ring, and the legs
have a few scuffs near the floor. Leather creases, velvet lies flat. Sizes,
contact points and triangles stay the same. The marks are the same on every
stool, so turn stools in a row a little differently. Low detail shows the wear
on seat and ring with vertex colours only.

The stool radius measures the cushion. Individual nailheads extend a
further 0.005. Its `ring` gives the centreline radius, height `y` and tube
radius. Table radius measures the wood, with a further 0.001 metal band.
Use `surface.y` and `surface.radius` to place objects on the flat part of
the top inside the bevel.

The cushion skirt turns under at the top of the plinth (0.4 m) and clears
the raised rear board by 0.5 mm at both detail levels.

The banquette has eight `bays` by default, 1–10 available. A null or omitted
`length` allows 0.59625 per bay, giving 4.77 overall for eight. Changing
the bay count in Studio returns to this pitch. If only length is supplied,
the generator picks the closest count at that pitch that fits. A specified
length and count must allow 0.45–0.9 per bay. Height adjusts the backrest.
Set `compression` from 0 to 1 for an empty to fully loaded centre cushion
(right of centre for an even count).

```js
import { banquette } from './src/realism-foundry-3d/furniture.js'

const { root, seats, setLoads } = banquette({ bays: 3 })
setLoads([{ x: seats[0].seat[0], weight: 1 }, { x: seats[2].seat[0], weight: 0.5 }])
// Read seats after changing loads. Release both cushions when done.
setLoads([])
```

The stool and banquette return `seats` from left to right. Each entry has
a `seat` point and two `feet` points, all local [x, y, z]. Feet rest on the
stool ring or on the floor in front of the bench. The seat height at each
cushion centre drops from 0.526 to 0.502. The pressure profile is constant
within 0.24 of the supplied local X, fading to zero by 0.42. Weights range
from 0 to 1 and the strongest local pressure wins. The host supplies the
positions and timing. `setLoads` updates the named cushion meshes, normals
and seats in place. GLB captures the current shape and contact data on
the root node's `userData` (`seats`, `ring` or `surface`). Use the live
generator for changes over time.

| Default recipe | Meshes | Triangles, high | Triangles, low |
| --- | ---: | ---: | ---: |
| stool | 5 | 15,200 | 1,072 |
| banquette | 11 | 47,736 | 5,492 |
| loungeTable | 3 | 3,840 | 960 |

### Sofa and armchair

An upholstered sofa on turned legs, with loose cushions, sewn edges and a chaise
on either side or none. One seat without a chaise is the
armchair. Select the `sofa` module.

```sh
npm run make -- sofa corner.glb '{"chaise":"left","fabric":"blueGrey"}'
npm run make -- sofa two-seater.glb '{"width":1.9,"chaise":"none","legs":"walnut"}'
npm run make -- sofa chair.glb '{"width":0.89,"chaise":"none","cushion":"tufted","seam":"stitched"}'
```

| Option | Default | Allowed | |
| --- | --- | --- | --- |
| width | 2.82 m | 0.7–3.6 | Over the arms, chaise included |
| depth | 0.89 m | 0.75–1.1 | Of the part with ordinary seats |
| seats | auto | auto, 1–4 | Beside the chaise. Auto fits seats of about 0.9 m. Each needs 0.44 m |
| chaise | right | left, right, none | The sitter's side |
| chaiseWidth, chaiseDepth | 0.9, 1.58 m | 0.7–1.1, 1.2–1.9 | |
| fabric | sage | 13 plain colours | |
| legs | oak | oak, walnut, black | |
| cushion | plain | plain, tufted | Smooth, or sewn in squares of about 20 cm |
| seam | piped | piped, stitched | Raised cord or a fine seam along the cushions and arms |
| detail | high | high, low | Low keeps the upper seam and omits the weave and individual stitches |

The default is 12,332 triangles in two meshes, `Upholstery` and `Legs`. Low has 4,060.
Tufted cushions take it to 25,476 and 10,140, and an armchair to 7,656 and 3,032.
The arms are square blocks that run down to the legs, with a seam along their edges.
The soft dip, pressed sides and corner creases are part of the shape. They stay
in place when someone sits down.

```js
import { sofa } from './src/realism-foundry-3d/sofa.js'
const { root, seats } = sofa({ chaise: 'left' })
```

Everything a host needs follows the options, in metres in the sofa's own space.
`seats` has a `seat` point for everyone, with `feet` on the floor or `legsUp` on
the chaise. `root.userData.surfaces` is where things can lie. `root.userData.footprint`
is what people walk into: `solid` backs and arms, and seats that can be stood on.
A host with its own cloth passes `sofa(options, { cloth, wood })`. The host supplies
the fabric pattern and thread finish. The seam shape remains.

### Writing cabinet

A secretary: a flap that folds down to a desk, a door, four open compartments and
steel legs. It can hold a computer with a wide and an upright screen. Select the
`secretary` module.

```sh
npm run make -- secretary cabinet.glb '{"board":"walnut"}'
npm run make -- secretary office.glb '{"computer":"desktop","flap":1,"door":1}'
```

| Option | Default | Allowed | |
| --- | --- | --- | --- |
| width, height, depth | 1.1, 1.4, 0.45 m | 1.1–1.5, 1.35–1.6, 0.4–0.6 | Without the grips, which reach 28 mm out |
| board | sonoma | sonoma, oak, walnut, white, black | |
| flap, door | 0 | 0–1 | From closed to open |
| computer | none | none, desktop | Screens, keyboard, mouse, tower, speakers, amplifier, headphones |
| power | on | on, off | Screens and lights |
| detail | high | high, low | |

Empty it is 2,908 triangles in 12 meshes. With the computer it is 24,258 in 49, or
5,114 at low detail.

```js
import { openSecretary, secretary } from './src/realism-foundry-3d/secretary.js'
const { root } = secretary({ computer: 'desktop' })
openSecretary(root, { flap: .5 })
```

`openSecretary` turns the flap with its folding arms, and the door. It works on a
loaded GLB too. Behind closed fronts a host can hide `Station` and `Computer`.
`root.userData.surfaces` is where things can lie. The desk is there only while the
flap is fully open. `root.userData.footprint` is the closed cabinet. A host with its
own wood passes `secretary(options, { wood })`.

### Bicycle

A city bicycle with 28-inch wheels. Forward is +X, the chain is on the rider's right at
+Z and the origin lies on the ground halfway between the wheels. Select the `bicycle`
module.

```sh
npm run make -- bicycle bicycle.glb '{"colour":"navy","steer":0.3}'
npm run make -- bicycle basket.glb '{"frame":"step-through","colour":"#7d1f2b","leather":"brown","basket":"basket","stand":"down"}'
```

| Option | Default | Allowed | |
| --- | --- | --- | --- |
| frame | diamond | diamond, step-through, mixte | |
| size | 0.53 m | 0.46–0.6 | Seat tube. The wheelbase follows |
| post | 0.13 m | 0.07–0.22 | How far the saddle stands above the frame |
| bars | swept | swept, flat | |
| colour | green | a name or `#rrggbb` | Names are in the catalog |
| fittings | silver | silver, black | |
| leather | black | black, brown | Saddle and grips |
| mudguards | painted | painted, black, metal, none | |
| rack, chainguard | rack, guard | none | |
| basket | none | none, basket | On the handlebar |
| lights | off | off, on, none | |
| stand | folded | folded, down, none, wheel-rack | Down leans the bicycle about 8° to the left. Wheel-rack shows the holder for the front wheel |
| steer | 0 | −1 to 1 | 40° to the right or left |
| crank | 0 | 0–1 | One turn |
| detail | high | high, low, far | |

| Detail | Triangles | Seen from |
| --- | --- | --- |
| high | about 31,000, wire spokes and every chain link | 0.5 m |
| low | 2,391 | 3 m |
| far | 778 | 15 m |

The wheels, crank, pedals and steering are nodes, also in a saved file:
`RearWheel`, `FrontWheel`, `Crank`, `PedalLeft`, `PedalRight` and `Steering`.

```js
import { bicycle, poseCycle } from './src/realism-foundry-3d/bicycle.js'
const { root, places } = bicycle({ colour: 'navy' })
poseCycle(root, { wheel: -distance/places.wheelRadius, crank: -distance/.78, steer: .2 })
```

Angles are in radians. Rolling forward is negative, and a positive steer turns left.
`places`, also in `userData`, holds the saddle, hands, feet, bell, wheels, wheelbase,
steering axis, footprint and lean, in the bicycle's own space before it leans.
`places.basket` is the room inside the basket.

The bicycle and e-scooter use the same stand motion in generated models
and saved GLBs. For a part interaction, find the `Stand` group above
`Stand-Trim`. Its origin is the hinge and the leg and foot turn together.
Pass the generated root or the loaded scene to `poseCycle`.

```js
const leg = root.getObjectByName('Stand')
if (leg) {
  const { start } = leg.userData
  poseCycle(root, { stand: 0.5 }) // absolute fraction, 0 folded and 1 down
  poseCycle(root, { stand: 1 - start }) // opposite the saved pose
  poseCycle(root, { stand: start }) // reset
}
```

The vehicle leans during the last quarter of the swing. Use
`poseCycle(root, { steer: angle })` to turn a parked vehicle's handlebar.
Steering and moving the stand adjust the frame's pitch, lean and height so
both tyres and the lowered foot meet the ground even at full lock. Put host
placement, rotation and scale on a parent group. `places.lean` describes
the nominal lean with straight wheels. A wheel holder stays flat and keeps
the bicycle upright with its foot off the ground.

When riding upright, supply `wheel` with `steer` as above. The host sets
the road angle and height then, as for fleet instances.
As before, `none` omits the stand and `far` includes only a stand initially
down. Fleets bake the selected pose into the frame draw. Use a single
model for a vehicle whose stand needs to move.

A host that draws many uses one draw for each of paint, trim and spokes:

```js
import { bicycleFleet, cycleTurns, turnCycle } from './src/realism-foundry-3d/bicycle.js'
const { layers, pivots } = bicycleFleet({ detail: 'low', colour: 'white' })
const meshes = layers.map(({ geometry, material }) => {
  turnCycle(material, pivots, { instanced: true })
  return new InstancedMesh(geometry, material, 20)
})
const turns = cycleTurns(meshes) // wheel, crank and steer for each instance
meshes[0].setColorAt(0, new Color(0x1b2a47)) // tints the paint
```

Set `turns.needsUpdate` after writing to it. Without `instanced`, `turnCycle` returns
one uniform for the whole mesh. Give a shadow's depth material the same call. The
attribute `cyclePart` says what each vertex turns with, and `cyclePoint` does the same
sum on the CPU. Options that change the shape need a fleet each. Lit lamps add two draws.

`bicycleRack({ detail })` is the wheel holder alone, with its geometry, for a row of them.
Parking, riding, sound and sharing stay in the host.

### E-scooter

A rental scooter of no particular make, with ten-inch wheels. It has the bicycle's axes,
origin and shared parts. Select the `escooter` module.

```sh
npm run make -- escooter scooter.glb '{"colour":"purple","stem":"black","stand":"down"}'
```

| Option | Default | Allowed | |
| --- | --- | --- | --- |
| grips | 1.1 m | 0.95–1.2 | Ground to grips |
| colour | teal | a name or `#rrggbb` | Names are in the catalog |
| stem | painted | painted, black, silver | Stem, neck and fork. The deck keeps the colour |
| lights | off | off, on, none | |
| display | on | on, off | On is a surface of its own with a picture |
| stand | folded | folded, down, none | Down leans the scooter 9° to the left |
| hatch | 0 | 0–1 | The service hatch on the stem, from closed to open |
| steer | 0 | −1 to 1 | 50° to the right or left |
| detail | high | high, low, far | About 25,000, 620 and 260 triangles |

```js
import { escooter, openHatch, poseCycle, scooterScreen } from './src/realism-foundry-3d/escooter.js'
const { root, places } = escooter({ colour: 'teal' })
poseCycle(root, { wheel: -distance/places.wheelRadius, steer: .1 })
openHatch(root, .5)
const { material } = root.getObjectByName('Steering-Display')
material.emissiveMap.dispose()
material.emissiveMap = scooterScreen({ speed: 18, charge: .6 })
```

The [bicycle stand motion](#bicycle) also works here.
`RearWheel`, `FrontWheel`, `Steering` and `Hatch` are nodes, also in a saved file. Any
texture fits the display: its top is away from the rider. Change it only when the number
changes. `places` holds the deck's standing room, hands, display, hatch, bell, wheels,
steering axis, footprint and lean.

`escooterFleet({ detail: 'low' })` is the same as `bicycleFleet` and is one draw, since
the colour is in the geometry. Use one fleet for each colour. With `display: 'on'` it
has one more layer. Its hatches stay closed, so swap in an `escooter` for the one that is
being serviced.

### Loft bed

Select the `loftBed` sync module. The [clear desk](examples/loft-bed.glb)
starts made. The [furnished preset](examples/loft-bed-furnished.glb) starts
unmade and includes the desktop PC, table lamp, books and headphones. The
origin is at floor level under the centre of the whole footprint. The ladder
is on the left when viewed from +Z. Drawer fronts face +X.

The desktop and shelves share a 2 × 0.34 m print at 1280 × 512 pixels
(384 × 160 at low detail). Each panel uses a section of the print. The ends
use separate strips of curved grain.

```sh
npm run make -- loftBed empty.glb
npm run make -- loftBed study.glb '{"computer":"laptop","headphones":"stand","mattress":0.1}'
npm run make -- loftBed furnished.glb '{"computer":"desktop","lamp":"table","books":"stack","headphones":"stand","bedding":"unmade"}'
```

In Studio, **Edit** either bed. Pick **Duvet cover** (`duvetCover`) and
**Pillowcase** (`pillowcase`) independently. Select the same name for a set.
Both offer `peach` with a checked edge, grey-blue `mist`, green `pineCheck`,
`indigoStripe`, a `marigold` print and `cutLeaves`, large cut-out leaves in navy,
teal, pale blue, grey and sand on white with a plainer reverse. `duskFade` is
dyed from lilac through pink and apricot to grey-blue. Older links keep the peach cover and
mist pillow. **Bedding** still selects only the initial pose. Copy link and
GLB export preserve both fabric choices.

```sh
npm run make -- loftBed green.glb '{"duvetCover":"pineCheck","pillowcase":"pineCheck"}'
npm run make -- loftBed mixed.glb '{"duvetCover":"marigold","pillowcase":"indigoStripe","bedding":"unmade"}'
npm run make -- loftBed leaves.glb '{"duvetCover":"cutLeaves","pillowcase":"cutLeaves"}'
```

For another 2 × 0.9 m bed, sync `bedLinen` alone or use the same file from
`loftBed`. Place the two meshes together at the centre of the mattress top,
with the pillow towards +X. Omit the frame and mattress from this call.

```js
import { bedLinen } from './src/realism-foundry-3d/bedding.js'

const linen = bedLinen({ duvetCover: 'pineCheck', pillowcase: 'indigoStripe', detail: 'low' })
linen.root.position.set(0, 0.52, 0)
scene.add(linen.root)
linen.setBedding('unmade')
```

`beddingFabric({ fabric: 'duskFade', piece: 'cover' })` returns the material alone
for a bed with its own shapes. U runs from the foot to the head and V across.
The last 0.155 of U on a `cover` is the inside. Use `piece: 'case'` for a pillow.

All four desk choices default to `none`. Use any combination. The desktop
setup includes a curved monitor, tower, keyboard and mouse. The screen is a
static generated image. Power, USB and LED fittings stay on the furniture.

High detail is for a close look: a filled duvet and pillow, a corded mattress,
welds, screws and plastic caps on the frame, and powder coat on the steel. The
monitor and the laptop have a lead that hangs behind the worktop and ends in
the power strip. It is a mesh named `Cable` in the same group, and `loftDesk`
leaves it out, since it takes no room on the desk. A clear bed is 45,818
triangles and a furnished one 69,798. Low detail is 5,658 and 9,938.

The [product listing](https://cdon.se/produkt/loftsang-90x200-cm-med-skrivbord-hyllor-4-lador-usb-type-c-led-stege-svart-ab2848a7768751c8/) and [drawing](https://cdn.cdon.com/media-dynamic/images/product/cloud/store/BedBedFrameAccessories/000/212/219/770/212219770-376319005-11450-3-xtra.jpg?cache=134190932682527415&imWidth=600)
give the frame including storage as 2.275 × 0.95 × 1.80 m, a 2.00 × 0.90 m
sleeping area and a recommended mattress thickness of 0.10–0.15 m
(`mattress` defaults to 0.12). The model uses a 1.94 × 0.30 m worktop at
0.73 m. Estimates include the deck height (1.465 m), tube sections, fittings,
textiles, accessory dimensions and finishes. Designed for room views at
1–4 m and closer inspection of the desk.

```js
import { loftBed, loftDesk, setBedding } from './src/realism-foundry-3d/loft-bed.js'

const { root, items } = loftBed({ computer: 'desktop', books: 'stack' })
setBedding(root, 'unmade')
items.getObjectByName('Books').removeFromParent()
const { desktop, occupied, surfaces } = loftDesk(root)
setBedding(root, 'made')
```

The same functions accept a loaded GLB scene. Keep the named `LoftBed`
group and the `Desktop`, `Power` and `DeskItems` nodes. Call `loftDesk` after
moving, hiding or removing any accessory. It reads the top face, subtracts
the projected bounds of each visible item (including the open laptop lid)
and the socket strip, and writes `desktop` and `surfaces` to
`LoftBed.userData`. The latter contains disjoint free rectangles
`{ x0, x1, z0, z1, y }` in local metres for Lunden. Transform the aim point
with `bed.worldToLocal(point)`, fit the whole footprint in a free rectangle
and attach the item at the rectangle's Y. Translate or turn the parent with
its contents. Keep pickup, collision policy, interactions and saves in the host.

The `Duvet` mesh stores `userData.berth = 0` and a single `Rumple` morph.
Weight 0 is made, 1 unmade. The selected weight survives export. Studio's
**Make / unmake bed** demonstration interpolates that weight and resets it
on stop. The file carries no animation clip. The bedding rests on its supports,
so it has no separate hanging-cloth simulation.

For Lunden's existing BedCare controller, start from the made shape and tag
only the duvet before merging furniture. For example, with Three.js as `THREE`, use the following adapter.

```js
const bed = root.getObjectByName('LoftBed')
setBedding(bed, 'made')
bed.userData.bedCareCount = 1
const duvet = bed.getObjectByName('Duvet')
const mask = new Uint8Array(duvet.geometry.attributes.position.count).fill(1)
duvet.geometry.setAttribute('bedCare', new THREE.BufferAttribute(mask, 1))
```

Give unmarked vertices zero if merging. Choose one deformation driver.
Either leave the morph at zero for BedCare's vertex edits or keep the duvet
separate and have the host preview drive `duvet.morphTargetInfluences[0]`
directly. The latter preserves Foundry's folds and both endpoints.

| Preset | Meshes | Triangles, high | Triangles, low | Saved bytes, high |
| --- | ---: | ---: | ---: | ---: |
| Clear desk | 12 | 20,158 | 5,658 | 1,025,708 |
| Furnished | 35 | 29,998 | 9,938 | 1,431,192 |

The new prints add no meshes or triangles. With the locked exporter the
high-detail clear bed uses 1,042,124 bytes for a pine check set or 1,046,924
bytes for the marigold cover with an indigo stripe case. The low setting
reduces resolution for the new prints and omits woven normal maps.

### Oktoberfest

Open a model from Oktoberfest in the studio or sync the `oktoberfest` module. The saved
[lidded stein](examples/stein.glb) rests at its foot and stands 205 mm high. To open it, rotate
`root.getObjectByName('Lid').rotation.z` from zero towards −1 radian.

- **piece** selects `stein` (default), `hops` with leaves and cone
  clusters, `arch` with five gathered swags, `banner` with a wooden rod and
  swallowtail, or `bunting` with two swags per 1.2 m.
- For hanging hearts, use the shared `snacks({food:"heart", word:"Prost"})` recipe. Its 200 mm heart takes up to 12 characters. Choose a blue, red or green ribbon.
- **size** scales from 0.5 to 2, default 1. **colour** changes the accent
  from `original` to `wine`, `gold` or `pine`. **seed** (0–65535, default
  4791) varies hop growth. **detail** defaults to `high`. Choose `low`
  for a phone. Pieces face +Z and sit on Y = 0 by default.

```sh
npm run make -- oktoberfest stein.glb '{"colour":"wine"}'
npm run make -- oktoberfest flag.glb '{"piece":"banner","detail":"low"}'
```

The diamonds sit in the stoneware wall. A pewter strap round the handle (`Strap`) stays still as
the lid and its thumb lift (`Lid`) turn in the five-ring hinge. They share one material. The stein
uses three meshes, `Glaze`, `Lid` and `Strap`, and 6,604 triangles at high detail or 1,100 at low detail.

Hop leaves have a long middle lobe and broad, finely toothed side lobes, and hang by
the notch at the stalk. The default garland uses one mesh with 9,372 triangles at high
detail and 1,944 at low detail. Each cluster carries four cones at high detail and three at low.
The parts below keep their own counts and spacing for mounts in a room.

JavaScript callers can supply **points** for hops or bunting, in metres
in the parent's frame. Use 2–65 points at least 5 mm apart, up to 12 m
of chords. The supports stay in place when size changes. The first
point is the Support pivot. Run fabric across a span with room to drop.

```js
import { oktoberfest } from './src/realism-foundry-3d/oktoberfest.js'

const { root } = oktoberfest({
  piece: 'hops', seed: 54, points: [[0, 2, 0], [.6, 1.85, 0], [1.2, 2, 0]]
})
```

For a room, import `oktoberfestParts` from the same module. Supply a batch
with double-sided `cloth` and `foliage` materials, a seeded `random()` in
[0, 1) and `place(geometry, material, color)` to take ownership of each
part. Use vertex colours to merge by material. Detail defaults to `low`
when `decor.compact` is true and `high` otherwise. Both can share one batch.

```js
import { Matrix4 } from 'three'
import { oktoberfestParts } from './src/realism-foundry-3d/oktoberfest.js'

const green = oktoberfestParts(decor)
const far = oktoberfestParts(decor, { detail: 'low' })
const cloth = green.arch([0, 2, 0])
green.leafAt(cloth(.5, 0), 0, .6, .085)
green.tail([.63, 2, 0], { half: .056, drop: .23 })

const frame = new Matrix4().makeRotationY(.2).setPosition(1, 1, .4)
green.stem([[-.3, .2, 0], [0, .23, .04], [.3, .2, 0]], frame)
green.cluster([0, .23, .04], 0, 2, .046, frame)
far.garland([[1, 2, 0], [1, 1.84, .46], [1, 2, .92]], -Math.PI / 2,
  { leaf: .085, every: .06, clusters: [.2, .5, .8], cones: 3, cone: .056 })
green.dispose()
far.dispose()
```

- `arch(centre)` mounts a 700 mm radius arch and returns its surface
  `(u, v) => Vector3`. Sample inside to outside with u and right to left
  with v, both 0–1. Ties are at multiples of 0.2 along v. Use
  `archCloth(u, v)` for the same surface about the origin. `tail(top)`
  hangs a pleated end from its top centre. The example uses its defaults.
  The two tips extend 35 mm below the middle of the cut.
- `stem(points, frame)` follows the transformed path with a 3 mm radius.
  `leafAt(point, yaw, roll, length, frame)` and
  `cluster(point, yaw, count, length, frame)` transform the whole part.
  Omit the Matrix4 frame for room coordinates. Use metres, radians and
  arrays or Vector3 points. Yaw turns +Z towards +X. Roll turns a leaf
  away from straight down. Length is nominal, with seeded variation.
- `garland(points, yaw, options)` uses the same path limits as hops.
  Default yaw is zero, leaf length 75 mm and leaf spacing (`every`) 50 mm
  with a 5 mm minimum. Set `clusters` to fractions of arc length (0–1),
  `[]` for none, or omit for one group per roughly 400 mm. Each group
  defaults to three 50 mm cones. Both cone counts accept 1–32.
- `dispose()` frees the templates. The batch keeps its parts. For direct
  geometry access use `hopLeaf(compact)`, `hopCone(compact)` (bracts and
  core), `lozenges(surface, across, down, facing, split)` (blue and white)
  or `strand(points, radiusAt, segments, sides, closed = false)`.
  Use Vector3 for facing and strand points, a radius function of 0–1,
  and `compact = true` for low detail. Dispose these geometries yourself.

### New Year decorations

Choose **New Year decorations** in Studio or sync the `newYear` module.
The saved [New Year balloons](examples/balloons.glb) are the default cluster,
14 meshes and 552,216 bytes. All measurements use metres with +Y up, the
still bounding box centred on the floor and the viewer on +Z. Designed for
a bar seen from about 1–3 m. The foil and metallic balloons need reflections.

```sh
npm run make -- newYear balloons.glb
npm run make -- newYear sign.glb '{"piece":"letters","text":"GOTT NYTT ÅR!","colour":"midnight"}'
npm run make -- newYear party.glb '{"piece":"bouquet","count":8,"detail":"low"}'
```

| piece | Dimensions at default settings | Triangles high / low |
| --- | --- | --- |
| cluster | 406 mm across with two curling tails | 20,318 / 1,192 |
| bouquet | 1.76 m tall including ties | 19,524 / 1,640 |
| letters | 165 mm letters on two 1.48 m cables | 5,804 / 3,228 |
| streamers | 11 mm wide foil, 300–540 mm drops | 11,384 / 268 |
| confetti | 96 pieces of 9 × 6 mm foil over 440 × 280 mm | 192 / 192 |
| fireworks | 2.76 m across at rest, including glow | 4,320 / 1,440 |

Use `count` 1–10 (default 6) for balloons, streamers or bursts and `scatter`
12–240 for confetti. Below 96 pieces the scatter area scales with the count, keeping the foil size and density constant. Set `size` to a scale from 0.5 to 2, `seed` to an
integer 0–65535 (571 by default) and `colour` to original, gold, rose or
midnight. Choose low detail for phones. Confetti already uses two triangles
per piece. Lettering accepts up to 48 characters including line breaks.
It uses the bar's cut plates for HAPPY NEW YEAR and the chalkboard alphabet
for other Latin capitals, accents, numbers and signs. Check the preview for
unsupported characters, which the chalk hand omits.

```js
import { newYear } from './src/realism-foundry-3d/new-year.js'

const { root, setTime } = newYear({ piece: 'fireworks', detail: 'low' })
scene.add(root)
setTime(1.45) // elapsed seconds from the app
setTime(null) // restore the still
```

For letters and fireworks, call `setTime` with nonnegative elapsed seconds
on each frame. Leave it untouched for reduced motion. The Studio demo resets
before export. GLBs capture the still, with alpha blending for glow. Live
Three.js adds the glow against the sky. The rockets rise from below the
still frame, so place it above the skyline. Named Balloon and Streamer
groups pivot at the tie, Letter groups at the cable and Burst meshes at the
explosion centre. The host chooses the time, placement, toast and sound.

#### Mount the parts in a host's own scene

A host with its own batches takes the parts apart instead. `newYearParts`
in [new-year.js](src/new-year.js) draws into an object with `place(geometry,
material, colour, shade)`, `ribbon(points, colour, width, turns)`, `random()`,
`compact`, `root`, the materials `tinsel`, `latex` and `mirror`, and the colours
`foil` and `colors`. `newYearColours` has the usual `foil` and `balloons`.
Positions are vectors in the host's metres.

- `balloonCluster(host, at, out, size, count, kind)` fans out along `out` from
  a knot at `at`. `balloonBouquet(host, count, kind, frame)` floats 1.04–1.62 m
  above its knot. The matrix `frame` puts that at a post, +X along the
  window and +Z into the room. `balloon(host, { at, r, mouth }, kind)` draws
  one and returns where its ribbon is tied.
- `streamer(host, top, length, colour, drift, width)` hangs one curl.
  `confetti(host, x0, x1, y, z0, z1, count)` scatters over a level surface.
- An optional `piece(name, index, pivot)` hears of each finished balloon and streamer.

`neonGlyph(char, compact)` in [neon.js](src/neon.js) is one letter, a unit high,
for a sign that the host merges and lights: `width`, the cut `plate` if it has
one, and `tubes` with `glass`, `path`, `holders` and `channel`. Pass the
paths to `haloMap(size, paths, width)` for the glow, on a card 2.3 × 2.1 units
round the middle of the letter. Keep the plate or channel with the dark hardware.
It carries the sockets at the ends of the glass, also at low detail.

#### Fireworks in a painted sky

[firework-sky.js](src/firework-sky.js) draws the same bursts as light in the
host's own fragment shader, so a skyline can hide them and water can mirror
them. The host decides when and where they burst.

```js
import { fireworkGlsl, fireworkUniforms, setBurst } from './src/realism-foundry-3d/firework-sky.js'

const show = fireworkUniforms(5)
Object.assign(sky.uniforms, show)
sky.fragmentShader = sky.fragmentShader.replace('void main() {', `${fireworkGlsl({ slots: 5, shells: 2, detail: 'low' })}
  void main() {`).replace('// sky light', `
  float px = max(length(dFdx(p)), length(dFdy(p)));
  for (int i = 0; i < 5; i++) { if (i >= fwLive) break; color += firework(p, px, i); }`)
// Each frame. The age is negative while the rocket climbs for `rise` seconds.
setBurst(show, 0, { kind: 'willow', x: 2, y: 1.4, radius: .4, rise: 1.2, lean: .03, tint: [1, .43, .08], seed: 5 }, time - burstsAt)
show.fwLive.value = 1
```

`p`, `x`, `y` and `radius` are in the sky's own metres. `shells` is 2 to 6,
default 4. Give `climb`, how far below its burst a rocket starts, and
`near`, the largest radius, if they are not 0.85 and 0.42 m. Skip a burst
beyond `BURST_REACH` times its radius. `flareGlsl(slots)` alone gives
`fwFlare(age)`, the light a burst throws on its surroundings. `KINDS`,
`PALETTE` (linear RGB) and `PAIRS` in [fireworks.js](src/fireworks.js) are the
types and colours. Keep at least a third of a second between bursts, so that
no more than three flash in a second, and hold the sky still for reduced motion.

### Spring and summer decorations

Choose **Spring and summer decorations** in the studio or sync the `summer`
module. The default [Midsummer maypole](examples/maypole.glb) is the
table ornament from the bar. Sizes are estimates from the host geometry.
At a table distance of about 0.6 m the individual petals, forked twigs and
lantern ribs should be visible. The 1.2 m strands are intended for a wider view.

```sh
npm run make -- summer maypole.glb
npm run make -- summer eggshell.glb '{"piece":"egg","colour":"blue","size":1.5}'
npm run make -- summer flags.glb '{"piece":"flags","sag":0.12,"detail":"low"}'
```

All pieces use metres, +Y up, with the front toward +Z. Freestanding
pieces place the centre of the foot at the origin. Hanging ornaments and
strands sit above Y=0 with their bounds centred across X and Z.
`size` scales the model uniformly from 0.5 to 2. `seed` (0–65535,
default 571) controls the pattern of surface wear, the sprays and the flag
ripples. The default `colour` is `original`. Gold, green, blue, orange and
lilac use lower-case names. They change the paint, paper, ribbons or
flowers by piece and shift the order of the multicoloured feathers.
The Swedish flag uses a 16 by 10 field and a two-unit cross.

| Piece | Default reference | Triangles high / low |
| --- | --- | ---: |
| egg | 42 mm painted shell | 1,872 / 198 |
| hangingEgg | 100 mm thread | 1,884 / 210 |
| twigs | 132 mm vase with dyed feathers | 30,540 / 2,748 |
| daffodils | 108 mm pot diameter | 9,072 / 1,010 |
| wreath | 150 mm ring radius with ribbon tails | 16,308 / 1,466 |
| maypole | 345 mm nominal pole height | 30,596 / 3,672 |
| lantern | 105 mm paper radius | 1,360 / 600 |
| moon | Same radius with painted face | 1,892 / 844 |
| dill | 75 mm stem rise plus seed head | 4,106 / 162 |
| garland | Pleated paper with 28 mm outer radius | 3,080 / 1,056 |
| flag | 500 mm staff and 230 mm flag | 332 / 228 |
| flags | Nine 98 mm flags at default sag | 636 / 388 |

The saved high-detail maypole uses nine meshes and 1,280,868 bytes.
Its leaves are bound all round the pole, the bar and the rings at both levels,
and so are the wreath's round its ring.
High-detail leaves here and on the hop garland have a pale reverse and
a two-texel transmission mask. Stems stay opaque in the same mesh.
Summer petals also have a pale reverse and transmit light. Birch and
daffodil leaves use a second UV set for branching or parallel veins.
The dyed feathers are short and broad with a split end. Their texture
cuts away the frayed edge and the loose down at the foot. All maps are
procedural. Renderers supporting transmission may need a separate scene pass.
Low detail uses one double-sided skin without transmission.
Dill uses the same seed head as the crayfish plate.

Every detail level aligns the painted egg bands with the shell rings.
The light ones crowd their few rings at the ends, so the egg stays round there.
The wreath keeps its tail pivots on the ring. Its bounds are centred, so
the pivots move a few millimetres when the leaves change.

Low detail reduces tessellation, flower and leaf counts and omits fabric
sheen. Lit paper uses a baked colour gradient and emissive material. Hosts
supply any scene lights, motion and calendar decisions. Turn the groups
`Left-ring`, `Right-ring`, `Tail-1`, `Tail-2`, `Cord` or `Thread` at their
attachments. Each flag mesh pivots at its own upper hoist corner, starting
with `Flag-1`.

`flags` and `garland` accept `sag` from 0 to 0.25 m before scaling
(default 0.1 m). In JavaScript, pass `points` to replace the entire curve,
including sag. Use 2–65 XYZ triples or Three.js vectors at least 5 mm
apart along a path of at most 12 m. The supports keep their given positions
in metres, including elevation, and only the ornaments scale. Use smooth
paths without reversals. The paper and the flags follow the local tangent.

```js
import { summer } from './src/realism-foundry-3d/summer.js'

const { root } = summer({
  piece: 'flags',
  points: [[-0.8, 2.1, 0], [0, 1.96, 0.12], [0.8, 2.1, 0]],
  texture: myFlagTexture,
})
```

`texture` is an optional caller-owned Three.js texture for `flag` or
`flags`. It covers the whole cloth in place of the cross and palette.
Use an authorized local image with the hoist on the left. The host sets
the colour space and retains ownership of the texture. Neither custom
paths nor texture objects travel in studio links.

#### Drawing into a room batch

For a renderer that batches by finish, import `summerParts` from the same
module. These low-level functions draw directly in metres, with no change of
origin. Call them with trusted dimensions and Three.js vectors. The room
owns the geometry passed to `place`, including disposal.

```js
summerParts.easterTwigs(room, vaseFoot)
summerParts.hangingEgg(room, support, 0.6, 2, 1)
summerParts.flagString(room, path, 5, 0.10, right)
summerParts.paperGarland(room, path, 0.026, 3, 1.25)
summerParts.paperLantern(room, 0, centre, 0.105, ceilingY, 2)
```

The egg takes thread length, scale and paint index. For a room full of eggs
set `room.eggDetail` to `'room'` for 14 sides on desktop and 9 on phones.
The paint boundaries stay in place. Pass a unit fly direction as the final
argument of `tableFlag(room, side, x, y, z, height, fly)` to turn a flag
along a wall. Its foot is at (side × x, y, z). Flag strings take count, width
and a unit direction toward the fly. Paper takes radius, starting colour
index (0–4) and pleat spacing multiplier. Lanterns take side (0 faces +Z,
±1 faces ∓X), centre, radius, hook height and colour index (red, gold,
green, blue, orange or lilac, starting at zero).

Supply `compact`, `random()`, finish handles and the drawing methods used by
the chosen piece. See `SummerDecor` in [summer.js](src/summer.js) for the
signatures of `stem` and `suspend`, and [decor.js](src/decor.js) for
`place` and `ribbon`. A static batch can call the build callback of
`suspend(name, pivot, build)` immediately. With no separate `flag` material,
flags use `foliage`, the optional sRGB pair `flagColours` and a null tint
to keep the geometry's vertex colours. Dill also uses a null tint.
Omit `lightPaper` to control brightness
in the room. Printed faces default to the same finish as the lit paper.

### Winter decorations

Select the `winter` sync module. It includes the same flame as the votive lamp.
See [Cloth motion](#cloth-motion) to animate the ends of a bow or wreath ribbon.
All pieces stand on Y=0, face +Z and use metres. The tree stands over the
centre of its foot. Hanging pieces start at the centre of their lower bounds.
The dimensions below are visual estimates for room views at 1–4 m and closer
inspection of an ornament. They are not measurements of products.

| `piece` | At `size: 1` |
| --- | --- |
| `tree` | 2.22 m to the tip of the star, brass pot and three gifts on felt |
| `wreath` | Fir and lights around a 260 mm ring, satin bow at the foot |
| `garland`, `lights` | One to four 1.2 m bays, two by default, with 70 mm of sag per bay |
| `bow`, `bauble` | 44 mm satin ribbon tied 227 mm across the loops, with notched tails, or a 70 mm ball with a fluted cap and hook |
| `paperStar` | Eight folds across 260 mm, ready for a hanging wire |
| `candlestick` | Four wax candles on a 236 mm brass tray with star moss and lingonberries. At `low` the moss is a plain cushion |
| `bridge` | Seven lights on a stepped 350 mm painted wood base |

```sh
npm run make -- winter wreath.glb '{"piece":"wreath"}'
npm run make -- winter spruce.glb '{"seed":120,"size":0.8,"finish":"satin","detail":"low"}'
npm run make -- winter strand.glb '{"piece":"garland","bays":3,"sag":0.13,"ribbon":"gold"}'
npm run make -- winter tray.glb '{"piece":"candlestick","lit":2,"lights":"steady"}'
```

`size` scales all lengths by 0.5–2. `seed` (0–65535, default 571) controls
the sprays, ornament mix and light phases. Pick red, gold or green for
`ribbon`, and mixed, mirror, satin or glitter for `finish`. Provide a scene
environment for metal reflections. Use `detail: "low"` on a phone to reduce
sprays and facets and skip tinsel and cloth sheen. Tree, wreath and garland GLBs use
`EXT_mesh_gpu_instancing` for the individually tinted sprays.
Keep alpha testing enabled for the needle rows and punched paper. The back
of each row is lighter green. The points of the paper star have a warm
diffuser under the folds. No room light or shadow is baked into the model.
High detail adds folds to the bow and a recessed wax rim. Wax uses
`KHR_materials_transmission` and `KHR_materials_volume` for translucency.

For a custom run, supply `points` as a second argument to the live factory.
Each pair of adjacent supports forms a bay in place of the `bays` option.
Give 2–65 triples or Three.js vectors in metres, at least 5 mm apart, up
to 12 m total before scaling. Each bay dips by `sag` (0–0.25 m) at its
midpoint. The returned `anchors` include centring and scaling. The same
local coordinates survive export as triples in `root.userData.supports`.

```js
import { winter } from './src/realism-foundry-3d/winter.js'

const points = [[0, 0, 0], [1.2, 0.1, 0], [2, 0.1, -0.5]]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const { root, anchors, twinkle } = winter(
  { piece: 'garland', sag: 0.08 },
  { points, reducedMotion: reduced.matches }
)
root.position.set(0, 2, 0).sub(anchors[0])
scene.add(root)
twinkle(elapsedSeconds, reduced.matches, 0.8)
```

Call `twinkle(seconds, reducedMotion, level)` with absolute seconds from the
host's animation loop. The motion argument defaults to the construction
preference and the level to 1. Pass level 0 or reduced motion to darken the
lights and hide flames. Call once on a preference change even if the loop
is paused. `twinkle(0, false)` restores the starting frame. Choose
`lights: "steady"` for constant emission or `"off"` to keep it dark.
The default is `"twinkle"`. On the tray, `lit` selects 0–4 successively
shorter candles from the left. Each flame pivots at its wick.

Studio starts with a still frame. Select a Twinkle or Candle flicker demo
on a generated piece to preview its motion. Reduced motion turns these
lights off and hides the flames.
GLBs store the exported instant. The host supplies any room lights, bloom,
dates and mounting locations.

#### Composing winter decorations in a room

Use `winterParts()` from the same sync module to batch multiple pieces at
their original coordinates. Give the same `seed`, `detail`, `ribbon`, `finish`
and `lights` as for `winter()`. Add `reducedMotion` here too. All coordinates
are local to the returned group, in metres. Call `build()` once when done.

```js
import { winterParts } from './src/realism-foundry-3d/winter.js'

const room = winterParts({
  detail: 'low', lightTrees: true, garlandSprigs: false, externalLights: true
})
const arch = [[-0.8, 1.4, 0], [-0.8, 2, 0], [0, 2.8, 0], [0.8, 2, 0], [0.8, 1.4, 0]]
room.garland(arch)
room.ribbon(arch, 0x9e1022, 0.014, 12, 0.02)
room.string(arch.map(([x, y, z]) => [x, y, z + 0.07]), 0.045)
room.place('bow', [0, 2.8, 0.08])
room.place('bridge', [2, 1.1, 0], { yaw: -Math.PI / 2 })
room.place('tree', [-2, 0, 0])
const { root, bulbs, wicks, twinkle } = room.build()
scene.add(root)
```

- `place(piece, point, { yaw, size, lit })` rotates about +Y in radians,
  with defaults 0, 1 and 4. The point marks the base of a tree, candlestick
  or bridge, the centre of a paperStar, wreath or bauble, or the knot of a bow.
- `swag(supports, sag = 0.07, piece = 'garland')` hangs a complete garland
  or `'lights'` between supports. To follow an exact arch instead, use the
  path methods below. Both accept the same point formats and limits as
  `winter()`. The returned `anchors` and `root.userData.supports` record
  placements and path points in call order, including repeated runs.
- `garland(path, tinsel, fullness = 1, spacing = 1)` adds fir unless given
  an array of tinsel colours. Fullness multiplies needle length and spacing
  multiplies the sampling distance (minimum multiplier 0.1).
- `ribbon(path, colour, width = 0.016, turns = 0, radius = 0, tail = false)`
  follows the path. A `radius` winds it round the path at that distance, in
  its full width across the way it runs. Set `tail` for [cloth motion](#cloth-motion) on an open,
  unwound end. Import `ribbonSections(path, width, turns, radius, step)` for
  pairs of edge vectors to animate separately. Use steps of 0.024 m on low
  detail and 0.009 m on high, with a minimum of 0.001 m.
- `pineCone(x, y, z, size = 0.02)` and `ball(x, y, z, radius = 0.035, colour)`
  take centre coordinates. Colours are sRGB hex numbers.
- `string(path, step = 0.07, omitEnd = false, sockets = false)` adds wire
  and returns the bulb positions on this run. Use at least 0.005 m between
  samples. Omit the last bulb when joining runs.

With `externalLights: true`, the builder leaves out bulb and flame meshes.
Use `bulbs` as lamp centres and `wicks` as flame pivots for your own instances.
The host must dim or hide those instances for reduced motion. Call `twinkle`
as above to control the remaining star emissions. Without this option,
the builder supplies and controls the bulbs and flames.

For room views, `lightTrees: true` uses four triangles per shoot and
keeps the same branch tips. `garlandSprigs: false` omits extra sprays on
garlands and wreaths. Both changes are opt-in. The [room check](ci/winter-room.js)
includes two trees, five bays, one arch, four wreaths, six paper stars, four
bridges, a candle tray, bows and ornaments. It counts every instance, including
the host's bulbs and flames, and excludes the room itself.

| Detail | Default foliage | Both options | Bulbs | Flames |
| --- | ---: | ---: | ---: | ---: |
| Low | 76,650 triangles | 58,130 triangles | 304 | 32 |
| High | 464,930 triangles | 364,598 triangles | 465 | 32 |

Run `node --test test/winter-parts.test.js` to check the 72,000-triangle
phone allowance, placement and GLB round trip. Different layouts, seeds
and host light geometry change the count.

### Horn gramophone

A wind-up table gramophone: a moulded case with raised panels and brass columns, a
fluted horn with a rolled lip, a record on a platter, a jointed tone arm with a
sound box and needle, and a crank. The base centre is at the origin, +Y is up, the
horn faces +Z and the crank is on +X. The case is 34 × 30 cm and the whole is 81 cm tall.

```sh
npm run make -- gramophone parlour.glb '{"wood":"walnut","horn":"enamel","label":"celadon","turn":10}'
npm run make -- gramophone phone.glb '{"segments":24,"detail":"light"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| bell | 0.208 | 0.14–0.24 | Radius of the horn's mouth |
| flutes | 10 | integer 6–14 | Petals around the horn |
| turn | -18 | integer -90–90 | Degrees the horn is turned from straight ahead, positive toward the crank |
| track | 0.35 | 0–1 | Needle position, from the run-in groove (0) to the last (1) |
| lift | 0 | 0–1 | From the needle in the groove (0) to 33 mm above it (1) |
| wood | mahogany | any finish | The case. Mahogany and walnut have grain |
| horn | gilt | any finish | The fluted bell |
| metal | brass | any finish | Trim, column, arm, platter, neck and crank |
| label | enamel | any finish | Ground colour of the printed label |
| segments | 96 | integer 24–256 | Steps around the record. Sets all other detail too |
| detail | full | full, light | Light has the same parts, joints and sizes for a view from 2–3 m or a phone |

| Segments | Triangles | GLB |
| --- | --- | --- |
| 24, light: a phone | 2,900 | 0.11 MB |
| 40, light: across a room | 4,700 | 0.14 MB |
| 24 | 14,700 | 0.38 MB |
| 48 | 31,800 | 0.76 MB |
| 64, the saved example | 48,100 | 1.1 MB |
| 96 | 87,300 | 2.0 MB |

It draws 16 meshes at every setting. The wood grain gets softer with fewer segments,
so that it never breaks up into noise. The light version has plain polished wood, simpler
mouldings and a label with fewer lines. It leaves out the smallest screws.

Every moving part is a node whose origin is its real joint. Turn nothing else.

| Node | Turn | Joint |
| --- | --- | --- |
| Platter | rotation.y, decreasing for clockwise from above | The spindle. Record, Label and Felt follow |
| Tone-arm | rotation.y from userData.start to userData.end | The horn's column |
| Arm-lift | rotation.x from 0 to userData.raised | The knuckle beside the column |
| Crank | rotation.x, decreasing to wind | Its shaft in the case. The grip clears the table all the way round |
| Horn | rotation.y | Its socket on the column. It clears the arm at every angle |

With Arm-lift at 0 the needle's tip meets the record's surface at Y = 0.1375. The
run-in groove is 137 mm from the spindle and the last one 72 mm. The node Needle holds
the needle. There is no lid, because a horn stands where a lid would open.

```js
import { gramophone } from './src/realism-foundry-3d/gramophone.js'
const player = gramophone({ segments: 48 })
scene.add(player.root)
// Your own round label. The picture fills the square around it, upright from the front.
player.setLabel(new TextureLoader().load('label.jpg'))
function update(dt, playing, progress) {
  if (playing) player.platter.rotation.y -= dt * 2 * Math.PI / 1.8
  player.pose(progress, playing ? 0 : 1)
}
```

For the texture's colours, set its colorSpace to SRGBColorSpace. In a loaded GLB, set
the texture as the map of the Label mesh and turn off vertexColors on its material.
`setLabel(null)` brings the printed star back. The factory also returns `arm`,
`head` (Arm-lift), `crank`, `horn` and `label`. Dispose of your own texture yourself.
The record needs an environment map to show the streaks of its grooves. Keep its
tangents and KHR_materials_anisotropy when optimizing, and keep COLOR_0 on the case,
bell, record and label. The horn turns dark toward the throat through COLOR_0.

### Drinks

What is in the glass: a drink whose colour deepens with its depth, foam with real
bubbles, ice, garnish and dew. It fits every [glass](#choose-a-glass) and four
cups (`mug`, `cappuccino`, `espresso`, `latte`), follows their inside wall and comes
with the glass or cup around it. Base centre at the origin, +Y up, metres.

```sh
npm run make -- drink beer.glb '{"glass":"beerMug","colour":"#e4a826","foam":0.02}'
npm run make -- drink whisky.glb '{"glass":"tumbler","colour":"#c26c11","top":"none","fizz":0,"ice":3}'
npm run make -- drink cappuccino.glb '{"glass":"cappuccino","colour":"#2a1108","top":"rosetta"}'
npm run make -- drink irish.glb '{"glass":"irish","colour":"#1a0a05","top":"cream","fizz":0}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| glass | default | a glass or a cup | |
| height | its own | 0.04–0.5 | Scales the glass and the level. Foam, ice and bubbles keep their size. |
| colour | #de9720 | `#rrggbb` | The colour through a full glass. A thin layer is paler. `beerColour(ebc)` gives one from an EBC number. It also suits spirits from a cask: beside photographs, about 12 fits a pale whisky and 20 an ordinary one. |
| haze | 0 | 0–1 | From clear to cloudy |
| volume | none | 60–1000 | Millilitres served. Scales the glass so that they fit with their foam, and fills it to there, as `pourGlassFor` does. For a glass, in place of `height`. |
| fill | 1 | 0.05–1 | Share of the usual level, foam included |
| fizz, bead | 0.5, 1 | 0–1, 0.5–2 | How many bubbles, and how large. They take the colour of the drink: golden in a lager, white in soda and hardly seen in a stout. In the live look bubbles also make a pale drink shine. |
| top | head | none, ring, head, crema, milk, heart, tulip, rosetta, cream | `ring` is a few bubbles along the glass. The last five but `cream` are for coffee, with a pattern in the milk. |
| foam, foamColour | from `top` | 0–0.04, `#rrggbb` | Its thickness and colour. A porter has a tan head, such as `#d9b98a`. |
| coarse | 0.4 | 0–1 | From fine, even foam to large bubbles |
| age | 0 | integer 0–600 | Seconds that a `head` has stood. It sinks to 40% at the least and leaves lacing on the glass. |
| ice, iceSize | 0, 0.025 | 0–5, 0.015–0.045 | Blocks of ice. The uppermost float nearly flat, those below lean against the wall. Two abreast need `iceSize` under .4 of the inner width: .022 in a highball. A RangeError says when they do not fit. |
| garnish | none | limeWheel, orangeSlice, limeTwist, lemonTwist, orangeTwist, cherry, berries, beans, brownSugar | Citrus sits on the rim of a glass, not of a cup. Brown sugar needs cream, foam or milk to lie on. The beans are the shared [bean](#espresso-machine-grinder-and-milk-jug). |
| frost | 0 | 0–1 | Dew on the outside of a glass |
| segments | 64 | 12–256 | Steps around. Under 48 the foam, garnish, ice and textures are lighter too: use 32 on a phone. |

For a measured pour in code, set `brim` in metres from the foot to the top of the foam.
Leave out `fill` and `volume`. This keeps the glass the same size. For sparkling wine, set
`brim` at the highest point of the rise, below the rim. Use the live level to let it settle.

For coffee you can set `coffeeSize` to 128, 256 or 512 pixels to choose how much detail
to paint without changing the shape. Omit it for 256 below 48 segments and 512 otherwise.

In code, `vessel: 'hidden'` leaves out the glass, for an app that has its own. `glass`
can then also be your own options for [mug](#coffee-mug). The factory returns `inside`,
the room in the glass: `floor`, `rim`, `radius(y)` and `brim`, the top of the drink.
Named parts: `Glass` or `Cup`, `Liquid`, `Foam` (`Crema`, `Milk foam`, `Cream`),
`Bubbles`, `Bubble ring`, `Lacing`, `Ice-1`…, `Frost` and `Garnish`, whose own origin is
where it sits on the rim.

The factory's model is still, and a GLB can hold all of it. In a Three.js app, `live`
lets the light bend through the drink and its ice, and returns one update for each frame.

```js
import { drink } from './src/realism-foundry-3d/drink.js'
const { root, live } = drink({ glass: 'tumbler', colour: '#c26c11', top: 'none', fizz: 0, ice: 3 })
const update = live({ detail: phone ? 'light' : 'full' })
scene.add(root)
// Every frame, with a clock in seconds:
update(seconds, { level: .8 })
```

- The surface leans, sloshes and rings as `root` or its parent moves. Give `tilt: [x, z]`,
  the slope of the surface, to steer it yourself. Ice slides, floats and melts a little.
- `level` is the share that is left, `foam` the share of its foam or crema, `age` how long it has stood and `frost` how much dew it has.
- Set `ice` to the number of cubes added so far, up to the number in the recipe. At 1.5 the second cube is falling.
  Its starting `offset` is along x, in metres. Only the cubes in sight refract light.
- Set `live({ batchIce: true })` for one mesh named `Ice`. Each cube keeps its shape and
  independent motion. For a highball with four cubes, lime and `vessel: 'hidden'`,
  this reduces six visible meshes to three. Leave it off for separate `Ice-1`,
  `Ice-2` and so on. Use the update function from the latest call to `live`.
- With `garnish: 0` the garnish is off the drink. Set 1 to put citrus on the rim, or run from 0 to 1 to drop fruit or beans,
  or to sprinkle brown sugar grain by grain. Give that about a second and a half.
  Call `inHand()` on the result of `drink()` to carry it. This returns null for no garnish, otherwise
  `{ root, at }`. Attach this separate root to the hand, then hide it at `at` (a point in the drink's local metres)
  as you show the garnish on the drink. They share materials and geometry.
  Of brown sugar you get a pinch, for between two fingers. Keep it at `at` and make it smaller while you sprinkle.
- For a first pour try `mix: { colour: '#bc6b16', haze: .2, share: 1 }`. Bring `share` down to 0 as the rest goes in.
  Both fractions are 0–1. Haze defaults to 0. For a float, bring `foam` from 0 to 1 last.
- On a milk coffee `milk` runs from 0 for crema to 1 for the finished design. It controls the drawing independently
  of the level. Leaving out these controls gives the finished recipe, even after an earlier partial pour.
- `lace` (0–1) is how much of its foam clings to the glass above it. Send 0 while you fill the glass.
- For a fresh pour, `rush` (0–1) is how much is left of its extra bubbles. `surge` (0–1) is how much is left of a nitro
  pour's: pale and creamy with its bubbles on their way down, it clears from the bottom up. You have the timing.
- With `seconds` at `Infinity` it lies level and still, for a picture or for reduced motion.
- `live({ bright, deep })` fits it to the light of your room. `bright` (.25–4, default 1) is how strongly it shines, for a
  dim room or a tone mapping that dulls it. `deep` (0–1, default 0) takes its full colour out to the glass and scatters
  less light, for a clear beer that looks milky under strong lamps.
- Light comes from `scene.environment` and the scene's lamps, so the drink needs an environment.
  Nearly colourless live pours blend with the scene already drawn behind them.
  This works with the glass shown or hidden, without a transmission pass.
  The view fades with tint and haze, and follows `mix`. Reflections and the
  light bent through ice still come from the environment. The background
  itself stays in place. Draw opaque scenery first when supplying your own glass.
  For coloured pours, a light behind the glass shows through more strongly
  near the sides, where it crosses less liquid. The reflection in a broad
  base follows the mix and fill. The wet highlight on ice follows the tilt.
- Coloured and cloudy liquids draw before clear materials. Use WebGLRenderer.
  WebGPURenderer does not run the live shader.
- Export a fresh `drink()`, not one that is live.
- In a GLB, clear drinks use glTF transmission, volume and IOR. Vertex colours estimate
  the light left across the glass or down from its surface, using the same absorption
  per metre as the live drink. A viewer without these extensions retains this tint
  but can hide the ice and bubbles. Opaque cups and fully hazy drinks keep opaque fills.
- In a plain GLTFLoader scene the view through one transmissive surface can miss another.
  A 1 × 256 opacity map fades the glass wall over the liquid and keeps the original
  glass at the lip. The handle uses the same fade at the join. A 1 × 128
  map approximates light returning through the base. The saved colour stays
  fixed when the lighting changes. Viewers supporting `KHR_materials_sheen`
  also show a soft highlight along the sides. Ice has rounded, transmissive
  faces around a textured core. Each block adds one draw call for its core and
  shares the geometry and 64 × 64 texture with the others. The bubbles are fixed inside.
  The still model estimates the ice displacement and light path. Expect softer highlights,
  fainter bubbles and less bending through the ice than with `live()`.

Measured on Node 24 with Three r188. Times are median milliseconds to
construct the recipe in 11 runs on one development machine, excluding export.
Each pair gives 32 and 64 segments. Triangle counts include the glass and
static details. The live shader has no extra geometry for the waterline.

| Saved recipe | Triangles | GLB bytes | Build ms |
| --- | ---: | ---: | ---: |
| Beer | 9,032 / 23,740 | 305,444 / 888,216 | 16.6 / 30.5 |
| Whisky on ice | 5,960 / 14,864 | 146,296 / 326,044 | 6.9 / 10.8 |
| Long drink with lime | 10,408 / 26,172 | 286,608 / 676,724 | 9.0 / 20.5 |
| Irish coffee | 8,288 / 20,384 | 238,448 / 630,328 | 6.1 / 18.8 |

`sloshing()`, `headLeft(seconds, coarse)` and `dewed(seconds)` give the motion and the ageing
as numbers for your own model. `CUPS` holds the options of the four cups for
[mug](#coffee-mug). Select the `drink` module.

### Reception bell

A counter bell: a polished dome with a rolled lip on a lacquered foot, a brass bead
around it and a button that goes down. The base centre is at the origin and +Y is up.
The default is 84 mm across and 67 mm high.

```sh
npm run make -- bell desk.glb '{"finish":"steel","foot":"walnut"}'
npm run make -- bell phone.glb '{"detail":"light"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| diameter | 0.084 | 0.06–0.14 | Across the foot. Everything but the travel follows |
| travel | 0.0045 | 0.002–0.006 | How far the button goes down. The button stands higher for a longer way |
| press | 0 | 0–1 | The button at rest (0) or all the way down (1) |
| finish | brass | any finish | Dome, bead, collar and button |
| foot | ink | any finish | The foot. Ink is a glossy black lacquer here |
| segments | 96 | integer 24–256 | Steps around the bell. Sets all other detail too |
| detail | full | full, light | Light has the same parts, joints and sizes for a phone or a view from a metre away |

| Detail | Triangles | GLB |
| --- | --- | --- |
| light: a phone | 590 | 0.03 MB |
| full, 48 segments | 4,600 | 0.14 MB |
| full, 96 segments, the saved example | 16,000 | 0.44 MB |

It draws five meshes: Felt, Foot, Dome, Fittings and Button. Button and Dome have their
origins at their joints, the hole in the collar and the top of the post. Move the button
along Y only. An app can tilt the dome by a hair when it rings.

```js
import { bell } from './src/realism-foundry-3d/bell.js'
const { root, point, press } = bell({ detail: 'light' })
scene.add(root)
press(.5) // Halfway down. Play it as fast as you like.
```

`point` is where a finger presses, on top of the resting button, in the bell's own metres.
A saved GLB has it in `userData.point` on the node Bell, and `userData.rest` and
`userData.travel` on the node Button. The pressed button is at rest − travel. Sound and
timing belong to the app. Select the `bell` module.

### Chalkboard

A slate in a mitred wooden frame with a metal edge, worn chalk dust and capitals drawn
by a chalk hand. It writes any text in Latin letters, digits and common signs, with
accents. Other characters are left out. The base centre is at the origin, +Y is up and
the writing faces +Z. The default is 300 × 400 mm.

```sh
npm run make -- chalkboard menu.glb '{"stand":"easel","text":"# Today\nTomato soup\n---\nUntil 14:00"}'
npm run make -- chalkboard phone.glb '{"stand":"plinth","width":0.14,"height":0.19,"detail":"light"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| text | a welcome | up to 200 characters | A line each. `# ` before a line makes it a large yellow heading, `---` draws a rule |
| width, height | 0.3, 0.4 | 0.1–1.2 | The framed board without its stand |
| stand | none | none, plinth, easel, hook | None is for a wall or a stand of your own. Hook hangs the board by a cord |
| frame | walnut | any finish | Frame, back, easel and plinth |
| trim | gilt | any finish | The edge around the slate, inlay, hinge, eyes and hook |
| slate | black | black, green | |
| border | none | none, painted | Fine painted lines with corners and two lozenges |
| dust | 0.5 | 0–1 | What the cloth left behind |
| chalk | 1 | 0.5–2 | How broad the stick is. A small board across a room wants 1.4 or so |
| detail | full | full, light | Light has the same parts, joints and sizes, square edges, plain wood and half as many pixels each way |

| Stand | Triangles, full | Light | GLB, full | Light |
| --- | --- | --- | --- | --- |
| none | 240 | 70 | 1.0 MB | 0.25 MB |
| plinth | 1,440 | 120 | 1.1 MB | 0.25 MB |
| easel, the saved example | 2,360 | 210 | 1.2 MB | 0.26 MB |
| hook | 3,410 | 350 | 1.2 MB | 0.27 MB |

Lines are centred and as large as they fit. A long line is written narrower, then broken
in two, then smaller. The same text always gives the same strokes.

```js
import { chalkboard } from './src/realism-foundry-3d/chalkboard.js'
const { root, write } = chalkboard({ stand: 'easel', detail: 'light' }, {
  lines: [{ text: 'Today', size: 2, colour: 0xefca6a }, { rule: true }, { text: 'Tomato soup' }]
})
scene.add(root)
write('# Sold out') // The same board with new words: a text or a list of lines.
```

`lines` replaces `text`. A line has a `size` from 0.3 to 5 next to the others and a
`colour`, and the list can hold 400 characters. Writing takes a few hundredths of a second
or more, so write when the words change, not every frame. The words are pixels in the
texture of the mesh Slate, made without a canvas, so they work in Node and are in a saved GLB.

The parts are Board with Frame, Trim and Slate, and then Plinth and Inlay, or Easel with
Legs, Hinge and Chalk, or Screw-eyes, Cord and Hook. On the easel, Strut has its origin on its
hinge. Turn it about X from `userData.open` to `userData.folded` to fold it flat. On the
hook, Board has its origin at the hook, so turn it about Z to let it swing. `chalk-hand.js`
gives the pen paths alone, for another surface. Select the `chalkboard` module.

### Snacks

Crisps, mixed nuts and saffron buns in their bowls, crayfish under crowns of dill, pretzels
on a turned stand and a gingerbread heart with a piped word. Pieces can be taken one by
one. The base centre is at the origin and +Y is up. The stand and the heart face +Z.

```sh
npm run make -- snacks party.glb '{"food":"crayfish","finish":"celadon"}'
npm run make -- snacks half.glb '{"food":"nuts","fill":0.5,"detail":"light"}'
npm run make -- snacks heart.glb '{"food":"heart","word":"Skål vän!","ribbon":"red"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| food | crisps | crisps, nuts, pretzels, heart, buns, crayfish | Nuts are almonds, peanuts, hazelnuts and cashews |
| serving | dish | dish, piece | In its bowl, on its stand or on its ribbon, or one piece alone, lying down |
| size | 1 | 0.5–2 | Everything together |
| fill | 1 | 0–1 | How much of a full dish is left. For everything but the heart |
| seed | 571 | integer 0–65535 | The shape of each piece and how the pile lies |
| finish | creamware | any finish | The bowl |
| word | Prost | up to 12 characters | On the heart. Small letters, capitals, digits and common signs, with accents. Others are left out |
| ribbon | blue | blue, red, green | The heart's |
| detail | full | full, light | Light has the same parts, pieces and places for a phone or a view across a room |

| Food | Pieces | Size | Triangles, full | Light | GLB, full | Light |
| --- | --- | --- | --- | --- | --- | --- |
| crisps | 22 | bowl 120 mm | 25,568 | 982 | 0.96 MB | 0.03 MB |
| nuts | 40 | bowl 94 mm | 14,100 | 1,340 | 0.56 MB | 0.04 MB |
| pretzels | 2 | 100 mm wide, stand 218 mm high | 22,000 | 1,340 | 0.97 MB | 0.04 MB |
| heart | 1 | 200 mm wide | 17,000 | 830 | 0.42 MB | 0.03 MB |
| buns | 7 | dish 180 mm | 23,200 | 1,550 | 0.91 MB | 0.05 MB |
| crayfish | 9 | dish 200 mm | 57,400 | 4,330 | 2.02 MB | 0.14 MB |

All pieces are one mesh, so a dish is two draw calls and the crayfish with their dill three.
Colours are in COLOR_0. Keep them when optimizing. Merge meshes only where their
attributes and materials match. Full-detail crisps carry UVs and tangents for
two 128 × 128 maps shared by all 22 pieces. One gives tiny steam blisters their
relief, the other varies the roughness of the fried surface. Coarse salt travels
with the piece. Light crisps keep the curls and browned edges on a double-sided
sheet without the maps or salt. A slice is 0.8 to 1.6 mm thick and about every third one is folded.
Crowns of dill lie over the crayfish and sink with them as they are taken. Each crayfish has its own colour, from dark red to orange, its own
size and its own bend, in both details. In full detail the shell is bumpy under a wet coat
(`KHR_materials_clearcoat`), which shows pale skin in the joints. A pretzel's lye crust shines and
the torn crumb in its cut is matt, by `TEXCOORD_1`. The stand is beech with the grain along each
turned part. Almonds have furrowed skins, hazelnuts have lost some or nearly all of theirs, and some
peanuts and cashews are split in two. Full-detail nuts carry salt and share three 128 × 128 maps in
`TEXCOORD_0`: colour, relief and roughness. Saffron buns are brown and glossy where they stand
highest and matt in their folds, by `TEXCOORD_1`. A host that drops the maps keeps the shapes
and these colours. Light detail keeps the colours and leaves out the maps. The default bowl uses 954,980 bytes in full
detail and 34,544 bytes in light detail.

```js
import { snacks } from './src/realism-foundry-3d/snacks.js'
const bowl = snacks({ food: 'crisps', detail: 'light' })
scene.add(bowl.root)
const crisp = bowl.take() // The top one, as its own mesh where it lay in the bowl.
bowl.root.add(crisp)      // Move it to a hand with hand.attach(crisp).
bowl.fill(.5)             // Or lower the level in one step. fill(1) fills it up again.
```

`take()` lowers the pile and gives null when the dish is empty. `left` and `count` tell how
many there are, and `point` is the top of the piece to take next, in the dish's own metres,
also in `root.userData.point`. Calling `take()` or `fill()` only changes how much of the mesh
is drawn, and lowers the dill. `fill()` cannot go over the option `fill` that the dish was made with. A GLB holds
what the option served, so make one for each level you need, or use the generator in the app.
Geometry of a taken piece is its own, so dispose of it when it is eaten.

The meshes are Bowl, Stand or Ribbon, then Dill, and the food by its name: Crisps, Nuts,
Pretzels, Heart, Buns or Crayfish. A pile is worked out by dropping each piece where it
comes to lie lowest, which takes up to half a second for the crayfish. Make a dish when the
scene loads, not while it runs. Select the `snacks` module.

### Houseplants

Fifteen plants for a windowsill, a shelf, a floor or a terrace, each with its own leaves, soil and pot:
pelargonium, moth orchid, African violet, cactus, ivy, basil, monstera, golden pothos, Boston
fern, olive tree, ZZ plant, agave, dwarf banana, yucca and windmill palm. The centre of the pot's base is at the origin, +Y is up, the room
is toward +Z and a wall or a window toward -Z.

```sh
npm run make -- houseplant sill.glb '{"species":"pelargonium","flower":"coral","wall":0.1}'
npm run make -- houseplant shelf.glb '{"species":"ivy","finish":"celadon","base":"none","ledge":0.09,"drop":0.6}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| species | pelargonium | the fifteen names in catalog.json | What grows in the pot |
| flower | natural | natural, none, red, pink, coral, white, purple, magenta | Colour of the petals. Pelargonium, orchid, violet and cactus can bloom. Any other species rejects a colour |
| size | 1 | 0.6–1.6 | How large the plant is, apart from its pot |
| pot | by species, 0.11–0.3 m | 0.08–0.7 | Width of the pot at its rim or belly |
| finish | terracotta | terracotta, copper, or a finish for hard goods | Terracotta has a collar, metals a round belly and glazes straight sides |
| base | saucer | saucer, none | A saucer under the pot, in the same finish |
| wall | none | 0.04–2 m | From the pot's centre to a wall or a pane behind it. Leaves turn along it and never pass it |
| ledge | none | 0.04–2 m | From the pot's centre to the edge of its shelf. Ivy and pothos grow over it. Without it they creep round the pot |
| drop | 0.25 m | 0–1.2 | How far ivy and pothos hang below the shelf. With 0 they stop at its edge |
| seed | 1 | integer 0–9999 | How each leaf grows |
| detail | full | full, medium, light | Medium has the same leaves with fewer steps in each. Light has fewer and simpler ones |

`wall` and `ledge` are at least half the pot. Nothing goes below the table that the pot stands on. With a
`ledge`, leaves bend down over its edge, and only what hangs in front of it is lower. The parts are Pot, Soil, Plant and, in bloom, Flowers,
with one draw call each and no textures. Light has
1,500–3,700 triangles, medium 3,300–16,700 and full 15,000–44,000.

```js
import { houseplant } from './src/realism-foundry-3d/houseplant.js'
const plant = houseplant({ species: 'fern', detail: 'light' })
scene.add(plant.root)
plant.sway(seconds, 1)   // in the render loop, or leave it out for a plant that stands still
```

`sway` and the attribute with the same name work as for the [potted palm](#potted-palm). Colours are
in COLOR_0. Select the `houseplant` module.

### Potted palm

A kentia-like palm with a ringed stem, arching fronds of separate leaflets, soil and a
turned pot. The centre of the pot's base is at the origin and +Y is up. A wall behind it is
toward -Z.

```sh
npm run make -- palm hall-palm.glb '{"height":2.4,"fronds":16,"stem":0.35}'
npm run make -- palm corner.glb '{"wall":0.35,"stem":0,"finish":"celadon","detail":"light"}'
```

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| height | 1.9 m | 0.9–3 | From the floor to the highest leaf. At least 1.6 times the pot's height |
| fronds | 13 | whole number, 5–24 | From old and drooping at the outside to new and pale in the middle |
| stem | 0.2 | 0–0.6 | About how much of the plant is stem. With 0 the stalks come up from the soil in a clump |
| spread | 1.4 m | 0.8–4 | The widest that the crown may be. A palm never grows wider than suits its height |
| wall | 2 m | 0.3–2 | From the pot's centre to a wall behind it. Fronds bend up along it. At least half the pot |
| pot | 0.5 m | 0.25–0.8 | Width of the pot. It is 1.045 times as high |
| seed | 1797 | integer 0–65535 | How each frond and leaflet grows |
| finish | brass | any finish | The pot |
| detail | full | full, light | Light has the same fronds in the same places, with fewer and broader leaflets |

The full palm has 33,900 triangles and is a 2.0 MB GLB. Light has 4,800 and 0.31 MB. Both are
three draw calls: Pot, Soil and Plant.

```js
import { palm } from './src/realism-foundry-3d/palm.js'
const plant = palm({ detail: 'light' })
scene.add(plant.root)
// In the render loop. Leave it out, or use strength 0, for a palm that stands still.
plant.sway(seconds, 1)
```

`sway(time, strength)` moves the leaves in the vertex shader. Strength 1 is a slow draught
indoors, up to about 20 mm at a leaf's tip on a 1.9 m palm. It writes two numbers and changes no
geometry. Shadows do not follow, which is not visible at this strength. Two vertex
attributes on Plant and Soil carry what a host needs for its own materials:

| Attribute | Meaning |
| --- | --- |
| sway | Two numbers: the metres that the vertex moves at strength 1, and its phase in radians |
| thin | 1 on leaflets, which let light through. 0 on stalks, stem and soil |

`swaying(material, wind)` adds the same movement to any material, after a hook it already has.
`wind` is `{ time: { value: 0 }, strength: { value: 1 } }`, and palms can share one.
`swayAt(metres, phase, time, strength)` gives the movement in JavaScript. A GLB stands
still. GLTFLoader names its attributes `_sway` and `_thin`, so rename `_sway` to `sway` with
`geometry.setAttribute` before `swaying`. To push the whole plant, turn the Plant node, whose
pivot is where the stem meets the soil. Soil has the same attributes as Plant, so an app can
merge the two. Colours are in COLOR_0. Keep it when optimizing. Select the `palm` module.

### Floors, worktops, panelling and ceilings

Select the `surfaces` module. It holds three recipes: `slab` is a slab with
a finish on top, `counterFront` a panelled counter front or wall panelling and
`cofferedCeiling` a ceiling seen from below. All sizes are real metres, so a
bigger floor gets more blocks and never bigger ones.

```sh
npm run make -- slab floor.glb '{"finish":"herringbone","tone":"dark","width":3,"depth":2,"wear":0.7}'
npm run make -- slab worktop.glb '{"finish":"marble","width":1.8,"depth":0.62,"thickness":0.03,"gloss":0.9}'
npm run make -- counterFront front.glb '{"width":3,"panel":0.6,"metal":"steel"}'
npm run make -- cofferedCeiling ceiling.glb '{"width":4.6,"depth":3.8,"coffer":1.1,"paint":"cream"}'
```

| `finish` | What it is | Scale |
| --- | --- | --- |
| herringbone (default) | Oak blocks at 45° to the edges | 75 × 375 mm |
| planks | One-strip oak boards along X | 180 × 2000 mm |
| strips | Three-strip oak boards along X | 200 × 2200 mm |
| varnish | Varnished walnut for a counter top | Figure repeats after 1.68 m |
| marble | Veined, polished stone | Main veins about 0.34 m apart |
| stone | Polished terrazzo, with smoother mineral chips in a satin binder | Approx. 2–25 mm chips |

- `tone` is `light`, `natural` (default) or `dark`. On oak that is white-stained,
  plain or red-brown. On marble it is cream, white or black.
- `wear` is 0–1, default 0.5. Floors grey and lose their shine along the middle.
  Counter tops and stone get rings from glasses, smudges and a dull front edge.
  The front gets dark shoe scuffs near the seats and a rubbed cap.
  In high detail varnish is a clear coat over dull wood, so it reflects most at a
  low angle. Rings and smudges are in the coat.
  Varnished walnut has end grain on the short cuts. The saved counter top
  uses a 1024 × 478 colour map including those cuts.
- `gloss` is 0–1, default 0.7. Zero is matt and one is a mirror polish.
- `seed` gives another part of the same floor or another slab.
- `width` and `depth` are 0.2–9.5 m and `thickness` is 0.008–0.15 m.

| `counterFront` | Default | Range |
| --- | ---: | --- |
| `width`, `height`, `depth` | 2.2, 0.92, 0.3 m | 0.6–9.5, 0.75–2.6, 0.08–1 |
| `plinth` | 0.33 m | 0.08–0.4 |
| `panel` | 0.735 m | 0.4–1.2 |
| `fittings` | hooks | hooks (with lines), lines, none |

`panel` is the wished distance between panels. The width is divided into a whole
number of equal bays. The panels fill the height above the plinth, so a taller front
gets taller panels. The top edge reaches 50 mm and the hooks 30 mm in front of the plinth.

| `cofferedCeiling` | Default | Range |
| --- | ---: | --- |
| `width`, `depth` | 3.1, 3 m | 0.9–9.5 |
| `height` | 0.28 m | 0.14–0.6 |
| `coffer` | 1.48 m | 0.9–2.4 |
| `paint` | green | green, cream, wine, wood |

`height` runs from the brass lines under the main beams, at Y=0, to the top.
Hang the ceiling at the room's lowest free height.

In an app a second argument carries what belongs to the room.

```js
import { slab } from './src/realism-foundry-3d/slab.js'
import { counterFront } from './src/realism-foundry-3d/joinery.js'
import { fineDetail } from './src/realism-foundry-3d/fine-detail.js'

// Where people walk and where a cloth polishes, in the slab's own metres.
const floor = slab({ width: 6, depth: 5 }, { worn: (x, z) => Math.exp(-((x / .4) ** 2)) })
const top = slab({ finish: 'varnish', width: 3, depth: .7, thickness: .06 }, { wiped: { x: 0, z: -.1, rx: .3, rz: .12 } })
// Seats in front of the panels, and the room's light on them as [r, g, b].
const front = counterFront({ width: 3 }, { stools: [-1, 0, 1], light: (x, y) => [y, y, y] })
fineDetail(top.root.getObjectByName('Slab').material, 'wood')
```

- `parquet({ pattern, tone, size, rough })` in parquet.js returns the oak tile alone,
  as `map`, `roughnessMap` and `tile` in metres, for a floor with a shape of its own.
- `veneer({ low, sheen, color })` in veneer.js returns the lacquered wood alone, and
  `grainUv(geometry, along, seed)` lays it on a part with the grain along x, y or z.
  Place the part first and give each part its own seed. Every rail, stile, moulding
  and panel here is laid that way, and brass is brushed along each strip. An app that
  draws the joinery with its own maps keeps these directions. One repeat is 1.68 m
  along the grain and 0.84 m across it. `worldUv` is no longer exported.
- `fineDetail(material, kind, axis)` adds grain, scratches and relief finer than a
  texture to a Standard or Physical material. `kind` is wood, leather, brass or
  plaster. `axis` is `level` (default) or `upright` for legs. It is a shader, so it
  is not in a GLB. It costs a little per pixel. Leave it out on phones.
- Reflections of the room in a counter top belong to the app.

Use an environment light. Look at a floor from about 1.6 m, a counter top from
0.5 m and a ceiling from 1–2 m. With `detail` set to `low` there is one smaller
colour map and no roughness maps, so rings and lost shine are left out.
Keep COLOR_0 and the second UV set when optimizing.

| At the default size | Meshes | Triangles, high | Triangles, low |
| --- | ---: | ---: | ---: |
| Herringbone floor | 1 | 306 | 192 |
| Other slabs | 1 | 28–256 | 28–126 |
| Counter front | 2 | 3,120 | 866 |
| Coffered ceiling | 2 | 3,516 | 828 |

### Weathered timber

The timber finish is for outdoor boards: silvered wood with growth rings, end
grain, drying splits, the odd knot and paler worn edges. Every feature is sized
in metres in the board's own space, so a wide board shows more rings, not wider ones.

```sh
npm run make -- board deck.glb '{"length":1.5,"width":0.2,"thickness":0.04,"seed":3}'
```

The board's grain runs along X, its wide faces look along ±Z and its lower edge
rests on Y=0, centred in X and Z.

| Option | Default | Range | Meaning |
| --- | --- | --- | --- |
| `length`, `width`, `thickness` | 1, 0.1, 0.04 m | 0.1–3, 0.03–0.4, 0.008–0.12 | Outer size |
| `grain` | 0.006 m | 0.002–0.03 | Mean distance between growth rings across the wide face |
| `fade` | 0.85 | 0–1 | From fresh brown wood to silver grey |
| `wearWidth` | 0.006 m | 0–0.03 | How far wear reaches from the long edges, varied by about 30% |
| `wear` | 0.6 | 0–1 | Strength of that wear |
| `roughness` | 0.82 | 0.3–1 | Surface roughness |
| `seed` | 1 | integer 0–65535 | Another piece of wood. The same seed always gives the same board |

In a Three.js app, extend a material and mark your own geometry instead. Mark
each board once, before you rotate, move or merge it.

```js
import { markBoard, markPlain, weathered } from './src/timber.js'
const plank = markBoard(new BoxGeometry(1.5, .2, .04), { grain: 'x', seed: 3 })
const post = markBoard(new BoxGeometry(.07, 1, .07), { grain: 'y', seed: 4 }).rotateZ(.1)
const wood = weathered(new MeshStandardMaterial({ color: 0x9c7049 }), { fade: .9 })
scene.add(new Mesh(mergeGeometries([plank, post]), wood))
```

- `markBoard` reads the size from the geometry's bounds and adds the attributes
  `timberPlace` and `timberBoard`. Vertex positions do not change.
- `material.color` is the wood before weathering. On marked parts the finish
  replaces textures, vertex colours and roughness. Unmarked parts keep the
  material as it was. Use `markPlain` on a part that has to be merged with boards.
- An existing `onBeforeCompile` hook runs first and its cache key is kept. Call
  `weathered` again to change settings live, and after `material.clone()`,
  because Three.js does not copy hooks.
- It works with the built-in Standard, Physical, Lambert, Phong and Basic
  materials in WebGLRenderer. WebGPURenderer does not run these hooks.
- `board({ shader: true })` returns a light mesh with the live surface.
- Instances that share a geometry show the same piece of wood.

A shader cannot travel in a GLB. The exported board, which is also what the
studio shows, stores growth rings, knots and splits in COLOR_0 with relief
in the normals. A 512 × 256 fibre map covers 0.36 × 0.11 m and mirrors on
longer faces. The sawn ends show rings around the pith. Keep the vertex
colours, normals and UVs when optimizing. The example is about 1.72 MB.
For live detail and local changes in roughness, load the file, call
`markBoard(mesh.geometry, { seed })` and give the mesh a new material
from `weathered`.

## Human

One generator for whole adults: Lunden's face on the bar's body, as one surface.
The figure stands on Y=0 and faces +Z, with the origin on the ground below the hips.
Every human here is invented and dressed. A likeness of a real person belongs in that
person's own project, as options and a skin map on top of this generator.

**Release note · Adult proportions (#136).** Existing recipes keep their stature
and may look different when regenerated. Shorter adults have larger heads and
taller adults smaller heads than before. The saved Woman, Checked shirt, Walker
and Older man reflect this change. Figure 1 at 1.75 m keeps its previous shape.

![Six invented people from the generator](examples/people.jpg)

```sh
npm run make -- human room-guest.glb '{"detail":"low","stand":"seat","hold":"right","skin":"tan","shirt":"teal"}'
npm run make -- human man.glb '{"height":1.82,"age":45,"weight":0.3}'
npm run make -- human woman.glb '{"figure":0,"height":1.66,"skin":"brown","hair":"plait","hairColour":"black","smile":0.4,"stand":"step"}'
npm run make -- human alpine.glb '{"height":1.75,"age":42,"skin":"tan","hair":"short","shirt":"white","top":"button-up","trousers":"navy","hat":"felt","hatColour":"green","shoeStyle":"leather","shoes":"charcoal"}'
npm run make -- human party.glb '{"hat":"foil","hatColour":"red","partyPattern":"stars","shoeStyle":"heels","heelRise":0.042,"stand":"seat","skeleton":"humanoid"}'
npm run make -- human checked-shirt.glb '{"height":1.75,"age":34,"figure":0,"hair":"chignon","skin":"tan","shirt":"navy","trousers":"charcoal","top":"button-up","pattern":"checks"}'
npm run make -- human sportswear.glb '{"figure":0,"shirt":"none","trousers":"none","shoes":"none","skeleton":"humanoid"}'
npm run make -- human jeans.glb '{"figure":1,"shirt":"none","trousers":"denim"}'
npm run make -- human apron.glb '{"top":"button-up","shirt":"white","tucked":"yes","apron":"#223338","skeleton":"humanoid"}'
npm run make -- human skirt.glb '{"figure":0,"height":1.68,"shirt":"white","bottom":"skirt","skirt":"red","skirtPattern":"checks","skeleton":"humanoid","animation":"walk"}'
npm run make -- human dress.glb '{"figure":0,"shirt":"blue","top":"polo","bottom":"dress","stand":"seat"}'
npm run make -- human evening.glb '{"figure":0,"bottom":"dress","shirt":"wine","tights":"#171a32","tightsSheerness":0.25,"nails":"#aa0b34","nailLength":"long","shoeStyle":"heels","stand":"seat","legs":"left-knee"}'
npm run make -- human bearded.glb '{"skin":"fair","complexion":"sunny","hair":"side-parting","beard":"full","hairColour":"auburn","eyebrowColour":"black","beardColour":"grey","moustacheColour":"white","grey":0.2}'
```

- **height** is the stature from floor to crown, 1.45–2.1 m, default 1.75. It includes the
  soles of any shoes. Hair and hats can extend above the crown.
  Most of the change in height goes to the legs, torso and neck. The head
  follows one fifth of the percentage change in height from a reference of
  1.61 m at **figure** 0 to 1.75 m at 1, interpolated in between. This is a
  modelling choice for adults. Eyes, hair and hats follow the head. For a
  rigged character, take attachments from the bones of the generated figure.
- **figure** runs from 0 (woman) to 1 (man). **age** is 25–90 in whole years. Nobody
  younger is modelled. **weight** and **muscle** run from −1 to 1.
  **waist** from −1 to 1 draws the waist in or lets it out, with a little of the ribs and hips. Every garment follows, so a
  waistcoat or shirt looks taken in at −1. Head, arms and height stay.
- **figure** shapes the face with the body. Towards 0 the brows are finer, higher and
  more arched, the forehead rounder, the jaw and chin taper, the cheeks and lips are
  fuller, the nose is finer and the neck slimmer. At 1 the face is the stored man's.
- **headWidth**, **headLength**, **jaw**, **eyeSize**, **eyeOpening**, **noseSize**, **noseWidth**,
  **noseBridge**, **noseTip**, **ears**, **brows** and **browHeight** vary the face from −1 to 1.
  0 is the middle for that figure.
  - **brows** changes thickness. **browHeight** moves the hairs and the shade beneath them
    up or down by up to 4 mm on the base face, scaled with the head. For example,
    `{"brows":0.5,"browHeight":-0.5}` gives fuller, lower brows on an adult or a child.
- **hairLength** cuts the hair or lets it grow within its style, from −1 to 1. It scales how far the hair hangs and how
  thick it lies, from half to 1.3 times. A fringe keeps its length, so it stays out of the eyes.
  Long hair lies outside a jacket and its collar.
- **neck** makes the neck shorter or longer, from −1 to 1, by up to 25 mm on an average adult and less on a
  child. The trunk and legs give way to it, so **height** stays. Collars, jewellery and headphones follow the shoulders.
  - **eyeOpening** slides the lids over an eye that keeps its size. At 0 they rest 27% of
    the way from the original opening toward the narrow end. The endpoints stay the same.
    At 1 the lids are 28% farther apart than in the base shape. At −1 they move up to
    28% closer, stopping before a lid would hide the pupil. Where the upper lid already
    hangs low, the lower one rises instead. Lashes, tears, blinks and the live gaze
    start from the new lids. The upper lid shades the iris and the white beneath it.
  - **noseBridge** arches the bridge up to 4 mm forward at 1 and hollows it up to 2.5 mm at −1.
    **noseTip** lifts the tip up to 5 mm at 1 and lowers it as much at −1. Glasses, a moustache and
    the expressions follow the nose.
  - The nostrils go as far up into the nose as they are long and get dark inside, on every face. At
    low detail only the dark remains.
- **smile**, **speech**, **blink**, **pucker** and **browLift** are expressions from 0 to 1. At rest the lips
  meet and the corners of the mouth are level, so a still face looks calm. A smile takes the
  corners up, out and back, fills out the cheeks and lifts the lower lids. About 0.3 looks
  friendly and 1 glad, with the lips together. Add a `speech` of about 0.4 for a smile that shows the teeth.
  Speech lowers the jaw with its row of teeth and the lower lip. The upper lip and the upper row stay. About 3 mm of
  the upper front teeth show at 25 and 1 mm at 75, when more of the lower ones does. A child of about eight or younger has small milk teeth. A blink brings the upper lid down over the eye to the lower one, with its lashes. A
  pucker draws the corners of the mouth together and the lips forward, as in “oo”. browLift
  raises the brows about 6 mm with the forehead and the skin of the upper lids. It also goes down
  to −0.4, for lowered brows. Greet or stress a word with about 0.5. The edges of the lids stay, so a
  blink still closes the eyes. (**brows** is how full the brows are and **browHeight** where they grow.)
- **skin**, **eyes**, **shirt**, **trousers** and **shoes** choose the colours. See
  [catalog.json](catalog.json) for the names. Skin colour never changes a shape.
  All cloth colour options (**shirt**, **trousers**, **skirt**, **shoes**, **jacketColour**,
  **tights**, **pocketSquareColour**, **hatColour**, **tieColour** and **scarfColour**) accept the 32 named cloth colours
  (`white`, `charcoal`, `navy`, `blue`, `teal`, `green`, `sand`, `ochre`, `red`, `purple`,
  `denim`, `black`, `dark-green`, `wine`, `plum`, `orange`, `brown`, `grey`,
  `light-pink`, `dark-pink`, `coral`, `yellow`, `mint`, `olive`, `turquoise`, `light-blue`, `lavender`, `burgundy`, `cream`, `khaki`, `rust`, `light-grey`) or any custom
  `#rrggbb` hex colour in both the recipe and the studio colour picker.
- Choose **None** (`"none"`) for **shirt**, **trousers** or **shoes** independently.
  With **shirt** set to `none`, **figure** below 0.9 (90% in the studio) wears an
  opaque navy sports bra. From 0.9 through 1, including the default male figure,
  the chest is bare. Coverage switches at 0.9 so the top stays opaque across
  intermediate builds. Body shape changes continuously. Without trousers every
  figure wears opaque charcoal briefs. Their curved leg openings follow the
  hips from women’s to men’s builds. **Muscle** shapes the quadriceps,
  hamstrings and calves on the exposed legs. Without shoes the feet are bare.
  The studio disables **top** and **pattern** while **shirt** is `none` and
  restores both choices when a shirt colour is selected.
- **Trousers** are cut with ease. The cloth hangs from the seat and thigh, runs
  straight past the knee and calf, and ends in an oval hem that rests on the
  instep and covers the heel. `denim` is sewn as jeans with ochre thread, a yoke
  and patch pockets. Every other colour gets slanted front pockets and jetted
  back pockets. Without a shirt the waistband, button and belt loops show.
  **trouserDetail** defaults to `high`. Choose `low` at a distance or on a phone
  to keep the cut and leave out the `Seams` mesh.
  Over trousers the shirt's lower edge follows the thighs. It rides up on a lifted leg
  and lies on the lap of a seated person.
- **bottom** defaults to `trousers`. Choose `wide` for wide legs that fall straight over the shoe, or `shorts` for
  the usual cut ending above the knee, both in the colour of **trousers**, `skirt` for a skirt to just above the knee or
  `dress` for a dress of the same length. **skirt** gives the skirt its colour and
  **skirtPattern** its pattern. A dress is one garment, so it takes its colour, cut and
  pattern from **shirt**, **top** and **pattern**, and `"shirt":"none"` is refused with it.
  A shirt is tucked into a skirt. Both work with every figure, age, weight and muscle. See
  [Skirts and dresses](#skirts-and-dresses).
- **socks** takes `none` (default), `dark` or any named cloth colour (keeping the original sock shades for `white` and `grey`) with a skirt, dress or
  shorts. The knit replaces the lower leg surface, including tights or leggings,
  from 130 mm above the ankle on a 1.75 m figure down into the shoe. The cuff
  scales with height. Boots hide the whole sock. For example, try
  `{"bottom":"dress","socks":"white","shoeStyle":"leather"}`.
- **lipstick** (`none`, `pink`, `red`, `burgundy`, `nude`), **eyeMakeup** (`none`, `mascara`,
  `liner`, `mascara-liner`) and **blush** (`none`, `light`, `strong`) paint the face of an adult.
  The lipstick covers the lips in its own colour on every skin and keeps their furrows. Mascara
  makes the lashes black, longer and thicker. The liner ends in a short wing. All of it follows
  blinking, smiling and speech. For example, try `{"lipstick":"red","eyeMakeup":"mascara-liner","blush":"light"}`.
- **apron** takes a clothing colour or `#rrggbb`. It defaults to `none`.
  It needs a shirt and no jacket. The canvas bib has brass rivets and the
  waist ties form a bow behind. **apronLength** is `full` to the knee or
  `short` to mid-thigh. **apronStraps** is `leather` or `cloth` in the
  apron colour. **apronBack** is `crossed` or `neck` for one neck loop.
  The first value in each pair is the default.
  In a host, pass `human({ ...options, apronMap: { data, width, height } })`
  to print your own image across the bib. Use RGBA bytes in sRGB, top row
  first, with transparent margins to leave the canvas visible. The bib is
  about 0.26 m across the top and 0.30 m high on a 1.75 m adult. The image
  goes into the generated material and exported file. Keep private images
  and their exports local.
- **tights** and **nails** each take `none` (the default), a named clothing colour or
  `#rrggbb`. With a skirt or dress, tights follow the surface from waist to toes,
  including the part of the foot seen in an open shoe. **tightsSheerness** runs
  from 0 (opaque) to 1 (skin colour straight on), default 0.45. The waistband stays
  opaque. The generated WebGL material shows more dye towards the silhouette.
  A GLB carries the facing colour. To restore the angle effect after GLTFLoader,
  import `shadeTights` from `src/people.js` and call `shadeTights(gltf.scene)`.
  **nailLength** chooses a `short` (default) or `long` glossy patch on each
  fingernail. It follows the fingertip through a grip, without extending past it.
  The polish shares the skin material. Both options keep the merged figure at one
  opaque draw call.
- **top** defaults to `t-shirt`. Choose `tank-top` for bare arms and a scoop neck (under a jacket it looks
  like a T-shirt), `long-sleeve` for the same T-shirt with sleeves to a plain hem
  at the wrist, `polo` for short sleeves with ribbed bands and
  three buttons, `button-up` for rolled sleeves and seven buttons to the hem, `roll-neck` for a
  knitted jumper with long sleeves and a turned-down collar, `hoodie` for a hood lying on the back,
  two cords, a front pocket and ribbed cuffs and hem, or `christmas-jumper` for a Fair Isle
  knitted jumper with reindeer, pine trees, snowflakes, a ribbed crew-neck collar, cuffs and hem.
- **sleeves** defaults to `rolled`, a good way down the forearm. Choose `elbow` to roll them up to just below the elbow, or `long` for a button-up with cuffs (works with or without a jacket).
- **tucked** defaults to `no`. Choose `yes` to tuck the shirt cleanly into the trouser waistband,
  showing the waistband, belt loops and button. Automatically enabled when wearing `braces`.
- **braces** defaults to `none`. Choose `leather` for Bavarian-style leather suspenders with a
  front chest bar, brass buckles and trouser waistband clips over a tucked shirt. **bracesColour**
  is `brown` (default), `tan`, `black` or `oxblood`. They are left out on a tank top.
- **jacket** defaults to `none`. Choose an open `blazer`, a longer `coat` or a `zip` closed up to the chest.
  **jacketColour** uses the clothing palette and **jacketPattern** the patterns of a shirt.
  On a blazer or coat, **lapelColour** defaults to `jacket` to match its cloth. Choose a colour for
  satin facings. **waistcoat** defaults to `none`. Choose a colour to add two buttoned
  fronts between the shirt and jacket. Both take named cloth colours or `#rrggbb`.
  With **jacket** `none` the waistcoat is a whole garment over the shirt and its sleeves. **waistcoatBack** then gives
  the back a colour of its own in satin (default `waistcoat`, the same cloth) and **waistcoatLapels** `yes` adds
  lapels, in the cloth or the satin of **lapelColour**. It looks best with **tucked** `yes`. Braces are left out under it.
  **pocketSquare** (`none`, `folded`, `peaked`, with **pocketSquareColour** from the clothing palette,
  default `white`) adds a breast welt pocket and silk pocket square on a `blazer`, `coat` or waistcoat of its own, and **lapelFlower**
  (`none`, `red`, `white`, `ochre`, `purple`) adds a boutonniere in the left lapel.
  Without a shirt it is left out. See [Jackets, roll-neck and long sleeves](#jackets-roll-neck-and-long-sleeves).
- **pattern** defaults to `plain`. Choose `stripes`, `checks` or `marl` on `t-shirt`, `tank-top`, `long-sleeve`, `polo`,
  `button-up`, `roll-neck` or `hoodie`. The automatic second yarn comes from **shirt**. The folded collar, placket, hood,
  pocket and hem stay solid. `two-tone` gives the sleeves the second yarn, with the seam at the shoulder,
  and a tank top edges in it. Choose `colour-block` to change colour across the chest at 71% of standing height.
- Both ages can use `pinstripes`, `wide-stripes`, `vertical-stripes`, `gingham`, `tartan`, `houndstooth`,
  `herringbone`, `polka-dots`, `flowers` and `camouflage`. The nominal repeat is 60 mm. Around the torso a whole number of tiles fits the estimated girth.
  Pinstripes are about 1 mm wide on 15 mm centres. Wide stripes are 30 mm deep. Gingham squares are 10 mm.
  The print moves with the skin and may stretch over curves. Mipmaps soften the small marks at a distance.
  Existing stripes, checks and marl keep their original scale.
- Choose **pattern** and **shirtAccent** for tops and dresses. Use **jacketPattern**, **waistcoatPattern**,
  **trouserPattern** (including shorts and jeans), **skirtPattern**, **sockPattern**, **hatPattern**
  (knit, cap and felt styles) and **shoePattern** (trainers). Adults also have **tightsPattern**,
  **apronPattern**, **scarfPattern** and **tiePattern**. An apron picture takes precedence on the bib.
  Replace `Pattern` with `Accent` for the second yarn. Choose `auto` (default), a cloth colour or `#rrggbb`.
  For example, try `{"bottom":"shorts","trouserPattern":"gingham","trouserAccent":"mint","socks":"rust","sockPattern":"stripes"}`.
  Each printed panel uses a repeating colour texture. The merged figure packs prints into the same atlas,
  with extra vertices where a triangle crosses a tile boundary.
- **hat** defaults to `none`. For felt, choose `felt` with a feather, `felt-plain` without or `tuft` with a brush.
  Choose `santa` for red cloth with a cream fur brim and pompom. Its fixed colours ignore
  **hatColour**. **hatSize** scales the droop and pompom while the band still fits the head.
  Choose `knit` for a ribbed wool cap with a turned-up cuff in **hatColour**. It stays clear of
  the brows and ears, and **hatSize** scales the cuff's height and the slack on top.
  Choose `cap` for a cotton cap with its peak in front, or `cap-back` to wear it backwards, with the strap
  and the opening over the forehead. **hatSize** scales the peak and the opening.
  The paper cone comes with a pompom (`party`) or streamers (`foil`). **hatColour** uses
  the clothing palette. **hatSize** scales the brim width or cone height from 0.85 to
  1.15, default 1. The band still fits the head. **partyPattern** offers `dots`,
  `spiral`, `stars`, `gores`, `confetti` and `zigzag` on both cones.
- **glasses** defaults to `none`. Choose `round`, `square` or `aviator`. **glassesColour** is
  `black` by default, or `tortoise`, `navy`, `burgundy`, `crystal`, `gold` or `silver`, the last two
  as bare metal. **lenses** is `clear` or `dark`. Every hat fits with glasses.
- **headphones** defaults to `none`. `over-ear` sits round both ears with a band over the hair;
  `neck` hangs round the back of the neck with both cups resting on the upper chest, clear of the
  collar, chin and hair. **headphonesColour** is `black`, `white`, `silver`, `navy` or `red`.
  `over-ear` needs the crown of the head and gives a RangeError together with a hat; `neck` fits
  with every hat.
- **earrings** defaults to `none`. Choose `studs`, `hoops`, `drops` (gold stud, short wire and
  teardrop pearl) or `pearl-studs`. Fitted to both ear lobes and bound to the head bone.
- **necklace** defaults to `none`. Choose `chain` (thin silver chain), `pearls`, `pendant`
  (thin chain with a small gold disc and eyelet) or `gold-chain` (shorter thick gold chain).
  Draped on the skin or cloth, including folded collars, and bound to `upperChest`.
- **ring** defaults to `none`, or `left-thumb`, `left-index`, `left-middle`, `left-ring`,
  `left-little` and the same five on `right`. Fitted round the proximal phalanx of the chosen
  finger and bound to its proximal finger bone.
- **bracelet** defaults to `none`, or `left-band`, `left-braided`, `left-cuff` and the same
  three on `right`. Fitted round the wrist and bound to the lower arm bone.
- **watch** defaults to `none`, or `left-classic` (brown leather strap, light dial), `left-square`
  (black rubber strap, dark dial), `left-sport` (wide green strap, large case, dark dial) and the
  same three on `right`. Fitted proximal of any bracelet on the same wrist, bound to the lower arm bone.
  **watchStrap** and **watchDial** default to `style`, the colours above. Choose a cloth colour or
  `#rrggbb` for another strap or dial. The hands turn light or dark to show on it.
- **metal** defaults to `gold`, or `silver`, `copper` or `titanium`. Tints `ring`, `bracelet`
  and the metal case of `watch`. Choosing a metal without wearing jewellery leaves the figure
  unchanged.
- **tie** defaults to `none`. Choose `long` or `bow` with the top `polo` or `button-up`, since a tie
  needs a collar. A tie closes a button-up shirt around the neck. Choose **collar** `standard`
  for a folded collar or `wing` for two short turned tips. Without a tie the collar stays open.
  On a button-up shirt **shirtButtons** can be `buttons` (default) or `studs` for black shirt studs with gold rims.
  With a t-shirt, roll-neck or christmas-jumper it is left out. **tieColour** uses the clothing palette and **tiePattern** takes `plain`, `stripes`, `dots` and the ten prints above on a 24 mm repeat.
  **tieAccent** is the colour of the stripes or dots: a cloth colour, `#rrggbb`, or `auto` (the default), a paler or darker yarn to suit **tieColour**.
  **tieKnot** is the middle of a bow tie: a cloth colour, `#rrggbb`, or `tie` (the default), the tie's own cloth.
- **scarf** defaults to `none`. `loop` goes once round the neck with both ends down the front, over
  any top or jacket. **scarfColour** uses the clothing palette and **scarfPattern** takes `plain`, `stripes`, `checks` and the ten prints above on a 72 mm repeat.
- **shoeStyle** defaults to `classic`, a plain slip-on with a round toe, a welted
  sole and a heel. Choose `leather` for laced cap toes, `plain`
  for strap loafers, `trainers` for crossed laces and rubber soles, `boots` for
  mid-calf boots with tucked trousers, `sandals` for open toes or `heels` for pumps.
  Sandals fit two straps over the foot and one around the ankle. At 1.75 m stature,
  the straps are 16 mm wide and the tan sole is 18 mm high.
  **shoes** sets the upper or strap colour. `none` removes the shoes in every style.
  On the six fitted styles **shoeEU** accepts whole sizes 36–46. Choose
  **Shoe size (EU)** under Shoes after selecting a fitted style. EU 42 targets
  a 266.7 mm foot before heel lift. We allow two Paris points for toe room,
  giving (size − 2) × 20/3 mm. Each measured heel-to-toe length determines
  the scale for that foot and its width. Outsoles vary by style. This is a
  modelling approximation. Classic and shoes off require the default 0.
  With 0 or an omitted **shoeEU**, **shoeSize** scales length and width around
  the ankle from 0.92 to 1.08, default 1. **heelRise** on pumps raises the ankle
  0.018–0.042 m above its flat position, default 0.036 m. The heel itself is taller
  as the foot pivots about the ball. Stature, seat height and grip stay as requested.
- **hatDetail** and **shoeDetail** default to `high`. Choose `low` on a phone to
  simplify the trim and the soles and halve the print resolution on each axis.
- **eyeDetail** defaults to `high`: the iris lies behind the white of the eye and reflects
  the light as a cornea does, each lid has its lashes, and a line of tears and the pink
  corner by the nose lie between the lids. Choose `low` on a phone or for a figure seen from
  more than about three metres: the iris is drawn on the cornea, the lashes are a line
  painted on the lids, and the eyes take 396 triangles in the same mesh instead of 1,788 in two.
- **hair** is one of 21 cuts, or `none`. `loose`, `waves`, `bob`, `side-bob` and `over-ears` fall
  from a parting over the temples and frame the face. Long hair parts over the shoulders, some
  before them and the rest behind. `chignon` and `top-knot` are loosely wound, and `high-tail`,
  `half-up` and both knots leave a few loose strands by the face. **beard** defaults to `none`. Choose
  `stubble`, `goatee`, `short`, `full` or `full-no-moustache` for a beard. The last
  keeps the cheeks, jaw and chin of `full` and leaves the upper lip bare.
  The original `moustache` grows down past the mouth. `trimmed-moustache`
  clears the lip and turns up at the tips. `pencil` is short and narrow,
  `handlebar` longer with a waxed curl. The combed strands follow the skin
  through a smile, speech and a pucker, also with `expressions: 'live'`.
  **hairColour** also colours the brows, beard and moustache by default.
  Set **eyebrowColour**, **beardColour** or **moustacheColour** to any hair colour
  independently, or use `followHair` to link that area back to the hair. These choices
  also colour stubble. **grey** from 0 to 1 turns the strands grey hair by hair.
- **complexion** is the surface of the skin: `random`, or one of nine saved skins.
  **seed** draws a new random one, and the same seed always gives the same skin.
  **pores**, **freckles**, **moles** and **blotches** set how much there is of each. Lines
  come with **age**. A saved skin has its own pores and lines, and takes the rest on top.
  At high detail a roughness map gives the forehead, nose and lips a narrower highlight.
  Random skin also has a tangent-space normal map for pores, fine lines and lip creases.
  Freckles and moles change pigment alone. Saved and supplied maps keep their own surface
  detail. Low detail paints the face in the existing colour map, with no extra textures
  for skin relief or oil. Skin tone leaves the mesh, rig and facial movements unchanged.
  The saved skins are 403 kB of a browser's compressed download. A host that wears none of
  them can leave them out: let its bundler put `export const skinLibrary = {}` in the place
  of `skin-library.js`, as with Vite's `resolve.alias: [{ find: './skin-library.js',
  replacement: … }]`. Every other choice works as before, and a saved name is refused.
- **stand** is `flat`, `ramp` (12°), `step` (one foot on an 18 cm tread) or `seat`. `ramp`
  and `step` add a separate `Ground` mesh, and `seat` a round `Seat` that you can hide. The
  ramp lifts the whole figure about 9 cm.
- **seat** is the height of the sitting surface, 0.38–0.8 m, default 0.45. Feet that do not
  reach the floor hang. The hips stay over the origin. A free hand lies on the thigh.
- **legs**, **feet** and **rest** choose how a seated person rests. See [Resting poses](#resting-poses).
- **hold** defaults to `none`. Use `left`, `right` or `both` to lift one or both hands
  and close them round an upright object. The palms face inward and the thumbs point up. With both
  hands raised the wrists spread to leave space for two objects. Attach props to
  the grip nodes below, as their positions depend on the pose and radius.
  **grip** is the radius of one object, 15–50 mm, default 35.
  Choose `left-mug` or `right-mug` to include a [coffee mug](#coffee-mug) in
  that hand. These two choices ignore **grip**.
- **skeleton** is `none` or `humanoid`. See [Bones and poses](#bones-and-poses).
- **animation** defaults to `none`. Choose `walk` with **stand** set to `flat` and
  **skeleton** set to `humanoid`. On other ground or without the rig, the studio
  locks the control and the generator returns the chosen pose without a clip.
- **expressions** defaults to `none`, a face fixed as built. Choose `live` with **skeleton** set
  to `humanoid` to change the expressions and the gaze afterwards. See [Live face](#live-face).
  Existing recipes and links keep their original pose.
- **meshes** defaults to `parts`. Choose `merged` with **detail** set to `medium` or `low` to
  [draw the whole person in one call](#one-mesh-for-a-room-full-of-people). High detail always has its parts.

The catalog's `when` rules also lock **seat**, **grip** and the resting poses until they apply.
Studio also enables **seat** on a flat humanoid for the **Sit** action.
A link keeps the selected height. The figure still opens standing.

The default GLB has one mesh for each of `Skin`, `Shirt`, `Bindings`, `Trousers`, `Seams`, `Shoes`, `Soles`, `Eyes`,
`Lashes`, `Mouth`, `Bristles` and `Hair`. `Bristles` holds brows and beard, where every hair is its own
tapered strand, and `Lashes` the same for both lids. Varying just the hairstyle on the default figure gives about 29,000–61,000
triangles. A beard adds up to 27,000 triangles and 1.4 MB. Skin, eyes, lashes and hair carry their colours in
COLOR_0. Skin, eyes and hair also have a PNG texture each: multiply the two, as glTF does. The
hair is cut out with an alpha test, so it needs no sorting. Light a scene for
skin and not for metal: the studio lowers its exposure to 0.62 for people.

`Eyes` is opaque and smooth (roughness 0.24), so a lamp or a window shows in it as a
highlight. Its 128-pixel map holds the iris and the pupil, and the vertex colours the eye
colour and the shade of the lids. Both eyes look straight ahead at rest. Use `humanFace(root).look(side, up)`
for a live gaze. The red of the lips, their furrows, the line between them and the roots of the
lashes are painted on the skin's map, so they follow every face shape and expression.

**Whole figure detail (#143, #284).** Choose `detail: "medium"` for conversation at about
1–2 metres. Adults and children keep the full facial surface, expression targets, eyes,
lashes and brows. Hands also keep their detail for grips. Medium uses `hairDetail: "low"`,
lighter clothing, hats and shoes, and skips the skin relief and roughness maps. Use high
for a close look at skin texture, loose hairs or the folds and edges of clothes.

```sh
node tools/make.js human listener.glb '{"detail":"medium","skeleton":"humanoid","expressions":"live","top":"button-up","shirt":"white","shoeStyle":"trainers"}'
```

Measured with that recipe on Three.js r188, changing only the kind and detail.
The figures use separate parts. Each cell gives triangles and GLB bytes.

| Kind | Low | Medium | High (default) |
| --- | ---: | ---: | ---: |
| human | 7,649 / 1,040,840 | 24,740 / 2,869,624 | 43,612 / 4,050,628 |
| child | 7,576 / 976,588 | 24,439 / 2,779,072 | 43,267 / 3,866,436 |

Merging saves draw calls but can increase file size because expression targets then
span the whole mesh. Hair length, beards, accessories and clothing change the savings.

Choose `detail: "low"` for people a few
metres away, around 200 screen pixels per metre. The seated guest above
uses 6,855 triangles for the person, plus 192 for the seat. A sample of five
dressed adults including a full beard, a checked shirt and a polo ranged
from about 6,850 to 7,950 triangles, excluding seats and props. This is a target.
Hats, extra layers and long hair can add more. At face distance you can
see the coarser cheeks, fingers, folds and sparser beard. Under a shirt the coarse trousers end about
12 mm above its hem, with every point near it and at the hips kept, so they stay behind the hem when a leg moves.

The default `detail: "high"` keeps existing recipes and enables the separate
`hairDetail`, `eyeDetail`, `hatDetail`, `trouserDetail` and `shoeDetail` choices. Low uses fewer hair samples
and the low eye, hat, trouser and shoe levels regardless of those choices. Its eyes have nine sides. Switching back
in the studio restores them. Set detail at generation time. The same bones,
grips, fabric motion and poses work at all three levels. Vertex numbers differ
between levels. For matching vertices use the same level and cut.

Low still builds the shared surfaces and solves the grip on the full hand.
Generation stays synchronous unless you
[make the person over several frames](#a-person-over-several-frames). The people sync module includes a 77 kB
table of triangle indices decoded on first use of medium or low detail. After changing the base
surface, cuts or contact landmarks, regenerate with the locked Three version
using `node tools/people-detail.js`. It cuts one half of the skin and mirrors it, so both sides of a face stay alike. Add `--check` to verify the committed table.

##### One mesh for a room full of people

```sh
npm run make -- human guest.glb '{"detail":"low","meshes":"merged","skeleton":"humanoid","shirt":"red","top":"button-up","pattern":"checks"}'
```

With `meshes: "merged"` a person at medium or low detail is one mesh, `Figure`, with one material. Skin, eyes, hair and
clothes share one picture, and a smaller one holds the roughness and metal of each part. Only what is
transparent stays a mesh of its own, such as `Lenses`. The seat, the ground and anything in a hand are separate as before.

| Low detail | Parts | Merged |
| --- | ---: | ---: |
| Draw calls, the default person | 10 | 1 |
| Draw calls, eight different people | 90 | 9 |
| The same eight with one shadow light | 178 | 17 |
| Build time, one person | 388 ms | 414 ms |
| Build time, eight different people | 2.9 s | 3.1 s |
| Vertices, the default person | 4,304 | 4,381 |
| Pixels of texture in memory, without mipmaps | 1.4 MB | 1.9 MB |
| GLB | 489 kB | 503 kB |

One of the eight wears glasses, which take the ninth call. The times are medians
in Node on a busy four-core machine. Merging adds about 30 ms per person, so it saves draw calls and not build time. The weave and stitches repeat within 12 mm and become their mean colour and roughness. Patterns,
prints and hair keep theirs. The pale bloom at the edges of cloth becomes a little light all over it.
At 200 pixels per metre that is hard to see. Use the parts for a close-up of the clothes.

The bones, actions and fabric motion work as with the parts, also after a GLB round trip.
`userData.parts` on `Figure` lists the first vertex and the number of vertices for each part, and
[figurePart(root, 'Shirt')](src/merged-figure.js) returns them.
The actions need that list, so keep the order of the vertices if you process the file.
`partBox(root, 'Eyes')` gives the space that a part fills in its present pose. To colour or hide a part on its own, use `parts`.

##### A person over several frames

`human` holds the page while it works. When a guest has to come in while the room is already
moving, use [humanSteps](src/people.js). It makes exactly the same person, and is a generator
that yields wherever `spent()` returns true:

```js
import { humanSteps } from './src/realism-foundry-3d/people.js'

let frameEnd = 0
const steps = humanSteps({ seed: 7, detail: 'low', meshes: 'merged', skeleton: 'humanoid' }, () => performance.now() > frameEnd)
let next = steps
renderer.setAnimationLoop(() => {
  frameEnd = performance.now() + 4 // Milliseconds of this frame for the guest.
  const step = next?.next()
  if (step?.done) { scene.add(step.value.root); next = null }
  renderer.render(scene, camera)
})
```

A step can run past `spent()` by as long as the longest piece of work between two questions.
Best of five runs in Node on a four-core machine:

| Person | `human`, in one go | Longest step |
| --- | ---: | ---: |
| Low detail, one mesh, sitting with a glass | 540 ms | 6 ms |
| Low detail, separate meshes | 520 ms | 5 ms |
| Low detail, walking | 510 ms | 8 ms |
| Low detail with a mug | 440 ms | 8 ms |
| High detail | 610 ms | 8 ms |
| High detail with live expressions, a skirt and a seat | 780 ms | 10 ms |

The first person of a visit also unpacks the body, and the browser has not compiled the code yet.
In Chromium on the same machine its longest step was 15 to 18 ms, and the first mug took 14 to 24 ms.
All the steps together take about as long as `human` does.

Several people can be made at the same time, each with steps of their own. To give one up, stop
calling `next()` and drop the generator. Nothing reaches the graphics card before you draw the
finished person, so there is nothing to dispose. The first draw still sends its geometry and
textures and may compile a shader. Call `renderer.compileAsync(root, camera, scene)` before
adding the root when that shows.

**Hair detail with whole figure detail set to high.** Use `hairDetail: "high"` (default) in the Studio face view,
about 0.65 m from the eyes. Short strands thin out at the hairline and the nape.
The scalp contributes more colour towards their tips. Layers of tapered locks
and a few loose strands break the outline. The chignon sits higher at the
back so the coil shows from the front. `hairDetail: "low"` is for full figures
a few metres away. It keeps the same cut with fewer samples and omits the
flyaways. Pick the level at generation time. It does not change brows, beard
or hat detail. `hair: "none"` omits both the hair and its shading.

Skin vertex colours include soft contact darkening within 26 mm of hair
samples on the reference head. This stays with the skin when posed and
survives export. It does not follow a moving light. Locks follow the existing
head, neck and shoulder weights. Very fine strands can disappear at distance.

Counts for the `Hair` mesh alone, including any tie, before or after GLB export.

| Cut | High vertices | High triangles | Low vertices | Low triangles |
| --- | ---: | ---: | ---: | ---: |
| `none` | 0 | 0 | 0 | 0 |
| `buzz` | 4,758 | 5,936 | 1,202 | 1,592 |
| `cropped` | 11,414 | 14,064 | 2,000 | 2,504 |
| `short` | 11,414 | 14,064 | 2,000 | 2,504 |
| `tousled` | 12,532 | 16,080 | 2,168 | 2,784 |
| `side-parting` | 11,414 | 14,064 | 2,000 | 2,504 |
| `combed-back` | 11,414 | 14,064 | 2,000 | 2,504 |
| `curly` | 16,791 | 21,216 | 2,042 | 2,312 |
| `over-ears` | 16,662 | 21,644 | 3,005 | 3,904 |
| `balding` | 6,294 | 8,048 | 1,454 | 1,880 |
| `pixie` | 12,532 | 16,080 | 2,168 | 2,784 |
| `curls` | 16,791 | 21,216 | 2,042 | 2,312 |
| `bob` | 17,547 | 22,928 | 3,005 | 3,904 |
| `side-bob` | 16,367 | 21,216 | 3,005 | 3,904 |
| `loose` | 22,624 | 29,900 | 3,860 | 5,164 |
| `waves` | 19,379 | 25,192 | 3,395 | 4,464 |
| `half-up` | 23,887 | 31,820 | 4,201 | 5,684 |
| `high-tail` | 14,988 | 19,176 | 2,350 | 3,104 |
| `low-tail` | 14,988 | 19,176 | 2,350 | 3,104 |
| `plait` | 15,756 | 19,560 | 2,538 | 3,440 |
| `top-knot` | 15,037 | 19,408 | 2,713 | 3,584 |
| `chignon` | 15,037 | 19,408 | 2,713 | 3,584 |

Choosing `shirt: "none"` swaps `Shirt` and any tailoring for `Arms`, `Midriff` and either
`SportsTop` with `Shoulders` or `Chest`. The latter uses 1,316 triangles at high detail and 390 at low detail.
Nipple relief and tint follow the existing skin vertices and their bone weights.
The other choices swap `Trousers` for `Briefs` and `Legs`, or `Shoes` and `Soles` for `Feet`. A figure with
bare legs and classic shoes also has `Ankles`. The bra and briefs have a closed
lining. The waist and leg openings share positions and bone weights with the
midriff and thighs. The data contains no pelvic skin under the briefs.
`bottom: "skirt"` or `"dress"` swaps `Trousers` and `Seams` for `Briefs`, `Legs` and `Skirt`.
With trousers and no shirt, `Tuck` extends the midriff inside the waistband.
Additional skin surfaces use the selected skin tone. The face map stays on `Skin`.
The exposed toes move together on each foot's existing toe bone.

In code, `human(options).root` from [people.js](src/people.js) is synchronous. The sync
module is `people`. It includes the shared mug and its TypeScript helpers.
Its data files total 1.90 MB, so load it when a figure is needed. One
figure takes up to a second to make. Make it once and keep it.

##### A person from a worker

Each person takes about half a second of work, and several times that on a phone. A worker can do it all
while the page keeps drawing. Three.js objects cannot be posted, so
[packFigure and unpackFigure](src/figure-parcel.js) carry the finished person as plain data:

```js
// guests.worker.js
import { human } from './src/realism-foundry-3d/people.js'
import { packFigure } from './src/realism-foundry-3d/figure-parcel.js'
onmessage = ({ data: { id, options } }) => {
  const parcel = packFigure(human(options).root)
  postMessage({ id, parcel }, [parcel.buffer])
}
```

```js
// On the page
import { unpackFigure } from './src/realism-foundry-3d/figure-parcel.js'
const worker = new Worker(new URL('./guests.worker.js', import.meta.url), { type: 'module' })
worker.onmessage = ({ data: { parcel } }) => scene.add(unpackFigure(parcel))
worker.postMessage({ id: 1, options: { seed: 7, detail: 'low', meshes: 'merged', skeleton: 'humanoid', expressions: 'live' } })
```

The person is the same as the one `human` returns: bones, parts, pictures, live face, grips, skirt
and tights. `humanFace`, `figurePart`, `contacts`, `skirtHanger` and `humanActions` work on them.
A low-detail person in one mesh is a parcel of 2.6 to 2.8 MB. Packing took 2 to 3 ms and unpacking 1 to 3 ms in
Node on a four-core machine.

- Unpack each parcel once. Its buffer becomes the person's own vertices and pictures.
- The page does not need `people.js`, which is most of the code of a person. Import it only in the worker. The named
  colours are in [human-colours.js](src/human-colours.js) and the live face in [human-face.js](src/human-face.js).
- Draw the person once before they are seen, to send the vertices and pictures to the graphics card.
- A parcel carries what the generator makes: groups, bones, meshes, built-in materials and plain pictures.
  Anything else, such as your own shader, a light or a canvas, throws an error. Add it after unpacking.

### Bones and poses

![Two people sit and two stand, with glasses from this repository in their hands](examples/poses.jpg)

```sh
npm run make -- human guest.glb '{"stand":"seat","seat":0.45,"hold":"right","grip":0.033}'
npm run make -- human walker.glb '{"height":1.72,"skin":"tan","shirt":"teal","trousers":"navy","skeleton":"humanoid","animation":"walk","hold":"right-mug"}'
```

Whatever the pose, a figure without a skeleton is a statue of plain meshes. With
`humanoid` the body and clothes share the same 52 bones. A skirt or a dress adds 72 of its own, and a [live face](#live-face) four for the eyes. Props stay rigid.

- The bones have the names of [VRM's humanoid](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md):
  `hips`, `spine`, `chest`, `upperChest`, `neck`, `head`, and for `left` and `right`
  `Shoulder`, `UpperArm`, `LowerArm`, `Hand`, `UpperLeg`, `LowerLeg`, `Foot`, `Toes` and
  three bones for each finger, such as `leftIndexProximal`.
- At rest every bone has the figure's own axes: +X to its left, +Y up, +Z forward. The arms
  hang at rest, so an animation made from a T-pose has to be retargeted.
- At rest the knees of both adults and children bend about 5° forward. For a custom walk,
  read the hip, knee and ankle positions from the new figure when you replace an older one.
- Lift the `Shoulder` a little when an arm goes above the shoulder, as people do.
- A hand closed round an upright object has an empty node, `leftGrip` or `rightGrip`, at the middle of
  the grip with +Y up along it. Put a glass there, lowered so that the grip meets its side:

```js
const { root } = human({ hold: 'right', grip: .036, skeleton: 'humanoid' })
const beer = glass({ shape: 'stout' }).root
beer.position.y = -.075
root.getObjectByName('rightGrip').add(beer)
```

One radius suits a straight glass. Pass the outline of what is held as `held`, in metres,
and every finger closes until its skin meets the wall, stem, foot or handle at that height.
It replaces **grip** and works for either hand or both. No prop is added.

| `held` | |
| --- | --- |
| `radius(y)` | Outer radius at a height |
| `from`, `to` | The lowest and highest point. `from` is 0 unless given |
| `at` | The height of the middle of the fingers. Under 11 mm radius there, the hand takes it as a stem |
| `handle` | Optional. `{ path, tube }`, points `[out from the axis, height]` along its middle and its radius. The fingers go through it and the thumb rests on top |

The grip node then lies on the axis of the glass at `at`, with +X toward the handle:

```js
import { GLASS_SHAPES, outerRadius } from './glass.ts'
const s = GLASS_SHAPES.beerMug, m = .001
const held = { radius: y => outerRadius(s, y / m) * m, to: s.outer.at(-1)[1] * m, at: s.hold.at * m,
  ...s.hold.part === 'handle' && { handle: { path: s.handle.path.map(p => p.map(v => v * m)), tube: s.handle.tube * m } } }
const { root } = human({ hold: 'right', held, skeleton: 'humanoid' })
const beer = glass({ shape: 'beerMug' }).root
beer.position.y = -held.at
root.getObjectByName('rightGrip').add(beer)
```

`held` is for code, as the outline is a function. Fitting takes 0.2–1.5 seconds more, so keep the
figure. Skin may give up to 1.5 mm at a fold. Very large hands do not fit an Irish coffee glass:
from about 2 m the thumb stays off its handle. [grip.js](src/grip.js) closes the hand.
A glass held less than 5 cm above its foot, such as a tumbler, gets a level hand, so the
forearm stays above the table. A project with its own rigged figures can install the
`grip` module alone and call `holdVessel` with a `poser` on bones named as here.

A project with a head of its own can install the `hair` module alone. `growHair(style, { skin,
shirt, age, figure, detail, length })` in [hair.js](src/hair.js) takes the triangles of the
bare head and of the clothed shoulders in millimetres from the middle of the eyes, and returns
the hair in the same place. Draw it with `strandTexture()`, `alphaTest: .4` and both sides,
in vertex colours made from `tones`. Skin shows through by `scalp`, `band` is the hair tie, and
`light()` tells how much the hair darkens a point of the skin. `length` from .5 to 1.3 cuts or
lets out any style. Detail `low` has 1,600–5,700 triangles and `room` 550–1,450.

Long hair on that head can [swing](#long-hair-in-motion) too. Make the mesh a direct child of an owner in the
head's frame, in metres, and call `hangHair(owner, mesh, hair, to, { head, body, size })` from
[strands.js](src/strands.js). `to` turns a point in the hair's millimetres into the mesh's metres. `head`
and `body` name the bones, and `size` is the head against an adult's. Then start `clothMotion`
on the model. Pass `pressed: true` to `growHair` when headphones cover the ears.

For a host's own oval hat, pass an extra `hat` to `growHair`. For example,
`{ width: 162, depth: 210, z: -77, rim: 28, top: 115 }` gives the full inside
width and depth, the centre along Z, and rim and ceiling heights in mm.
The locks lie close to the measured skull, fit inside that oval above the
rim and come free below it. Fit the opening around the bare head first.
For a shaped Foundry hat use [fitHeadHat](src/hats.js) instead.

`hairDye(hair, { colour, skin, grey, band })` gives a flat array of linear RGB
values for the vertex colours. It handles the grey mix, lift for the strand
texture, skin showing through and a tie in the optional band colour. Clamp
values to 1 for glTF. For two bones, `hairHold(y)` gives the head's weight
for a strand vertex at y mm. Put the remaining weight on the shoulders.
The transition defaults to −190 through −70 mm and the second and third
arguments change those heights.

##### Beard and eyebrows on a host head

Use `growBristles` from the same `hair` module. Supply Three.js BufferGeometry
in **metres**, +Y up, +Z forward and centred between the eyes. Use a bare skin
surface with outward winding. Both indexed and plain triangles work.
`rest` is the template for the growth pattern, with the same vertex order
and triangles as `skin`. Give the horizontal distance to one eye and the
height of the closed mouth seam on the template in **millimetres**.

```js
import { growBristles, hairColours } from './src/realism-foundry-3d/hair.js'

const { geometry, shade } = growBristles('full', {
  rest, skin: face.geometry, grid: true, eyeX: 32, seam: -64,
  colour: hairColours.brown, skinColour: 0xe2a684, grey: .3, detail: 'low'
})
const bristles = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
  vertexColors: true, side: THREE.DoubleSide, roughness: .56
}))
bristles.morphTargetInfluences = face.morphTargetInfluences
face.add(bristles)
```

The position targets keep the skin's order, names and absolute or relative
convention. The base normals shade the strands throughout each expression.
`grid: true` takes sampling areas and initial tangents from the template.
Keep that same rest geometry, landmarks, detail, cut and `browHeight`
when blending head shapes. Without a grid, a larger cheek can grow more hairs.

With `grid: true` the brows also have the same hairs, in the same order, for every `brows` and `figure`. All are rooted
where the thickest brow has them, and those outside a thinner one shrink to nothing at their root. So the thickness
can be a morph target between `brows: -1` and `1`.
The result also gives `regions` and `roots`, the region name and first skin
triangle vertex for each strand in order. Inputs stay untouched.

Multiply the skin's original linear RGB by the flat per-vertex `shade`
multipliers once. Use a fresh copy for each look. This is where stubble
appears. Choose any key of `beardStyles`, including `none` for brows alone.
`eyebrowColour`, `beardColour` and `moustacheColour` default to `colour`.
Supply Three.js colours or hex values. `grey` and `figure` range from 0 to 1,
defaulting to 0 and 1. `brows` and `browHeight` range from −1 to 1 around 0.

`together`, a whole number from 1 to 16, is how many hairs of the beard one stands for. It is as much wider as it
replaces. The default is 1 at `high` and 8 at `low`. On the ellipsoid below a full beard at high detail has 12,027 triangles,
with `together: 3` 4,878 and with 8 2,616, brows included. They keep their own hairs.

`growBristlesSteps(beard, options, spent)` makes the same a little at a time, as `growHairSteps` does, so that a player
can change their beard without the picture stopping.

On a 64 × 48 ellipsoid with a full beard and both brows, high detail
made 11,589 triangles versus 4,266 with Lunden's three-hair bundles.
At phone detail (`low`) both group eight beard hairs into one triangle.
This filled the patchy cheeks left by groups of sixteen on vertex-shaded
skin. Foundry kept 102 triangles across the brows to follow the skin,
giving 550 total versus Lunden's 528. Counts vary with the surface.

[skeleton.js](src/skeleton.js) holds the bones and poses. With a mug, the grip
node sits on the centreline at the outermost bend of the handle and already
carries the cup. The index passes through the opening, the thumb presses down
and the middle finger supports the lower curve. [mug-grip.js](src/mug-grip.js)
fits the hand to one fixed size for every figure, including seated poses.
The 90 mm tall mug uses `{ radius: .04, handle: .029, tube: .004, attachment: .0495 }`.
Changing its dimensions would require fitting the hand again.

##### Pose a person from a few targets

![Two people with a glass rest a hand on a table, drink, get up, stand and walk](examples/live-pose.jpg)

[live-pose.js](src/live-pose.js) poses a person in every frame from what the host decides: how far they have
risen from their seat, how they lean and look, where a glass and a free hand are and where the feet stand. It works
out every joint from that. Use it where the recorded [actions](src/human-actions.js) do not fit, such as in a room
where people sit at tables, drink and come and go. Make the person standing:

```js
const { root } = human({ skeleton: 'humanoid', meshes: 'merged', expressions: 'live', hold: 'left', grip: .033 })
const seat = { height: .47 }                       // also legs, as human has them, and lap
const live = livePose(root, { seat, sits: seatedPose(root, seat) })
const pose = newPose()                             // one for each person, changed in every frame
Object.assign(pose.feet.left, live.feet.left)      // where their feet are as made
Object.assign(pose.feet.right, live.feet.right)
pose.hands.left.at.set(.1, .95, .35)               // the middle of the grip
Object.assign(pose.hands.right, { rests: 1, lap: 1 })
live.pose(pose)
```

Everything is in the person's own frame: metres and radians, +Z ahead, +X to their left, the floor at 0.

| In `pose` | |
| --- | --- |
| `risen`, `bob`, `eased` | 0 on the seat to 1 standing; metres up or down; −1 to 1, the weight on the right or left leg |
| `afoot` | 0 with the feet as they are when seated to 1 where `feet` says |
| `trunk`, `head` | Which way each faces, as quaternions. Neck, head and eyes share the difference |
| `feet.*.ankle` | To pull a standing figure's foot, give its ankle a `Vector3` in metres in the figure's coordinates. Set it back to `null` to return to the walking controls below |
| `feet.left`, `feet.right` | `x`, `z` of the ankle; `yaw`; `pitch` with the toes down; `flex` 0–1, how far the toes bend back; `lift` |
| `hands.*` around something | `at` and `turn` of the grip, +Y up along what is held; `open` 0–1; `elbow`, which way it points |
| `hands.*.wrist` | To pull an empty hand, give the wrist a `Vector3` in metres in the figure's coordinates. The hand follows the forearm. Set it back to `null` to use the free hand controls below |
| `hands.*` free | `rests` 0 beside them to 1 where it is asked to be; then `lap` 1 on its own thigh, or `at`, `along` and `facing`: the middle of the palm, where the fingers point and where the palm faces. `swing` of a hanging arm. `pinch` takes something small between thumb and index finger: −1 is a hand as it was, 0 one open round it and 1 one closed on what is `thickness` (2–12 mm) thick. From 0 `at` is where the fingertips meet, so bring that to a bowl and to `mouthAt`; on the way there from −1 it goes over from the middle of the palm |
| `smile`, `speech`, `blink`, `browLift` | 0–1, and `browLift` from −0.4, with a [live face](#live-face) |

- In a step, `lift` is the clearance in metres above the floor. For a pitched foot the solver uses the
  fitted sole and exposed instep, including toe weights. The standalone `ankleHeight` helper estimates
  support from four dimensions for hosts that only have shoe measurements.
- In a wider stance the hips settle just far enough for both legs to reach their targets, up to 2 cm at 1.75 m tall.
  This happens in `poseTrunk`, before `mouthAt`. A pulled ankle does not lower the hips.
- `seatedPose` takes about as long as the person does to make. It returns plain data, so call it in the
  same worker and post it along. `seatedPoseSteps` does it in steps.
- `seat.lap` says how far along the thigh, from hip to knee, a free hand lies with `lap` 1. Left out it is .52. Give
  less when the forearm would meet the edge of a low table: down to .28, or .2 with crossed ankles and .4 in a skirt.
  Nearer the hip the hand would go into a coat or the gathers, so that is refused, as is any `lap` with crossed knees.
  Pass the same seat to `seatedPose` and `livePose`.
- `seat.ring` `{ y, radius }` puts the feet on a stool's ring. `seat.clear` `{ x, z, radius }` keeps them beside a table's foot.
- To drink, call `poseTrunk(pose)`, bring the glass to `mouthAt(point)` and call `poseLimbs(pose)`.
- The hand turns a little round a glass to meet the forearm. Pass `round: false` for a handle.
- For a head drag, call `turnHead(pose, side, up, tilt)` after setting `pose.trunk`.
  It writes `pose.head` from absolute angles in radians relative to the trunk.
  Positive values turn left, look up and tip the crown to the right, respectively.
  The animation limits are 1.25 sideways, 0.6 up or 0.78 down, and 0.5 for tilt.
  Combined turns share one limit. `turnHead(pose, 0)` looks straight ahead.
  Setting the quaternion directly still leaves the angles to the host.
- Set `pose.feet.left.ankle` or `pose.feet.right.ankle` while dragging. The knee bends forward,
  the shoe follows the shin and the other leg keeps its pose. The target stops at the floor,
  the joint limits or the length of the leg. Read the resulting `leftFoot` or `rightFoot` bone
  position after posing. This moves the leg only. The host chooses how the body balances.
- Update `pose.hands.left.wrist` or `pose.hands.right.wrist` as you drag. The elbow bends and
  the shoulder follows a long reach. The wrist can stop short of the target at full stretch,
  near the shoulder or to clear the body and clothes. Read the actual position from the
  `leftHand` or `rightHand` bone after posing. You can still set `gesture`. A grip takes
  precedence, so set `grasp` to 0 first if the hand is holding something.
- On its way down from a table or a thigh, an empty hand goes up and out round the clothes. Move `rests` from 1 to 0 over about a second.
- An empty hand never goes into the person's own hips, thighs, trunk or clothes, wherever `at` is. It goes round them, out to its own side,
  so it can be some way from `at` then. On its own thigh it rests on the cloth. [own-body.js](src/own-body.js) holds that.
  At setup this uses the merged figure or the separate meshes bound to the same bones as `Skin`,
  including at high detail and after loading a GLB. Keep the clothes beside `Skin` in the figure
  when calling `livePose`. Props attached to the hand are outside that measurement.
- A host with a head of its own gives the place of its lower lip from the head's joint with `useMouth(point)`.
- `reset()` gives the person back as made. `withinGaze`, `twistOf`, `ankleHeight` and `seatFeet` are exported for the host's own motion.
- One frame took 0.1 ms in Node on a four-core machine, and 0.6 ms with a skirt while the legs move.

#### Picking things up and putting them down

Set `grasp` on either hand, including one made empty. Leave it at `null` to keep that hand's original
behaviour. `live.held` and the model's Grip nodes still describe the recipe. For a changing grip, use
`live.grips.left` or `live.grips.right` after posing.

```js
const { left, right } = pose.hands
left.at.set(.115, 1.22, .34)
right.at.set(-.115, 1.22, .34)
Object.assign(left, { grasp: 1, radius: .042, taper: .16 })  // a glass wider at the top
Object.assign(right, { grasp: 1, radius: .01, round: false }) // a thin handle
live.pose(pose)
glass.position.copy(live.grips.left.at)  // glass centred at grip height in the person's frame
glass.quaternion.copy(live.grips.left.turn)
```

- Animate `grasp` from 0 (free) to 0.5 (open at the object) to 1 (closed), then back to let go.
  The free hand can reach with its palm open, relax or point. Set `gesture` to `'open'`, `'relaxed'` or
  `'point'`. Leave it at `null` to follow the arm. Set `open` to 0 for a full grip.
- Give each hand its own radius in metres, 0.010–0.060, default 0.035. At height `y` from the grip
  along the object's +Y, the radius is `radius + taper*y`. Taper defaults to 0 and runs from −0.2
  to 0.2. Use a straight wall for a thin handle. Out-of-range values throw a RangeError when used.
  The hand can turn around that axis unless `round` is false. Use the reached turn for a handle.
- The [fit](src/live-grip.js) measures the weighted skin and its edges. It reuses the same working
  space and keeps the last fit until radius or taper changes. The elbow moves out of the clothes first.
  If there is no room or the target is too far, place the object at the reached grip. The host still
  keeps the object itself clear of clothes, furniture and the other hand.

For an object fitted when the person was made, set `hand.fitted = true` before animating
`grasp`. This uses the original fit throughout the movement, including for a shaped glass.
It ignores `radius` and `taper` and requires a grip on that side. With `grasp` left at
`null` the original behaviour is unchanged.

To rest that hand on a table, start at `grasp = 1` and open at the object by going to .5.
Set `rests = 1`, `facing.set(0, -1, 0)` and `along.set(0, 0, 1)` for a palm down with fingers
pointing forward. As `grasp` falls from .5 to 0, move `at` clear of the object and down to
the surface. At 0 this point supports the palm. Reverse the path to take the object again.
The host supplies the path and keeps the object still while the hand is away.

#### Reaching over planted feet

A standing person can give at the hips and turn an open palm back toward the forearm.
Pass a second argument to `live.pose`. Both adjustments are optional.

```js
pose.risen = pose.afoot = 1
live.pose(pose, {
  elapsed: 1/60,
  give: { most: .14, pace: .7, ease: .25, forward: true, above: .9 },
  wrists: { limit: 1.5, toward: 1.2, right: 1 }
})
```

- `give` moves the hips along local Z for a changing grip (`grasp` at least .5,
  without `fitted`). Set `most` in metres in either direction, `pace` in m/s
  and `ease` in m/s back toward centre. A strained wrist can also move the hips
  back, by `room` metres per radian beyond `bent` (defaults .15 and 1.3).
  Set `forward: false` at a barrier. Targets below `above` metres (default 0)
  do not move the hips. The feet keep their targets. Choose distances the legs
  can reach and read the actual grips for anything beyond reach.
- Supply `elapsed` seconds since the last frame for smooth travel. Omit it on
  a cut to solve from centre at once. Posing without `give` clears the offset.
- `wrists.limit` is the desired maximum bend in radians for an open palm
  (`rests: 1`). A smaller `toward` can apply on the way to an object. Set
  `left` and `right` from 0 to 1 to blend in that correction by hand.
  Two passes aim the palm. The correction fades as `grasp` goes from .35 to .5.
  Neither adjustment edits the supplied pose or moves the root.

#### Follow a host's own pose

![Seven people stand, crouch, sit, drive, cycle, lie and swim](examples/follow-pose.jpg)

[follow-pose.js](src/follow-pose.js) puts a person in the pose of a figure the host already animates, in any position.
The host says where the hips, wrists and ankles are and how each part is turned. Every joint between is worked out
here with the person's own lengths. Use `livePose` above for somebody the host describes by what they do.

```js
import { followPose, newTargets } from './src/follow-pose.js'
const { root } = human({ skeleton: 'humanoid', meshes: 'merged' })
const live = followPose(root, { stands: { hips: .93, ankles: .08 } }) // how high those are when the host's figure stands
const targets = newTargets()                       // one for each person, changed in every frame
targets.hips.at.set(0, .45, 0)                     // between the hip joints
targets.feet.left.at.set(.1, .08, .5)
targets.hands.left.at.set(.15, .58, .28)
live.pose(targets)                                 // after the right side too
```

Everything is in the person's own frame: metres and radians, +Z ahead, +X to their left, the floor at 0. Turns are
quaternions. A turn that changes nothing is a part as it is when standing, with the arm, hand and fingers straight down.

| In `targets` | |
| --- | --- |
| `hips` | `at` between the hip joints and its `turn`. `follow` 1 lets the pelvis tilt with the trunk, for a host whose hips stay level when it bends or lies down |
| `trunk`, `head` | Which way each faces. The spine and the neck share the difference |
| `feet.*` | `at` the ankle, `turn` of the sole and `knee`, which way it points. `free` 1 for a foot that stands on nothing: it keeps the bend of the host's knee instead of its place |
| `hands.*` | `at` the wrist, `turn` and `elbow`, which way it points. `curls` holds `[knuckle, middle joint]` for the index, middle, ring and little finger and the thumb, 0 straight. `null` leaves the fingers as made |
| `hands.*.free` | 1 for an empty hand and 0 for one that holds or touches something, which stays exactly where it is |

- Taller and shorter people than the host's figure stand with their soles on the floor and as straight legs, and keep
  their hips on the same seat. Crouching mixes the two.
- An empty hand keeps out of the thighs, trunk and clothes, at most 5 cm from where it was put. Over its own raised
  thigh it lies flat on the cloth. Change `free` over a fifth of a second when a hand takes something.
- Nothing is eased here. The host's own figure decides how fast anything moves.
- A skirt is not hung. Call `skirtHanger` from [skirt.js](src/skirt.js) once before the first pose and its `hang()`
  after one that moved the legs. It costs more than the rest, so somebody far off can do with fewer.
- One frame took 0.3 ms in Node on a four-core machine, and the setup 5–40 ms.
- `reset()` gives the person back as made.

### Resting poses

With **stand** set to `seat` a person can also rest on a table, cross the legs and use a stool's ring.
These options do nothing in other stands.

```sh
npm run make -- human at-the-table.glb '{"stand":"seat","rest":"left","surface":0.75,"hold":"right","legs":"right-ankle"}'
npm run make -- human on-a-stool.glb '{"stand":"seat","seat":0.76,"feet":"ring","ringHeight":0.3,"rest":"right","surface":1.04}'
npm run make -- human turned-to-the-room.glb '{"stand":"seat","seat":0.76,"rest":"left","surface":1.04,"surfaceEdge":0.45,"surfaceTurn":50}'
npm run make -- human crossed-knees.glb '{"figure":0,"bottom":"skirt","stand":"seat","legs":"left-knee"}'
```

- **legs** is `apart` by default. `left-knee` lays the left thigh over the right one, and `left-ankle`
  crosses the left shin in front of the right one with both feet by the floor. `right-knee` and
  `right-ankle` are the other way round.
- **feet** is `floor` by default. `ring` puts both feet on a round tube 18 mm thick, or with crossed knees the
  lower one. **ringHeight** is the height of its middle, 0.05–0.45 m, default 0.05, and **ringRadius** its
  radius, 0.1–0.25 m, default 0.145. The ring has the middle of the seat, 2 cm ahead of the origin.
- **rest** is `none` by default. `left`, `right` or `both` lays that hand flat on a level surface.
  **surface** is its height, 0.65–1.2 m, default 0.75, and **surfaceEdge** how far its near edge is ahead of
  the origin, 0.15–0.5 m, default 0.26. The wrist lies just inside the edge or 0.2 m ahead of the shoulder,
  whichever is further. With the edge at 0.15 m the hand of a man of 1.75 m ends about 0.4 m ahead.
  When the hand would not reach, the arm straightens and the trunk leans, by up to 30 degrees with the head level.
- **surfaceTurn** lets the edge run aslant, in whole degrees from −60 to 60, default 0. Then **surfaceEdge** is the
  distance straight in to the edge. Above 0 the surface lies toward the person's left, so rest the left hand, and
  below 0 toward the right. A guest turned 50° from a counter uses 50 or −50. At 60 the elbow needs the edge at
  about 0.35 m, and tall people further off.
- `Seat` becomes an open stool with a ring, and `Surface` is a table 1 m wide. Both are separate meshes
  that you can hide.

All sizes are used as given. A pose that does not fit is refused with a RangeError that says what to
change, for example when the hand does not reach, the board cuts the thighs or the calves meet the seat.
A leg over the knee needs free space above it, so it does not go under a table. Crossed ankles do.
What a hand holds is lifted clear of the table and of a raised knee.

Crossed knees take longer to make than the other poses, since both legs give way where they meet. Use
[`humanSteps`](#one-mesh-for-a-room-full-of-people) to spread the work over frames.

### Walking

[Walker](examples/walker.glb) starts at rest with a mug in the right hand.
Play the `Walk` clip for two steps in 1.1 seconds. It loops in place. To walk
across a level floor, advance along local +Z by `root.userData.stride` metres
per loop (1.16 m for a 1.75 m figure). The contact timing and ankle roll in
[walk.js](src/walk.js) use the actual soles or bare feet.

```js
const { root } = human({ skeleton: 'humanoid', animation: 'walk', hold: 'right-mug' })
const [clip] = root.animations
const mixer = new AnimationMixer(root)
mixer.clipAction(clip).play()
function tick(seconds) {
  mixer.update(seconds)
  root.translateZ(root.userData.stride * seconds / clip.duration)
}
```

Pass `animations: root.animations` to Three.js's GLTFExporter. With GLTFLoader,
take the clip from `gltf.animations` and use `gltf.scene.getObjectByName('Human')`
for the root. Use `SkeletonUtils.clone` for independent copies.

### A picture on the skin

`skinPicture` lays a picture of yours, such as a tattoo, on a forearm of a figure with a skeleton:

```js
import { human, skinPicture } from './realism-foundry-3d/people.js'

const { root } = human({ skeleton: 'humanoid' })
skinPicture(root, { picture: { data, width, height }, side: 'left', colour: '#252b33' })
```

`data` is RGBA, with the rows from elbow to wrist and the columns toward the thumb. Alpha says how much covers the
skin, and `colour` tints the rest, so give a drawing in one ink as white. **from** and **to** place it between elbow (0)
and wrist (1), 0.22–0.64 by default. **width** is how far it goes round the arm (1.6 rad) and **turn** how far its middle
is turned from the back of the arm toward the thumb (0.5 rad). The edge texels are made clear.

It is a mesh of its own, `Skin picture`, on copies of the skin's triangles with their bones, so it follows every pose at
all three levels of detail, merged or not, and is kept in a GLB. It costs one draw call and about 30 triangles at low detail.
A sleeve hides what it covers, and where no skin is left the answer is null. Only the host has the picture.

### Rain and snow

`rainOn` lets rain and snow lie on a person who has come in from it, adult or child, at either detail, merged or not:

```js
import { human, rainOn } from './realism-foundry-3d/people.js'

const { root } = human({ jacket: 'blazer' }), weather = rainOn(root)
weather.set(1, 0) // wet, snow: 0 to 1
```

The hair, a hat and what faces up of the clothes over the shoulders get darker and smoother, and flakes lie there in
snow. Skin, glasses and what hangs lower stay dry. Where it falls is worked out once, in 1–10 ms at low detail. After that `set`
only changes two numbers, so call it each frame while they dry: the wet over some minutes, the flakes within one. When
it rains is the host's. Unpack a figure parcel first, as it carries no shader.

### A head of your own

`wearHead` puts a head that your project already has on a figure with a skeleton, in place of Foundry's:

```js
import { human, wearHead } from './realism-foundry-3d/people.js'

const { root } = human({ skeleton: 'humanoid', hair: 'none', detail: 'low', meshes: 'merged' })
const { mesh, frame, place, remove } = wearHead(root, head, { surface: [0, skinVertices], scale: [1, 1.05, 1] })
```

`head` is an indexed mesh with normals, in metres: +Y up, +Z ahead and the eyes at `y = 0`, with a neck that reaches
at least 0.12 below them. **surface** is the run of its vertices that are skin (all by default), so that hair and beard
keep their place. **scale** stretches it, and a first number below 0 mirrors it. **tint** multiplies the colour of the
body's skin, to match the head: a colour, or a Three.js `Color` with values over 1 to lighten. **fit** changes single values of `headFit`,
which says where the head sits and how the necks join. Set `hangs` further ahead for a head without chin or beard over its neck.

Everything that hung on the figure's own head goes: face, hair, glasses, hat and earrings, so build it without them. The
head's neck comes down onto the body's and follows its bones there, and the body's goes on up inside, so no gap shows as it
turns. The geometry is not changed. Its material, morph targets and influences are shared, so what your project animates goes on working. Hang
lids, a mouth or a hat on `frame`. `place` takes a point of the head to the figure as built. Call `remove` before you
free the figure. `wearHeadSteps` does the same in short steps.

It fits adults. `humanFace` and the gaze no longer show, and a mirrored head has not been tried in a GLB.

#### A hat on that head

Pass a `hat` to fit one before attaching the head. Here the solid cap of hair follows the skin and
the loose locks follow that cap. Each pair is the first vertex and the one past the end. Use the same
hat options as [fitHeadHat](#fit-a-hat-to-a-hosts-animated-head). Keep each part's triangles inside its own range.

```js
const worn = wearHead(root, head, {
  surface: [0, skinEnd],
  scale: [-1, 1.05, 1],
  hat: {
    options: { hat: 'felt', hatDetail: 'low', colour: 0x426442 },
    shell: [skinEnd, capEnd],
    locks: [capEnd, locksEnd],
    ears: [.07, -.04, .02, -.025, .025]
  }
})
```

All ranges besides the skin are optional. A band presses the shell, locks and any extra `strands`
(an array of ranges), shades vertex colours and keeps the scalp inside the pressed shell. `ears`
marks the flaps to leave clear. Give the lower bound on absolute X, the bottom and top Y, then the
back and front Z. `protect` can mark a wider box to leave alone when tucking the scalp. `trim`
is the range of brows or glasses that the brim must clear. For a paper hat the elastic follows
skin, shell and the optional `beard`. Only the locks are pressed. Set `chin` to [x,y,z] where
the strap turns under the chin if the centre of the face runs into a long neck. All landmarks
and boxes use metres after stretching and before mirroring.

`worn.hat` is a mesh attached to `worn.frame`. Its geometry has the part ranges and fit from
`hatSteps` in `userData`. The paper UVs are ready for a custom print. Pass your own `material`
beside `options` to keep control of that finish. `worn.remove()` disposes of the hat geometry
and any material and maps it created. You keep ownership of a material you supplied.

### Live face

```sh
npm run make -- human talker.glb '{"skeleton":"humanoid","expressions":"live","smile":0.2}'
```

With `expressions: 'live'` the figure smiles, speaks, blinks, puckers, moves its brows and looks around without
being built again:

```js
import { human, humanFace } from './realism-foundry-3d/people.js'

const { root } = human({ skeleton: 'humanoid', expressions: 'live' })
const face = humanFace(root)          // null for a figure without live expressions
face.set({ smile: .4, blink: 1 })     // any of smile, speech, blink, pucker and browLift, each in its range. The others stay
face.look(.25, -.1)                   // radians: toward the figure's own left, then up
face.get()                            // { smile: .4, speech: 0, blink: 1, pucker: 0, browLift: 0 }
```

`look` turns both eyes up to 0.3 rad to either side, 0.2 up and 0.3 down, which `gazeRange` holds. Aside
and up or down together the reach is an ellipse: `(side/0.3)² + (up/0.2)²` is at most 1, with 0.3 for
down. A gaze outside it is refused with a RangeError, so turn the `head` and `neck` bones for more.

The upper lids follow the eyes. They lift when the figure looks up or aside and sink when it looks down,
so more than half of each pupil shows from the front out to the edge of the reach. There is no need to add
**blink** for that. The exception is an old face at low detail that looks nearly straight ahead: its lids
hang over more than half of one pupil, as they do without a live face. A blink of 1 closes the eyes whatever they look at, `get().blink` is always the value
that you set, and `set` and `look` can come in any order. The pose is read back from the figure, so this
also holds for a new `humanFace` on the same figure or on a loaded GLB.

Skin, lashes, mouth, brows and beard follow together, and the neck stays where it meets the body.
Every mix of expressions has the shape of the same figure built with those values. The recipe's own
**smile**, **speech**, **blink**, **pucker** and **browLift** are where the live ones start. The
[actions](#human-actions) and clips move the body only, so set the face before, during or after them.

Live expressions and the gaze work with [merged figures](#one-mesh-for-a-room-full-of-people) too, where the targets lie on `Figure`.

The file holds the expressions as morph targets named `smile`, `speech`, `blink`, `pucker` and `browLift` on
`Skin`, `Eyes`, `Lashes`, `Mouth` and `Bristles`, each on the meshes that it moves. `expressionRanges` holds how far each goes. A sixth, `lids`,
raises the upper lids for the gaze. The eyes turn on two more bones, `leftEye` and `rightEye` as in VRM. Each lies in a `leftEyeSocket` or
`rightEyeSocket` scaled to the eye, so turn the eye bones and leave the sockets alone. With
GLTFLoader use `humanFace(gltf.scene)`, or drive the targets and bones from any engine. Then set `lids`
yourself: 1 for eyes that look all the way up, 0.75 all the way aside and -0.4 all the way down, times
1 minus the blink.

What it adds to a GLB, in kB, with the default hair and clothes:

| Figure | Without | Live | Live, gzip |
| --- | ---: | ---: | ---: |
| `detail: "high"` | 2,372 | 3,775 | 1,699 |
| `detail: "high"`, full beard | 4,129 | 7,709 | 3,336 |
| `detail: "medium"` | 1,257 | 2,660 | 966 |
| `detail: "medium"`, `meshes: "merged"` | 1,245 | 3,392 | 915 |
| `detail: "medium"`, full beard | 3,015 | 6,595 | 2,605 |
| `detail: "low"` | 568 | 874 | 424 |
| `detail: "low"`, `meshes: "merged"` | 536 | 1,141 | 404 |
| `detail: "low"`, full beard | 712 | 1,102 | 573 |

Building a high figure takes about 0.1 s longer. For a crowd choose `detail: "low"` and give only the nearest
guests a live face. Triangles stay the same.

A built blink also darkens the eye behind the lids. Morph targets in glTF carry no colour, so on a
very old face with the largest eyes a pale corner can show between closed lids. With a low eye
(**detail** or **eyeDetail** `low`) a live eye has no raised cornea, and it sinks back and rolls up a little
as the lids close, since it would show through them. The few triangles of a low lid open wider than a
real one when the figure looks up or aside. At a few metres that reads as a glance. Use high for a close-up.

### Growing arms

A person or a child built with `skeleton: 'humanoid'` can get bigger upper arms while the scene runs, such as after
weeks at a gym:

```js
import { human, humanArms } from './realism-foundry-3d/people.js'

const { root } = human({ skeleton: 'humanoid', top: 'tank-top' })
const arms = humanArms(root)          // null for a figure without bones
arms.set(.6)                          // 0 as built, 1 for somebody who trains a lot
arms.get()                            // .6
```

At 1 the upper arm is 25 to 37 % thicker halfway down, and the shoulder rounder. Elbow, forearm and trunk stay. Sleeves and
straps follow, and the skin inside a sleeve keeps clear of it. It works in every **detail**, with separate and merged meshes,
together with a live face, and on a loaded GLB.

`set` moves the vertices themselves. It adds no morph targets and costs nothing per frame. The first value above 0 takes 3 to
20 ms and each later change 1 to 3 ms in Node, so set it when the arms have changed and not every frame. Clones that share their
geometry grow together. Clone the geometry first for arms of their own. An exported GLB keeps the arms as they are, and that
size is then its 0.

### Dragging a person

In Studio, drag a hand or foot of a standing person on flat ground. A reach stops
at the length of the arm or leg. Moving a second hand keeps the first target.
Lifting the other foot puts the first one back. Drag the head sideways to turn it,
up or down to nod, or drag across the crown to tilt. **Escape** cancels a drag.
**Reset view** and starting an action restore the original pose.

Press **Load** on a saved statue first. Studio makes a temporary
humanoid skeleton when the recipe has none. Downloads and links still use the
original recipe and pose. Seated people and those standing on a step or ramp keep
their chosen stance and do not have these drag handles.

Press **Face** and drag the face itself. This works on every person, seated ones too:

| Drag | Changes |
| --- | --- |
| Chin down | Opens the mouth |
| Corner of the mouth up | Smiles |
| Corner of the mouth inward | Puckers the lips |
| Eyebrow up or down | Raises or lowers the brows |
| Eye down | Closes the lids |
| Eye sideways | Moves the gaze |

The expressions add up. A click on an eye blinks. The buttons below the model do the
same without dragging. A statue is changed for a figure with `expressions: 'live'` at
the first drag, which takes about half a second. Hosts set the same expressions with
`humanFace(root)`.

Hosts can use `live.pull(pose)` on a standing figure. Start from `newPose()`,
update the wrists, ankles and head as above, and pass all the targets each frame.
A wrist with a fixed grip carries the attached object and keeps the fingers closed.
The other expression and gaze controls stay independent. Set a target back to
`null` to restore that limb, or pass a fresh pose to restore the body. As with
`live.pose`, the host handles balance and any contact between props and clothing.

### Human actions

The `people` sync module provides four actions on a **humanoid** skeleton
standing on **flat** ground. A statue, step, ramp or already seated figure
returns an empty list. Start with one action list per figure in its original
pose. Nothing moves until you sample an action.

```js
import { human, humanActions } from './realism-foundry-3d/people.js'

const { root } = human({ skeleton: 'humanoid', height: 1.7 })
const actions = humanActions(root, { seat: .52 })
const run = actions.find(action => action.name === 'Run')
const sit = actions.find(action => action.name === 'Sit')
run.sample(.18)            // absolute seconds since starting Run
sit.sample(.65)            // automatically stops Run
sit.sample(sit.duration)   // fully seated
sit.reset()                // standing again, support removed
```

In your render loop pass elapsed seconds to `sample`. **Idle** raises the chest
a few millimetres over a four-second breath. **Walk** uses the cycle above.
**Run** takes two steps in 0.72 s with two short airborne phases. These three
actions loop. Walk and Run expose `stride` in metres per cycle (1.16 and
1.94 m at 1.75 m stature). For forward motion, advance the parent along
local +Z by `action.stride * deltaSeconds / action.duration` each frame.

**Sit** lasts 1.65 s and holds its final pose. The feet widen, the hips move
back over a temporary round support and free hands settle on the thighs.
A high stool can require a small hop. Feet beyond floor reach hang freely.
The seat height is in metres, with the same range, default and 12 mm of
compression as the seated recipe. The arm holding a prop keeps its grip.
The motion assumes a level floor and clear space behind the figure.
For loose clothing, update [cloth motion](#cloth-motion) after posing.

With GLTFLoader, use `humanActions(gltf.scene, { clips: gltf.animations, seat: .52 })`
for one intact Foundry figure. The helper uses the original Skin mesh, or
its part of a merged figure, to measure stature. Keep the rig, mesh names and binding intact. Only the
explicit recipe option `animation: 'walk'` embeds a clip on a compatible
figure. The actions never add clips. Call the active action's `reset()`
before exporting to restore the initial pose and remove the temporary seat.

### Cloth motion

Play **Walk** on [Walker](examples/walker.glb) in the studio and watch the
free sleeve as the arm swings. Stop to compare with the original cut. The
`people` and `winter` sync modules both include [cloth.js](src/cloth.js).
It also works with a static figure moved by its parent, a bow and the
[Fir wreath](examples/wreath.glb).

```js
import { clothMotion } from './src/realism-foundry-3d/cloth.js'

// Use the loaded scene, or the root returned by human() or winter().
const cloth = clothMotion(gltf.scene, {
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches
})

function tick(seconds) {
  mixer.update(seconds)
  // Move the actor or its parent here, before sampling the attachments.
  cloth?.update(seconds)
}
// When stopping, restore the model pose first, then call cloth?.reset().
```

Long hair moves with the same controller. To add air, pass its speed past the
model as a third argument, a world-space `Vector3` in metres per second:

```js
// Somebody who rides along local +Z, without other wind.
wind.set(0, 0, -speed).applyQuaternion(actor.quaternion)
cloth?.update(seconds, undefined, wind)
```

A model that really moves through the world already meets the air that it goes
through. Then pass only the weather. See [long hair](#long-hair-in-motion).

Use one controller per instance. Take a `SkeletonUtils.clone` of the original
scene for each actor. Pass elapsed seconds after posing and before drawing.
If a viewer pans the camera, `cloth.update(seconds, shift)` can also add
the apparent motion of the object since the previous frame. Pass a world-space
`Vector3` in metres, opposite the movement of the camera target. Leave out
zoom and changes already applied to the model.
Zero pauses. A gap over 200 ms settles the fabric at the new pose, so a hidden
tab can resume without a kick. Hair is then shown as it hangs in the wind.
After 2.5 seconds at rest, `cloth.sleeping`
becomes true. Further updates only check the attachments and return false
until they move. Call `reset()` before export, replay or disposal to discard
private buffers and restore the original geometry. A rigid object, an old
file or reduced motion returns `null`. If the preference changes, reset
and recreate the controller.

A GLB stores the cut, the usual skin and any clip. It carries the attachment
data in node extras (`cloth`) and a four-byte `_CLOTH` attribute per vertex on
affected meshes. Keep both when optimising a file. Standard viewers show the
original fitted cut and play the ordinary clip. Weight, lag and settling run
in the controller. No extra draws or baked frames are required. The saved
people gain 13,812–19,348 bytes each and the wreath gains 4,348.

Each hanging edge follows a damped spring under gravity in world space.
The limits are estimates for viewing at 1–5 m. A shirt hem can flare about
20 mm on a sharp turn, a sleeve about 8 mm and a trouser cuff about 6 mm.
The two satin tails hang freely from the knot. The folds, bindings and
stitches use their parent edge's weights. Fitted sportswear, upholstery,
shoe uppers, hat trim, wrapped ribbon, the tree skirt and lamp shades stay
in place. Outward movement and the cut limit intersections. There is no
general collision solver for extreme poses, other objects or the floor.

#### Long hair in motion

Choose a long style on **Human** or **Child** in the studio and play **Walk**,
**Run**, **Turn round** or **Headwind**. The styles `loose`, `waves`, `half-up`,
`bob`, `side-bob`, `over-ears`, `high-tail`, `low-tail` and `plait` move. Short
hair and hair close to the skull stay with the head. Only the loose wisps of
`top-knot` and `chignon` move.

Hair hangs from where it grows or is tied. The roots never leave the head, and
the ends move most and last. Loose hair follows ten or eleven guides, each with up to eight links
that keep their length. A tail and a plait have one, and wisps at the ears their own. At rest the
hair lies exactly as it was cut and its mesh is untouched. It lies on the face,
the neck, the back and the clothes, scarf and hood included, and holds on
there by friction. Hair under a hat or headphones stays where they press it.

| Air | 2 m/s | 4 | 6 | 8 | 10 | 14 |
| --- | --- | --- | --- | --- | --- | --- |
| Loose hair, from straight down | 9° | 11° | 18° | 28° | 37° | 56° |
| Ponytail | 6° | 11° | 18° | 28° | 41° | 57° |
| Plait | 9° | 12° | 15° | 20° | 27° | 45° |

Weight, air drag and stiffness are estimates set by eye. A ponytail
swings about ±11° to the sides once per stride in Walk, and more in Run.
In a gale a close-up can show single strands that fold sharply at the shoulder.
Hands, other people and furniture do not push the hair.

The hair follows bones on the graphics card. One head took .01–.18 ms of script
per frame in Node on a cloud machine with four virtual cores, and 9–78 ms once
when the controller starts. After it has settled it costs a check of the head and
chest. A phone has not been measured. The file grows by a four-byte `_HAIR` attribute per
hair vertex, 17–87 kB, and the guides in node extras (`hair`). Keep both when optimising.

For a new generator, import `clothPanel` from the same file. Build the
panel's meshes as direct children of an owner, in its local frame in metres
with +Y up. Give each free end its own panel, up to 255 per owner.

- For a tail, call `const paint = clothPanel(owner, 'ribbon', start, { tip })`
  with local `Vector3` positions at the attachment and the free end. Paint
  each row with `paint(mesh, i, weight)`, from zero at the knot to one at
  the tip. See [winter.js](src/winter.js).
- For a fitted tube, choose `'hem'`, `'sleeve'` or `'trouser'`. Supply the
  centre of the opening and optionally `{ joint: boneName }` on the owner's
  shared skeleton. Pass the original local position as the fourth argument
  to `paint` for the outward direction. Use the same position and weight on
  both sides of each seam. Leave fixed vertices unpainted. [clothes.js](src/clothes.js)
  follows the cut from each opening. Check joins and settling at several
  frame rates with `node --test test/cloth.test.js`.

### Shirts

The [checked shirt](examples/checked-shirt.glb) shows the button-up at 1.75 m.
The placket follows the chest and the sleeve extensions start on the existing
sleeve edges. The collar rises about 26 mm, the cuffs roll back about 29 mm and
the buttons are 12 mm across at that stature. These are estimates for viewing
from 1–5 m. The cloth is matte with a grazing sheen. A stripe repeats every 38 mm and a check
every 60 mm. Patterns use a repeating PNG projected across the front and back,
so checks stretch at the sides. The cloth follows the same bones as the body.
The sleeves share the weights at their seam and follow the skin around the
elbow. A button-up omits 778 hidden elbow triangles from `Skin` to avoid
poke-through on bends. Vertex numbering stays the same. The optional [cloth
controller](#cloth-motion) moves the free edges.

Both collared tops add a `Tailoring` mesh with vertex colours. The button-up
adds `Sleeves` too. A pattern adds a separate colour map to `Shirt` and any
`Sleeves`. The checked figure takes 2,038,172 bytes with 49,728 triangles.
No recipe migration is required.

### Fabric surfaces

Use the [plain T-shirt](examples/woman.glb) and [checked poplin](examples/checked-shirt.glb)
to compare at 0.4 m and 3 m under a side light. The extra `Bindings` mesh turns
the existing openings back by 6–11 mm, lifting the fold up to 2 mm. Two rows
of topstitch share an 8 × 32 tile with a pitch near 3.5 mm. The fitted collar,
cuffs and double rolls keep their original cuts. Dimensions are estimates.
A T-shirt with trousers adds one draw and 1,520 triangles for the edges.
The plain example grows from 1,454,916 to 1,593,672 bytes.

### Trousers and the classic shoe

[clothes.js](src/clothes.js) cuts the trousers on the fitted surface before
posing. Every vertex, triangle and bone stays, so no triangle is added. The
crotch seam drops 22 mm and the fly spans the groin. Cloth falls from the seat
and thigh and bridges the knee. Below the calf the leg is a straight tube. Its
hem is about 112 mm wide and 160 mm long at 1.75 m, more where the shoe needs
it. It sits 30 mm off the floor behind and lies on the shoe in front. The hem
follows the foot by half and the shin by the rest, with the same bone weights on every build. Under a shirt and at the
waistband the cloth keeps its fitted position. These are design estimates for
a camera 1–5 m away. The cloth bunches over the shoe and pulls diagonally
from the crotch and behind each knee. A fitted shoe can show a bare ankle
inside the hem in mid-stride because the model has no socks.

The shirt tapers over the upper arm. Its fabric pulls from the armpit and
gathers at the waist. Long sleeves and jackets fold inside the elbow. These
folds use the existing vertices and bone weights. They compress with the
joint and travel in the GLB, with no cloth simulation or extra draw call.
Compare the same outfit standing and seated by adding `"stand":"seat"`.

```sh
node tools/make.js human seated.glb '{"top":"button-up","sleeves":"long","shirt":"white","trousers":"sand","stand":"seat"}'
```

`Seams` carries what is sewn on, as raised strips with vertex colours and the
bones of the cloth under them: felled side seams and inseams, the fly, the
pockets, and for `denim` the yoke. Without a shirt it adds the waistband, a
17 mm button and five belt loops. It is one draw without a texture: 1,230–1,330
triangles under a shirt and about 2,330 without. The default figure goes from
42,194 to 43,522 triangles and from 1,703,540 to 1,748,640 bytes. With
`"trouserDetail":"low"` it keeps 42,194 triangles and its eleven draws. The
saved people grow by 39,480–52,580 bytes each. Whole-figure `medium` and `low` both omit `Seams`.

The classic shoe keeps its 960 and 384 vertices and its two bones. Its sole is
24 mm at the heel and 11.5 mm under the ball, with a 4 mm welt, a heel breast
and 5.5 mm of toe spring. The upper comes straight down to the welt and the toe
is round. The stature still includes the sole. On `ramp` and `step` the classic
sole still sinks into the ground prop by its thickness, as before. Choose a
fitted style there.

### Skirts and dresses

[skirt.js](src/skirt.js) cuts one closed tube in place of the trousers. At rest each
ring is the outline of hips, belly and legs at that height, pulled taut round both and
hanging from what stands out above. A skirt gets 42 mm of extra room at the hem and a
dress 62 mm, with eight soft folds. The hem ends at 86% of the way from the hip joint to
the knee joint and is turned up inside. The waistband is 32 mm high. A dress has a 24 mm
waist seam instead. These are design estimates for 1.75 m and a camera 1–5 m away.
The arms hang a little wider than with trousers, so that the hands go clear of the cloth.

The cloth has 72 joints of its own under `hips`, named `Skirt0_0`–`Skirt5_11` from the
waist down and from the back round the figure's left. In a pose the rings are laid round the legs again
with the same girth, and the joints follow. `Walk` and `Run` carry them in the clip,
so a loaded GLB plays without code. The hem rises where a bent knee
lifts the calf. In **Sit** and `"stand":"seat"` the knees come together, the cloth lies
on the lap and the hands rest on it. A host that poses the legs itself lays the skirt afterwards:

```js
import { figurePart } from './merged-figure.js'
import { skirtHanger } from './skirt.js'
const skirt = skirtHanger(root, figurePart(root, 'Skin').skeleton) // null without a skirt
root.getObjectByName('leftUpperLeg').rotation.x = -1
root.updateMatrixWorld(true)
skirt.hang()
```

Keep the hanger. Making it takes about 9 ms and each `hang` about 3 ms in Node on the test machine, so use a clip
for a crowd. `skirt.reset()` returns to the cut. It also works on a loaded GLB, since the
file keeps the measurements in the extras of `Human`. The skirt does not swing after a
stop, and it does not react to a chair's arms or a table.

A skirt has 7,680 triangles at high detail and 624 at low. With `figure` 0 and short hair the
figure goes from 43,115 to 51,255 triangles, as the legs under the cloth are kept. The
file grows from 1,724,216 to 1,996,460 bytes, with a skeleton from 2,005,612 to
2,398,904 and with the walk from 2,031,980 to 2,581,440. At `detail: "low"` with the walk
it goes from 592,444 to 889,540 bytes and from 6,715 to 8,035 triangles.

The tests draw the bare legs and briefs against the cloth at the limits of **figure**,
**weight** and **muscle**. At low detail a few square centimetres can show in a fold at
the groin while running.

| Surface | Treatment |
| --- | --- |
| T-shirt, polo, sports bra and briefs | Knit loops, opaque even in Plain |
| Button-up, sleeves and trainer uppers | Crossed yarns |
| Trousers and skirt | Diagonal twill. A dress takes the weave of its top |
| Felt hat, tree skirt, ribbons, wine and green upholstery | Short pile over the existing shaping and welts |
| Pleated table lamp | Silk with a separate emission map |
| Leather (including oxblood and dog collars), shoe soles, party paper and foil, metal, glass, timber, skin, hair and fur | Retain their own finishes |

Small details batched with the surrounding material share its surface response.
Examples include buttons on the placket, shoe laces, hat trim and the hair tie.
The 48 × 48 linear normal and roughness tiles are mipmapped. They repeat
every 12 mm in the projected cut, so the scale stays fixed as sizes change.
Projection can stretch on oblique surfaces, and posing can stretch the cut.
Velvet seats retain the coarser crush map. The added attributes bring the saved
banquette from 796,000 to 1,130,080 bytes and the wreath from 382,676 to
419,716 bytes. Rounded ornaments and ribbon now bring the wreath to 624,680 bytes. The fitted skirt brings the banquette to 1,159,524 bytes.
Choose low detail for furniture, winter, lamps, hats or shoes
to skip the fibre layer on those parts. GLB carries tangents, surface maps and
`KHR_materials_sheen`. Viewers without sheen retain relief and roughness.
No studio shader is required.

### Hats and fitted shoes

The [Alpine hat](examples/alpine.glb) shows the feather, twisted cord and curved
leather toe seams at 1.75 m. At this scale the felt brim is about 35 mm wide at
the sides and the cone about 141 mm high before its topper. Those are design
estimates for a camera 1–5 m away. The GLB contains 46,280 triangles and takes
2,027,892 bytes. Setting the hat, shoe and trouser detail to `low` gives 43,026 triangles.

[Hats](src/hats.js) fit the head over the ears and brows or rest on the scalp
with an elastic under the chin. Hair compresses under the hat. `Hat` follows
the head bone, including its trim and any elastic. Printed paper carries a
colour map and a combined metalness and roughness map for the foil.
[The fitted shoes](src/footwear.js) use the bare foot as their last. `Instep`
keeps the visible skin, `Shoes` carries the upper and `Soles` includes the heel.
The shoe bends between the existing foot and toe bones. Boots cover the whole
foot and omit `Instep`. The shaft follows the shin. The cuff reaches about
210 mm above the ankle at 1.75 m stature and scales with height. Both uppers
together use 1,304 triangles at high detail or 400 at low detail.

```sh
npm run make -- human sandals.glb '{"bottom":"shorts","shoeStyle":"sandals","shoes":"#8a4c26"}'
npm run make -- child sandals-low.glb '{"age":9,"bottom":"skirt","shoeStyle":"sandals","shoes":"wine","stand":"seat","detail":"low"}'
npm run make -- human boots.glb '{"shoeStyle":"boots","shoes":"#8a4c26","trousers":"denim"}'
npm run make -- child winter.glb '{"age":9,"bottom":"skirt","shoeStyle":"boots","shoes":"wine","stand":"seat","detail":"low"}'
```

These are fitted surfaces without cloth, hair or strap simulation.
Extreme poses can let
strands or the trouser hem cross an edge.

#### Glasses, headphones and jewellery

```sh
npm run make -- human reader.glb '{"glasses":"round","glassesColour":"tortoise","hair":"bob"}'
npm run make -- human listener.glb '{"headphones":"over-ear","headphonesColour":"red","glasses":"aviator","lenses":"dark"}'
npm run make -- human styled.glb '{"headphones":"neck","hat":"felt","earrings":"hoops","necklace":"pendant","ring":"left-ring","bracelet":"left-braided","watch":"left-classic","metal":"gold"}'
```

[Glasses and headphones](src/headgear.js) are fitted to the drawn head and torso, so they follow
every body and face slider, shirt collar and age. The pads of the glasses rest on the sides of
the nose and the arms on the tops of the ears. The front stands clear of the brows, cheeks and
lashes with the lids open or shut, so a blink that a host adds later stays behind the lenses,
and so does every expression and gaze of a [live face](#live-face).
Over-ear headphones follow the head round each ear, press the hair under the cups and band flat
and tilt forward of a bun or high tail. `headphones: "neck"` loops behind the neck and rests
both cups on the upper chest, clear of collars, ties, scarves, the chin and hanging hair,
and works together with every hat.

[Jewellery](src/jewellery.js) fits directly to the drawn skin and clothing before posing:
earrings on both ear lobes (`head`), necklaces draped over bare skin, t-shirts or folded collars
(`upperChest`) and over a tie but under a scarf, rings round the proximal phalanx of the chosen finger (`leftRingProximal`, etc.),
and bracelets and wristwatches round the wrist (`leftLowerArm` / `rightLowerArm`, with the watch
proximal of any bracelet so both can be worn on the same wrist without colliding).

The meshes are `Glasses`, `Lenses` and `Headphones` (following `head`, or `upperChest` for
`headphones: "neck"`), plus `Jewellery` (bare metal), `Pearls` and `Watch` (strap and dial) only
when worn. Figures without them are unchanged. `Lenses` is transparent and has a material of its
own. Triangle counts in high / low detail: glasses with lenses 3,472–3,856 / 744–792;
headphones 5,056 / 1,280 (`over-ear`) and 5,056 / 1,352 (`neck`); earrings 384–1,232 / 96–360;
necklaces 832–1,328 / 192–376 (pearls 6,120 / 1,530); rings 384 / 96; bracelets 448–1,344 /
96–384; watches 980–1,148 / 338–418. Set these options at generation time. A host that reshapes
the body or face afterwards has to generate them again.

#### Ties and scarves

```sh
npm run make -- human guest.glb '{"top":"button-up","shirt":"white","tie":"long","tiePattern":"stripes"}'
npm run make -- human winter-guest.glb '{"scarf":"loop","scarfPattern":"checks","hair":"waves","figure":0}'
```

[Both are laid](src/neckwear.js) on the drawn shirt, so they follow every body. The knot fills the gap of the
collar. The blade and the ends of the scarf lie taut over the chest and hang plumb below it. They move with the
shirt in every pose and action. A scarf can be worn over a tie, and long hair lies over the scarf. The
chin can press into the loop when a host tips the head far forward.

The meshes are `Tie` and `Scarf`. A long tie has 1,720 triangles, a bow tie 2,232 and a scarf 6,692. At
`detail: "low"` that is 80, 368 and 584, without the fringe. A tie sits under a scarf, never over it.

#### Jackets, roll-neck and long sleeves

```sh
npm run make -- human festive.glb '{"hat":"santa","shirt":"white","top":"button-up","jacket":"blazer","jacketColour":"navy","lapelColour":"#dfa937","waistcoat":"wine","tie":"bow","smile":0.5}'
npm run make -- human blazer.glb '{"top":"button-up","shirt":"white","jacket":"blazer","tie":"long","pocketSquare":"peaked","lapelFlower":"red"}'
npm run make -- human coat.glb '{"hair":"side-parting","top":"roll-neck","shirt":"charcoal","trousers":"navy","jacketColour":"#986044","shoeStyle":"leather","shoes":"black","jacket":"coat"}'
npm run make -- human zip.glb '{"jacket":"zip","jacketColour":"sand","detail":"low","meshes":"merged","skeleton":"humanoid"}'
npm run make -- human waistcoat.glb '{"top":"button-up","shirt":"white","sleeves":"long","tucked":"yes","tie":"bow","tieColour":"wine","waistcoat":"navy","waistcoatBack":"charcoal","waistcoatLapels":"yes","trousers":"black"}'
npm run make -- human jumper.glb '{"top":"christmas-jumper","shirt":"red"}'
npm run make -- human braces.glb '{"top":"button-up","shirt":"white","sleeves":"long","braces":"leather","trousers":"charcoal"}'
```

The [blazer](examples/blazer.glb) shows one over a roll-neck. [A jacket](src/jackets.js) is the surface of the
shirt moved out 9–10 mm for short cuts or 16 mm for a coat at 1.75 m and cut open in front. It follows
the same bones down to the waist. A blazer has lapels, a turned-down collar, two buttons and pocket flaps,
and shows the cuffs of a button-up; optional `pocketSquare` (`folded` or `peaked`) and `lapelFlower` sit on
the left breast welt and lapel. A zip jacket has a stand collar and drawn-in cuffs. [Outfits](src/outfits.js)
adds `tucked` shirts into the trouser waistband, `braces` (leather straps with a chest bar, brass buckles
and waistband clips), and `top: "christmas-jumper"` (Fair Isle knit with ribbed crew-neck collar, cuffs and
hem). The cloth and skin under a jacket or long sleeve are not drawn, apart from the opening and a little
way in under its edges, so they cannot come through when an arm bends. An elbow can bend to 150°.

The open coat uses the same lapels and pockets with tapered sleeves, three 19 mm horn buttons
and turned edges with a darker facing. The lower panels (`Coattails`) join the jacket at the waist
and end about 6 cm above the knee on a 1.75 m adult. They share the [skirt](src/skirt.js) support
and its 72 joints even with a skirt or dress underneath. The panels spread over the lap and the back
lifts clear of a bent knee. This approximates a firm cloth at 1–5 m. Deep folds and extreme poses
can bring the lining into contact with the hands or clothes underneath.

At high detail the coat example above has 46,679 triangles and exports to 2,587,660 bytes,
2,513 triangles and 95,972 bytes more than the same figure in a blazer. At low detail on a
seated nine-year-old in a skirt the coat adds 992 triangles and 46,444 bytes over a blazer.
Each adds one mesh for the panels in `parts` mode.

All cuts work with trousers, skirt and dress, on both `human` and `child`. A scarf lies over the jacket
or roll-neck. A tie shows under a blazer or coat and tucks inside a closed zip jacket. A tie is omitted on
a `t-shirt`, `tank-top`, `long-sleeve`, `roll-neck`, `hoodie` or `christmas-jumper`. A hood lies outside a jacket,
which then has no collar of its own if it is a zip jacket, and loose hair goes down inside it. A long sleeve or jacket leaves out `watch` and `bracelet`,
which it would cover. When a figure sits, up to 4.5 % of the lowest 9 cm of a short jacket lies more than 3 mm
inside the fold of the lap.

The meshes are `Jacket`, `Fastenings`, `PocketSquare`, `LapelFlower`, `Braces`, `BracesHardware`, and long
sleeves are `Sleeves`. In high / low detail a blazer has 5,319 / 1,971 triangles and a zip jacket
5,823 / 1,773, less what they cover. A low merged guest goes from 6,855 triangles in a t-shirt to 8,739 in a
button-up and blazer. The optional `Lapels` and `Waistcoat` meshes join the same draw call
in low merged detail. Under a jacket the waistcoat models only the visible fronts, including the pointed hem
and four 12 mm buttons at 1.75 m. The Santa hat has a roughly 43 mm fur roll and 54 mm pompom.
These are design estimates for viewing at 1–5 m. Both recipes support these options.

A [waistcoat on its own](src/waistcoat.js) is cut from the shirt's surface too, 6 mm outside it, with armholes, a V to the
height where a long tie ends, two points in front and a level back. It keeps the shirt's own bone weights, so an arm can be raised,
reached forward or lowered without tearing the cloth under it. The meshes are `Waistcoat`, `WaistcoatBack` when the back has its own colour, and
`WaistcoatButtons`, with `Lapels` in satin when **lapelColour** is set. It has about 7,000 triangles at high detail and 2,200 at low, less what
it covers, and works over every top, with trousers, skirt or dress, on `human` and `child`.

#### Fit a hat to a host's animated head

Sync the `hats` module, or `people` if you also use whole people. [fitHeadHat](src/hats.js) uses the same cuts,
fittings and materials on a host's own head. Supply neutral head-local
coordinates in metres, +Y up, +Z forward, with the origin inside the skull
at eye level. Bake any head proportions into the geometry before fitting.
Use triangulated Three.js `BufferGeometry` surfaces, indexed or unindexed,
and `[x,y,z]` points in the same frame.

```js
import { fitHeadHat } from './src/realism-foundry-3d/hats.js'

const { hat, hair } = fitHeadHat({
  skin: headSurface, hair: looseHair.geometry,
  ears: earTops, brows: browTops
}, { hat: 'felt', tilt: -.1, lean: -.08, side: -1 })
headJoint.add(hat)
looseHair.geometry = hair
```

- `skin` includes the crown and jaw. For every hat but `party` and `foil`, pass
  nonempty lists `ears` and `brows` with the highest points to clear on both
  sides. Include glasses if worn. `side` places the feather, brush or hanging pompom on
  local +X (`1`, default, the wearer's left) or −X (`-1`).
- For `party` and `foil`, supply `chin`, a single point under the chin
  where the strap runs. Optional `crown` replaces the skin as the support
  for the cone, for example a continuous shell of close-cropped hair.
- Optional `hair` supplies loose strands to press down. The result contains
  a fitted clone with the same vertex order and a separate `hat` mesh.
  Keep the original geometry for refitting or removing the hat. Attach both
  to the same moving frame. The strap follows the head rigidly.
- `tilt` toward +X and `lean` toward +Z each take −0.18 to 0.18 radians,
  default 0.045 and −0.03. These and `side` belong only to this fitting API.
  `hatSize`, `hatDetail`, `partyPattern` and `seed` follow the human recipe.
  `colour` is an integer sRGB colour, default `0x3c7a4e`.
- `cord` is the two strands round a felt hat, default `[0xb39a55, 0x5e4426]`.
  `topper` is one to four colours for the pompom or tassel of a paper hat,
  default `null` for the usual pair. `setBack` moves a paper hat back,
  0 to 0.04 m, default 0, to clear a fringe.
- Optional `shell` is a closed cap of hair under loose strands in `hair`. The
  felt band lies on the shell and on any indexed triangles of `hair`. The
  shell is pressed flat only at the band. The result has the fitted `shell`.

[hatSteps](src/hats.js) is the same fit for a host that spreads it over frames
or draws the hat in its own material. It is a generator that yields wherever
its third argument returns true. Its result has no mesh:

```js
import { hatSteps } from './src/realism-foundry-3d/hats.js'
import { surfaceGeometry } from './src/realism-foundry-3d/patches.js'

const steps = hatSteps(head, { hat: 'party' }, () => performance.now() > frameEnd)
// Call steps.next() each frame until done, then:
const { form, parts, hair, shell, shade } = value
const hat = new Mesh(surfaceGeometry(form), partyPaper)
```

- `parts` gives the first and end vertex of each part: `felt`, `crown` (the
  felt above the brim), `cord` and `trim`, or `cone`, `topper` and `elastic`. For `santa` the parts
  are `crown`, `brim` and `pompom`, for `knit` `crown` and `cuff`,
  and for `cap` and `cap-back` `crown`, `band`, `peak` and `button`.
- Paper carries `uv` on one unrolled print: 0.92 of the height from the brim
  to the tip, opened over 120 degrees. Card is at `[0, 0]` and foil at `[1, 0]`.
- `shade(x, y, z)` is the light left under a felt or fur brim or the edge of a cap at a point of the
  head, 0 to 1, to multiply into the skin's vertex colours. It is `null` for paper.
- `hair` and `shell` keep the old normals. Call `computeVertexNormals()` if needed.

### Skin maps

Pass a map of your own as `human({ ...options, skinMap })`. It is `{ data, width, height }`
with RGBA bytes, lowest row first. Four functions make one:

- `skinMap({ seed, age, pores, freckles, moles, blotches, lines })` draws a random skin.
- `savedSkin('weathered')` returns one of the nine, listed in `skinNames`.
- `skinFromPhotos(photos)` in [skin-photo.js](src/skin-photo.js) reads one from photos.
- `gainByte(gain)` writes one texel if you paint a map yourself.

A map holds only what differs from even skin. Each channel is the linear gain divided by
1.3, stored in sRGB, so 1.0 is byte 227 and nothing is lighter than 1.3. The skin tone is a
separate option, so every map works with every tone. It wraps a cylinder round the head of
the base shape. `skinPlace(x, y, z)` in [skin-map.js](src/skin-map.js) gives the place for
a point in millimetres from the middle of the eyes. Leave the rim at 1.0.

### Skin from photos

In the studio, choose Human in Tools and then **Skin from photos…** Drop a sharp front photo
taken in even light, mark six points, and add a photo of each side if you have them. In
code, give the pixels and the same points:

```js
import { skinFromPhotos } from './src/realism-foundry-3d/skin-photo.js'
const skinMap = skinFromPhotos([{ view: 'front', data, width, height, points: {
  rightEye: [412, 508], leftEye: [604, 505], nose: [509, 640],
  rightMouth: [434, 742], leftMouth: [588, 740], chin: [512, 872] } }])
const { root } = human({ skin: 'fair', skinMap })
```

![A freckled face, another face with even skin, and the second face with the first one's skin](examples/skin-from-photos.jpg)

Use unmirrored photos. Right and left are the person's own. On the front photo, mark
their right pupil on the left of the picture, then their left pupil on the right. Use
the same order for the corners of the mouth. In **Their left side** the nose points
left. In **Their right side** it points right.

If the points do not fit, the studio returns to that photo and draws double rings
around the marks to check. Drag a mark or choose **Move a point…** and tap the
new position. Arrow keys move the selected mark by one pixel, or ten with Shift.
A proposed swap or flip is reversible. Flip only if the picture really is mirrored.
Check the marks and choose **Make skin** again. The other photos and marks stay put.

`photoViews` lists the points of each view. A landmark error throws a `RangeError`
with `view` and `marks` (the point names to check). These are suggestions from the
geometry. The tool cannot tell which feature a mark actually touches. A successful
result has `error`, the root mean square distance in millimetres between the points
and the fitted head for the worst-fitting view.

The tool finds the camera, lays the photos on the
face and divides out light and skin tone. It leaves out eyes, brows, lips, nostrils and
hair over the brow, because the generator makes those. It reads skin only and does not
shape the head. Shaved stubble and glasses stay in the picture, so choose photos without them.

Photos are read in memory and sent nowhere. Ask the person first. Keep the photos and the
map in that person's own project, never in this repository.

### Where to improve it

[tools/human-data.js](tools/human-data.js) builds that data from the CC0 base mesh hm08
and its targets, with `--check` to compare. It downloads them once, at a pinned commit,
to a cache outside the repository. Improve the shared surface there, the face in
`people.js`, bones and poses in [skeleton.js](src/skeleton.js), hairstyles and beards in [hair.js](src/hair.js) and random skins in
`skin-map.js`. A new cut is one row in `hairStyles`. Never add a second figure beside this one.

## Butterflies and river mussels

```sh
npm run make -- butterfly wings.glb '{"species":"peacock","pose":"flap"}'
npm run make -- butterfly hen.glb '{"species":"brimstone","sex":"female","pose":"closed"}'
npm run make -- mussel blue.glb '{"species":"blue","pose":"open"}'
npm run make -- mussel shell.glb '{"pose":"ajar","detail":"light"}'
```

The butterfly and mussel sync modules each return root and mesh. Both start
at Y = 0, and each is one opaque draw. The mussel has vertex colours only. The
butterfly has one small map too, which all of one kind share.

| Recipe | Size in mm | Full triangles | Light triangles |
| --- | ---: | ---: | ---: |
| Peacock butterfly (`peacock`) | 66 span | 3,132 | 216 |
| Brimstone (`brimstone`) | 60 span | 3,172 | 244 |
| Small tortoiseshell (`tortoiseshell`) | 52 span | 3,132 | 216 |
| Red admiral (`redAdmiral`) | 63 span | 3,132 | 216 |
| Small white (`smallWhite`) | 48 span | 3,172 | 244 |
| Common blue (`commonBlue`) | 32 span | 3,172 | 244 |
| Mussel shut | 75 long | 1,512 | 168 |
| Mussel ajar or open | 75 before opening | 2,860 | 372 |

Each butterfly has the measured outline of its kind, taken point by point from
photographs of animals with their wings spread. The front edge lies square to the
body and the forewing covers part of the hindwing. Each has its own pattern above
and below: the eyes of the peacock over a bark-like reverse, the veined leaf of the
brimstone, the ringed spots of the common blue. Scales fray the edge of every mark.
It has a furred chest, a ringed abdomen and clubbed feelers, which are ringed in
white on all but the peacock and the brimstone. The peacock, the
tortoiseshell and the admiral stand on four legs, the others on six. For **sex**
choose `male` (default) or `female`. It changes the brimstone, whose hen is pale
green, the small white, whose hen has two spots, and the common blue, whose hen
is brown.

Butterfly faces +Z. Choose open (default), closed or flap for **pose**. Call fold with
0 for open through 1 for closed. The two relative morph weights are
cos(angle) − 1 and sin(angle), with angle in radians equal to 1.5 times
the fold amount. The flap recipe includes the looping Flap clip.

The map is 512 pixels wide at full and 128 at light. It is made by rule on first
use and kept, so do not dispose of `mesh.material.map` while others of that kind live.

For **species** choose the brown river mussel (`river`, default) or the blue-black
sea mussel (`blue`). The river one is a painter's mussel, long and oval with a
dark line for each winter. The blue one has a pointed beak and a broad back. The
beak end is at negative X and the hinge towards negative Z. The upper valve turns
about the ligament there, so an open shell shows its animal towards positive Z.
The **pose** is `shut` (default), `ajar` (0.38 radians) or `open` (0.85 radians).
The lower valve stays put. For a bed use one InstancedMesh per species and pose with the returned mesh.geometry and mesh.material.
Use light for groups and full (default) up close. The full saved butterfly
and ajar mussel take 500 kB and 75 kB respectively.

## Pony

```sh
npm run make -- pony pony.glb '{"pose":"walk","blanket":"blue"}'
```

Import pony from the pony sync module. It returns root, body (PonyMesh),
skeleton and stride. Add root to the scene so PonyDetails shares the same
22 joints, or 34 with a blanket. The nose points along +Z and the hooves start at Y = 0.

Choose build for proportions. Estimated medium withers are 1.32 m for
gotland (default, retaining the original scale), 1.02 m for shetland,
1.44 m for riding and 0.96 m for foal. These are artistic estimates,
not breed standards. Size small and large multiply those by 1.12/1.32
and 1.46/1.32. For a Gotland type around 1.25 m, scale the medium root
and its travel by 1.25/1.32. Choose bay (default), grey or chestnut for
coat. Season winter adds coat depth and softens reflections. Summer is
the default.

Blanket puts a quilted winter rug on the pony, blue or wine. It defaults
to none. The cloth was cut flat and left to fall over the hide, so it lies
on the withers, back and croup and hangs in soft folds from there. It has a
taped edge, two straps with buckles over the breast and two that cross
under the belly. Twelve more joints, `Joint_Blanket_L0` to `L5` and `R0` to
`R5`, come with it. In every clip they let the legs push the hanging sides
out and the cloth swing back a little late, and the front opens round the
neck when the pony grazes. All of that is ordinary skinning, so it plays
from a saved GLB. For turns, starts, stops and wind, also run
[clothMotion](#cloth-motion) on the scene. Wind is its `shift`: a few
millimetres a frame, sideways. Under reduced motion it stays as it lies.

Choose look (default), graze, walk, trot or rest for pose. Each GLB starts
in that pose with the matching loop. Advance along local +Z by stride
metres per loop (also root.userData.stride). A medium Gotland walks
0.84 m in 1.2 s or trots 1.18 m in 0.76 s. The other loops take 2.5 s
and stay put. Match travel to animation time to keep the feet planted.
The host supplies terrain adjustment, sound and behaviour.

The mane falls over the side of the neck and hangs down when the pony
grazes. A Shetland has the longest mane and forelock, on both sides, and a
foal a short crest that stands up. A grey coat is dappled.

Full (default) uses two draws and two 256 px square hair maps, and a
grey one a 512 px map of dapples. Adults cost 18,928 triangles and the
foal 15,656. Light uses two draws without textures, but for a 256 px map
of dapples on a grey one, and 4,636 or 4,336 triangles respectively.
Four light adults total 18,544 triangles and eight draws. A blanket adds
one draw, and 6,068 triangles with a 256 px quilting map in full or 680
triangles in light. Its live sway takes about 0.3 ms a frame in full
while it moves and nothing at rest. The saved walk with a blanket takes
1.56 MB.

## Shark

```sh
npm run make -- shark shark.glb '{"jaw":"open","detail":"light"}'
```

The `shark` module takes `form` as well as `detail`. The default `swimmer`
keeps the existing controls and clips. The other forms are still. All face
+X with the lowest point on Y = 0. For example, use
`shark({ form: 'skeleton', detail: 'light' }).root`.

| Form | Full triangles | Light triangles | Draws |
| --- | ---: | ---: | ---: |
| `fin` or `trophy` | 462 | 78 | 1 |
| `skeleton` | 4,564 | 802 | 1 |
| `ashore` | 8,992 | 1,482 | 2 |

The swimmer is a white shark. Its head, gills, fins and tail follow measured proportions
(#473, see PROVENANCE.md), its fins are curved foils and the jaw is the underside of the head.
The fin rises 365 mm from its base, which sits a little inside the back. About 10% of the whole length shows.
Its leading edge points ahead. The trophy has the same skin with a red
cut underneath. The 3.2 m skeleton is a stylised spread of skull, jaws,
teeth, spine, ribs and fin rays. See `examples/shark-skeleton.glb`
(494,192 bytes). The beached shark rests on its side with the lower
paired fins folded and the jaw slightly open. It keeps its dorsal, or
`dorsal: 'cut'` leaves the red cut where the trophy was taken (8,852
triangles, light 1,458).
Only the swimmer uses the `jaw` control.

The straight shark is about 3.2 m long. Its nose points along +X and its
lowest point starts at Y = 0. Choose closed (default) or open for jaw and
full (default) or light for detail. Use full near the camera and light for
distant swimmers. Both use two opaque draws and zero texture bytes.
Full has 8,992 triangles and light has 1,482. The open full example is 472 kB.

Import shark from the shark sync module. Add the returned root to the scene.
Call bend(phase, amount) with radians and a strength from 0 to 1 (default 1).
The two relative Shark morph weights are cosine and sine of the phase,
each multiplied by strength. Call setJaw(amount) from 0 closed to 1 open.
LowerJaw rotates around local X from −0.105 to 0.72 radians. The GLB includes
independent Swim and Bite clips, vertex colours and a glossy dielectric
finish. The host supplies water, lighting, motion through the scene and sound.

## River fish

The [river perch](examples/perch.glb) swims and the [trout](examples/trout.glb)
hangs still by the mouth. Choose the `fish` sync module. For a held fish that moves, use

```sh
node tools/make.js fish held-pike.glb '{"species":"pike","pose":"flap"}'
```

`fish({ species, pose, detail })` from `src/fish.js` defaults to `perch`,
`swim` and `full`. The lowest point starts at Y=0. The mouth faces +X when
swimming and +Y for `hang` and `flap`. Put `root` under the hand and subtract
`grip` from its initial position to place the mouth at the hand origin.
The export records this point in the parent frame as `extras.mouth`.

For live motion call `bend(phase, amount)` with phase in radians and
strength from 0 to 1. Zero strength straightens the fish. In another
engine use the two relative position and normal targets of RiverFish.
Their weights are cosine and sine of the phase times strength, multiplied
by 1.35 for flapping. Use signed weights. The swim and flap GLBs also
include a looping clip. Play the clip or supply the weights yourself.

Each fish takes one opaque draw. At full detail it has a mouth with lips and an upper jaw
bone, a gill cover, domed eyes, a sense line and fins of forked rays, and its skin is two
pictures of 768 × 384 pixels: colour with scales and marks, and relief. The skin and scales of
the body run out over the root of each fin. The outer edge of a fin is worn: the colour picture is
clear there, and the material cuts it at an alpha of .5 (`MASK` in glTF), without blending. They are painted in code and shared by
all fish of one kind. That is about 3 MB of graphics memory for each kind with mipmaps.
The first fish of a kind took 0.3 to 1 second to paint in Node in a cloud container, and later ones
about 10 milliseconds. A phone is slower, so paint it ahead or spread the work with
`fishSteps(options, spent)`, which yields wherever `spent()` is true and returns what `fish` does.

Use light for schools. It has vertex colours, no pictures and is made in a few milliseconds.
In another engine, draw both sides of the triangles and use the tangents for the relief.
The saved perch is 750,064 bytes and the trout is 779,996 bytes.

| Species | Straight length (m) | Light triangles | Full triangles | Tell it by |
| --- | ---: | ---: | ---: | --- |
| perch | 0.25 | 474 | 5,266 | Two back fins, 15 spines, dark bars, red lower fins |
| roach | 0.20 | 464 | 5,250 | Silver, large scales, red eye, forked tail |
| bream | 0.42 | 464 | 5,386 | High flat body, long anal fin, longer lower tail lobe |
| trout | 0.45 | 468 | 5,218 | Black and red spots with pale rings, fat fin, mouth past the eye, straight tail |
| pike | 0.75 | 464 | 5,426 | Flat snout, pale spots, back fin near the tail |
| eel | 0.65 | 460 | 4,954 | One long fin round the tail, no scales that show |

## Birds

Fourteen birds that are seen in Swedish towns and gardens: `gull` (herring gull), `commonGull`, `crow` (hooded crow),
`jackdaw`, `magpie`, `sparrow` (house sparrow), `blueTit`, `greatTit`, `robin`, `blackbird`, `pigeon` (feral pigeon),
`woodPigeon`, `bullfinch` and `waxwing`. Select the `bird` sync module and import `bird` from `src/bird.js`.

```sh
node tools/make.js bird robin.glb '{"species":"robin","pose":"perch"}'
node tools/make.js bird young-blackbird.glb '{"species":"blackbird","plumage":"young","pose":"hop"}'
node tools/make.js bird far-sparrow.glb '{"species":"sparrow","detail":"light","pose":"flap"}'
```

| Option | What it does |
| --- | --- |
| `species` | One of the names above, `gull` by default |
| `plumage` | `usual`, `hen` (sparrow, blackbird, bullfinch) or `young` (both gulls, blackbird, robin). Other birds look the same and keep the usual one. `plumagesOf(species)` lists them |
| `pose` | `glide` by default, `flap`, `land`, `perch`, `hop` or `walk`. They are snapshots |
| `detail` | `full` for a bird close by, at most 2,800 triangles, or `light` for a flock, 240 |
| `colours` | `pictures` by default: 512 × 512 pixels of colour, relief and shine. `vertices` keeps the colours in the corners instead, without textures. The light bird always does |

`bird(options)` returns `root`, the skinned `mesh` and `bones`. `birdSteps` makes the same bird in short steps, see `steps.js`.
Painting takes about half a second the first time. Birds of one species and plumage share their shape and pictures afterwards.
The bill faces +Z, the wings extend along X and the lowest point is at Y=0, also in flight. Place the root at the desired
height. In another engine retain the glTF skin and the joint transforms including scale. Each bird uses one draw.
The host controls motion, flock batching and distance selection.

The first 11 joints have the same names and order as before. `Neck`, `Folded_R`, `Folded_L`, `Leg_R_Shank` and `Leg_L_Shank`
come after them. Folded and spread wings are parts of their own. The ones that are not in use are shrunk to nothing, so a host
that lands a bird swaps the scales of `Wing_*` and `Folded_*` halfway through.

| Bird | Bill to tail, perched | Wing span |
| --- | ---: | ---: |
| gull | 57 cm | 140 cm |
| commonGull | 41 cm | 115 cm |
| crow | 46 cm | 98 cm |
| jackdaw | 32 cm | 70 cm |
| magpie | 44 cm | 56 cm |
| sparrow | 14 cm | 24 cm |
| blueTit | 11 cm | 19 cm |
| greatTit | 14 cm | 24 cm |
| robin | 13 cm | 21 cm |
| blackbird | 25 cm | 37 cm |
| pigeon | 31 cm | 66 cm |
| woodPigeon | 40 cm | 77 cm |
| bullfinch | 14 cm | 24 cm |
| waxwing | 17 cm | 33 cm |

Heads are measured on photographs of the same species: the eye, the bill and the crown, in shares of the distance from the eye to
the tip of the bill. `node tools/bird-face.js robin` prints a bird's head beside the photographs' averages. Small birds and corvids
have a back that runs straight to the crown and a throat that runs from the bill, so they show no neck.

A saved bird is 570–690 kB, most of it pictures. Up to v0.42 it was about 135 kB, with colours in the corners only.

**Updating a host from v0.42 or earlier.** The sizes are now those of real birds, so remove scale factors and measure the height
again. `bird({ detail: 'full' })` has pictures and no `color` attribute. A host that copies the colours into its own batch asks
for `colours: 'vertices'`. The joint count is 16 instead of 11.

## Red squirrel

Select the `squirrel` sync module. The saved [red squirrel](examples/squirrel.glb)
holds a hazelnut. Generate a winter coat at lower cost with

```sh
node tools/make.js squirrel winter-squirrel.glb '{"coat":"winter","detail":"light","pose":"ascending"}'
```

`squirrel({ coat, detail, pose })` from `src/squirrel.js` returns the group
`root`, its skinned `mesh` and 25 `bones` in Lunden order. Defaults are
`summer`, `full` and `standing`. Use `sitting`, `holding`, `hop`, `ascending`
or `descending` for a posed model. These are stationary snapshots. The host
supplies motion, trunk, sounds and behaviour. The nose points along +Z on
the ground. Y starts at the lowest point in metres. Climbing turns the nose
along +Y or −Y and places the trunk surface at Z=0, with the animal on
the negative Z side going up and positive Z side going down.

The animal is 25 cm from nose to rump, with a 19 cm tail and hairs that reach
about 3 cm past it. One closed skin holds the body, legs, head and the tail's core.
The head is over a quarter of the body's length deep. In `full` a short coat of single hairs
covers head, body and legs, with dark and pale ones among the red. In `holding` both
paws close round a 19 mm hazelnut at the mouth. The tail's hairs are combed to both sides, so light comes through its
edge. The white of the belly ends in a sharp line, and the legs are red outside. In `winter`
the back is grey-brown, the coat is longer and the ears have 3 cm tufts. In `summer` the
tufts are a few short hairs.

For another engine, load the GLB with its indexed positions, normals, vertex
colours, roughness, joint weights, inverse bind matrices and posed node
transforms. Draw both sides of the triangles. Keep the parent group for placement. Both coats use one draw
and no textures. Full detail uses 21,181 triangles in summer and 21,370 in winter, and light uses 1,984.
The optional nut adds 196 triangles and one draw. The saved example is
2,383,140 bytes. Use light for distant animals. The first squirrel at full detail
took 0.4 seconds to make and the next ones about 0.1, in Node in a cloud container.
A phone is slower, so make it before it is seen.

`squirrelRigGeometry(coat, far)` from `src/squirrel-coat.js` gives only the geometry, with `coat.colours` of your own.
`squirrelRigSteps(coat, far, spent)` makes the same a little per frame: it yields wherever `spent()` is true.
Phone checks use an emulated viewport and do not measure throughput on a handset.

## Dog

One generator for all dogs. A dog has one closed skin over a skeleton, with loose hairs
on top. It stands on Y=0 and faces +Z, with the origin on the ground between its paws.
In the sitting and lying poses the body rests on the ground.

```sh
npm run make -- dog beagle.glb
npm run make -- dog visitor.glb '{"breed":"dachshund","pose":"sitting","collar":"red"}'
```

| Breed | Height at the withers | Usual coat | Build |
| --- | --- | --- | --- |
| `beagle` | 37 cm | `tricolour` | Compact, square muzzle, long hanging ears, sturdy raised tail |
| `labrador` | 57 cm | `chocolate` | Broad skull and deep muzzle, strong neck, short hanging ears, thick tapering tail |
| `dachshund` | 23 cm | `black-and-tan` | Long body on short legs, long ears |
| `whippet` | 48 cm | `blue` | Deep chest, high waist, folded ears, low thin tail |
| `spitz` | 28 cm | `cream` | Long coat with a mane and breeches, small pricked ears, a plume over the back |

- **coat** takes any of those, or `yellow`, `black`, `red` or `fawn`. `usual` is the breed's own.
- **size** scales the whole dog from 0.7 to 1.3.
- **pose** is `standing`, `sitting`, `lying` or `sleeping`, which has closed eyes and the chin down.
- **collar** is `none`, `leather`, `black`, `red`, `blue`, `teal`, `yellow` or `purple`.
- **mouth** opens the jaw from 0 to 1, with teeth and tongue inside.
- **detail** is `full`, 40,000–51,000 triangles, or `light`, about 15,000, for a phone or a
  dog across the room. `distant` is one draw without pictures, for a dog further than about seven metres away.
- **meshes** defaults to `parts`, with each eye, lid, claw group and accessory named.
  Choose `merged` for two draws. `Coat` keeps its hair maps. `Parts` holds the other
  surfaces on the same skeleton. A small texture stores roughness, metalness and
  specular strength for each surface, so the finishes travel with a GLB.

### Proportions

The shapes use the Fédération Cynologique Internationale breed standards as guides.
At size 1 the beagle's elbow is 19.2 cm up, about half its height. The Labrador
has a level back and a broad chest. The dachshund's 40.4 cm trunk is 1.76 times
its height, with clearance close to a third of that height. The whippet arches over
the loin and has the deepest tuck. The spitz uses the German Miniature Spitz as its
reference, with a near-square frame (27.6 cm trunk), and keeps its tail over the back in every pose. Trunk lengths here are the
spans of the body profiles before adding muscles and coat. The ruff and haunches
extend beyond that frame.

These are measurements in centimetres on the standing, full-detail coat mesh.
Width spans the shoulders near the elbow plane. For clearance, measure up the
centre line at that plane and again 13% of the withers height behind the origin.
Loose hairs are excluded. The last two columns are ratios: stop to nose against the back of the skull to the stop,
and the tail against the height at the withers. The standards do not prescribe all these dimensions. They ask for 2:3 in
a spitz and as equal as possible in a beagle, whose muzzle here is a little shorter than that.

| Standard | Width from the front | Chest clearance | Belly clearance | Muzzle to skull | Tail to height |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Beagle](https://www.fci.be/Nomenclature/Standards/161g06-en.pdf) | 16.6 | 17.2 | 21.9 | 0.75 | 0.53 |
| [Labrador](https://www.fci.be/Nomenclature/Standards/122g08-en.pdf) | 27.8 | 25.3 | 29.7 | 0.66 | 0.58 |
| [Dachshund](https://www.fci.be/Nomenclature/Standards/148g04-en.pdf) | 14.8 | 7.4 | 10.7 | 0.83 | 0.91 |
| [Whippet](https://www.fci.be/Nomenclature/Standards/162g10-en.pdf) | 17.0 | 22.2 | 32.7 | 0.89 | 0.77 |
| [Spitz](https://www.fci.be/Nomenclature/Standards/097g05-en.pdf) | 16.9 | 11.4 | 13.6 | 0.61 | 0.68 |

### Move a dog

The sync module is `dog`. The factory takes one to three seconds at full detail, so make the
dog before it is seen. Another dog of the same breed right after is much faster.

`dogSteps(options, spent)` makes the same dog without holding the page. It is a generator
that yields wherever `spent()` returns true, and its result is what `dog` returns:

```js
import { dogSteps } from './src/realism-foundry-3d/dog.js'
const steps = dogSteps({ breed: 'spitz', detail: 'light' }, () => performance.now() > frameEnd)
// Call steps.next() each frame, with a new frameEnd, until done is true.
```

Half of the work is the skin. It is made of numbers alone, and `dog-skin.js` does not need
Three.js, so a worker can make it while the page does something else:

```js
// In the worker
import { dogSkinSteps } from './src/realism-foundry-3d/dog-skin.js'
import { drain } from './src/realism-foundry-3d/steps.js'
postMessage(drain(dogSkinSteps({ breed: 'spitz', detail: 'light' })))
// On the page, with the same breed and detail
const steps = dogSteps({ breed: 'spitz', detail: 'light' }, spent, skin)
```

```js
import { dog } from './src/realism-foundry-3d/dog.js'
const { root, joints, setPose, withers, box } = dog({
  breed: 'spitz', pose: 'sitting', detail: 'light', meshes: 'merged'
})
scene.add(root)
setPose({ look: 1, wag: .4 * Math.sin(12 * time) })
const bounds = box()
```

`setPose` places the whole dog from the numbers you give, and takes the rest from the
**pose** it was made with. The same numbers always give the same dog, so any moment can be shown.
An upright tail swings from the base. A seated spitz swings its curl in the frame of the pelvis.

`box()` returns a conservative world-space Three.js `Box3` in metres for the current pose.
It includes the dog's hair, collar and tag. It scans vertices on first use and then updates
one box per joint. Call `box(bounds)` to reuse the result after moving the dog or its parent.
For an exact but slower fit, update the world matrices and use `new Box3().setFromObject(root, true)`.

| Number | Meaning |
| --- | --- |
| `hips`, `chest` | 1 is standing, 0 is down. Raise the head, then the chest, then the hips to get up. |
| `look` | 0 rests the chin on the ground, 1 holds the head up |
| `turn`, `tilt` | The head to the side, in radians. Stay within 0.8. |
| `ears` | −1 to 1, back to forward |
| `wag` | The tail to the side, in radians |
| `jaw`, `eyes` | 0 closed, 1 open |
| `breath` | How far the chest lifts, in metres. Use a few millimetres. |
| `travel` | How far the dog has walked, in metres. Move `root` forward by the same distance and the paws stay where they stand. |

`joints` holds every bone by name, for a hand or a toy to follow, or to turn after `setPose`:
Hips, Loin, Chest, Neck, Nape, Head, Jaw and Tail1–Tail6. These come with Left (+X) or
Right at the end: Ear, EarTip, UpperLid, LowerLid, Shoulder, UpperArm, Forearm, Wrist,
FrontPaw, Thigh, Shin, Hock and HindPaw. A bone with no rotation is as in a standing dog,
except for the jaw and the tail.

Loose hairs, one triangle each, stand on the coat. On a long coat, as on the spitz, a dense
undercoat stands up and longer hairs lie over it, with a ruff, feathering on the legs and a
brush on the tail. The collar and tag follow the joints of the skin directly below them.
The hair in front of the band falls over its edge in uneven tufts. A short coat has a sheen across the hairs, strongest in a dark one, so the shoulder, ribs
and thigh can be seen. The sheen is `KHR_materials_anisotropy` with tangents, so keep
`TANGENT` when you optimize a file. A viewer without that extension shows a plainer, rounder
highlight. Nothing in the coat needs a shader of its own.

The GLB keeps the skeleton, the pose and the two small hair textures, about 2.35–3.1 MB at full
detail and 0.85–1.0 MB light. It has no animation clips. To copy a loaded dog, use `clone`
from Three.js SkeletonUtils. The studio lowers its exposure to 0.75 for dogs.

Add a breed as one more entry in [dog-body.js](src/dog-body.js), and a coat in
[dog-coat.js](src/dog-coat.js). The skin, skeleton and hair are shared with the [cat](#cat). Never add a second dog beside this one.

## Toys

Foam-dart blasters, what goes with them and the hilt of a light sabre, in
[toys.js](src/toys.js). The designs and the fox on them are invented. No maker is
copied.

```bash
node tools/make.js blaster out/pistol.glb
node tools/make.js blaster out/drum.glb '{"style":"drum","body":"blue"}'
node tools/make.js blaster out/phone.glb '{"style":"long","body":"yellow","panel":"black","detail":"light"}'
node tools/make.js blasterGear out/belt.glb '{"item":"bandolier","drop":0.5,"darts":14}'
node tools/make.js lightSabre out/sabre.glb '{"glow":"green"}'
node tools/make.js lightSabre out/hilt.glb '{"blade":0,"detail":"light"}'
```

| Model | Choices | Size |
| --- | --- | --- |
| `blaster` | `style` is `pistol`, `drum` or `long`. Colours for `body`, `panel`, `trim`, `tip` and `foam` | about 0.3, 0.4 and 0.55 m |
| `blasterGear` | `item` is `dart`, `bandolier` or `goggles`. The belt hangs `drop` metres from its hook with up to 24 `darts`. The goggles' `strap` is `flat` for a wall, `worn` or `none` | dart 72 × 12.7 mm |
| `lightSabre` | Colours for `grip`, `button` and `glow`. `blade` is how much of its `reach` is out, 0 for the hilt alone | hilt 0.30 m, `reach` 0.3–0.9 m |

A colour is a name from `toyColours` or `#rrggbb`. Sizes are estimates of ordinary toys.
The dart is measured after the common 12.7 mm kind.

```js
import { blaster } from './src/realism-foundry-3d/toys.js'
const { root, nodes, places, outline, set } = blaster({ style: 'drum', detail: 'light' })
set({ trigger: 1, slide: .5, turn: 60 })
```

Muzzles point toward +Z and up is +Y. The lowest point is on Y=0 and the middle of
the grip at X=0, Z=0.

- **Places**: `places` holds `grip`, `support` for the other hand and `muzzle`, in metres.
  They are empty nodes too, `Grip`, `Support` and `Muzzle`, so a file carries them.
- **Outline**: `outline` is the silhouette from the side, as closed lines of [z, y] in
  metres. The first runs counter-clockwise round the outside. The rest are holes.
  Paint it on a board behind the blaster. In a GLB it is in the root's extras, with `places`.
- **Moving parts**: `Trigger`, `Slide`, `Drum` and `Clip` are nodes of their own.
  `userData.travel` is how many metres `Trigger` and `Slide` go along Z and `Clip` along Y.
  `Drum` turns about Z, 60° for each chamber. The sabre has `Button` and `Blade`, and
  `set({ blade })` lets the blade out. A file made with `"blade":0` has no blade in it.
- **Cost**: one standard material with colours on the vertices, and one draw for each moving part.
  `"meshes":"merged"` makes a blaster one draw at the pose that is asked for.
  The full level has one normal map of 64 × 64 pixels. Both levels have a roughness map of 10 × 1.

| Triangles | `full` | `light` |
| --- | ---: | ---: |
| Pistol | 17,202 | 2,232 |
| Drum | 35,683 | 4,234 |
| Long | 34,676 | 3,688 |
| Dart | 1,216 | 100 |
| Bandolier with 14 darts | 8,928 | 2,524 |
| Goggles, two draws | 9,656 | 1,068 |
| Sabre, six draws with its blade out | 18,672 | 1,300 |

Behaviour, sounds and the wall they hang on belong to the host. Select the `toys` sync module.

## Sandpit

Toys for a sandpit, an earthworm and the hole that a small spade leaves in a lawn. They
are three sync modules: `sandToys`, `earthworm` and `dugTurf`.

```bash
node tools/make.js sandToys out/spade.glb
node tools/make.js sandToys out/bucket.glb '{"item":"bucket","colour":"blue","handle":"yellow","detail":"light"}'
node tools/make.js sandToys out/fish.glb '{"item":"mould","shape":"fish","colour":"teal"}'
node tools/make.js earthworm out/worm.glb '{"length":0.11}'
node tools/make.js dugTurf out/hole.glb '{"grass":"dry","soil":"sandy"}'
```

| Model | Choices | Size |
| --- | --- | --- |
| `sandToys` | `item` is `spade`, `rake`, `bucket`, `sieve` or `mould`, and a mould's `shape` is `star`, `fish` or `heart`. `colour` for all, `handle` for a bucket. Names as for [toys](#toys) or `#rrggbb` | `length` 0.28–0.7 m for the spade and the rake. Bucket 15 cm wide and 14 cm high |
| `earthworm` | `pose` is `lying`, `straight` or `hanging`. `colour` is `#rrggbb` | `length` 0.08–0.12 m |
| `dugTurf` | `soil` is `loam`, `dark` or `sandy`. `grass` is `lush`, `summer` or `dry`. `beside` is `sod` or `none`. `seed` gives another hole | `size` 0.15–0.4 m |

**Toys.** The lowest point is on Y=0. The spade and the rake lie along Z with the working end
toward +Z. `places.grip`, and the empty node `Grip`, is where a hand holds each toy. The shaft
runs through it along Z. `set({ lift })` raises the handle of a bucket from 0 on the rim to 1
upright, and the grip follows.

**Worm.** It lies on Y=0 with its head toward +Z. `Wriggle` and `Crawl` loop on the spot, so the
host moves it forward. `Burrow` takes 6 seconds and is played once: the worm goes down head first
just ahead of it and is wholly under Y=0 at the end, so the ground has to hide it. A `hanging`
worm has `Wriggle` only. `places.finger` is the top of the finger that it lies over.

```js
import { earthworm } from './src/realism-foundry-3d/earthworm.js'
const { root, clips } = earthworm({ detail: 'light' }), mixer = new AnimationMixer(root)
const burrow = mixer.clipAction(clips.find(c => c.name === 'Burrow'))
burrow.setLoop(LoopOnce).clampWhenFinished = true
burrow.play()
```

**Turf.** Lay it on a lawn at Y=0, which needs no hole of its own. The rim of soil hides the grass
and ends at Y=0. Sink it a few millimetres where the lawn is uneven. `places.hole` is the middle of the hole, for a worm to come up.
Taking it away as the grass grows back belongs to the host.

| Triangles / draws | `full` | `light` |
| --- | ---: | ---: |
| Spade | 2,956 / 2 | 292 / 1 |
| Rake | 2,160 / 2 | 294 / 1 |
| Bucket | 6,892 / 2 | 488 / 2 |
| Sieve | 4,752 / 1 | 580 / 1 |
| Mould | 2,824–3,804 / 1 | 536–592 / 1 |
| Earthworm | 4,368 / 1 | 240 / 1 |
| Turf with its sod | 18,232 / 1 | 812 / 1 |
| Turf alone | 12,412 / 1 | 576 / 1 |

The full spade and rake have a beech shaft with colour and roughness maps of 256 × 256 pixels.
The other parts of the toys use the small maps described under [toys](#toys). The worm and the
turf have colours on the vertices and no maps. Sizes are estimates of ordinary toys.

## Cat

One generator for all cats, on the same skeleton and skin code as the [dog](#dog). A cat stands on Y=0 and
faces +Z, with the origin on the ground between its paws.

```sh
npm run make -- cat tabby.glb '{"motions":"all"}'
npm run make -- cat kitten.glb '{"age":"kitten","coat":"red-tabby-and-white","pose":"sitting"}'
```

| Breed | Height at the withers | Usual coat | Build |
| --- | --- | --- | --- |
| `shorthair` | 25 cm | `brown-tabby` | The ordinary house cat, with short round ears, a deep belly and a full neck |
| `siamese` | 26 cm | `sealpoint` | Slim, with a long wedge of a head, slanting eyes, large ears set low and a thin tail |
| `british` | 24 cm | `blue` | Sturdy and low, with a short thick neck, full cheeks and jowls, round eyes, blunt ears far apart, a thick tail and an even plush coat with silvery tips |
| `maine-coon` | 30 cm | `brown-tabby` | Large and long, about a metre from the nose to the tip of the tail, with a square muzzle and a deep chin, broad ears full of pale hair with lynx tufts, a ruff, long hair below the belly and a bushy tail |
| `norwegian` | 28 cm | `tuxedo` | Large but shorter and higher on its legs than the Maine Coon, with a triangular head, a straight profile, slanting eyes, low tufted ears, a full ruff and a bushy tail. Dark hair shows a brown undercoat. |
| `persian` | 22 cm | `cream` | Low and heavy on short legs, with a short nose under a crease between the eyes, small round ears, and the longest coat, with a full ruff |
| `sphynx` | 26 cm | `bare` | No hair, folded skin, very large ears |

- **age** is `adult` or `kitten`, about eight weeks old: a short body on short legs, a large domed head, round low eyes that are still grey-blue with wide pupils, a small nose, fuzzy fur and the tail up. `pupils` set to `slits` narrows them.
- **coat** is `usual` or any of `brown-tabby`, `silver-tabby`, `red-tabby`, `brown-tabby-and-white`,
  `red-tabby-and-white`, `black`, `tuxedo`, `grey`, `grey-and-white`, `blue`, `white`, `cream`, `calico`,
  `tortoiseshell`, `sealpoint`, `bluepoint` and `bare`.
- **eyes** is `usual` for the coat, or `green`, `yellow`, `amber`, `copper`, `blue` or `hazel`.
- **pupils** is `usual`, `slits` for bright light or `round` for the dark and for play.
- **pose** is `standing`, `sitting`, `lying`, `sleeping` (rolled into a ring), `grooming`, `stalking`, `climbing` or `carried`.
  The climbing cat holds a wall at Z=0. The carried one hangs as if it sits in somebody's arms.
- **collar**, **mouth** and **size** work as for the dog. **meshes** is `merged`, two draws and a third for the clear corneas in `full`, unless you ask for `parts` with a named mesh for each eye, lid and claw. A cat has no collar unless you ask for one.
- **motions** set to `all` keeps eighteen clips in the GLB, for an engine that does not run this code.
- **detail** is `full`, `light` for a phone or a cat across the room, or `distant` for one that is further than about
  seven metres away. A distant cat is always one draw without pictures, on the same skeleton as the others.

| Adult, in triangles | `full` | `light` | `distant` |
| --- | ---: | ---: | ---: |
| Short coat | 58,400–64,100 | 16,900–17,300 | 4,100–5,900 |
| `british` | 78,800 | 20,900 | 5,800 |
| Long coat | 62,400–73,300 | 17,700–20,900 | 4,900–6,200 |
| `sphynx` | 52,900 | 15,600 | 4,500 |

A kitten has about 10,600 to 16,400 at `light` and 4,000 to 7,100 at `distant`. A light or distant cat is at most two draws, a full
one is three, and `"meshes":"parts"` takes 17 or 18. The coat uses two small textures of 256 pixels. A light shorthair is 1.2 MB as
a GLB, or 1.6 MB with all clips. In full it is 4.3 MB, and a maine coon 6.5 MB, so use `light` unless the camera comes close.

### The face of a cat

All breeds share one head: a domed skull, widest across the bow of the cheek bone, a narrow bridge between eyes that look ahead,
two whisker pads over a small chin, and ears that stand on the corners of the skull. Seen from in front and 22° above, in distances
between the pupils, the measured breeds match averages that were read from public portraits:

| Measure | Portraits | `shorthair` | Portraits | `siamese` | Portraits | `persian` | Portraits | `sphynx` | Portraits | `british` | Portraits | `maine-coon` | Portraits | `norwegian` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Width of an open eye | 0.44 | 0.45 | 0.38 | 0.40 | 0.37 | 0.38 | 0.39 | 0.40 | 0.36 | 0.38 | 0.41 | 0.43 | 0.39 | 0.38 |
| Width of the face below the eyes | 2.31 | 2.47 | 2.24 | 2.33 | – | – | 1.72 | 1.83 | 2.57 | 2.76 | – | – | – | – |
| Between the tips of the ears | 2.56 | 2.78 | 2.43 | 2.51 | 2.54 | 2.49 | 2.42 | 2.38 | 2.38 | 2.39 | 2.63 | 2.61 | 2.49 | 2.48 |
| The tips of the ears above the line of the eyes | 1.47 | 1.58 | – | – | – | – | 1.54 | 1.61 | – | – | – | – | 1.45 | 1.53 |
| The nose below the line of the eyes | 0.69 | 0.69 | 0.70 | 0.75 | 0.28 | 0.30 | 0.60 | 0.61 | 0.49 | 0.50 | 0.69 | 0.73 | 0.66 | 0.69 |

The coat hides the width of the face of a Maine Coon, a Persian and a Norwegian, so that is not compared. The head of a Norwegian is a wedge:
in five photographs the way from the outer base of an ear to the chin is 0.80 of the distance between those bases, and in the model 0.86.

The body was read from four ordinary cats, five Sphynxes (the forearm from four of them) and four Norwegians in their coats that stand with their side to the camera, in heights of the back:

| Measure | Photographs | `shorthair` | Photographs | `sphynx` | Photographs | `norwegian` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Depth of the trunk, halfway between the legs | 0.62 | 0.62 | 0.48 | 0.52 | 0.70 | 0.69 |
| Width of the middle of the forearm | 0.135 | 0.13 | 0.12 | 0.11 | – | – |

Bare skin has one map for the whole body, 1024 pixels in `full` and 512 in `light`. It has folds on the brow, neck, shoulders and groin and
round the joints, and is smooth elsewhere. The folds stay as they are when the cat bends.

`node tools/cat-face.js siamese british` reads the same numbers from the geometry of any breed, and a test keeps the measured breeds within a tenth.
In [cat-body.js](src/cat-body.js) the `head` of a breed is that head with other numbers:

| Number | Meaning |
| --- | --- |
| `size`, `width`, `dome` | The whole head, how wide it is for its height, and how high the forehead stands |
| `muzzle`, `cheek`, `pads`, `tuck` | How long the face is from the eyes to the nose, how full the cheeks are, how large the whisker pads are and how far they stand behind the nose |
| `drop` | How far the nose and mouth hang below the eyes. 1 is a shorthair and about 0 a flat face. |
| `jowl`, `chin`, `slim` | 1 for full jowls that run into the neck, a stronger chin from 0, and how wide the mouth and its pads are |
| `nose`, `whiskers` | The size of the nose and the length of the whiskers |
| `straight` | 1 fills the dip between the brow and the nose, so that the profile is one line |
| `crease` | How deep the skin folds between the eyes of a flat face, under a forehead that stands out |
| `eye`, `set`, `low` | The size of the eyes, how far apart they are and how low they sit |
| `open`, `tilt`, `brow` | How far the lids open above and below in radians, how the eyes slant and how heavy the brow is |

The points of `sealpoint` and `bluepoint` cover the ears, the muzzle, the bridge and a ring round each eye. They fade through brown over the cheeks and up the legs,
and the back is darker than the belly. A kitten has the same points paler, and its mask covers only the middle of the face.

`fluff` on a breed gives it a body of dense wool below its hairs: a ruff that hides the neck, a bib over the chest and a level back. The Persian
has most of it, and the Maine Coon and the Norwegian a little less. `layered` makes the hair short on the back and long on the belly, the breeches and the tail, gathers it in
locks and fills the ears. `wool` in a coat is the colour of the undercoat between long dark hairs.
The short-nosed show type is not made, as this is the moderate one whose nose still stands out in profile.

In `full` the iris lies behind a clear cornea and has fibres, so the eye gets depth and reflections from the side as well.

### Move a cat

The sync module is `cat`. `cat(options)` returns `{ root, joints, setPose, withers, nose, box, stride }`. `catSteps` and
`catSkinSteps` spread the work over frames or hand it to a worker, as [for a dog](#move-a-dog).

```js
import { cat, motions, standing } from './src/realism-foundry-3d/cat.js'
const pet = cat({ breed: 'siamese', detail: 'light' })
scene.add(pet.root)
// Each frame, a cat that goes from a walk through a trot to a gallop:
strides += metres / pet.stride(run)
pet.root.position.z += metres
pet.setPose({ run, strides })
// Or one of the ready motions:
const [seconds, state] = motions.Groom
pet.setPose({ ...standing, ...state(time / seconds % 1) })
```

`setPose` takes the numbers of a dog and these, all 0 at rest:

| Number | Meaning |
| --- | --- |
| `strides` | How many strides the cat has taken. Use it instead of `travel`. |
| `run` | 0 walks, .5 trots and 1 gallops. `stride(run)` is the length of a stride in metres. |
| `veer` | How far the cat turns to its left in each stride, in radians. It bends round the turn and its paws stay put. |
| `halt` | 1 stands still wherever `strides` is. Let it grow as the cat stops and shrink as it sets off. |
| `crouch` | 1 is close to the ground |
| `wiggle` | −1 to 1 shifts the hips to the side, as before a leap |
| `tail` | −1 tucked to 1 straight up |
| `wrap` | 1 lays the tail of a sitting cat round its paws |
| `curl` | 1 rolls a lying cat into a ring. Set `hips` and `chest` to 0 first. |
| `groom`, `lick` | A sitting cat lifts its right paw. `lick` moves it from the mouth to over the ear. |
| `climb` | 1 is upright against a wall at Z=0, the tail just clear of the ground. `strides` climbs. Move `root` up yourself. |
| `held` | 1 hangs in somebody’s arms, the tail just clear of Y=0. Set `hips` to 0, and lift `root` until `joints.Chest` is at the arm. |
| `earLeft`, `earRight` | Each ear turned outward, in radians |
| `nod` | The head down, in radians. Negative looks up, as at a bird in a tree. |
| `eat` | 1 bends the legs and the neck until the mouth is at the ground, standing or sitting |
| `swat` | 1 stretches the left front paw ahead. The other three stand. |
| `pounce` | 1 lifts the chest and both front paws over stretched hind legs. Move `root` up and ahead yourself. |

Blink with `eyes`. `motions` holds Walk, Trot, Run, Stalk, Turn, Climb, Tail up, Look around, Blink, Stretch, Sit, Groom,
Eat, Swat, Pounce, Curl up, Sleep and Carried. Each is a length in seconds, the state at a moment from 0 to 1, and whether it loops.
They stay in place, both here and as clips, so move the cat yourself.

#### Gaits

An adult shorthair covers these distances. Other cats take strides in proportion to the height of their shoulder joint.

| | `run` | Stride | Time in `motions` | Speed | Front and hind paw on the ground |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk | 0 | 0.46 m | 0.78 s | 0.59 m/s | 60 % and 55 % |
| Trot | .5 | 0.63 m | 0.44 s | 1.4 m/s | 42 % and 42 % |
| Gallop | 1 | 1.05 m | 0.34 s | 3.1 m/s | 25 % and 25 % |

A walking cat puts down its right hind foot, a fifth of a stride later the right front foot, and then the same on the left.
Close to the ground that becomes a quarter of a stride, which spaces the four steps evenly. Cats change from a walk to a trot at about
1 m/s, so let `run` begin to grow there. To walk round a bend, add `veer` radians to `root.rotation.y` and one stride ahead for each stride:

```js
strides += metres / pet.stride(run)
root.rotation.y += veer * metres / pet.stride(run)
root.position.x += Math.sin(root.rotation.y) * metres
root.position.z += Math.cos(root.rotation.y) * metres
pet.setPose({ run, strides, veer })
```

`nose()` gives the tip of the nose in the world, so that two cats can touch noses or a cat can sniff at a hand. `nose(out)`
writes it into a vector of yours. Turn and nod the head first, then move `root` by what is left.

Another engine can read everything from the GLB: one skin with 39 named joints, vertex colours, standard
materials and the clips. Nothing in it needs a shader of its own. The studio lowers its exposure to 0.75 for cats.

Add a breed as one more entry in [cat-body.js](src/cat-body.js) and a coat in [cat-coat.js](src/cat-coat.js).
What cats and dogs share is in the files that start with four-legs, and in [fur.js](src/fur.js).

## Duck

One generator for mallards: a drake, a hen and a duckling on one skeleton. Each is one mesh with one material, so a duck
is one draw. It faces +Z. A saved pose has its lowest point on Y=0, with the origin under the body.

```sh
npm run make -- duck mallard-drake.glb
npm run make -- duck hen.glb '{"bird":"hen","pose":"swimming"}'
```

- **bird** is `drake`, `hen` or `duckling`. The drake is in breeding plumage with a curled tail. In flight, with the
  neck out, the drake is 56 cm from bill to tail and the hen 53 cm. They stand 42 and 40 cm long. The duckling is a day old: 11 cm, with a bill of 15 mm and a tarsus of 20 mm.
- **Legs** are one skin from the feathers of the thigh over a thick heel to the sole. The foot has three toes with small
  claws, a thinner and darker web between them and a small hind toe, at both details.
- **pose** is `standing`, `walking`, `swimming`, `dabbling`, `upended`, `preening`, `roosting`, `taking off`, `flying`
  or `landing`. A duckling cannot fly.
- **size** scales the whole bird from 0.7 to 1.3.
- **detail** is `full` or `light`. Ducks of one kind and detail share their shape and plumage, so a flock costs one of each.

| Detail | Triangles, grown bird and duckling | Draws | Pictures | File |
| --- | --- | ---: | --- | --- |
| `full` | 12,100 and 12,400 | 1 | 3 of 1024 pixels | 1.9–2.2 MB |
| `light` | 2,600 and 2,300 | 1 | 3 of 512 pixels | 0.6–0.7 MB |

### Move a duck

The sync module is `duck`. The factory takes about a second at full detail and a quarter of that at light. `duckSteps(options, spent)` makes the same
duck over several frames, as `dogSteps` does for a dog.

```js
import { duck, duckMoves } from './src/realism-foundry-3d/duck.js'
const { root, joints, setPose } = duck({ bird: 'hen', detail: 'light' })
setPose(duckMoves.swim.at(seconds, { speed: .5 }))
```

For a moving duck, make the `standing` one. Its root belongs on the ground, and on the surface of the water when `afloat` is 1.
The other saved poses lift the bird to the ground and give the height of the water above it as `water`.
`setPose` places the whole duck from the numbers you give. The same numbers always give the same duck. You decide where it goes,
what it does and what it sounds like.

`duckMoves` holds poses over time: `stand`, `walk`, `swim`, `dabble`, `upend`, `preen`, `roost`, `takeOff`, `fly`, `glide`,
`land`, `flapWings`, `quack` and `eat`. `at(seconds, options)` gives the pose. `long` is how long a move takes, and a move without it goes on for ever.
`walk` and `swim` take `speed` in metres per second. A duckling walks at about 0.1 m/s, and its legs whirl above 0.25. `takeOff` and `land` take `high`, the metres they rise or fall. Most take `afloat`.

| Pose | Meaning |
| --- | --- |
| `afloat` | 0 on land, 1 in the water with the feet hanging |
| `paddle`, `kick` | Where the feet are in their stroke, in radians, and how wide they push |
| `travel` | How far the duck has walked, in metres. Move `root` forward by the same distance and the feet stay where they stand. |
| `stepping` | How much of the walk shows, 0–1. Take it down to 0 to bring both feet under a duck that stops. |
| `sit` | 1 rests the belly on the ground |
| `lift`, `pitch`, `roll` | The whole body, in metres and radians. Positive pitch lowers the bill. |
| `upend` | 1 stands on its head in the water |
| `forward`, `reach`, `dip` | The neck stretched ahead as in flight, held high, or down in the water |
| `tuck`, `preen`, `side` | The head back among the feathers to sleep, or at the wing. `side` is 1 for left and −1 for right. |
| `look`, `nod`, `tilt` | The head to the left, down and to the side, in radians. Stay within 1.2, 0.5 and 0.5. |
| `wings` | 0 folded, 1 open |
| `flap`, `tip`, `sweep` | The open wing up, its tip up in radians, and drawn back from 0 to 1 |
| `legs` | 1 trails the feet under the tail |
| `fan`, `wag` | The tail spread from 0 to 1, and to the side in radians |
| `eyes`, `bill` | 0 closed, 1 open |
| `breath` | −1 to 1 |

`joints` holds every bone by name: Hips, Tail, Neck1–Neck3, Head and Jaw, and with Left (+X) or Right at the end Lid, Wing (the folded one),
Arm, Forearm, Hand, Thigh, Shin and Foot.

### Use the numbers without Three.js

[duck-body.js](src/duck-body.js), [duck-plumage.js](src/duck-plumage.js) and [duck-rig.js](src/duck-rig.js) hold only numbers, for a worker or another engine.
`duckShapeSteps` gives the vertices, triangles, texture places, bones and weights in centimetres. `duckPaintSteps` gives the three pictures as RGBA bytes:
colour, relief and shine, with roughness in green and metalness in blue. `duckBones(bird, pose)` gives each bone its turn as a quaternion, its place under its parent and its size.
Run a generator to its end with `drain` from [steps.js](src/steps.js). The GLB keeps the skeleton and the pose, without clips.
The studio lowers its exposure to 0.75 for ducks.

Eye, bill, crown, chin, head and neck of the grown ducks are within a tenth of the average of six photographed mallards.
`node tools/bird-face.js drake hen` prints them beside the photographs. The day-old duckling keeps its published bill and tarsus.

Add a bird of the same build as one more entry in `birds` and `plumages`. Never add a second duck beside this one.

## Body width and grounded feet

The two modules below have no dependencies and run unbuilt in a browser or in Node.
Use them with your own character. They need no Foundry mesh. The sync module that
installs both keeps the name `mannequin`, from the figure that the human replaced.

### Shape a body before skinning

[body-shape.js](src/body-shape.js) scales a trunk by height and limbs about their
axes, in the bind pose. Units are metres, +Y up, front +Z. Growth is relative:
`width: .3` adds 30% at gain 1.

```js
import { bodyShape, shapeBody, attachShape } from './src/body-shape.js'
const shape = bodyShape({
  trunk: [{ y: .9, width: .17, depth: .24 }, { y: 1.1, width: .3, depth: .45 }, { y: 1.4, width: 0, depth: 0 }],
  limbs: [{ from: [.09, .9, 0], to: [.1, .49, 0], girth: .15 }]
})
// CPU: new arrays, the inputs stay intact.
const { position, normal } = shapeBody(shape, .5, { position: p, normal: n, weight: w })
// GPU: the same math in the vertex shader, before morphing and skinning.
geometry.setAttribute('shapeWeight', new BufferAttribute(w, 3))
const control = attachShape(material, shape, .5)
control.setGain(-.3)
```

`shapeWeight` holds trunk amount, limb amount and limb index for each vertex. Let
the two amounts sum to 1 at most, and fade between them. Both zero means the vertex
never moves. `attachShape` keeps an existing `onBeforeCompile` hook and its cache
key. Set your own hook first. Attach the shape to `customDepthMaterial` too if the
mesh casts shadows. A gain that would shrink any part below a tenth is rejected.
[ci/example-body.js](ci/example-body.js) builds a small weighted mesh to start from.

[ci/shaders.js](ci/shaders.js) compares CPU and GPU in a browser for a narrow, a
neutral and a wide body, with a tolerance of 0.05 mm on every vertex and width.

### Keep feet on the ground

[foot-contact.js](src/foot-contact.js) corrects ankle targets for uneven ground.
Distances are metres, angles radians and time seconds. Heading 0 faces +Z.

```js
import { footPlanter } from './src/foot-contact.js'
const planter = footPlanter({ ease: .2 })
const { feet, hip } = planter.update({
  dt, enabled: true, root: rootHeight, scale: 1,
  ground: (x, z) => heightAt(x, z), // null where there is nothing to stand on
  feet: [{ ankle: [x, y, z], contact: 1, heading: 0 }, { ankle: [x2, y2, z2], contact: 0, heading: 0 }]
})
```

Ankle x and z are world positions. Ankle y is the intended height above the root.
Contact runs from 0 (swing) to 1 (planted). Add each `offset` to the ankle's world
position, turn the foot by `rotation.x = -pitch` (positive lifts the toes), and
move the pelvis by `hip`. Then run your own leg solver. Never feed the result back
into the gait. `solveFeet` is the same calculation without easing or memory.

- A planted foot follows its tread exactly while the root rises. Only switching
  `enabled` and losing or finding support ease, over `ease` seconds.
- A continuous slope up to about 35° tilts the sole. Across a stair edge the sole
  stays level on the tread that carries most of the foot. With `edge: 'ankle'` it is the tread under
  the ankle, for a host whose gait has already chosen where each foot goes.
- Ground more than 0.5 m above or below the root, times scale, gives no support.
- Foot size, slope limits and the 2 cm of spare leg reach are `options`. See
  `footDefaults` for names and values.
- The foot rolls neither sideways nor over its toes, and a swinging foot is not
  lifted over obstacles.

## Guest belongings and tableware

Generate one object at a time. The saved leather handbag has a 280 mm body and
a rolled handle. All dimensions are illustrative estimates from the host scenes
for viewing at about 0.5–2 m. The origin is at the centre of the base in metres,
with +Y up. The nominal dimensions below precede the uniform `size` multiplier.

```sh
npm run make -- belongings overcoat.glb '{"item":"coat","fit":"adult"}'
npm run make -- belongings scarf.glb '{"item":"scarf","fit":"adult","detail":"low"}'
npm run make -- belongings folded.glb '{"item":"coat","hanging":"no","colour":"navy"}'
npm run make -- belongings jacket.glb '{"item":"blazer","colour":"navy","backThickness":0.035,"backLean":5,"behind":0.1}'
npm run make -- belongings hook.glb '{"item":"umbrella","material":"matte","detail":"low"}'
npm run make -- belongings mobile.glb '{"item":"phone","face":"up","lenses":3,"lit":"yes"}'
npm run make -- belongings card.glb '{"item":"menu","text":"Meny\nRäksmörgås 95 kr\nKaffe 30 kr"}'
```

| Item | Placement at size 1 |
| --- | --- |
| handbag | Set the feet down or suspend from the handle at 244 mm. 279 mm wide, 97 mm deep with its lock and 253 mm to the top of the handle. |
| umbrella | Hook under the crook, 692.5 mm from grip to tip. Set `hanging` to `no` to lay it down. |
| coat | Hangs by the loop in its collar, front toward +X, 456 mm long and 341 mm across the sleeves. Set `hanging` to `no` to lay it on a seat with the skirt folded under and the sleeves crossed. |
| scarf | Hangs over the hook with the shorter end behind, 362 mm long with its fringe. Set `hanging` to `no` for a scarf folded in four. |
| blazer | An adult’s tailored jacket, laid over the back of a seat with its back panel and sleeves down the front, toward +X. The grip is on the middle of the back’s top. At `size: 1` give the back’s `backThickness` in metres and how many degrees its front leans (`backLean`); the edges of the top are rounded by 42 mm, or half a thinner back. `behind` lays more of the jacket over the far side, for a chair. |
| phone | 150 × 72 × 8 mm case, camera bump above the back. Defaults to face down. |
| menu, napkin, bowl | Stand the double-sided card in its 112 mm block, lay the 122 mm folded linen flat or use the 120 mm hollow stoneware bowl. Add food separately. |

For a standing adult choose `fit: "adult"` at `size: 1`. The coat hangs 840 mm
long and measures 582 mm across the sleeves. The scarf measures 1,600 mm along
the knit plus about 27 mm of fringe at each end. It hangs 914 mm including
fringe. On a seat, the folded coat and scarf take up 453 × 581 mm and
428 × 175 mm respectively. The cuts keep the button size, thread gauge,
weave and fold spacing. The separate `size` multiplier still scales the whole
shape. Other items ignore `fit`. Omit it or use `"original"` for the table above.

Adult pieces at default colour and material, high / low detail, binary export
with the locked Three.js version:

| Piece | Draws | Triangles | GLB bytes |
| --- | ---: | ---: | ---: |
| Coat on hook | 2 / 1 | 13,268 / 2,179 | 526,340 / 63,852 |
| Coat on seat | 2 / 1 | 9,666 / 1,677 | 369,516 / 46,884 |
| Scarf on hook | 1 / 1 | 11,112 / 1,256 | 453,676 / 36,616 |
| Scarf on seat | 1 / 1 | 6,688 / 1,200 | 270,516 / 32,204 |

Sync the `belongings` module. Place the returned root in the parent's frame.
For a hook at a known position in that frame, subtract the transformed grip
offset after applying any desired rotation. The bar supplies the guest and motion.

```js
import { belongings } from './src/realism-foundry-3d/belongings.js'
const { root, pivot } = belongings({ item: 'umbrella' })
root.position.copy(hookPosition).sub(pivot.position.clone().applyQuaternion(root.quaternion))
const mobile = belongings({ item: 'phone', face: 'up' }, { screen: portraitTexture })
```

To open the umbrella in place, use the same module on a generated root or
the scene loaded from a Foundry GLB. Keep the original mesh names and vertex
order. A different item returns `null`.

```js
import { umbrellaMotion } from './src/realism-foundry-3d/belongings.js'
const motion = umbrellaMotion(root)
motion.set(.6)   // 0 folded, 1 fully open
motion.reset()   // restore the original geometry before export
motion.dispose() // release the moving parts when leaving the viewer
```

The crook, grip and ferrule stay put. Allow about 46 cm on each side of
the shaft at size 1, including below an umbrella laid on its side. The
six panels follow bent ribs and a sliding collar. The folds and loose tie
are posed geometrically. The open pose is for playback and adds one draw
(3,140 triangles at high detail or 588 at low). A closed export keeps the
original mesh and size.

The menu accepts up to 200 characters of `text`. At high detail, the first
line is the heading. Each following line sets one row on both sides of the
paper. A final number separated by a space goes into the price column,
optionally followed by kr or €. Keep to about six short rows for legibility.
The shared chalk lettering uses Latin capitals, digits and common signs,
skipping unsupported characters. Low detail uses plain marks.

The phone defaults to a dark screen. Set `lit` to `"yes"` for a generated
display with a fixed time. The caller's optional Three.js texture takes
precedence. It covers the emissive `Screen` mesh with the top toward the
camera island.
Use only cleared imagery for exports. Natural material uses vertex shading
with rough wool and linen, smoother leather, glazed stoneware and satin.
At full detail, 128 px tiles add grain to the walnut stand and a weave to
the folded linen. The hide of the handbag also has a normal map of its
pebbled grain, laid along each piece in millimetres. The phone has a clear coat on the screen.
Matte and polished override the body roughness and retain the colour map.
Low detail skips these tiles and fittings and reduces tessellation, fringe
count or small print for a phone viewport.

Costs at size 1 with original colours and fit, hanging where applicable,
before and after issue 211. Each pair reads high / low. Times are local
medians over 32 generator calls on Node 24 with Three.js r188, excluding
binary export. GLB sizes include generated maps.

| Item | Triangles before → after | GLB bytes before → after | Build ms before → after |
| --- | ---: | ---: | ---: |
| Umbrella | 1,976 / 564 → 4,960 / 564 | 56,180 / 18,152 → 134,540 / 18,152 | 3.22 / 1.30 → 4.34 / 1.11 |
| Menu | 108 / 84 → 900 / 84 | 34,632 / 7,964 → 67,168 / 7,964 | 0.38 / 0.32 → 9.07 / 0.36 |
| Phone face down | 3,834 / 378 → 6,796 / 378 | 112,400 / 14,268 → 212,900 / 14,268 | 2.80 / 0.40 → 6.82 / 0.54 |
| Coat | 7,956 / 1,459 unchanged | 322,688 / 44,728 → 322,684 / 44,728 | 30.84 / 6.47 → 29.21 / 5.51 |

The handbag since issue 508 has 6,436 / 544 triangles in three draws, from
4,716 / 620. Its GLB with maps is 431,612 bytes. Its first build drew the
grain in about 35 ms and later ones took 8 ms, measured locally with r188.

The hanging coat since issue 516 falls nearly flat from the shoulders and opens
into a few uneven folds, with the lining straight inside them. It has 8,346 / 1,459
triangles, 13,658 / 2,179 in the adult cut, and 334,612 / 44,728 bytes as a GLB.
Building it takes as long as before.

Face up with the optional lit display, the phone uses 216,124 / 15,932 bytes
at the same triangle counts and took 13.37 / 1.86 ms to build. The coat
closes below its buttons and hangs from the same collar loop. Recentering
its new folds shifts the grip horizontally by less than 2 mm at size 1.

A hanging coat or scarf swings when it moves. Sync `belongings` also brings
`cloth.js`. Call `clothMotion(root)` once and `update(seconds)` after each move, as
for [clothes](#cloth-motion). The part at the hook stays still, and a downloaded
GLB swings the same way. Use low detail for a full coat rack. The original cuts need one draw call and
about 1,500 triangles for a coat or 1,000 for a scarf, without the woven relief.

## Waterfront

These are the dimensions of the projected models on the bar's window, in
metres. A storey at roughly 300 m appears 45 mm tall on the painting. Inspect
from +Z at 0.6–2 m for an individual vessel and about 8–12 m for the panorama.
The base centre is at the origin before motion, +Y is up and +X is forward.

```sh
npm run make -- waterfront ferry.glb
npm run make -- waterfront yacht.glb '{"item":"sailboat","colour":"ivory","light":"day","detail":"low"}'
npm run make -- waterfront quay.glb '{"item":"quay","light":"day"}'
npm run make -- waterfront harbour.glb '{"item":"harbour","motion":"passing","size":1.75}'
```

The ferry spans 530 mm at its deck, the sailboat 158 mm. Both draw 16 mm.
The side profiles come from the bar's shader. Beam and underwater sections
are estimates. Painted hulls are smoother than the deckhouses. The mast,
cabin windows and ferry navigation lights emit in the evening. The 7.82 ×
2.04 m painted quay has fixed street silhouettes and a seeded pattern of
windows and reflections. Day and evening are baked states. Colour, size and
motion affect the main vessel in a harbour.

For close views, high detail adds sheer and a boot stripe to both hulls,
raised plating, a hollow funnel, doors, vents, lifeboats and lifebuoys to
the ferry. Glazing sits in front of two shaded saloons with seats. The
sailboat has a cockpit, tiller, standing rigging and two filled sails with
crosscut seams. Inspect the standalone quay from about 1 m for stepped
facades, window reveals and pools of warm and cool light. Allow 99 mm
total depth centred on Z=0 for this view. The distant skyline, end houses
and reflections remain painted.

The harbour always uses the 12 mm deep painted quay and distant profiles
without rails, stays or sails. Low detail keeps this flat quay, halves
both texture dimensions and cuts harbour moorings from eight to four.

| Item | High triangles | Low triangles |
| --- | ---: | ---: |
| Ferry | 12,900 | 828 |
| Sailboat | 3,000 | 172 |
| Quay at dusk | 11,588 | 12 |
| Harbour including quay | 2,216 | 1,528 |

Sync `waterfront`. The app supplies absolute seconds and an optional wind
strength from 0 to 1. The waterline pivot heaves and rolls. Passing vessels
cross +X at 0.115 m/s and wrap clear of the panel. Keep visibility, route
scheduling, live weather and camera placement in the host.

```js
import { waterfront, waterfrontMotion } from './src/realism-foundry-3d/waterfront.js'
const { root, sample } = waterfront({ item: 'harbour', motion: 'passing', size: 1.75 })
scene.add(root)
sample(elapsedSeconds, 0.35)
sample(null) // restore the export pose
const driveSaved = waterfrontMotion(gltf.scene)
driveSaved(elapsedSeconds)
```

The controller reads attachment data from the saved model. Studio uses the
same clock interface. The GLB contains the rest pose and those attachments.
The bar can access the rank-coded RGBA painting, skyline and lamp positions
through `paintWaterfront(random)` in `quay.js` for its own weather shader.
`waterfrontSteps(random, spent)` paints it over several frames, as `dogSteps` does for a dog.

Use `boatElevationGlsl()` from `waterfront.js` once per fragment shader to
draw distant boats from the same profiles as the meshes. For a ferry, call
`ferry(q, w, heads, body, shine)` with boat-local metres (bow at positive x),
the pixel footprint in metres and a positive heading for starboard or negative
for port. Mirror the local x coordinate when reversing direction. For a small
boat, call `yacht(q, w, halfLength, vec4(0., mastHeight, hullTint, light), body, shine)`.
Start with zero `vec4 body` and `vec3 shine` for surface RGBA and emitted light.
Apply the room clock, reflections and weather in the host. Use `swell` with
`STORM`, `HULL` and `FERRY` for motion.

Read the painting bottom row first. The lamp heights are measured above
`WATERLINE` in `WINDOW_SPAN` metres. Use `litThreshold({ late, daylight })`
with the alpha ranks in `CODE`. For a moving promenade use a prefix of
`STROLLERS` up to `PROMENADE_LIMIT[detail]` on the paving at `QUAY`.

## Lampshade

A hanging drum shade with a pattern cut right through it and a metal foil inside. Light
from the bulb shows in the cuts and the lining glows. The origin is the middle of the
ceiling cup and the lamp hangs below Y=0. Drop is from the ceiling to the top of the
shade. The defaults are teal with copper inside, 44 cm wide at the foot and 33 cm high.
`taper` is the width at the top as a share of the foot (default 0.9, 1 is straight).

At `high` the cuts go through both surfaces, so the lit foil and the room show in them
(about 25,700 triangles). At `low`, for phones, a soft picture shows them (about 2,500),
and the cloth has an emissive picture of the light in the cuts.

```sh
node tools/make.js lampshade out/shade.glb '{"diameter":0.6,"height":0.36,"colour":"black","lining":"brass"}'
```

Select the lampshade sync module. `lampshade(options)` returns `root`, `shade` and `light`
with the position of the bulb and the colour the lining throws back. Turn the lamp off with
glow 0, or change `emissiveIntensity` on the Lining, Bulb and, at low detail, Cloth materials.

## Spotlights

A bar of spots for the ceiling. The origin is the middle of the ceiling plate, the lamp
hangs below Y=0 and the bar runs along X. The defaults are a black bar with four spots,
80 × 12.5 cm and 17 cm deep. Pose sets where the spots point: `mixed`, `walls` or `down`.
The bar needs at least 14 cm between the spots.

```sh
node tools/make.js spotlights out/spots.glb '{"length":1.2,"spots":5,"metal":"white","pose":"walls"}'
```

Select the spotlights sync module. `spotlights(options)` returns `root`, `aim`, `beams` and
`light`. `aim(index, { turn, tilt })` takes degrees: turn 0 is +Z and 90 is +X, tilt 0 is
straight down and 90 is level. `beams()` gives the lens centre and unit direction of each
spot in the coordinates of `root`, for the host's own lights. On a loaded model use
`aimSpot(root, ...)` and `spotBeams(root)`.

## Chest of drawers

The default is a white bedside chest, 35 × 40 × 49 cm. The origin is on
the floor at the centre of the closed footprint. Drawers open toward +Z.
Inspect from about 1–3 m. Sizes below are width × depth × height in metres.

```sh
node tools/make.js chest out/chest.glb '{"width":0.8,"depth":0.48,"height":1.2,"drawers":5,"step":1.1,"colour":"blackBrown"}'
node tools/make.js chest out/bench.glb '{"width":1.8,"depth":0.42,"height":0.74,"rows":"3,3","heights":"0.256,0.376","base":"legs","grip":"none","front":"oak","contents":"both"}'
node tools/make.js chest out/tall.glb '{"width":0.8,"depth":0.47,"height":1.22,"rows":"2,2,1,1,1","step":1,"colour":"charcoal","grip":"slot"}'
```

- By default `drawers` gives the number of single fronts and `step` is the
  height ratio of successive fronts going down. A nonempty `rows` replaces
  `drawers`. Enter one count per row from the top, separated by commas.
  Use up to seven rows with one to four equal bays per row. Each needs
  15 cm of width including sides. Fronts need at least 8 cm of height.
- A nonempty `heights` replaces `step`. Enter each visible front height in
  metres, separated by commas. Their sum must equal the height left after
  subtracting the base, exposed top and gaps in the table below. The TV
  bench's 260 and 380 mm rows each allow for 4 mm between fronts.
- `base` selects a plinth or 100 mm legs with supports under the bottom
  divisions. `colour` sets the case. `front` matches it by default or takes
  a separate colour or `oak`. The latter cuts every front from a different
  place on the shared veneer, with horizontal grain and a satin coat.
- Optional `contents` travel with the drawer. `games` fills the bottom left,
  `throws` the bottom right. With `both` and a single bottom drawer the
  throws go one drawer higher. At least two drawers are required for both.
  The saved bench includes both. Use `none` for empty drawers. The games
  have blank labels. The boxes and folded textiles are original procedural
  props covered by the repository licence.

| Grip | Plinth | Exposed top | Gap per row |
| --- | ---: | ---: | ---: |
| gap above chamfer | 69 mm | 15 mm (16 mm on legs) | 32 mm |
| slot through front | 90 mm | 20 mm | 8 mm |
| none, overlay front | 69 mm | 0 mm | 4 mm |

Select the `chest` sync module. It brings the veneer and its TypeScript
finish dependency. `chest(options)` returns `root`, `drawers`, `slide(index,
amount)`, `top` and `footprint`. The top has `x` and `z` intervals and a
single `y`. It stops behind overlay fronts. The footprint has `x0`, `x1`,
`z0` and `z1`. Both are also on `Chest.userData` in newly exported files.

Drawers run left to right from the top row down. `open` sets the first
drawer. `slide(0, 0.7)` sets it to 70% extension. Each entry has a named node
(`Drawer1` first), `front`, `travel` in metres and `space`, the clear x, y and
z intervals in closed chest coordinates. Attach custom contents to the node.
Travel and space are also in the node's GLB extras. After GLTFLoader,
`slideDrawer(gltf.scene, 3, 1)` from the same module fully opens the bench's
bottom left drawer. It moves 262.5 mm. The dark chest's drawers move 300 mm.

| Saved layout | High triangles | Low triangles |
| --- | ---: | ---: |
| Bedside chest | 536 | 248 |
| TV bench with games and throws | 4,800 | 1,056 |
| Seven drawers | 3,168 | 992 |

## Bookcase, desk and desk chair

Three pieces for a room of one's own. Inspect from about 1–3 m.

```sh
node tools/make.js bookcase out/shelves.glb '{"width":0.8,"height":1.2,"shelves":4,"backs":"all","colour":"oak"}'
node tools/make.js desk out/desk.glb '{"width":1.6,"depth":0.8,"colour":"oak","legs":"black"}'
node tools/make.js deskChair out/chair.glb '{"seatHeight":0.5,"colour":"black","base":"white","cushion":"orange"}'
```

- `bookcase` is open, between two ladder frames, 62 × 24 × 165 cm with five shelves.
  `backs` closes the top and bottom bays (`ends`), every bay or none. Shelves need
  15 cm between them. `bookcase(options)` returns `root`, `footprint` and `shelves`,
  from the floor up. Each has `y`, the free `x` and `z` intervals and `room`, the
  height above it. The top one has no limit.
- `desk` is a board on four round legs, 120 × 60 × 74 cm, with nothing on it.
  `desk(options)` returns `root`, `top` and `footprint`.
- `deskChair` is one bent shell with a hole low in the back, on five arms with
  castors, 67 × 67 × 90 cm. Its rim runs in one even sweep from the seat to the top. `seatHeight` goes from 45 to 56 cm. Turn the returned
  `seat` group to swivel it. `cushion` is a thin
  felt pad or `none`. `seats[0].seat` is where one sits. The chair faces +Z.

| Piece | High triangles | Low triangles |
| --- | ---: | ---: |
| Bookcase | 2,336 | 672 |
| Desk | 3,180 | 1,164 |
| Desk chair | 18,252 | 3,604 |

Select the `bookcase`, `desk` or `deskChair` sync module.

## Cabinet and sideboard

A low cabinet in one to four sections, each behind a pair of sliding doors or one
hinged door.
Inspect from about 1–3 m.

```sh
node tools/make.js cabinet out/cabinet.glb '{"width":1.6,"height":0.8,"doors":"glass,wood","shelves":1,"colour":"darkOak"}'
node tools/make.js cabinet out/sideboard.glb '{"width":1.6,"depth":0.4,"height":0.8,"plinth":0.19,"doors":"wood,wood,wood","shelves":1,"bare":2,"opening":"hinge","base":"legs"}'
```

The default is 245.1 × 37 × 120 cm in oak. `doors` names the sections from the
left, `wood` or `glass`. A section is 60 to 120 cm wide. `shelves` counts the
boards in each, and they need 15 cm between them.
`cabinet(options)` returns `root`, `footprint`, `doors` and `shelves`.
Each shelf has its `section`, `y`, the free `x` and `z` intervals and `room`,
the height above it. The floor of a section is its first shelf.

The doors are `Door1`, `Door2` and so on from the left. The right one of a pair
runs in front. `slideDoor(gltf.scene, 0, 1)` slides the first all the way
behind or in front of its neighbour. Open one of a pair at a time. Two open
doors only change places.

`opening: "hinge"` gives flush doors without grips in one body of boards. A section
is then 30 to 90 cm wide. The last door of several hangs on the right, and the
others on the left. `slideDoor` opens these too. `base: "legs"` stands it on four
round legs. `plinth` is then the height of the legs.
`bare` is the number of a section without shelves, or 0.

More choices for hinged doors. Sliding doors leave out `base`, `look`, `hinges` and `shares`:

- `doors` also takes `open`, a bay without a door, and `drawers`, two over each other.
- `look` is how the fronts meet the body. `flush` lies in it. `cover` hides its
  edges and has a cut for the hand. `shadow` has raised edges and a dark gap under the top.
- `hinges` is one `l` or `r` per section, for the side each door hangs on. In the
  shadow look a pair `lr` shares one room.
- `shares` divides the width, for example `4,7`.
- `base` can be `squareLegs`.

Drawers are `Drawer1` and on. `openPart(gltf.scene, 'Drawer1', 1)` opens any part by
its name. `cabinet(options)` also returns `drawers`, with the clear `space` in each.

| Saved model | Size in cm |
| --- | --- |
| Sideboard with open bay | 162 × 44 × 70 |
| Sideboard with drawers | 180 × 42 × 75 |
| Display cabinet | 105 × 43.6 × 166 |

The default in high detail is 3,844 triangles in ten meshes, and low detail is 1,156.
Select the `cabinet` sync module.

## Curtain

A pair of see-through lace curtains gathered on a round rod. The origin is on the
floor under the middle of the rod, and the room is toward +Z. Width is the whole
rod with its caps, height runs from the floor to the top of the rod pocket, and
cloth is one panel laid flat. Drawn goes from pushed aside (0) to covering the
window (1). Sweep is how much narrower the cloth hangs towards the floor.
The cloth is gathered on the rod and falls in a few wide folds. Its garlands have a
daisy, a rose and loose leaves. The net, garlands and scallops are estimates from a
photo, seen from 0.5–4 m.

```sh
node tools/make.js curtain out/lace.glb '{"width":1.2,"panels":"right","drawn":0.7,"sweep":0.55}'
```

The thread is the alpha of one blended texture. The cloth writes no depth, so that
folds on top of each other get darker. Let it cast a thin shadow or none.

Select the curtain sync module. `curtain(options)` returns `root` and `draw(0.3)`,
which moves the same geometry. For a rail of the host's own, share one
`laceMaterial({ cloth, colour, detail })` between the panels of a window, hang
`lacePanel(material, { cloth, height, hold: 1, detail })` and call the returned
`lay(from, to, sweep)` with the two ends along the rod. Hold is the side the cloth
is pushed to, 1 or −1. `curtainRod({ width, rod })` gives the rod alone. A low panel
has about 3,900 triangles and a 1024 × 512 texture, a high one 19,400 and 2048 × 1024.

## Wardrobe

The origin is on the floor, centred under the closed cabinet. The front faces +Z.
The default case measures 0.8 × 1.81 × 0.57 metres (width × height × depth).
Allow another 26 mm for the knobs and half a cabinet width in front for the doors.
Dimensions describe an illustrative freestanding wardrobe seen from 1–3 m.
The lacquer is satin, the rail metallic and the cloth matte.
Choose white, moss or ink for the board. Empty removes the loose contents but keeps
the shelves, four wire baskets and rail. The baskets are fixed.

```sh
node tools/make.js wardrobe out/closet.glb '{"board":"moss","left":1,"right":0.65}'
```

Select the wardrobe sync module. Call `wardrobe({ left: 1 })` from
`wardrobe.js` and use the returned `open({ right: 0.5 })` to move one door.
Each fraction runs from closed (0) to 99 degrees (1). After loading a GLB use
`openWardrobe(scene, { left: 0, right: 0 })`. Read the local rail endpoints
and radius from `Wardrobe.userData.rail`.

For a separate rail, `onHanger('shirt', 0x608498, 0.75, 'low')` from
`hangers.js` returns indexed geometry for a double-sided vertex-colour material.
The hook rests on a 24 mm diameter rod along X through the origin. Allow 65 mm
between parallel hangers. The cuts are shirt, tee, jacket, parka, coat, dress,
skirt and trousers. The quilted parka has its hood down the back. For a child's
jacket use 0.68 to 0.8. Supply an sRGB integer, a scale from 0.55 to 1.1 and low or high
detail. The default scale is 1 and detail is high. The low setting keeps
the same cuts with fewer folds and simpler hardware.

## Grass and meadow

Sync `grass` and import from `grass.js`. `grass` makes a turf to look at or save, and `grassField` covers the
ground of a running app. Saved examples are `examples/grass-lawn.glb`, `grass-meadow.glb`, `grass-spring.glb`,
`grass-long.glb` and `grass-pasture.glb`.

```js
const { root, length, refresh } = grass({ type: 'meadow', season: 'spring', bloom: 16 })
```

| Option | Choices |
| --- | --- |
| `type` | `lawn` (default, mown at 4 cm), `rough` (10 cm), `long` (45 cm), `pasture` (9 cm and uneven), `meadow` (50 cm with seed heads) |
| `season` | `spring`, `summer` (default), `dry`, `autumn`, `winter`, which lies flat and pale |
| `flowers` | `none`, `mixed`, `dandelion`, `daisy`, `whiteClover`, `buttercup`, `redClover`, `cowParsley`. In code also `{ daisy: 12, buttercup: 4 }` per m². A meadow is `mixed` from the start |
| `bloom`, `month` | Flowers per m², 12 by default, and the month, 1–12, that decides which are in `mixed`. `flowers` in `grass.js` lists the months of each |
| `height` | 0.01–1.5 m in summer, before the season. Else the type's own |
| `tufts`, `dry` | The share that stands in tussocks, and the share of dead blades |
| `density`, `width`, `lean` | Beside the usual, which is 1 |
| `bitten` | How much of the turf is grazed, 0–1 |
| `size` | 0.3–3 m along each side. Larger ground is for `grassField` |
| `seed` | Other blades in other places |
| `detail` | `full` (default), `light` from about 5 m, `far` from about 12 m |

A turf has three or four draws. One square metre in full is about 11,000 triangles of lawn and up to 28,000 of rough grass.
Light has a fifth of that and far has at most 900. The ground below is a picture of the same blades from above.
Clover has loose round heads, with the old florets hanging on the white one. Red clover has oval leaflets with a pale mark.

### Grass in a running app

```js
const field = grassField({ type: 'meadow', outline: [[0, 0], [40, 0], [40, 30], [0, 30]], ground: (x, z) => heightAt(x, z) })
scene.add(field.root)
lawn.material = field.ground.material   // your own ground mesh
// every frame
field.update(camera)
```

`outline` is the edge in the metres of the world, and `ground` the height at a point, for which every whole metre is
asked once. The options of `grass` apply, without `size` and `bitten`. Blades stand in places that follow from the
seed and the metre, so two fields that meet have no seam. Each blade gets thinner company and a wider shape further
away, and then only the ground is left, in the same colour.

| Seen from 1.6 m, in view | Full, triangles and draws | Reach | Light, for phones | Reach |
| --- | ---: | ---: | ---: | ---: |
| lawn | 444,000 in 5 | 16 m | 179,000 in 3 | 8 m |
| rough | 528,000 in 6 | 24 m | 202,000 in 4 | 12 m |
| long | 545,000 in 7 | 40 m | 261,000 in 6 | 20 m |
| pasture | 566,000 in 6 | 24 m | 216,000 in 4 | 12 m |
| meadow, 12 flowers per m² | 920,000 in 12 | 40 m | 403,000 in 11 | 20 m |

Triangles per 100 m², by how far away they are at full detail. Light has the same steps at about half the distance.

| | 0–2 m | 2–3.5 | 3.5–6 | 6–10 | 10–17 | 17–27 | 27–40 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| lawn | 1,120,000 | 1,120,000 | 509,000 | 204,000 | 85,000 | | |
| rough | 2,407,000 | 1,610,000 | 367,000 | 146,000 | 61,000 | 25,000 | |
| long | 1,402,000 | 950,000 | 431,000 | 168,000 | 35,000 | 14,000 | 7,000 |
| pasture | 2,583,000 | 1,724,000 | 393,000 | 156,000 | 66,000 | 27,000 | |
| meadow without flowers | 1,192,000 | 829,000 | 378,000 | 142,000 | 32,000 | 13,000 | 6,000 |

`field.cost()` gives the numbers of the
last picture. `far` in metres changes the reach. Blades take shadows and cast none.

#### Over ground of any size

```js
const field = grassField({ where: (x, z) => isLawn(x, z) ? 1 : 0, ground: heightAt, tint: 0x609548, triangles: 70000 })
field.refresh({ x0: 4, z0: 7, x1: 5, z1: 8 })   // something was dug there
```

`where(x, z)` in place of `outline` lets one field cover all the lawns of a site, with paths, beds and houses between them.
It returns how long the grass is at a point, 0–1, and 0 where none grows. The field goes with the camera in strides of 4 m
and asks only about the `cell`s (.25 m, or another that a metre is a whole number of) that come into reach. A lawn that
reaches 14 m asks 25,600 points at first and 2,560 in a stride. `refresh` asks about a place again, or about all of it. What
grazes or mows belongs in the app's `where`, so `length`, `graze`, `mow` and `grow` are only for a field with an outline.

`tint` gives the blades a colour, as they look to someone who stands there, so that they match the ground that an app has
already. Flowers keep theirs. `field.tint(colour)` changes it, as when frost comes.

#### A cap for phones

```js
const field = grassField({ type: 'pasture', height: .28, outline, detail: 'light', triangles: 50000 })
```

`triangles`, 5,000–2,000,000, is the most a field takes in any picture. All blades are then one draw, and flowers are a
second one. They are the same blades in the same places, with the same length map, tracks, wind and ground colour. Every
metre gets as many blades as its own distance needs, a blade is three triangles (one in grass under 15 cm), and the blades
are wider where they are fewer. How many follows from the lens, the height of the eye and how much grass there is around it,
not from where the camera turns. Beside a path or a house the grass is fuller, and it changes little by little as the eye
moves. Where more than usual comes into view, as on steep ground, all of it is thinned a little.

| Worst of 600 views from 0.4, 1.5 and 3 m, with 50,000 | Phone upright, 65° | Phone on its side, 50° |
| --- | ---: | ---: |
| lawn | 49,792 in 1 | 49,728 in 1 |
| rough | 49,856 in 1 | 48,960 in 1 |
| long | 49,968 in 1 | 47,736 in 1 |
| pasture, 28 cm | 49,896 in 1 | 49,896 in 1 |
| meadow, 12 flowers per m² | 46,740 in 2 | 44,928 in 2 |

A lawn then looks as it does in `light`. Tall grass is thinner, most of all in a wide view: long grass and meadows look
better with 100,000. Flowers have the simple shape that others have from afar. Leave `density` and `width` at 1.

- `graze(x, z, radius, to)` bites round a muzzle and `mow([x, z], [x, z], width, to)` cuts along a line, both down to
  `to` metres. They return how much was taken. `grow(amount)` lets all of it grow back, where 1 is from bare to full.
  Cut grass is blunt, has no flowers and is paler from afar.
- `field.length` is the map: one byte per `cell`, 0.25 m by default. Save or send `field.length.bytes`, and give them
  back as `bytes` or with `field.length.load(bytes)`. `at(x, z)` reads it, 0–1.
- Tracks of feet and wheels come from `groundTracks`: see [Tracks in snow and grass](#tracks-in-snow-and-grass).
- Wind is the host's. `push` is the body of `vec2 grassPush(vec2 foot, float height, float phase)` in GLSL and
  returns how many metres the top of a blade moves. Lower parts move less, and a cut blade is shorter and stiffer.
  Declare its uniforms in `pars` and pass them in `uniforms`.
- A new season is a new field with the same `bytes`. Call `dispose()` on the old one.
- The first `update` takes about 0.1 seconds in a meadow, and the next ones one or two milliseconds.

Heights, leaves, flowers and how common they are are estimates of ordinary Swedish grass, not measured plots. A mown
lawn really has several times more blades than are drawn, and the picture below stands in for the rest.

## Weeds

Sync `weeds` and import from `weeds.js`. `weeds` makes a strip to look at or save, and `weedField` puts them where they
come up in a running app: along a wall, by a fence, between paving stones or over a neglected yard. Saved examples are
`examples/weeds-nettles.glb`, `weeds-fence.glb`, `weeds-winter.glb` and `weeds-gravel.glb`.

```js
const { root, plants, places } = weeds({ species: 'tall', season: 'autumn', length: 1.2 })
```

| Option | Choices |
| --- | --- |
| `species` | Tall: `nettle`, `thistle`, `mugwort`, `dock`, `groundElder`. Low: `dandelion`, `plantain`, `knotgrass`, `annualGrass`. Several: `tall`, `low` or `mixed` (default). In code also shares of the ground, `{ nettle: 3, dock: 1 }` |
| `season` | `spring`, `summer` (default), `dry`, `autumn`, `winter`. They come up in spring, flower in summer and stand as dry stalks with seeds in winter |
| `length`, `width` | 0.3–4 m along X and 0.1–1.5 m along Z |
| `growth` | Height and leaves beside the usual, 0.4–1.5 |
| `density` | How close they stand beside the usual, 0.1–2 |
| `seed` | Other plants in other places |
| `detail` | `full` (default), `light` from about 7 m, `far` from about 18 m |

Nettles are 0.6–1.25 m in summer, thistles 0.55–1.2, mugwort 0.8–1.5, dock 0.5–1.05, ground elder 0.25–0.45 and the
low ones 1.5–24 cm. The flowers of ground elder stand above its leaves. Mugwort has broad lobed
leaves on a red-brown stem, and yellow-green buds in summer that are brown from the dry season on. A dock bears its
fruit in whorls on open branches, and a plantain's green ears dry to brown. A strip is one draw. Its vertices have `sway`,
which `swaying` from `palm.js` moves, named `_sway` when it comes back from a GLB.

### Weeds in a running app

```js
const field = weedField({ species: 'tall', lines: [[[0, 0], [12, 0], [12, 8]]], width: .8, side: 1, ground: (x, z) => heightAt(x, z) })
scene.add(field.root)
// every frame
field.update(camera)
```

- `lines` is a list of lines with corners `[x, z]` in the metres of the world, such as the foot of a wall or the joints of a
  paving. Weeds stand within `width` of them, 0.4 m by default: on both sides, or closest to the line on one side, where
  `side` is 1 to the right of its way seen from above and −1 to the left. Or give an `outline` and they fill it.
- `where(x, z)` thins them out, from 1 to 0, where people walk or a car stands.
- `near`, `mid` and `far` are where the levels change and where nothing is drawn: 7, 18 and 60 m. Beyond `mid` a plant is
  three cards with its own picture.
- `push`, `pars` and `uniforms` are wind, feet and wheels, the same as for [`grassField`](#grass-in-a-running-app). One
  function serves both.
- `places` lists each plant as `{ name, x, z, turn, size }`. The same lines and seed give the same places. A new season is a
  new field, with the plants in the same places. Call `dispose()` on the old one.
- `weedFieldSteps(options, spent)` spreads the work over frames. A field takes 0.2–1.5 seconds to make, by how many kinds
  it has, and 1–2 milliseconds to update.

| 100 m², triangles and draws | Plants | Full | Light | From 30 m |
| --- | ---: | ---: | ---: | ---: |
| `tall` | 3,176 | 796,000 in 15 | 209,000 in 5 | 18,000 in 5 |
| `low` | 2,673 | 292,000 in 12 | 82,000 in 4 | 15,000 in 4 |
| `mixed` | 3,389 | 673,000 in 24 | 182,000 in 8 | 19,000 in 8 |
| Nettles only | 4,936 | 1,254,000 in 3 | 296,000 in 1 | 27,000 in 1 |
| Ground elder only | 4,516 | 1,105,000 in 3 | 334,000 in 1 | 25,000 in 1 |

Shadows draw the same again for each light that casts them, and `shadows: false` turns them off. A strip 0.9 m wide and
40 m long by a wall is 132,000 triangles seen from 4 m and 7,000 from 30 m.
`scatter` from `scatter.js` gives the places alone, for whatever else comes up by itself.

Heights, shapes, colours and how close they stand are estimates of ordinary Swedish weeds, not measured plots. Leaves
and flowers are flat pictures on bent cards, so look at a single leaf from half a metre or more. A GLB has no light
through its leaves.

## Fallen leaves

Sync `fallenLeaves` and import from `fallen-leaves.js`. `fallenLeaves` makes a round patch to look at or save, and
`leafField` puts leaves on the ground around the camera of a running app. Saved examples are
`examples/fallen-leaves.glb` and `examples/fallen-maple.glb`.

```js
const { root, leaves, places } = fallenLeaves({ species: 'maple', size: .6, age: .2 })
```

| Option | Choices |
| --- | --- |
| `species` | `maple`, `linden`, `oak`, `birch`, `willow`, `cherry` or `mixed` (default: maple, linden, birch and oak). In code also shares, `{ oak: 2, birch: 1 }` |
| `size` | 0.2–4 m across |
| `age` | 0 is what has just come down, 1 is brown and dry. Leaves differ, so 0.4 has some of each |
| `density` | Beside 90 leaves on a square metre, 0.05–3 |
| `seed` | Other leaves in other places |
| `detail` | `full` (default), `light` from about 2.5 m, `far` from about 6 m |

A blade is folded along its middle, rolled from end to end, and lies with either side up. A maple leaf is 8–14 cm without its
stalk, and a birch leaf 3.6–6 cm. A patch is one draw. A leaf takes 28–54 triangles in full, 10–28 in `light` and 2 in `far`.

### Leaves in a running app

```js
const field = leafField({ where: (x, z) => leavesAt(x, z), ground: (x, z) => heightAt(x, z), age: .6 })
scene.add(field.root)
// every frame
field.update(camera)
```

- `where(x, z)` says how much of the ground they cover, 0–1: more under a crown and along a kerb, none on a swept path.
  They gather in drifts by themselves. `ground(x, z)` gives the height, and `NaN` where there is none.
- `near`, `mid` and `far` are where the levels change and where nothing is drawn: 2.5, 6 and 14 m. They thin out on the way,
  and grow a little to make up for it. Tint the ground itself beyond that.
- `triangles` is the most that one picture takes, 60,000 by default. When there are more leaves than that, all of them thin out.
- `lay` is how many new square metres one update may cover with leaves, without limit by default. With 40 the first picture is
  spread over some fifteen frames.
- The same seed gives the same leaves when the camera comes back. `refresh({ age })` asks `where` again and may change
  how brown they are. The field casts no shadows. `cost()` gives the triangles and draws now.

For an engine that draws the leaves itself, `leafSquare({ size })` lists the leaves of a square: kind, variant, matrix, fresh and old
colour, and how much of the ground must be covered before each one lies there. `leafShape(kind, variant, detail)` is its geometry and
`leafPicture()` the texture.

The field is three draws for any mixture. Making it takes about 0.05 s, the first picture 0.1 s, and a picture
after a metre's walk 5 ms, in Node on a virtual machine. Sizes, colours and how close they lie are estimates, not measured.
Nothing moves them yet: neither feet nor wind.

## Plants in and along a river

Sync `waterPlants` and import from `water-plants.js`. `waterPlants` makes a stretch of bank to look at or save, and
`waterPlantField` puts the same plants where the bed and bank of a running app let them grow. Saved examples are
`examples/river-summer.glb`, `river-winter.glb`, `river-lilies.glb`, `river-reeds.glb` and `river-iris.glb`.

```js
const { root, count } = waterPlants({ season: 'autumn', flow: .3 })
```

| Option | Choices |
| --- | --- |
| `species` | `river` (default, everything), `edge`, `water`, or one of those below. In code also shares: `{ reed: 2, iris: .5 }` |
| `season`, `month` | `spring`, `summer` (default), `autumn`, `winter`, and the month, 1–12, that decides what flowers |
| `flow` | The current in m/s, 0–1, along +X. 0.15 by default |
| `density`, `height` | Beside the usual, which is 1. `height` is for what stands and for the length of what hangs in the water |
| `size` | 1.5–6 m along each side |
| `seed` | Other plants in other places |
| `detail` | `full` (default), `light` from about 4 m, `far` from about 11 m |
| `water` | In code: `false` leaves the water itself out |

| Species | Grows in water this deep | Height | Flowers |
| --- | --- | --- | --- |
| `reed` | from 0.35 m above the water to 0.85 m deep | 1.7–2.8 m | 8–10, plumes stand all winter |
| `bulrush` | −0.15 to 0.55 m | 1.4–2.2 m | 7–9, heads stand all winter |
| `sedge`, `rush` | −0.45 to 0.28 m, −0.6 to 0.12 m | 0.5–1 m | 5–7, 6–9 |
| `iris` (yellow iris) | −0.25 to 0.3 m | 0.65–1.1 m | 6–7, then pods |
| `loosestrife` (purple loosestrife) | −0.55 to 0.08 m | 0.7–1.4 m | 7–9 |
| `meadowsweet`, `willowherb` (great willowherb) | on the bank, up to 0.9 and 0.8 m above the water | 0.7–1.6 m | 6–8, 7–9 |
| `butterbur` | on the bank, up to 0.9 m above the water, where its leaves hide the ground | 0.4–0.8 m | 3–5, before its leaves are full |
| `yellowLily`, `whiteLily` | 0.45–2.6 m, 0.4–2.1 m | as the water is deep | 6–8, 6–9 |
| `duckweed` | any depth, where the water stands still | on the surface | |
| `ribbonweed`, `pondweed` | 0.25–2.4 m, 0.3–3 m | 0.9–2 m and 0.45–1.3 m long | |

In winter reed, bulrush, sedge and iris stand dry and pale, and there are no lilies and no duckweed.
Great willowherb is branched, with notched flowers that face outwards at the ends of long pods. Meadowsweet has toothed leaflets
in pairs and a leaf end of three points. Both have leaves to the top when they do not flower.
A species asked for alone in `waterPlants` has at least one plant in the seasons when it grows, also on 1.5 m, where the bed
is steeper for what lives in the water. Lilies near the side of a piece are smaller, so that their leaves stay inside it.

### River plants in a running app

```js
const plants = waterPlantField({
  outline: [[0, 0], [60, 0], [60, 14], [0, 14]],   // land and water alike
  ground: (x, z) => heightAt(x, z),                 // bed and bank
  level: 0, flow: (x, z) => [.2, 0], season: 'summer'
})
scene.add(plants.root)
// every frame
plants.update(camera)
```

- `ground` is asked once for every `cell`, 0.5 m by default. `level` is the height of the surface and `flow` the current
  as `[x, z]` in m/s. Both are for the whole water, or functions of the place. Near the bank the plants get less of it than you give.
- Each species goes where the depth and the distance to the water's edge suit it, in stands that are mostly of one kind.
  A belt of reeds has gaps. `plants.plants` lists them all with `name`, `form`, `x`, `y`, `z` and `height`, and `depth(x, z)`
  and `edge(x, z)` give the depth and the metres to the water's edge.
- `favour: (name, x, z) => 1` says how much you want of a species at a place, 0–4. 0 keeps a bridge, a path or a view free.
- Lay a long river in stretches: leave `outline` out and call `plants.add(outline)` for each, or run `plants.addSteps(outline, spent)`
  over several frames. They share meshes and draws, and stretches with a common edge meet without a seam.
  `plants.prepare()` makes an empty mesh for each material, to compile before the first stretch. Cut across the river, not
  along it, since each stretch looks for the water's edge within itself.
- Lilies have stems as long as the water is deep, and drift with the current. What hangs in the water lies over in it.
- Wind, waves and the water are the host's. `push` is the body of `vec3 plantPush(vec2 foot, float height, float phase, int way)`
  in GLSL and returns how many metres the top moves. `way` is 0 for what stands, 1 for what floats and 2 for what hangs in the
  water. Lower parts move less. Declare its uniforms in `pars` and pass them in `uniforms`.
- A new season, level or mixture is a new field. Call `dispose()` on the old one.
- `far` changes how far plants are seen, 90 m and for `light` 45 m. `plants.update(camera, .5)` draws every distance at half its
  range for that picture, so that a slower machine can have less without a new field. Plants take shadows and cast none.

Triangles per 100 m² of a bank 3 m wide and 7 m of water beside it, with every species, and what one picture takes along
100 m of it, from 2.2 m above the bank:

| | Plants | 0–3.5 m | 3.5–11 m | Further away | One picture, full | One picture, light |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| spring | 1,270 | 985,000 | 165,000 | 15,000 | 447,000 in 46 draws | 129,000 in 35 |
| summer | 1,490 | 1,157,000 | 186,000 | 17,000 | 471,000 in 36 | 140,000 in 28 |
| autumn | 1,380 | 951,000 | 164,000 | 14,000 | 412,000 in 59 | 125,000 in 44 |
| winter | 750 | 406,000 | 78,000 | 6,000 | 200,000 in 29 | 63,000 in 21 |

Each species takes one draw for each of the three distances that is in view, and one more where dry and green stand
together. Fewer species are fewer draws: reed, iris, yellow lily and ribbonweed took 10 draws and 130,000 triangles in the
same summer picture. `plants.cost()` gives the numbers of
the last picture. No pictures are used. A field of 1,000 m² takes about 0.1–0.2 seconds to make.

Depths, heights, months and how close the plants stand are estimates of ordinary plants in southern Sweden, not a survey.
`PROVENANCE.md` names what they were compared with.

## Tracks in snow and grass

Sync `tracks` and import from `tracks.js`. `tracks` makes a piece to look at or save. In a running app `groundTracks`
remembers what has pressed the ground, `snowField` lays snow with the tracks in it, and `grassField` lies down where they
say. Saved examples are `examples/tracks-boots.glb`, `tracks-bicycle.glb`, `tracks-cat.glb`, `tracks-thaw.glb`,
`tracks-path.glb` and `tracks-long.glb`.

```js
const { root, log, refresh, walk } = tracks({ by: 'bicycle', snow: .035 })
```

| Option | Choices |
| --- | --- |
| `surface` | `snow` (default), `lawn`, `long`, `meadow` |
| `by` | `boots` (default), `trainers`, `sneakers`, `shoes`, `childBoots`, `bareFeet`, `cat`, `dog`, `hedgehog`, `squirrel`, `duck`, `bird`, `pony`, `bicycle`, `escooter`, `car` |
| `passes`, `bend` | How many times they went across, 0–40, and how much the way turns |
| `snow`, `fallen`, `melted` | In snow: how deep it lay, what has fallen since and what has melted since, in metres |
| `wet`, `hours` | In grass: how soft the ground was, 0–1, and how many hours ago it was |
| `size`, `seed` | Metres along each side, and other steps in other places |
| `detail` | `full` (default) or `light` |

`log` is the same as below, so stamp in it and call `refresh()` to see it. `walk(0.5)` lays half of the steps.

### Tracks in a running app

```js
const ground = groundTracks({ snow: .06, rise: 1800, cover: (x, z) => isPloughed(x, z) ? 0 : 1 })
const snow = snowField({ tracks: ground, outline, ground: heightAt })
const field = grassField({ type: 'lawn', outline, ground: heightAt, ...ground.grass() })
scene.add(snow.root, field.root)

// when a foot comes down, and for each wheel as it rolls
ground.log.stamp({ by: 'shoe', x, z, heading, side: 1, length: shoeLength(42), tread: 'boot' })
ground.log.roll('anna-front', { by: 'bicycle', x, z })
ground.log.lift('anna-front')

// every frame
ground.log.tick(seconds)
snow.update(camera)     // also updates the tracks. Without snow, call ground.update(camera)
field.update(camera)
```

Coordinates are the metres of the world. Heading 0 faces +Z and π/2 faces +X. (x, z) is the middle of a print, and `side`
is 1 for a right foot and −1 for a left one.

- `stamp` takes `shoe`, `bareFoot`, `cat`, `dog`, `hedgehog`, `hedgehogHind`, `squirrel`, `squirrelHind`, `duck`, `bird`,
  `pony`, and `ball`, `lying` (somebody who has lain down) and `stand` (a kickstand). Shoes have the treads `trainer`,
  `boot`, `sneaker` and `dress`. `shoeLength` and `footLength` turn a European size into metres.
- `roll` takes `bicycle`, `escooter`, `car` and `drag` (something pulled along). Call it with an id for each wheel.
  Points with the same id make one unbroken track, whatever the distance between them. A car has four, and a bicycle two.
- `change({ snow, melt, wet })` lets snow fall and melt, in metres, and sets how wet bare ground is. New snow fills the
  marks, and a thaw widens them until the ground shows. Where no snow is left nothing is drawn.
- `tick(seconds)` is the host's clock. After `rise` seconds a third of a blade's lean is left. Give a function of (x, z)
  where grass differs: `surfaces` in `tracks.js` has 30 minutes for a lawn and 4 hours for long grass.
- `cover(x, z)` is how much of the snow lies at a point: 0 under a roof or where it is ploughed. After a change, call
  `snow.survey()`.
- `snow.root` takes shadows, and its holes shade themselves. `ground.surface(x, z)` is how high the snow stands at a
  point, for feet: see `foot-contact.js`.
- `trail({ by, points })` gives the steps along a way, as `[metres, apply(log)]`, for tracks that nobody is seen making.
- After a lost graphics context call `ground.resend()`. Call `dispose()` on all three when done.

**Sharing.** The log is what the host keeps and sends. `log.save()` gives bytes, about 11 for each mark, and
`log.load(bytes)` gives somebody who comes later the same ground. Between players, send each call to `stamp`, `roll` and
`change` in the same order. A wheel's stretches are joined where it goes nearly straight, so after loading its track can lie
a few millimetres aside. The newest 6,000 marks are kept: `most` changes that.

**Cost.** One map follows the viewer closely and another reaches further. They keep their size however large the area is.

| | Full | Light, for phones |
| --- | ---: | ---: |
| Close map | 6.1 m wide, 6 mm a point | 5.1 m, 10 mm |
| Far map | 20 m, 40 mm | 18 m, 35 mm |
| Memory, and as much on the graphics card | 10 MB | 4 MB |
| Snow | 163,000 triangles in 1 draw | 36,000 in 1 draw |
| A shoe print, both maps | 1.0 ms | 0.3 ms |
| A cat's print | 0.2 ms | 0.1 ms |

Only what has changed is sent to the graphics card, where Three.js can do that. Version 0.170 cannot, and sends the whole
close map, 8 MB in full, each time something presses it. Times are from Node on a server processor. The first use of each shape takes 5–7 ms more. Beyond the far map snow and
grass lie untouched, so prints further away than 9 m are not seen.

Sources for sizes: a cat's print is [25–38 mm](https://www.greenbelly.co/pages/animal-tracks-identification-guide), a
hedgehog's [28 mm wide and 25 mm long](https://www.mammal.org.uk/species-hub/full-species-hub/discover-mammals/species-hedgehog)
and a mallard's [62 mm long and 66 mm wide, 159 mm apart](https://www.skullsite.co.uk/Prints/Mallard/mallard.htm). The other
sizes and all gaits are estimates.

How deep each foot sinks, how long grass stays down and how fast a print fills are estimates, not measurements. Snow is
one kind, between powder and wet snow. Tracks do not turn to ice, and nothing falls in from the sides of a deep hole.

## Broadleaf trees

Sync `tree` and import `tree` from `tree.js`. The origin is the middle of the trunk's foot, on the
ground. Saved examples are `examples/tree-maple.glb`, `tree-linden.glb`, `tree-oak.glb`,
`tree-birch.glb`, `tree-weeping-birch.glb`, `tree-willow.glb`, `tree-cherry.glb` and `tree-bare.glb`.

```js
const { root, wood, leaves, skeleton, crown } = tree({ species: 'oak', season: 'autumn', height: 11, detail: 'light' })
```

| Option | Choices |
| --- | --- |
| `species` | `maple` (default), `linden`, `oak`, `birch`, `cherry`, `youngMaple`, `weepingBirch`, `willow` |
| `season` | `bud`, `blossom`, `spring`, `summer` (default), `autumn`, `bare` |
| `height` | 2–30 m, 9 by default. The crown's width follows it |
| `spread`, `girth` | The crown's width and the trunk's thickness beside the usual |
| `pruned` | 0 (default) for a tree that grew freely, up to 1 for one whose lower half is bare, as beside a road |
| `seed` | Another tree of the same species |
| `detail` | `full` (default) near the viewer, `light` from about 15 m, `far` from about 50 m, `distant` from about 100 m: some 300 triangles a tree |

`far` and `distant` share their pictures. Every level and season of a seed has the same limbs, so one can take over from another and a tree
only changes its clothes through the year. Each tree is two draws.

| A 10 m maple | Wood | Leaves | Pictures, leaves and bark |
| --- | ---: | ---: | --- |
| full | about 12,000 triangles | 16,000 | 1024² and 512 × 1024 |
| light | 1,700 | 3,800 | 512² and 256 × 512 |
| far | 130 | 680 | 256² and 128 × 256 |
| distant | 80 | 220 | 256² and 128 × 256 |

An oak has more wood: 18,000, 3,900, 520 and 150. A willow has 25,000 at full, since each hanging shoot is drawn there, then 3,600, 370 and 110. The first tree of a species also paints its pictures
and takes one to two seconds at full, half a second at light. The next ones take 0.05–0.25 seconds.
`treeSteps(options, spent)` spreads that over frames and returns the same tree, as [for a dog](#move-a-dog).
`treeParts(options, spent)` in `tree-parts.js` gives the same tree as plain arrays and pixels. Neither it nor
what it imports needs three.js, so a worker can grow a whole wood while the page goes on, and send the
arrays over without copying them. `levels` and `seasons` there hold the numbers for your own materials.

For a street or a wood, make a few seeds of each species once and place them as instances of
`wood.geometry` and `leaves.geometry`, turned and scaled a little. The leaves' picture is almost
grey and `leaves.material.color` tints it, so an instance colour can vary them.

- `skeleton` lists the limbs as `{ from, to, r0, r1, trunk }` in metres, from the ground up. Use it for
  animals that climb or perch, and for collision with the trunk.
- `crown` gives `bottom`, `top` and the `radius` that nine tenths of the leaves are within.
- `leafLight(material, amount)` lets light through the leaves. `tree` has done it already. Use it on
  a material of your own after any change to its shader. A GLB has no such light, so its leaves are plainer.
- `savedLeaves(root)` in `leaf-light.js` gives a copy to save as a GLB, also of grass and weeds. A plain two-sided
  material turns the light around on the back of a leaf, and a treetop seen from below goes black. The copy has each leaf twice,
  with a front on either side. `npm run make` and the Studio's download do this. Only one of the two is ever drawn.
- `weepingBirch` and `willow` hang in long shoots, the willow's almost to the ground. They are in the leaves' mesh, except near by where
  the bare shoots are in the wood. `skeleton` holds the limbs only.
- Wind is the host's. Move the leaves and the twigs a little, and the trunk hardly.

Side twigs of uneven length with air between them fray the crown's edge, and leaves deep in the crown are darker. Both were compared
with eight photographs of whole trees in Open Images V7. In a crown 300 pixels high, the length of its edge over the root of its area
is 14 to 58 in them, and 27 to 41 here at 12 m, from 17 to 24 before. A side twig has since become one line with leaves on both
sides, and a birch's leaves stand apart, about 4 cm long. That made the edges of oak, birch and cherry up to a third shorter at
`full`, nearer the photographs. The darkest tenth of the crown has 0.1 to 0.4 of its mean light in them and
0.3 here. The light of the photographs is unknown, so this says how the light spreads, not how bright a leaf is.

Crown forms, bark, leaves and heights are estimates of ordinary trees, not measured ones. A twig with
its leaves is one curved card, so look at single leaves from half a metre or more.

## Shrubs

Sync `tree` and import `shrub` from `tree.js`. The origin is the middle of the stems, on the ground. Saved examples
are `examples/shrub-hazel.glb`, `shrub-dogwood.glb`, `shrub-spirea.glb`, `shrub-barberry.glb`, `shrub-rhododendron.glb`,
`shrub-young-birch.glb`, `shrub-young-aspen.glb`, `shrub-sallow.glb`, `shrub-bramble.glb` and `shrub-raspberry.glb`.

```js
const { root, wood, leaves } = shrub({ species: 'spirea', season: 'blossom', height: 1.1, detail: 'light' })
```

| Option | Choices |
| --- | --- |
| `species` | `hazel` (default), `dogwood` with red twigs, `spirea`, purple `barberry`, evergreen `rhododendron`. [Wild ones](#thickets): `youngBirch`, `youngAspen`, `sallow`, `bramble`, `raspberry` |
| `height` | 0.3–6 m, 2 by default |
| `spread`, `girth` | The width and the stems' thickness beside the usual |
| `season`, `seed`, `detail` | As for a [tree](#broadleaf-trees) |

A shrub has the same parts, skeleton, steps and worker functions as a tree, and the same advice holds for many of them.
All but hazel and the young trees flower among their leaves. An evergreen looks the same in `bud`, `autumn` and `bare` as in `summer`, so ask
`dressOf(species, season)` what a species wears when you share materials. Wood and leaves together are about 4,000–7,000
triangles at full, 1,500–2,500 at light, 400–600 at far and 200–400 at distant. Forms and colours are estimates.

### Thickets

Five shrubs come up by themselves where nobody mows: `youngBirch` and `youngAspen` as thin straight shoots, each from the
ground in its own place, `sallow` with many stems from a stump and catkins in `blossom`, `bramble` with canes that bend over
and root, and `raspberry` with upright canes and leaves of five leaflets. 1.5–3 m suits young trees and sallow, and about 1.2 m brambles. `scatter` from
`scatter.js`, which comes with `tree`, places them along a bank or over a slope.

```js
const stand = scatter({ outline: slope, mixture: { youngBirch: 3, sallow: 1, bramble: 1 }, per: name => name === 'bramble' ? .3 : .8, patch: 4 })
for (const { name, x, z, turn, size } of stand) addInstance(shrubs[name], x, heightAt(x, z), z, turn, size)
```

Use `lines` with `width` and `side` in place of `outline` for a ditch or a fence: see [weeds](#weeds-in-a-running-app). `per` is how many
stand on a square metre, and `patch` how many metres across a group of one kind is. Two or three seeds of each species are enough.
Each is two draws for as many as you place.

| 100 m², triangles | Shrubs | Full | Light, from about 15 m | Far, from about 50 m | Distant |
| --- | ---: | ---: | ---: | ---: | ---: |
| Young birch, 2.6 m | 77 | 430,000 | 170,000 | 57,000 | 32,000 |
| Young aspen, 2.4 m | 77 | 401,000 | 157,000 | 53,000 | 30,000 |
| Sallow, 3 m | 42 | 320,000 | 105,000 | 32,000 | 16,000 |
| Bramble, 1.2 m | 32 | 255,000 | 105,000 | 32,000 | 17,000 |
| Raspberry, 1.4 m | 83 | 495,000 | 205,000 | 70,000 | 38,000 |

Their wood and leaves have `sway` for the wind: the metres that a vertex moves and its phase, the same where a leaf meets its
twig. `swaying` from `palm.js` moves them, or read it in a shader of your own. `swayed(made)` adds it to any other tree or shrub.

## Clipped hedges

Studio → Exterior → Garden → Hedge. Try the low evergreen box, privet round
a patio or beech with dry winter leaves. A straight run stands on Y=0,
centred along X. The front is towards +Z. A corner turns back at the right
end and a patio returns at both ends. Each return is 65% of the front length.

```sh
node tools/make.js hedge out/hedge.glb '{"species":"beech","layout":"corner","length":4,"width":0.8,"height":1.1,"month":1,"snow":0.07}'
```

- In Studio and the CLI, `length` is the front run in metres (1.5–12),
  `width` 0.2–1.4 and `height` 0.25–3. The last two describe the clipped
  body. Shoots and snow can stand proud. Use centre lines and nominal
  dimensions for placement. Bounding boxes include transparent corners.
- Choose `box`, `privet` or `beech`. The month (1–12, July by default)
  follows a temperate northern garden. Spring growth from April to June,
  a summer cut, October bronze on beech and reduced winter growth are
  estimates. Set `snow` separately in metres (0–0.2). It settles on top.
- For custom lengths and corners, sync `hedge` and give the factory
  `runs` in place of layout and length. Each is an open line of [x,z]
  pairs in metres. Leave a gap between runs for a gate. Use simple paths
  with room for the width on both sides. A turn that folds a segment back
  on itself is rejected. There is no collision check between distant segments.

```js
import { hedge } from './realism-foundry-3d/hedge.js'

const garden = hedge({
  runs: [[[0, -2], [0, 0], [3, 0]], [[4, 0], [7, 0], [7, -2]]],
  species: 'privet', height: 1.1, width: .8, month: 5, seed: 42, detail: 'light'
})
scene.add(garden.root)
// In the frame loop, time in seconds and wind strength relative to a breeze
garden.sway(seconds, .8)
```

`hedgeSteps(options, spent)` is the same hedge as a generator. It yields when
`spent()` says that the frame's time is used up. The leaf sheet takes most of it,
once for each species.

The result has a mesh, the total centre-line length in `garden.length` and
the same sway controls as the palm. Stems stay rooted. The exported GLB
is still. Use one batch for each species and level with matching settings.
Keep the seed and run order to reproduce a planting. Select `near` at about
1 m, `light` at 5 m and `far` at 25 m. At the last level the core alone
remains and there are no moving shoots. Ten 3 m fronts with two 2 m
returns each (box, default dimensions and seed) use 97,938, 13,606 and
1,380 triangles respectively, one colour draw each. The 512 px texture
combines painted leaf clusters and cut-out twigs. The host chooses levels.

## Climbing plants

Sync `tree` and import `climber` from `tree.js`. The origin is on the ground between the plant's feet. Saved examples
are `examples/climber-wisteria.glb`, `climber-creeper.glb`, `climber-hydrangea.glb` and `climber-ivy.glb`.

```js
const shown = climber({ species: 'wisteria', season: 'blossom', support: 'pergola', detail: 'light' })
// On a pergola of your own: up a post and out along a beam, with what they run in 0.2 m thick.
const { root, wood, leaves } = climber({ species: 'creeper', paths: [[[0, 0, 0], [0, 2.7, 0], [5, 2.7, 0]]], thick: .1 })
```

| Option | Choices |
| --- | --- |
| `species` | evergreen `ivy` (default), Virginia `creeper` that turns crimson leaf by leaf with some burgundy, orange and green, climbing `hydrangea` with flat heads of cream flowers in a ring of white ones, `wisteria` with long lilac clusters among its first leaves. Ivy is dark with pale new shoots |
| `support` | `pergola` (default), `post` or `wall`, drawn with the plant |
| `height`, `width` | 0.5–12 m, 2.4 by default. Of the support |
| `growth` | How much of the support it has covered: 0.1–1 |
| `spread` | How far the leaves stand out beside the usual |
| `season`, `seed`, `detail` | As for a [tree](#broadleaf-trees) |
| `paths` | Code only. Lines from the ground up in place of a support, in metres: lists of points, or `{ points, face }` on a wall that looks along `face` |
| `thick` | Code only. Half the thickness of the post or beam the lines run in, 0.06 m by default |

Stems wind round each line, leaves stand out from it and loose shoots hang from what is level. One call with many
`paths` gives one plant in two draws. It has the same steps, skeleton and worker functions as a tree: `climberParts` is
in `climber-parts.js`. Seven metres of pergola are about 5,000 triangles at full, 1,500 at light, 300 at far
and 150 at distant. Forms and colours are estimates.

## European hedgehog

Sync `hedgehog` and import `hedgehog` from `hedgehog.js`. The origin is on the ground, with
the nose toward +Z. Saved examples are `examples/hedgehog.glb`, `hedgehog-ball.glb`,
`hedgehog-juvenile.glb`, `hedgehog-nestling.glb` and `hedgehog-newborn.glb`.

```js
const { root, seek, mouth, speed } = hedgehog({ detail: 'light', pose: 'sniff' })
seek('eat', .25)
const pickup = mouth.getWorldPosition(new THREE.Vector3())
```

| Option | Choices |
| --- | --- |
| `age` | `newborn`, `nestling`, `juvenile`, `autumn`, `adult` (default) |
| `condition` | `slim` in spring, `normal` (default), `round` before winter. Only for an adult |
| `pose` | The clip that comes first, `walk` by default. Only for ages that walk |
| `detail` | `full` (default), `light` |

| Age | Length | What it looks like |
| --- | ---: | --- |
| `newborn` | 7 cm | Pink and bare, with pale spines only. Eyes and ears closed |
| `nestling`, 2 weeks | 12 cm | Brown skin and first down, dark spines among the pale ones, eyes half open |
| `juvenile`, 4–6 weeks | 17 cm | Large head, eyes and ears, short nose, still some pale spines |
| `autumn`, first autumn | 22 cm | A small adult |
| `adult` | 27 cm | With its spines. 13 cm high and 15 cm wide |

Ages that walk have ten clips: `walk`, `run`, `sniff`, `listen`, `eat`, `freeze`, `curl`, `ball`,
`uncurl` and `rest`. Play `curl` once, hold `ball`, then play `uncurl` once. In `freeze` it is
frightened, with a hunched back and raised spines. A newborn and a nestling have `rest` and
`squirm`. Use the clips or call `seek(action, fraction)` with a value from 0 to 1.

A light hedgehog takes about 0.2 seconds to make. `hedgehogSteps(options, spent)` spreads that over frames and
returns the same hedgehog, as [for a dog](#move-a-dog). Clone it for the next one.

Move the root along the lawn in the host. The paws do not slide when it moves at `speed.walk`
or `speed.run`, 0.072 and 0.338 m/s for an adult, times the rate of the clip.

For `eat`, place the end of the worm at the pickup point, about 5 mm above the ground. Attach
it to the `Mouth` bone at a quarter of the 2.4-second clip, then draw it in as the head rises
and the jaw closes. The host owns the worm and its disappearance.

| Adult | Spines | Triangles | Draws | GLB bytes |
| --- | ---: | ---: | ---: | ---: |
| full | 3,900 | 64,962 | 2 | 4,440,256 |
| light | 1,500 | 12,752 | 1 | 1,088,876 |

One continuous skin lies on the same 13 bones at every age, and one relative morph closes the
mantle into a ball. Vertex colours, without maps. In full the eyes and nose are a mesh of their
own, so that they shine.

Lengths, the spines' length and bands, the parting on the crown and the changes by age follow the
sources in issue #347, read as search summaries. Estimates are the proportions of the young,
the shade of a nestling's skin and the gaits. A real adult has 5,000 to 7,000 spines, so each of
these is a little thicker.

For issue #477 the head and the tones were measured in photographs of wild hedgehogs in Open
Images V7 and iNaturalist 2021, studied only. Lengths are parts of the distance from the eye to
the tip of the nose, seen from the side, in five heads. The heads are turned a little, so the
spread is wide. The tones come from four photographs, each in its own light.

| Adult | Photographs | Model |
| --- | ---: | ---: |
| eye, across | 0.20–0.25 | 0.25 |
| ear, tall | 0.50–0.55 | 0.58, partly in the fur |
| from eye to ear | 0.77–1.03 | 0.80 |
| dark face against pale brow, in light | 0.36–0.65, once 1.1 | 0.25 |
| spines against pale brow, in light | 0.57–1.28 | 0.64 |

Each spine is dark below a pale tip, so the back looks dark with pale specks. The fur is long on
the brow and the cheek, where it half hides the ears, and short on the nose and under the chin.
Under the animal it is darker, as it lies in shade. On the ball the spines stand evenly.
