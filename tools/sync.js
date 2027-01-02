import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'

const [mode, host, ref, ...selection] = process.argv.slice(2)
const catalog = {
  clock: ['dial.ts'],
  glass: ['glass.ts', 'handle.ts'],
  materials: ['finishes.ts'],
  human: ['human.ts'],
  bottle: ['bottle.js'],
  mug: ['mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  saucer: ['saucer.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  spoon: ['spoon.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  storage: ['storage.js', 'veneer.js', 'materials.js', 'finishes.ts'],
  lamp: ['lamp.js', 'metalwork.js', 'materials.js', 'finishes.ts'],
  taps: ['taps.js', 'tap-signs.js', 'numerals.js', 'materials.js', 'finishes.ts'],
  drink: ['drink.js', 'drink-look.js', 'drink-motion.js', 'espresso.js', 'glass.ts', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  espresso: ['espresso.js', 'materials.js', 'finishes.ts'],
  espressoActions: ['espresso-actions.js', 'drink.js', 'drink-look.js', 'drink-motion.js', 'espresso.js', 'glass.ts', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  furniture: ['furniture.js', 'cushions.js', 'wear.js', 'veneer.js', 'materials.js', 'finishes.ts'],
  wardrobe: ['wardrobe.js', 'hangers.js', 'outerwear.js', 'patches.js', 'loft-parts.js'],
  lampshade: ['lampshade.js', 'loft-parts.js', 'finishes.ts'],
  spotlights: ['spotlights.js', 'loft-parts.js', 'metalwork.js'],
  bookcase: ['bookcase.js', 'loft-parts.js', 'veneer.js', 'finishes.ts'],
  cabinet: ['cabinet.js', 'loft-parts.js', 'veneer.js', 'finishes.ts'],
  desk: ['desk.js', 'loft-parts.js', 'veneer.js', 'finishes.ts'],
  deskChair: ['desk-chair.js', 'loft-parts.js', 'finishes.ts'],
  chest: ['chest.js', 'loft-parts.js', 'veneer.js', 'finishes.ts'],
  curtain: ['curtain.js', 'loft-parts.js', 'patches.js'],
  bicycle: ['bicycle.js', 'cycle-parts.js', 'metalwork.js'],
  escooter: ['escooter.js', 'cycle-parts.js', 'metalwork.js'],
  secretary: ['secretary.js', 'loft-desk.js', 'loft-parts.js', 'lamp.js', 'metalwork.js', 'materials.js', 'finishes.ts', 'timber.js'],
  sofa: ['sofa.js', 'loft-parts.js', 'finishes.ts'],
  waterfront: ['waterfront.js', 'quay.js', 'steps.js'],
  belongings: ['belongings.js', 'chalk-hand.js', 'outerwear.js', 'handbag.js', 'laid-jacket.js', 'cloth.js', 'strands.js', 'patches.js', 'finishes.ts'],
  bedLinen: ['bedding.js', 'bedding-leaves.js', 'loft-parts.js', 'finishes.ts'],
  loftBed: ['loft-bed.js', 'loft-parts.js', 'bedding.js', 'bedding-leaves.js', 'loft-desk.js', 'lamp.js', 'metalwork.js', 'materials.js', 'finishes.ts', 'timber.js'],
  oktoberfest: ['oktoberfest.js', 'decor.js', 'glaze.js', 'materials.js', 'finishes.ts'],
  summer: ['summer.js', 'decor.js', 'dill.js', 'surface.js', 'finishes.ts'],
  newYear: ['new-year.js', 'decor.js', 'neon.js', 'chalk-hand.js', 'fireworks.js', 'firework-sky.js'],
  winter: ['winter.js', 'decor.js', 'cloth.js', 'strands.js', 'winter-tree.js', 'lamp.js', 'metalwork.js', 'materials.js', 'finishes.ts'],
  gramophone: ['gramophone.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  bell: ['bell.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  chalkboard: ['chalkboard.js', 'chalk-hand.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  snacks: ['snacks.js', 'snack-shapes.js', 'dill.js', 'surface.js', 'chalk-hand.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  houseplant: ['houseplant.js', 'houseplant-parts.js', 'noise.js', 'sway.js', 'surface.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  palm: ['palm.js', 'sway.js', 'surface.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts'],
  hats: ['hats.js', 'steps.js', 'patches.js', 'finishes.ts'],
  timber: ['timber.js'],
  surfaces: ['slab.js', 'veneer.js', 'parquet.js', 'joinery.js', 'fine-detail.js', 'materials.js', 'finishes.ts'],
  people: ['people.js', 'body-pack.js', 'human-colours.js', 'face-detail.js', 'make-up.js', 'human-face.js', 'human-arms.js', 'skeleton.js', 'body-contact.js', 'human-actions.js', 'walk.js', 'mug-grip.js', 'grip.js', 'mug.js', 'glaze.js', 'handle.ts', 'materials.js', 'finishes.ts', 'hair.js', 'clothes.js', 'cropped.js', 'skirt.js', 'apron.js', 'cloth.js', 'strands.js', 'footwear.js', 'hats.js', 'headgear.js', 'jewellery.js', 'jackets.js', 'waistcoat.js', 'outfits.js', 'neckwear.js', 'steps.js', 'unpack.js', 'patches.js', 'skin-map.js', 'skin-library.js', 'skin-photo.js', 'skin-picture.js', 'rain.js', 'host-head.js', 'human-data.js', 'people-detail.js', 'merged-figure.js', 'tights.js', 'figure-parcel.js', 'live-pose.js', 'live-grip.js', 'own-body.js', 'arm.js', 'follow-pose.js', 'pinch.js', 'foot-contact.js'],
  // For a host that grows the hair on a head of its own.
  hair: ['hair.js', 'human-colours.js', 'steps.js', 'patches.js', 'strands.js', 'cloth.js'],
  // For a host that closes the hands of its own rigged figures.
  grip: ['grip.js', 'skeleton.js', 'steps.js'],
  fish: ['fish.js', 'fish-skin.js', 'swim.js', 'noise.js', 'steps.js'],
  shark: ['shark.js', 'swim.js'],
  pony: ['pony.js', 'pony-hair.js', 'pony-blanket.js', 'pony-blanket-data.js', 'cloth.js', 'strands.js', 'four-legs-skin.js', 'four-legs-body.js', 'fur.js', 'noise.js', 'implicit.js', 'steps.js'],
  toys: ['toys.js', 'moulded.js', 'metalwork.js'],
  mussel: ['mussel.js'],
  butterfly: ['butterfly.js', 'butterfly-wings.js', 'noise.js'],
  hedgehog: ['hedgehog.js', 'hedgehog-body.js', 'hedgehog-coat.js', 'implicit.js', 'fur.js', 'noise.js', 'steps.js'],
  sandToys: ['sand-toys.js', 'moulded.js', 'metalwork.js', 'finishes.ts'],
  earthworm: ['earthworm.js', 'noise.js'],
  tracks: ['tracks.js', 'track-ground.js', 'track-map.js', 'track-shapes.js', 'track-gaits.js', 'snow-look.js', 'grass.js', 'grass-parts.js', 'grass-flowers.js', 'grass-length.js', 'leaf-light.js', 'noise.js'],
  waterPlants: ['water-plants.js', 'water-plant-shapes.js', 'steps.js', 'grass-parts.js', 'grass-length.js', 'leaf-light.js', 'noise.js'],
  grass: ['grass.js', 'grass-parts.js', 'grass-flowers.js', 'grass-length.js', 'leaf-light.js', 'noise.js'],
  hedge: ['hedge.js', 'hedge-paint.js', 'steps.js', 'tree-paint.js', 'tree-shape.js', 'noise.js', 'sway.js'],
  fallenLeaves: ['fallen-leaves.js', 'tree-paint.js', 'tree-shape.js', 'leaf-light.js', 'noise.js', 'steps.js'],
  weeds: ['weeds.js', 'weed-parts.js', 'weed-paint.js', 'scatter.js', 'tree-paint.js', 'tree-shape.js', 'grass-parts.js', 'grass-length.js', 'leaf-light.js', 'noise.js', 'steps.js'],
  tree: ['tree.js', 'climber-parts.js', 'scatter.js', 'grass-length.js', 'leaf-light.js', 'tree-parts.js', 'tree-shape.js', 'tree-paint.js', 'noise.js', 'steps.js'],
  dugTurf: ['dug-turf.js', 'noise.js'],
  bird: ['bird.js', 'bird-shape.js', 'bird-plumage.js', 'bird-kit.js', 'noise.js', 'steps.js'],
  duck: ['duck.js', 'duck-body.js', 'duck-plumage.js', 'duck-rig.js', 'bird-kit.js', 'noise.js', 'steps.js'],
  squirrel: ['squirrel.js', 'squirrel-coat.js', 'implicit.js', 'fur.js', 'noise.js', 'steps.js'],
  dog: ['dog.js', 'dog-skin.js', 'dog-body.js', 'dog-coat.js', 'four-legs.js', 'four-legs-body.js', 'four-legs-skin.js', 'four-legs-rig.js', 'fur.js', 'noise.js', 'implicit.js', 'steps.js', 'materials.js', 'finishes.ts'],
  cat: ['cat.js', 'cat-skin.js', 'cat-body.js', 'cat-coat.js', 'four-legs.js', 'four-legs-body.js', 'four-legs-skin.js', 'four-legs-rig.js', 'fur.js', 'noise.js', 'implicit.js', 'steps.js', 'materials.js', 'finishes.ts'],
  // Recorded lines in a room. No model, and no recordings.
  voicePlayer: ['voice-player.js', 'voice-shape.js', 'steps.js'],
  // Sounds made from settings and a seed. No model, and no recordings.
  sounds: ['sounds.js', 'short-sounds.js', 'sound-parts.js', 'toy-sounds.js', 'water-sounds.js', 'home-sounds.js', 'machine-sounds.js', 'steps.js'],
  // Hosts chose this name when it also held a mannequin. The people replaced that figure.
  mannequin: ['body-shape.js', 'foot-contact.js'],
  objects: ['objects.js', 'rubber-mat.js', 'bar-tools.js', 'metalwork.js', 'spoon.js', 'bottle.js', 'clock-detail.js', 'numerals.js', 'materials.js', 'dial.ts', 'glass.ts', 'handle.ts', 'finishes.ts']
}
// Select one voice without installing the rest of the recordings.
// The sync CLI also runs on its own, without a checkout of the source modules.
const voiceFiles = (speaker, lines) => lines.map(line => `sv-${speaker}-${line}.mp3`)
const speakers = {}
const guestLines = {
  f1: ['thanks', 'laugh', 'ouch', 'bye'],
  f2: ['thanks', 'bye', 'laugh', 'ouch', 'cry'],
  f3: ['thanks'],
  f4: ['thanks', 'laugh', 'ouch'],
  m1: ['thanks', 'ouch', 'bye'],
  m3: ['bye'],
  m4: ['bye'],
}
for (const id of ['f1', 'f2', 'f3', 'f4', 'm1', 'm2', 'm3', 'm4']) {
  speakers[id.toUpperCase()] = voiceFiles(id, ['hi', 'hello', 'welcome', 'cheers', ...(guestLines[id] ?? [])])
}
speakers.M5 = voiceFiles('m5', ['cheers', 'ask', 'like', 'try', 'hi', 'bye', 'thanks', 'laugh', 'ouch', 'cry', 'scream'])
speakers.Host = voiceFiles('host', ['hi', 'evening', 'welcome', 'here', 'served', 'greet', 'order', 'tonight',
  'more', 'seat', 'wait', 'service', 'arrive', 'offer', 'choose', 'choice', 'bye', 'thanks', 'cheers'])
catalog.voices = ['voices.js', ...Object.values(speakers).flat()]
for (const [id, files] of Object.entries(speakers)) catalog['voiceSv' + id] = ['voices.js', ...files]
// The module lists of this release, for ci/release.js.
if (mode === 'modules') {
  console.log(JSON.stringify(catalog))
  process.exit(0)
}
if (!host || !['check','update','verify'].includes(mode)) throw Error('sync.js verify HOST | check/update HOST vX.Y.Z [modules...]')
const git = (...args) => execFileSync('git', args, {cwd: import.meta.dirname, maxBuffer: 4 * 1024 * 1024})
const hash = data => createHash('sha256').update(data).digest('hex')
const parent = resolve(host, 'src')
const folder = join(parent, 'realism-foundry-3d')
const lock = 'foundry.lock.json'
const filesFor = modules => [...new Set(['LICENSE', ...modules.flatMap(name => {
  if (!Object.hasOwn(catalog, name)) throw Error('Unknown module ' + name)
  return catalog[name]
})])].sort()
const present = path => lstatSync(path, {throwIfNoEntry:false})
if (!present(parent)?.isDirectory()) throw Error('Expected host/src directory')
let old
if (present(folder)) {
  if (!present(folder).isDirectory()) throw Error('Expected a real directory')
  for (const name of readdirSync(folder)) {
    if (!lstatSync(join(folder,name)).isFile()) throw Error('Unexpected non-file: ' + name)
  }
  old = JSON.parse(readFileSync(join(folder, lock)))
  // The lock describes the installed release. This tool's module lists may be newer.
  const expected = Object.keys(old.files)
  if (JSON.stringify(readdirSync(folder).sort()) !== JSON.stringify([...expected,lock].sort())) throw Error('Unexpected or missing file')
  for (const name of expected) {
    if (hash(readFileSync(join(folder,name))) !== old.files[name]) throw Error('Local change in ' + name + '. Contribute it upstream before syncing.')
  }
  console.log('Verified', old.version, old.commit)
}
if (mode === 'verify') {
  if (!old) throw Error('No installed snapshot')
  process.exit(0)
}
if (!/^v\d+\.\d+\.\d+$/.test(ref)) throw Error('Expected a release tag')
const commit = git('rev-parse','--verify','refs/tags/'+ref+'^{commit}').toString().trim()
if (old && !/^[a-f0-9]{40}$/.test(old.commit)) throw Error('Invalid pin')
if (old) git('merge-base','--is-ancestor',old.commit,commit)
const modules = [...new Set([...(old?.modules ?? []), ...selection])].sort()
if (!modules.length) throw Error('Choose modules: ' + Object.keys(catalog).join(', '))
const data = filesFor(modules).map(name => [name,git('show',commit+':'+(name==='LICENSE'?'':'src/')+name)])
const files = Object.fromEntries(data.map(([name,bytes]) => [name,hash(bytes)]))
const next = { upstream: 'https://github.com/solwation/realism-foundry-3d', version:ref, commit, modules, files }
if (old && JSON.stringify(next) === JSON.stringify(old)) process.exit(0)
console.log('Available', ref, commit, 'changed:', Object.keys(files).filter(name=>old?.files[name]!==files[name]))
if (mode === 'check') process.exit(3)
const stage = mkdtempSync(join(parent,'.foundry-'))
const backup = stage+'-old'
try {
  for (const [name,bytes] of data) writeFileSync(join(stage,name),bytes)
  writeFileSync(join(stage,lock),JSON.stringify(next,null,2)+'\n')
  if (old) renameSync(folder,backup)
  try { renameSync(stage,folder) }
  catch (error) { if (old) renameSync(backup,folder); throw error }
  if (old) rmSync(backup,{recursive:true})
} finally {
  if (existsSync(stage)) rmSync(stage,{recursive:true})
}
